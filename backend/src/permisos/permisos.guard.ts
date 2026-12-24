import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guardia/jwt-auth.guard';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { NivelPermiso } from '../generated/prisma/enums';
import { ESQUEMA_JWT } from '../swagger';
import { CachePermisos } from './cache-permisos';
import { alcanzaNivel, type ModuloClave, puedeAprobarIa } from './catalogo';

const PERMISO_REQUERIDO = 'permisos:requerido';

export interface PermisoRequerido {
  modulo: ModuloClave;
  nivel: Exclude<NivelPermiso, 'ninguno'>;
}

/**
 * Protege una ruta con un permiso de "Permisos por rol", por ejemplo
 * `@RequierePermiso('casos', 'editar')`. Aplica primero JwtAuthGuard (token,
 * sesión y usuario activo) y después PermisosGuard, así ninguna ruta puede
 * pedir un permiso olvidándose de exigir la sesión.
 */
export const RequierePermiso = (
  modulo: ModuloClave,
  nivel: PermisoRequerido['nivel'],
) =>
  applyDecorators(
    SetMetadata(PERMISO_REQUERIDO, {
      modulo,
      nivel,
    } satisfies PermisoRequerido),
    UseGuards(JwtAuthGuard, PermisosGuard),
    ApiBearerAuth(ESQUEMA_JWT),
  );

/**
 * Pasos 3 y 4 del guard de permisos (los pasos 1 y 2 son de JwtAuthGuard).
 * Cada fallo tiene su propio código porque la app reacciona distinto:
 * 3a. El token no trae empresa (tid)       → 403 EMPRESA_NO_ELEGIDA (a "Elige tu espacio")
 * 3b. Sin membresía activa en esa empresa  → 403 SIN_ACCESO_EMPRESA (refresca /auth/me)
 * 4.  El rol no alcanza el nivel pedido     → 403 SIN_PERMISO ("No tienes permiso")
 *     ("editar" incluye "ver")
 *
 * La empresa sale siempre del token y nunca de la petición. Los permisos se
 * leen en cada petición (con la caché corta de CachePermisos, B43): así un
 * cambio de rol, una suspensión o un cambio en la matriz aplica en el
 * momento, sin esperar a que venza el token.
 */
@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(
    private readonly cache: CachePermisos,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const requerido = this.reflector.getAllAndOverride<PermisoRequerido>(
      PERMISO_REQUERIDO,
      [contexto.getHandler(), contexto.getClass()],
    );
    const peticion = contexto
      .switchToHttp()
      .getRequest<Request & { sesionActual?: SesionActual }>();
    const sesion = peticion.sesionActual;
    // Errores de programación: el guard se usó sin @RequierePermiso() o sin
    // JwtAuthGuard delante. Mejor un 500 que dejar pasar o negar en silencio.
    if (!requerido || !sesion?.usuario) {
      throw new InternalServerErrorException(
        'PermisosGuard necesita @RequierePermiso() y JwtAuthGuard antes',
      );
    }

    if (!sesion.empresaId) {
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'EMPRESA_NO_ELEGIDA',
        'Elige una empresa para continuar.',
      );
    }

    const membresia = await this.cache.obtener(
      sesion.empresaId,
      sesion.usuarioId,
    );
    if (!membresia) {
      // Mismo código si no es miembro o si la membresía está en espera,
      // suspendida o rechazada: en los dos casos la app tiene que refrescar
      // la lista de empresas, y es información de la propia persona.
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'SIN_ACCESO_EMPRESA',
        'No tienes acceso a esta empresa.',
      );
    }

    // Sin fila para el módulo cuenta como "ninguno".
    const nivel = membresia.permisos[requerido.modulo] ?? 'ninguno';
    // Aprobar respuestas de la IA: además del nivel, el rol tiene que ser
    // Administrador o Abogado/a. Así la regla se cumple aunque alguien suba
    // el nivel a mano en la base o en un rol creado por la empresa.
    const rolHabilitado =
      requerido.modulo !== 'aprobar_ia' || puedeAprobarIa(membresia.rolClave);
    if (!rolHabilitado || !alcanzaNivel(nivel, requerido.nivel)) {
      throw new ErrorApi(
        HttpStatus.FORBIDDEN,
        'SIN_PERMISO',
        'No tienes permiso para hacer esto.',
      );
    }

    sesion.membresia = {
      id: membresia.membresiaId,
      rolId: membresia.rolId,
      rolClave: membresia.rolClave,
    };
    return true;
  }
}
