import { Inject, Injectable, Logger } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import type { PlataformaPush } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ContenidoAviso } from './avisos';
import { desactivarTokensPush } from './tokens-push';
import {
  NO_REGISTRADO,
  type TransportePush,
  TransporteMemoria,
} from './transportes';

export const TRANSPORTE_PUSH = Symbol('TRANSPORTE_PUSH');

/**
 * Tokens push de los teléfonos y envío de avisos. Un aviso que no sale
 * **nunca** hace fallar la acción que lo pidió: aprobar una solicitud sigue
 * aprobada aunque Expo esté caído.
 */
@Injectable()
export class NotificacionesService {
  private readonly logger = new Logger(NotificacionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(TRANSPORTE_PUSH) private readonly transporte: TransportePush,
  ) {}

  /**
   * POST /users/me/push-tokens. Idempotente. Si el token era de otra persona
   * (otra cuenta en el mismo teléfono) pasa a esta, y queda ligado a la
   * sesión actual para darlo de baja al cerrarla.
   */
  async registrar(
    sesion: SesionActual,
    token: string,
    plataforma: PlataformaPush,
  ): Promise<void> {
    const datos = {
      usuarioId: sesion.usuarioId,
      sesionId: sesion.sesionId,
      plataforma,
      activo: true,
    };
    await this.prisma.tokenPush.upsert({
      where: { token },
      create: { token, ...datos },
      update: datos,
    });
  }

  /** DELETE /users/me/push-tokens: los de esta sesión. Idempotente. */
  async desactivarDeSesion(sesion: SesionActual): Promise<void> {
    await desactivarTokensPush(this.prisma, sesion.usuarioId, {
      sesionId: sesion.sesionId,
    });
  }

  /**
   * Avisa en todos los teléfonos activos de la persona. Nunca lanza. Los
   * tokens que Expo da por no registrados quedan inactivos.
   */
  async avisar(usuarioId: string, contenido: ContenidoAviso): Promise<void> {
    try {
      const tokens = await this.prisma.tokenPush.findMany({
        where: { usuarioId, activo: true },
        select: { token: true },
      });
      if (tokens.length === 0) return;
      const resultados = await this.transporte.enviar(
        tokens.map(({ token }) => ({ para: token, ...contenido })),
      );
      const dadosDeBaja = resultados
        .filter((r) => !r.ok && r.error === NO_REGISTRADO)
        .map((r) => r.token);
      if (dadosDeBaja.length > 0) {
        await this.prisma.tokenPush.updateMany({
          where: { token: { in: dadosDeBaja } },
          data: { activo: false },
        });
      }
      const otros = resultados.filter(
        (r) => !r.ok && r.error !== NO_REGISTRADO,
      ).length;
      if (otros > 0) {
        this.logger.warn(`${otros} aviso(s) "${contenido.titulo}" no salieron`);
      }
    } catch (error) {
      this.logger.error(
        `No se pudo enviar "${contenido.titulo}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Para después de un commit: la respuesta HTTP no espera a Expo. */
  avisarSinEsperar(usuarioId: string, contenido: ContenidoAviso): void {
    void this.avisar(usuarioId, contenido);
  }

  /** Solo en pruebas (NOTIFICACIONES_TRANSPORTE=memoria). */
  buzon(): TransporteMemoria | null {
    return this.transporte instanceof TransporteMemoria
      ? this.transporte
      : null;
  }
}
