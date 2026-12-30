import { t } from '@lingui/core/macro';
import { colors, vivo } from '@/theme';

import { quitarAcentos } from '@/utils/texto';

import { TAMANO_MAXIMO, type DocumentoResumen, type EstadoDocumento, type TipoArchivo } from './contrato';

/** Etiqueta y colores del tipo de archivo, como en el diseño. */
export const TONOS_ARCHIVO: Record<TipoArchivo, { etiqueta: string; fondo: string; color: string }> = vivo({
  pdf: {
    etiqueta: 'PDF',
    get fondo() { return colors.tonos.rosa.fondo; },
    get color() { return colors.tonos.rosa.color; },
  },
  docx: {
    etiqueta: 'DOCX',
    get fondo() { return colors.tonos.azul.fondo; },
    get color() { return colors.tonos.azul.color; },
  },
  imagen: {
    etiqueta: 'IMG',
    get fondo() { return colors.tonos.turquesa.fondo; },
    get color() { return colors.exito; },
  },
});

export const ESTADOS_DOCUMENTO: Record<EstadoDocumento, { titulo: string; fondo: string; color: string }> = vivo({
  analizado: {
    get titulo() { return t`Analizado`; },
    get fondo() { return colors.tonos.turquesa.fondo; },
    get color() { return colors.exito; },
  },
  pendiente: {
    get titulo() { return t`Pendiente`; },
    get fondo() { return colors.tonos.ambar.fondo; },
    get color() { return colors.tonos.ambar.texto; },
  },
  sin_analizar: {
    get titulo() { return t`Sin analizar`; },
    get fondo() { return colors.superficieSuave; },
    get color() { return colors.etiqueta; },
  },
});

export const FILTROS_DOCUMENTO: { titulo: string; estado: EstadoDocumento | null }[] = [
  { get titulo() { return t`Todos`; }, estado: null },
  { get titulo() { return t`Analizados por IA`; }, estado: 'analizado' },
  { get titulo() { return t`Pendientes`; }, estado: 'pendiente' },
];

const normalizar = (texto: string) => quitarAcentos(texto).toLowerCase().trim();

/** Busca por nombre o por el número y título del caso, y filtra por estado. Los más nuevos primero. */
export function filtrarDocumentos(documentos: DocumentoResumen[], busqueda: string, estado: EstadoDocumento | null) {
  const buscado = normalizar(busqueda);
  return documentos
    .filter(
      (d) =>
        (!estado || d.estado === estado) &&
        (!buscado || normalizar(`${d.nombre} ${d.caso?.numero ?? ''} ${d.caso?.titulo ?? ''}`).includes(buscado)),
    )
    .sort((a, b) => b.subidoEn.localeCompare(a.subidoEn));
}

/** "845 KB", "2,1 MB". */
export function textoTamano(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

const EXTENSIONES: Record<string, TipoArchivo> = {
  pdf: 'pdf',
  docx: 'docx',
  doc: 'docx',
  jpg: 'imagen',
  jpeg: 'imagen',
  png: 'imagen',
  heic: 'imagen',
};
export const MIME_PERMITIDOS = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'image/jpeg',
  'image/png',
  'image/heic',
];

/** Qué tipo es por su extensión; null si no se acepta. */
export function tipoDeArchivo(nombre: string): TipoArchivo | null {
  const extension = nombre.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSIONES[extension] ?? null;
}

/** Por qué no se puede subir; null si está bien. */
export function problemaArchivo(nombre: string, tamano: number | undefined): string | null {
  if (!tipoDeArchivo(nombre)) return t`Solo PDF, Word (DOCX) o fotos (JPG, PNG)`;
  if (tamano !== undefined && tamano > TAMANO_MAXIMO) return t`El archivo pasa de 20 MB`;
  if (tamano === 0) return t`El archivo está vacío`;
  return null;
}
