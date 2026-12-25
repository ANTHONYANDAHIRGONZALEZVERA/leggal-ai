// Grafo de conocimiento jurídico (docs/api/grafos.md, PR #68 de Joel) con
// dos agregados que pedimos en la PR: el tipo `cliente` y pedir la red por el
// id del cliente o del caso (`centralTipo` + `centralReferenciaId`), porque la
// app conoce esos ids y no el del nodo. Mientras el backend no los tenga, los
// responde la API simulada (mock-grafos.ts).

export const RUTA_RED = '/grafos/red';

export const TIPOS_NODO = ['cliente', 'caso', 'documento', 'persona', 'empresa', 'clausula', 'norma', 'riesgo'] as const;
export type TipoNodo = (typeof TIPOS_NODO)[number];

export type RelacionGrafo =
  | 'FIRMA'
  | 'REPRESENTA_A'
  | 'CONTIENE_CLAUSULA'
  | 'CITA_NORMA'
  | 'TIENE_RIESGO'
  | 'VENCE_EN'
  | 'RELACIONADO_CON'
  | 'DEL_CLIENTE'
  | 'PERTENECE_A';

export type NodoGrafo = {
  id: string;
  tipo: TipoNodo;
  etiqueta: string;
  descripcion: string | null;
  metadatos: Record<string, string | number | boolean | null> | null;
  /** Id del cliente, caso o documento en su módulo; null si el nodo solo vive en el grafo. */
  referenciaId: string | null;
  /** Saltos desde el central (0 = el central); null si se pidió sin central. */
  nivel: number | null;
};

export type AristaGrafo = {
  id: string;
  origenId: string;
  destinoId: string;
  relacion: RelacionGrafo;
  peso: number;
};

/** GET /grafos/red */
export type RedGrafo = {
  nodos: NodoGrafo[];
  aristas: AristaGrafo[];
  totalNodos: number;
  totalAristas: number;
  /** Había más nodos que el límite: se quedaron los más cercanos al central. */
  truncado: boolean;
};

/** De quién es el mapa: el cliente o el caso desde el que se abrió. */
export type CentroGrafo = { tipo: 'cliente' | 'caso'; referenciaId: string } | { nodoId: string };
