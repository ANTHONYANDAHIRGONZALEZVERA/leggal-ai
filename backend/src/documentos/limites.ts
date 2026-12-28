import { HttpStatus } from '@nestjs/common';
import { tipoDeImagen } from '../almacenamiento/firma-imagen';
import { ErrorApi } from '../comun/errores/error-api';
import type { TipoArchivo } from '../generated/prisma/enums';

/**
 * Tope estricto de un documento: 10 MB (10 * 1024 * 1024 bytes). Se revisa
 * al pedir la URL de subida (tamaño declarado), al subir (bytes que llegan),
 * al registrar y antes de analizar (bytes reales del archivo guardado). Es
 * el mismo que el CHECK de la tabla documentos.
 */
export const MAX_BYTES_DOCUMENTO_IA = 10 * 1024 * 1024;

/** 413 ARCHIVO_MUY_GRANDE, como la foto de perfil (MAXIMO_BYTES_FOTO). */
export const archivoMuyGrande = () =>
  new ErrorApi(
    HttpStatus.PAYLOAD_TOO_LARGE,
    'ARCHIVO_MUY_GRANDE',
    'El archivo supera el límite de 10 MB para análisis con IA.',
    { tamano: 'Máximo 10 MB' },
  );

/** Lanza 413 si pasa de 10 MB. Exactamente 10 MB sí se acepta. */
export function exigirTamano(bytes: number): void {
  if (bytes > MAX_BYTES_DOCUMENTO_IA) throw archivoMuyGrande();
}

/** Extensión con la que se guarda cada tipo. */
export type ExtensionDocumento = 'pdf' | 'docx' | 'jpg' | 'png';

/**
 * Extensión de la clave según el tipo declarado. Para "imagen" sale del
 * nombre (.jpg, .jpeg o .png); null si no es ninguna de esas.
 */
export function extensionPara(
  tipo: TipoArchivo,
  nombre: string,
): ExtensionDocumento | null {
  if (tipo === 'pdf') return 'pdf';
  if (tipo === 'docx') return 'docx';
  const final = nombre.toLowerCase().split('.').pop();
  if (final === 'jpg' || final === 'jpeg') return 'jpg';
  if (final === 'png') return 'png';
  return null;
}

const empiezaCon = (datos: Uint8Array, firma: number[]) =>
  datos.length >= firma.length && firma.every((b, i) => datos[i] === b);

/** "%PDF-" */
const FIRMA_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];
/** "PK\x03\x04": un DOCX es un ZIP. Que sea Word lo confirma mammoth al leerlo. */
const FIRMA_ZIP = [0x50, 0x4b, 0x03, 0x04];

/**
 * Si los primeros bytes corresponden a la extensión. El Content-Type y el
 * nombre los elige quien sube, así que no sirven: se mira la firma.
 */
export function firmaCoincide(
  extension: ExtensionDocumento,
  datos: Uint8Array,
): boolean {
  switch (extension) {
    case 'pdf':
      return empiezaCon(datos, FIRMA_PDF);
    case 'docx':
      return empiezaCon(datos, FIRMA_ZIP);
    case 'jpg':
      return tipoDeImagen(datos)?.extension === 'jpg';
    case 'png':
      return tipoDeImagen(datos)?.extension === 'png';
  }
}
