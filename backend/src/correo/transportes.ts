import { Logger } from '@nestjs/common';
import type { CorreoArmado } from './plantillas';

/** Un correo listo para salir. */
export interface Mensaje extends CorreoArmado {
  para: string;
}

/**
 * Cómo sale un correo. El resto del backend no sabe cuál se usa: lo decide
 * CORREO_TRANSPORTE al arrancar (correo.module.ts). Agregar otro (por
 * ejemplo SMTP) es escribir otra clase con este método.
 */
export interface Transporte {
  enviar(mensaje: Mensaje): Promise<void>;
}

/** Cuánto se espera a Resend antes de darlo por fallido. */
const ESPERA_RESEND_MS = 10_000;

/**
 * Resend por su API HTTP (https://resend.com/docs/api-reference/emails).
 * Con fetch de Node: no hace falta otra dependencia.
 */
export class TransporteResend implements Transporte {
  constructor(
    private readonly clave: string,
    private readonly remitente: string,
  ) {}

  async enviar(mensaje: Mensaje): Promise<void> {
    const respuesta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.clave}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.remitente,
        to: [mensaje.para],
        subject: mensaje.asunto,
        html: mensaje.html,
        text: mensaje.texto,
      }),
      signal: AbortSignal.timeout(ESPERA_RESEND_MS),
    });
    if (!respuesta.ok) {
      // Solo el estado: el cuerpo puede repetir el correo de la persona.
      throw new Error(`Resend respondió ${respuesta.status}`);
    }
  }
}

/**
 * Desarrollo: no envía nada y escribe el correo (con el código) en la consola
 * del backend. El entorno no deja usarlo en producción.
 */
export class TransporteConsola implements Transporte {
  private readonly logger = new Logger('Correo');

  enviar(mensaje: Mensaje): Promise<void> {
    this.logger.log(
      `(sin enviar) Para: ${mensaje.para} · ${mensaje.asunto}\n${mensaje.texto}`,
    );
    return Promise.resolve();
  }
}

/** Pruebas: guarda los correos para leer los códigos. */
export class TransporteMemoria implements Transporte {
  readonly enviados: Mensaje[] = [];

  enviar(mensaje: Mensaje): Promise<void> {
    // Se guarda en el acto (antes de cualquier await): así una prueba lo ve
    // aunque quien envía no espere el resultado.
    this.enviados.push(mensaje);
    return Promise.resolve();
  }

  /** Los correos que recibió esa dirección, el más nuevo al final. */
  para(correo: string): Mensaje[] {
    return this.enviados.filter((m) => m.para === correo);
  }

  /** El código de 6 dígitos del último correo a esa dirección, o null. */
  ultimoCodigo(correo: string): string | null {
    const ultimo = this.para(correo).at(-1);
    return (
      ultimo?.texto
        .match(/\b(\d{3}) (\d{3})\b/)
        ?.slice(1)
        .join('') ?? null
    );
  }
}
