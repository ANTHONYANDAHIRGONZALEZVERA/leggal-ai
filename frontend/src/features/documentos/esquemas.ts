import { quitarAcentos } from '@/utils/texto';

import { TAMANO_MAXIMO, type DocumentoResumen, type EstadoDocumento, type TipoArchivo } from './contrato';

/** Etiqueta y colores del tipo de archivo, como en el diseño. */
export const TONOS_ARCHIVO: Record<TipoArchivo, { etiqueta: string; fondo: string; color: string }> = {
  pdf: { etiqueta: 'PDF', fondo: '#FCE7F3', color: '#B0287A' },
  docx: { etiqueta: 'DOCX', fondo: '#E4ECFF', color: '#2B55C9' },
  imagen: { etiqueta: 'IMG', fondo: '#DDF4F6', color: '#0B6F7E' },
};

export const ESTADOS_DOCUMENTO: Record<EstadoDocumento, { titulo: string; fondo: string; color: string }> = {
  analizado: { titulo: 'Analizado', fondo: '#DDF4F6', color: '#0B6F7E' },
  pendiente: { titulo: 'Pendiente', fondo: '#FFF1DC', color: '#7A4300' },
  sin_analizar: { titulo: 'Sin analizar', fondo: '#EEEAF6', color: '#3A3560' },
};

export const FILTROS_DOCUMENTO: { titulo: string; estado: EstadoDocumento | null }[] = [
  { titulo: 'Todos', estado: null },
  { titulo: 'Analizados por IA', estado: 'analizado' },
  { titulo: 'Pendientes', estado: 'pendiente' },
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
  if (!tipoDeArchivo(nombre)) return 'Solo PDF, Word (DOCX) o fotos (JPG, PNG)';
  if (tamano !== undefined && tamano > TAMANO_MAXIMO) return 'El archivo pasa de 20 MB';
  if (tamano === 0) return 'El archivo está vacío';
  return null;
}
