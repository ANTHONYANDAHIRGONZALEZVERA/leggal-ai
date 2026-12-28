import { createHmac, timingSafeEqual } from 'node:crypto';

// URL de subida firmada (POST /documents/upload-url). Hace lo mismo que una
// URL prefirmada de R2/S3: dice a qué clave se puede subir, cuántos bytes
// como máximo y hasta cuándo, y nadie puede cambiar nada de eso sin la
// clave secreta. Mientras los archivos vivan en el disco de la API, la sube
// PUT /documents/upload/:token; con R2 la firmará el bucket.

/** Cuánto dura una URL de subida. */
export const VIDA_URL_SUBIDA_MS = 10 * 60_000;

export interface PermisoSubida {
  /** documentos/<empresa>/<uuid>.<ext> */
  clave: string;
  /** Bytes declarados: no se acepta ni uno más. */
  tamano: number;
  /** Vencimiento (ms desde 1970). */
  vence: number;
}

/**
 * Llave propia de las subidas, derivada de JWT_SECRETO: una firma de subida
 * nunca sirve como token de sesión ni al revés.
 */
export const llaveSubidas = (secreto: string): Buffer =>
  createHmac('sha256', secreto).update('leggal:documentos:subida:v1').digest();

const firma = (llave: Buffer, carga: string) =>
  createHmac('sha256', llave).update(carga).digest('base64url');

/** Token de la URL: <datos en base64url>.<firma HMAC-SHA256>. */
export function firmarSubida(llave: Buffer, permiso: PermisoSubida): string {
  const carga = Buffer.from(
    JSON.stringify({ c: permiso.clave, n: permiso.tamano, e: permiso.vence }),
  ).toString('base64url');
  return `${carga}.${firma(llave, carga)}`;
}

/** El permiso del token, o null si está alterado, mal formado o vencido. */
export function verificarSubida(
  llave: Buffer,
  token: string,
  ahora = Date.now(),
): PermisoSubida | null {
  const [carga, recibida, ...resto] = token.split('.');
  if (!carga || !recibida || resto.length > 0) return null;
  const esperada = Buffer.from(firma(llave, carga));
  const dada = Buffer.from(recibida);
  if (esperada.length !== dada.length || !timingSafeEqual(esperada, dada)) {
    return null;
  }
  try {
    const datos = JSON.parse(Buffer.from(carga, 'base64url').toString()) as {
      c?: unknown;
      n?: unknown;
      e?: unknown;
    };
    if (
      typeof datos.c !== 'string' ||
      typeof datos.n !== 'number' ||
      typeof datos.e !== 'number' ||
      datos.e <= ahora
    ) {
      return null;
    }
    return { clave: datos.c, tamano: datos.n, vence: datos.e };
  } catch {
    return null;
  }
}
