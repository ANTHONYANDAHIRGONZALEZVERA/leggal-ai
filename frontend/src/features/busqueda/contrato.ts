// Búsqueda (diseño Busqueda). Propuesta: docs/api/docs-agenda-asistente-borrador-frontend.md.
// GET /search?q= busca en casos, clientes, documentos y actividades de la
// empresa; solo en los módulos que su rol puede ver.

export const RUTA_BUSQUEDA = '/search';
export const MINIMO_BUSQUEDA = 2;

export type GrupoBusqueda = 'casos' | 'clientes' | 'documentos' | 'actividades';

/** `titulo` es lo que se resalta; `detalle`, la línea de abajo. */
export type ResultadoBusqueda = { id: string; titulo: string; detalle: string };

export type RespuestaBusqueda = Record<GrupoBusqueda, ResultadoBusqueda[]>;
