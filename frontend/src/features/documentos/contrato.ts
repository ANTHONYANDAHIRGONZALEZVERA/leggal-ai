import type { PersonaRef } from '@/features/casos/contrato';

// Documentos (diseños DocsBiblioteca, Documento y DocVisor). Propuesta del
// frontend hasta el contrato del backend: docs/api/docs-agenda-asistente-borrador-frontend.md.
// Datos de la empresa: permiso "documentos" (ver/editar); aprobar lo que
// extrajo la IA pide además "aprobar_ia".

export const RUTAS_DOCUMENTOS = {
  lista: '/documents',
  uno: (id: string) => `/documents/${encodeURIComponent(id)}`,
  urlSubida: '/documents/upload-url',
  analizar: (id: string) => `/documents/${encodeURIComponent(id)}/analyze`,
  revisar: (id: string) => `/documents/${encodeURIComponent(id)}/review`,
} as const;

export type TipoArchivo = 'pdf' | 'docx' | 'imagen';

/**
 * - sin_analizar: subido, la IA aún no lo leyó.
 * - pendiente: la IA extrajo datos y falta que un abogado los revise.
 * - analizado: un abogado aprobó (o corrigió) lo extraído.
 */
export type EstadoDocumento = 'sin_analizar' | 'pendiente' | 'analizado';

export type CasoRef = { id: string; numero: string; titulo: string };

export type DocumentoResumen = {
  id: string;
  nombre: string;
  tipo: TipoArchivo;
  /** Bytes. */
  tamano: number;
  paginas: number | null;
  caso: CasoRef | null;
  estado: EstadoDocumento;
  subidoPor: PersonaRef;
  subidoEn: string;
};

/** Un dato que la IA sacó del documento (partes, pretensión, fechas, cuantía…). */
export type DatoExtraido = { clave: string; titulo: string; valor: string };

export type Documento = DocumentoResumen & {
  resumen: string | null;
  datos: DatoExtraido[];
  revisadoPor: PersonaRef | null;
  revisadoEn: string | null;
};

/** POST /documents/upload-url: dónde subir el archivo (PUT directo al almacenamiento). */
export type PedidoSubida = { nombre: string; tipo: TipoArchivo; tamano: number };
export type UrlSubida = { clave: string; url: string; cabeceras: Record<string, string> };

/** POST /documents: registra el archivo ya subido. */
export type NuevoDocumento = PedidoSubida & { clave: string; casoId: string | null };

/** PATCH /documents/:id/review: lo que el abogado aprueba (con sus correcciones) y a qué caso lo vincula. */
export type Revision = { datos: { clave: string; valor: string }[]; casoId: string | null };

/** 20 MB: suficiente para un escrito escaneado; más, mejor dividirlo. */
export const TAMANO_MAXIMO = 20 * 1024 * 1024;
