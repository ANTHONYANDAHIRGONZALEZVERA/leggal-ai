// Qué orígenes web pueden llamar a la API desde un navegador (CORS, B12).
//
// CORS solo lo aplica el navegador: las apps de Android e iOS y curl no
// mandan Origin y siempre pasan. Por eso CORS no reemplaza al token; sirve
// para que una página ajena no pueda usar la sesión de alguien desde su
// navegador.

/**
 * En desarrollo, Expo web corre en localhost o en la IP de la PC dentro de la
 * red local (192.168.x.x, 10.x.x.x, 172.16–31.x.x), en cualquier puerto. Esa IP
 * cambia seguido, así que no se pide anotarla.
 */
const LOCAL_O_RED_PRIVADA =
  /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/;

/**
 * ¿Se acepta este origen? En producción, solo los de CORS_ORIGENES; en
 * desarrollo, además, localhost y la red local.
 */
export function origenPermitido(
  origen: string,
  lista: readonly string[],
  produccion: boolean,
): boolean {
  if (lista.includes(origen)) return true;
  return !produccion && LOCAL_O_RED_PRIVADA.test(origen);
}
