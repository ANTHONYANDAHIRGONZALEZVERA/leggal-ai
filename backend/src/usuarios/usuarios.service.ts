import { HttpStatus, Injectable } from '@nestjs/common';
import type { UsuarioApi } from '../auth/esquemas';
import { aUsuarioApi } from '../auth/usuario-api';
import { ErrorApi } from '../comun/errores/error-api';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { DatosOnboarding } from './esquemas';

@Injectable()
export class UsuariosService {
  constructor(private readonly prisma: PrismaService) {}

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
