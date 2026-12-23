import { Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import type { CorreoArmado } from './plantillas';

/** Un correo listo para salir. */
export interface Mensaje extends CorreoArmado {
  para: string;
}

/**
 * Cómo sale un correo. El resto del backend no sabe cuál se usa: lo decide
 * CORREO_TRANSPORTE al arrancar (correo.module.ts). Agregar otro es escribir
 * otra clase con este método.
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

/** Datos de conexión del servidor SMTP (por ejemplo, Brevo). */
export interface OpcionesSmtp {
  host: string;
  puerto: number;
  usuario: string;
  clave: string;
  remitente: string;
}

/**
 * Tope del envío SMTP completo. Las esperas de Nodemailer son por paso
 * (conectar, saludo, cada comando): un servidor que tarda 8 s en cada uno
 * pasaría de 40 s, y register y reenviar esperan el envío. Igual que Resend.
 */
export const ESPERA_SMTP_MS = 10_000;

/**
 * Cualquier servidor SMTP, con Nodemailer. Con Brevo: smtp-relay.brevo.com:587.
 */
export class TransporteSmtp implements Transporte {
  private readonly cliente: Transporter;

  constructor(private readonly opciones: OpcionesSmtp) {
    const tlsDirecto = opciones.puerto === 465;
    this.cliente = createTransport({
      host: opciones.host,
      port: opciones.puerto,
      // 465 abre TLS desde el inicio. En 587 (Brevo) se conecta en claro y
      // se sube a TLS con STARTTLS; requireTLS lo exige para que, si alguien
      // en el camino lo quita, la clave no viaje sin cifrar.
      secure: tlsDirecto,
      requireTLS: !tlsDirecto,
      auth: { user: opciones.usuario, pass: opciones.clave },
      connectionTimeout: ESPERA_SMTP_MS,
      greetingTimeout: ESPERA_SMTP_MS,
      socketTimeout: ESPERA_SMTP_MS,
    });
  }

  async enviar(mensaje: Mensaje): Promise<void> {
    const envio = this.cliente.sendMail({
      from: this.opciones.remitente,
      to: mensaje.para,
      subject: mensaje.asunto,
      html: mensaje.html,
      text: mensaje.texto,
    });
    // Si gana el tope, el envío sigue y puede fallar después: sin esto, ese
    // rechazo quedaría sin atender.
    envio.catch(() => undefined);
    let temporizador: NodeJS.Timeout | undefined;
    const tope = new Promise<never>((_, rechazar) => {
      temporizador = setTimeout(
        () => rechazar(Object.assign(new Error(), { code: 'ETIMEDOUT' })),
        ESPERA_SMTP_MS,
      );
    });
    try {
      await Promise.race([envio, tope]);
    } catch (error) {
      // Solo el código: la respuesta del servidor puede repetir el correo
      // de la persona (por ejemplo, "550 <ana@x.ec> rechazado").
      throw new Error(`SMTP falló: ${codigoSmtp(error)}`);
    } finally {
      clearTimeout(temporizador);
    }
  }
}

/** "EAUTH (535)", "ETIMEDOUT"... sin el texto de la respuesta. */
function codigoSmtp(error: unknown): string {
  const { code, responseCode } = (error ?? {}) as {
    code?: unknown;
    responseCode?: unknown;
  };
  const partes = [
    typeof code === 'string' ? code : 'error',
    typeof responseCode === 'number' ? `(${responseCode})` : '',
  ];
  return partes.join(' ').trim();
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
