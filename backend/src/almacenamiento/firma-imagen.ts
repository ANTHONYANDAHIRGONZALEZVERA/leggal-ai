// Tipo real de una imagen por sus primeros bytes (firma o "magic bytes"). El
// Content-Type y el nombre del archivo los elige quien envía, así que no
// sirven: un ejecutable renombrado a .jpg los trae "bien".

export interface TipoImagen {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
}

export const JPEG: TipoImagen = { mime: 'image/jpeg', extension: 'jpg' };
export const PNG: TipoImagen = { mime: 'image/png', extension: 'png' };
export const WEBP: TipoImagen = { mime: 'image/webp', extension: 'webp' };

const FIRMA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const empiezaCon = (datos: Uint8Array, firma: number[], desde = 0) =>
  datos.length >= desde + firma.length &&
  firma.every((byte, i) => datos[desde + i] === byte);

const ascii = (texto: string) => Array.from(Buffer.from(texto, 'ascii'));

/** JPEG, PNG o WEBP según la firma; null si no es ninguno de los tres. */
export function tipoDeImagen(datos: Uint8Array): TipoImagen | null {
  // JPEG: FF D8 (inicio) seguido de un marcador (FF).
  if (empiezaCon(datos, [0xff, 0xd8, 0xff])) return JPEG;
  if (empiezaCon(datos, FIRMA_PNG)) return PNG;
  // WEBP: contenedor RIFF ("RIFF", 4 bytes de tamaño, "WEBP") y un bloque de
  // imagen (VP8 , VP8L o VP8X). Solo "RIFF" también sería un WAV o un AVI.
  if (
    empiezaCon(datos, ascii('RIFF')) &&
    empiezaCon(datos, ascii('WEBP'), 8) &&
    empiezaCon(datos, ascii('VP8'), 12)
  ) {
    return WEBP;
  }
  return null;
}

/** Content-Type fijo para servir una clave ya validada (por su extensión). */
export function tipoPorExtension(clave: string): TipoImagen | null {
  const extension = clave.slice(clave.lastIndexOf('.') + 1);
  return [JPEG, PNG, WEBP].find((t) => t.extension === extension) ?? null;
}
