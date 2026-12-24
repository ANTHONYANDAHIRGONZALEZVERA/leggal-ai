import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

// Códigos de 6 dígitos que llegan por correo (B27 y B28): reglas del plan y
// funciones puras para generarlos y guardarlos.

export const LARGO_CODIGO = 6;
/** Vida de un código. */
export const VIGENCIA_MS = 10 * 60 * 1000;
/** Intentos fallidos por código; el sexto responde 429. */
export const INTENTOS_POR_CODIGO = 5;
/** Espera mínima entre dos envíos (el "Reenviar código en 0:45" de la app). */
export const ESPERA_REENVIO_MS = 45 * 1000;
/**
 * Códigos por dueño (persona o huella del correo) en una hora. Con 5 intentos
 * cada uno, como mucho 25 intentos por hora contra una cuenta: probar el
 * millón de combinaciones llevaría años. También corta el envío masivo de
 * correos a una dirección ajena.
 */
export const CODIGOS_POR_HORA = 5;
export const HORA_MS = 60 * 60 * 1000;

/** Al azar (criptográficamente seguro), con ceros a la izquierda: "004817". */
export const generarCodigo = (): string =>
  String(randomInt(0, 10 ** LARGO_CODIGO)).padStart(LARGO_CODIGO, '0');

/** Clave HMAC con su propio propósito, derivada del secreto del servidor. */
const clave = (secreto: string, proposito: string) =>
  createHmac('sha256', secreto).update(`leggal:${proposito}`).digest();

/**
 * Lo que se guarda del código. HMAC y no un hash simple: 6 dígitos son un
 * millón de combinaciones, y con solo el hash quien copiara la base las
 * probaría todas en segundos. Lleva el dueño (persona o huella): el mismo
 * código de dos personas no da el mismo valor.
 */
export const hashCodigo = (codigo: string, dueno: string, secreto: string) =>
  createHmac('sha256', clave(secreto, 'codigos-correo'))
    .update(`${dueno}:${codigo}`)
    .digest('hex');

/**
 * Huella de un correo para "¿Olvidaste tu contraseña?": identifica el correo
 * sin guardarlo, y existe aunque no haya cuenta con él. Normalizado igual que
 * al registrarse (recortado y en minúsculas).
 */
export const huellaCorreo = (correo: string, secreto: string) =>
  createHmac('sha256', clave(secreto, 'huella-correo'))
    .update(correo.trim().toLowerCase())
    .digest('hex');

/** Compara en tiempo constante: el tiempo no dice cuántos caracteres coinciden. */
export function coincide(
  escrito: string,
  dueno: string,
  guardado: string,
  secreto: string,
): boolean {
  const calculado = Buffer.from(hashCodigo(escrito, dueno, secreto), 'hex');
  const esperado = Buffer.from(guardado, 'hex');
  return (
    calculado.length === esperado.length && timingSafeEqual(calculado, esperado)
  );
}
