import { HttpStatus, Injectable } from '@nestjs/common';
import type { UsuarioApi } from '../auth/esquemas';
import { aUsuarioApi } from '../auth/usuario-api';
import { ErrorApi } from '../comun/errores/error-api';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LimitadorVentana } from '../comun/limite/limitador-ventana';
import { type DatosOnboarding, USUARIOS_RESERVADOS } from './esquemas';
import { candidatosUsuario } from './sugerencias';

/**
 * B33: consultas por persona y por minuto, sumando disponibilidad y
 * sugerencias. La app espera 400 ms después de cada tecla, así que escribir
 * con normalidad queda muy por debajo; el límite corta a quien recorre
 * nombres en masa para saber cuáles existen.
 */
export const CONSULTAS_USUARIO_POR_MINUTO = 60;
const MINUTO_MS = 60_000;

@Injectable()
export class UsuariosService {
  private readonly limitador = new LimitadorVentana(
    CONSULTAS_USUARIO_POR_MINUTO,
    MINUTO_MS,
  );

  constructor(private readonly prisma: PrismaService) {}

  /**
   * B33, GET /usuarios/disponible. Llega ya normalizado y con formato válido.
   * Un reservado aparece como ocupado, y el @usuario propio como libre: la
   * persona puede repetir el onboarding con el que ya tiene.
   */
  async disponible(
    usuarioId: string,
    usuario: string,
  ): Promise<{ usuario: string; disponible: boolean }> {
    this.limitar(usuarioId);
    if (USUARIOS_RESERVADOS.has(usuario)) {
      return { usuario, disponible: false };
    }
    const dueno = await this.prisma.usuario.findUnique({
      where: { nombreUsuario: usuario },
      select: { id: true },
    });
    return { usuario, disponible: !dueno || dueno.id === usuarioId };
  }

  /**
   * B33, GET /usuarios/sugerencias: hasta 3 @usuarios libres armados con el
   * nombre visible. Una sola consulta a la base para todos los candidatos.
   */
  async sugerencias(
    usuarioId: string,
    nombre: string,
  ): Promise<{ sugerencias: string[] }> {
    this.limitar(usuarioId);
    const candidatos = candidatosUsuario(nombre);
    if (candidatos.length === 0) {
      return { sugerencias: [] };
    }
    const tomados = await this.prisma.usuario.findMany({
      where: { nombreUsuario: { in: candidatos }, id: { not: usuarioId } },
      select: { nombreUsuario: true },
    });
    const ocupados = new Set(tomados.map((u) => u.nombreUsuario));
    return {
      sugerencias: candidatos.filter((c) => !ocupados.has(c)).slice(0, 3),
    };
  }

  private limitar(usuarioId: string) {
    const esperaMs = this.limitador.registrar(usuarioId);
    if (esperaMs !== null) {
      throw new ErrorApi(
        HttpStatus.TOO_MANY_REQUESTS,
        'DEMASIADOS_INTENTOS',
        'Hiciste demasiadas consultas. Espera un momento.',
        null,
        esperaMs / 1000,
      );
    }
  }

  /**
   * B34, PATCH /users/me/onboarding: todo lo de los 5 pasos de una vez. Se
   * puede repetir (la app reintenta si falla la red): actualiza los datos y
   * conserva la fecha en que terminó el onboarding la primera vez.
   */
  async completarOnboarding(
    usuarioId: string,
    datos: DatosOnboarding,
  ): Promise<UsuarioApi> {
    const { perfilProfesional, preferencias } = datos;
    const perfil = {
      rolProfesional: perfilProfesional.rol,
      materias: perfilProfesional.materias,
      matricula: perfilProfesional.matricula,
      modoTrabajo: datos.modo,
      usos: preferencias.usos,
      canalPreferido: preferencias.canal,
      notificarPlazos: preferencias.notificaciones.plazos,
      resumenDiario: preferencias.notificaciones.resumenDiario,
    };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const actual = await tx.usuario.findUniqueOrThrow({
          where: { id: usuarioId },
          select: { onboardingCompletoEn: true },
        });
        const usuario = await tx.usuario.update({
          where: { id: usuarioId },
          data: {
            nombreVisible: datos.nombreVisible,
            nombreUsuario: datos.nombreUsuario,
            onboardingCompletoEn: actual.onboardingCompletoEn ?? new Date(),
          },
        });
        await tx.perfil.upsert({
          where: { usuarioId },
          create: { usuarioId, ...perfil },
          update: perfil,
        });
        return aUsuarioApi(usuario);
      });
    } catch (error) {
      // El índice único de nombre_usuario: otra persona lo tomó mientras se
      // llenaban los pasos (la app vuelve al paso 1).
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const mensaje = 'Otra persona acaba de tomar este nombre de usuario.';
        throw new ErrorApi(HttpStatus.CONFLICT, 'USUARIO_EN_USO', mensaje, {
          nombreUsuario: mensaje,
        });
      }
      throw error;
    }
  }
}
