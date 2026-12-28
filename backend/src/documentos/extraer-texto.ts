import { HttpStatus } from '@nestjs/common';
import { ErrorApi } from '../comun/errores/error-api';

// Texto de un documento guardado, para mandarlo a la IA. v1: PDF con texto
// y DOCX. Las fotos y los PDF escaneados necesitan OCR (PR aparte). El texto
// nunca se guarda ni se escribe en el log: puede traer datos de clientes.

export interface TextoExtraido {
  texto: string;
  /** Páginas del PDF; null en DOCX (Word no las fija: dependen de la vista). */
  paginas: number | null;
}

export const archivoIlegible = (mensaje: string) =>
  new ErrorApi(HttpStatus.UNPROCESSABLE_ENTITY, 'ARCHIVO_ILEGIBLE', mensaje);

/** Espacios y saltos de línea repetidos: no aportan y gastan cuota. */
const limpiar = (texto: string) =>
  texto
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

export async function extraerTextoPdf(datos: Buffer): Promise<TextoExtraido> {
  // unpdf solo se publica como ESM: se carga con import() dinámico.
  const { extractText, getDocumentProxy } = await import('unpdf');
  let paginas: number;
  let texto: string;
  try {
    // Sin avisos en el log: podrían citar partes del archivo. La versión de
    // PDF.js de unpdf no usa eval ni new Function, así que un PDF armado
    // para eso no puede ejecutar código.
    const pdf = await getDocumentProxy(new Uint8Array(datos), {
      verbosity: 0,
    });
    const resultado = await extractText(pdf, { mergePages: true });
    paginas = resultado.totalPages;
    texto = resultado.text;
  } catch {
    // Protegido con contraseña, dañado o no es un PDF de verdad.
    throw archivoIlegible(
      'No pudimos leer el PDF. Revisa que no tenga contraseña ni esté dañado.',
    );
  }
  const limpio = limpiar(texto);
  if (!limpio) {
    throw archivoIlegible(
      'El PDF no tiene texto: parece escaneado. El análisis de documentos escaneados llega pronto.',
    );
  }
  return { texto: limpio, paginas };
}

export async function extraerTextoDocx(datos: Buffer): Promise<TextoExtraido> {
  const mammoth = await import('mammoth');
  let texto: string;
  try {
    texto = (await mammoth.extractRawText({ buffer: datos })).value;
  } catch {
    throw archivoIlegible(
      'No pudimos leer el documento de Word. Revisa que no esté dañado.',
    );
  }
  const limpio = limpiar(texto);
  if (!limpio) throw archivoIlegible('El documento de Word está vacío.');
  return { texto: limpio, paginas: null };
}
