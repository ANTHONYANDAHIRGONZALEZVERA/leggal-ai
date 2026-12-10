import { HttpStatus, Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { type CamposConError, ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import type { NivelPermiso, Prisma } from '../generated/prisma/client';
import { CachePermisos } from '../permisos/cache-permisos';
import {
  type ModuloClave,
  MODULOS,
  nivelesPermitidos,
  problemaPermiso,
  ROLES_BASE,
} from '../permisos/catalogo';
import { PrismaService } from '../prisma/prisma.service';
import { empresaDeEquipo, filaAuditoria } from './administracion';
import type { DatosCambioPermisos, RolConPermisos } from './esquemas';

type Tx = Prisma.TransactionClient;

const CON_PERMISOS = {
  permisos: { select: { moduloClave: true, nivel: true } },
  _count: {
    select: {
      membresias: { where: { estado: { in: ['activa', 'suspendida'] } } },
    },
  },
} as const satisfies Prisma.RolInclude;

type RolConFilas = Prisma.RolGetPayload<{ include: typeof CON_PERMISOS }>;

/** Los roles base primero y en su orden; los de la empresa después, por nombre. */
const ORDEN_BASE = new Map<string, number>(
  ROLES_BASE.map((rol, indice) => [rol.clave, indice]),
);

const noEncontrado = () =>
  new ErrorApi(
    HttpStatus.NOT_FOUND,
    'NO_ENCONTRADO',
    'No encontramos ese rol en tu empresa.',
  );

/**
 * B44: "Permisos por rol" de la empresa activa (solo Administración). Las
 * reglas que no se pueden romper están en catalogo.ts (nivelesPermitidos):
 * la misma lista valida el cambio y le dice a la app qué mostrar bloqueado.
 */
@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CachePermisos,
  ) {}

  /** GET /roles: todos los roles con su matriz y cuántos miembros tienen. */
  async listar(sesion: SesionActual): Promise<RolConPermisos[]> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const roles = await this.prisma.rol.findMany({
      where: { tenantId },
      include: CON_PERMISOS,
    });
    return roles
      .sort(
        (a, b) =>
          (ORDEN_BASE.get(a.clave ?? '') ?? ORDEN_BASE.size) -
            (ORDEN_BASE.get(b.clave ?? '') ?? ORDEN_BASE.size) ||
          a.nombre.localeCompare(b.nombre, 'es'),
      )
      .map(aRolConPermisos);
  }

  /** GET /roles/:id/permissions. */
  async detalle(id: string, sesion: SesionActual): Promise<RolConPermisos> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    return aRolConPermisos(await this.buscar(this.prisma, id, tenantId));
  }

  /**
   * PATCH /roles/:id/permissions: cambia solo los módulos enviados. Si un
   * nivel rompe una regla, no se guarda nada (400 en ese módulo). Si nada
   * cambia, no escribe ni deja fila en la bitácora. Lo que sí cambia aplica
   * en la siguiente petición de cada miembro con ese rol (invalida la caché).
   */
  async cambiar(
    id: string,
    { permisos }: DatosCambioPermisos,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RolConPermisos> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const pedidos = Object.entries(permisos).filter(
      (par): par is [ModuloClave, NivelPermiso] => par[1] !== undefined,
    );

    const huboCambio = await this.prisma.$transaction(async (tx) => {
      const rol = await this.buscar(tx, id, tenantId);
      const campos: CamposConError = {};
      for (const [modulo, nivel] of pedidos) {
        const problema = problemaPermiso(rol.clave, modulo, nivel);
        if (problema) campos[`permisos.${modulo}`] = problema;
      }
      if (Object.keys(campos).length > 0) throw ErrorApi.validacion(campos);

      const actuales = nivelesDe(rol);
      const cambios = pedidos.filter(
        ([modulo, nivel]) => actuales[modulo] !== nivel,
      );
      if (cambios.length === 0) return false;

      for (const [moduloClave, nivel] of cambios) {
        await tx.rolPermiso.upsert({
          where: {
            tenantId_rolId_moduloClave: {
              tenantId,
              rolId: rol.id,
              moduloClave,
            },
          },
          create: { tenantId, rolId: rol.id, moduloClave, nivel },
          update: { nivel },
        });
      }
      await tx.auditoria.createMany({
        data: filaAuditoria(
          tenantId,
          sesion,
          contexto,
          'rol.cambiar_permisos',
          { tipo: 'rol', id: rol.id },
          {
            cambios: Object.fromEntries(
              cambios.map(([modulo, nivel]) => [
                modulo,
                { antes: actuales[modulo], despues: nivel },
              ]),
            ),
          },
        ),
      });
      return true;
    });

    // Después del commit, para que nadie vuelva a guardar la matriz vieja.
    if (huboCambio) await this.cache.invalidar(tenantId);
    return this.detalle(id, sesion);
  }

  private async buscar(
    bd: Tx,
    id: string,
    tenantId: string,
  ): Promise<RolConFilas> {
    const rol = await bd.rol.findFirst({
      // tenantId: el rol de otra empresa responde 404, como si no existiera.
      where: { id, tenantId },
      include: CON_PERMISOS,
    });
    if (!rol) throw noEncontrado();
    return rol;
  }
}

/** Nivel de cada módulo; sin fila cuenta como "ninguno" (igual que el guard). */
function nivelesDe(rol: RolConFilas): Record<ModuloClave, NivelPermiso> {
  const guardados = new Map(rol.permisos.map((p) => [p.moduloClave, p.nivel]));
  return Object.fromEntries(
    MODULOS.map(({ clave }) => [clave, guardados.get(clave) ?? 'ninguno']),
  ) as Record<ModuloClave, NivelPermiso>;
}

function aRolConPermisos(rol: RolConFilas): RolConPermisos {
  const niveles = nivelesDe(rol);
  return {
    id: rol.id,
    codigo: rol.clave,
    nombre: rol.nombre,
    esSistema: rol.esSistema,
    miembros: rol._count.membresias,
    permisos: MODULOS.map(({ clave, nombre }) => ({
      modulo: clave,
      nombre,
      nivel: niveles[clave],
      niveles: [...nivelesPermitidos(rol.clave, clave)],
    })),
  };
}
