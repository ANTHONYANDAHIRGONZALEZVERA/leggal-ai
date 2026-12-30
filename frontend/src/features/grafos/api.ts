import { api } from '@/services/api';

import { RUTA_RED, type CentroGrafo, type RedGrafo } from './contrato';

/** Dos saltos: el cliente, sus casos y lo que cuelga de cada caso (documentos, partes). */
export const PROFUNDIDAD = 2;
/** Más nodos no se leen en la pantalla de un celular; el servidor avisa con `truncado`. */
export const LIMITE_NODOS = 60;

export const claveRed = (centro: CentroGrafo) => ['grafo', centro] as const;

export function consultarRed(centro: CentroGrafo) {
  const central =
    'nodoId' in centro
      ? `nodoCentralId=${encodeURIComponent(centro.nodoId)}`
      : `centralTipo=${centro.tipo}&centralReferenciaId=${encodeURIComponent(centro.referenciaId)}`;
  return api.peticion<RedGrafo>(`${RUTA_RED}?${central}&profundidad=${PROFUNDIDAD}&limite=${LIMITE_NODOS}`);
}
