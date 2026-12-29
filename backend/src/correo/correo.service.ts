import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CorreoArmado } from './plantillas';
import { type Transporte, TransporteMemoria } from './transportes';

export const TRANSPORTE_CORREO = Symbol('TRANSPORTE_CORREO');

/**
 * Envía los correos con código (B29). Un correo que no sale **nunca** hace
 * fallar la acción que lo pidió (registrarse, pedir un código): la persona
 * puede pedir otro, y un proveedor caído no debe impedir crear la cuenta.
 * El fallo queda en el log, sin el contenido del correo.
 */
@Injectable()
export class CorreoService {
  private readonly logger = new Logger(CorreoService.name);

  constructor(
    @Inject(TRANSPORTE_CORREO) private readonly transporte: Transporte,
  ) {}

  /** Envía y espera. Devuelve false si no salió. */
  async enviar(para: string, correo: CorreoArmado): Promise<boolean> {
    try {
      await this.transporte.enviar({ para, ...correo });
      return true;
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `No se pudo enviar "${correo.asunto.replace(/\d{6}/, '******')}": ${motivo}`,
      );
      return false;
    }
  }

  /**
   * Envía sin esperar. Para "¿Olvidaste tu contraseña?": si la respuesta
   * esperara al proveedor solo cuando la cuenta existe, el tiempo de
   * respuesta revelaría qué correos están registrados.
   */
  enviarSinEsperar(para: string, correo: CorreoArmado): void {
    void this.enviar(para, correo);
  }

  /** Solo en pruebas (CORREO_TRANSPORTE=memoria): los correos enviados. */
  buzon(): TransporteMemoria | null {
    return this.transporte instanceof TransporteMemoria
      ? this.transporte
      : null;
  }
}
