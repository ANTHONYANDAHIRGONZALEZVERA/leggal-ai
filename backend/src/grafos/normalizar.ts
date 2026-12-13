import type { TipoNodoGrafo } from '../generated/prisma/enums';

// Reglas puras del grafo: cómo se compara una etiqueta, cómo se recorta y
// qué tipo de nodo es una parte del análisis de IA.

export const LARGO_ETIQUETA = 200;

/** Espacios repetidos (incluidos saltos de línea) a uno solo, sin bordes. */
export const limpiarEtiqueta = (texto: string) =>
  texto.replace(/\s+/g, ' ').trim();

/**
 * Clave para no duplicar nodos: sin tildes, en minúsculas y con un solo
 * espacio. "María  Pérez" y "maria perez" son el mismo nodo; la etiqueta que
 * se muestra es la primera que se guardó.
 */
export const normalizarEtiqueta = (texto: string) =>
  limpiarEtiqueta(texto)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .slice(0, LARGO_ETIQUETA);

/**
 * Corta un texto largo (un riesgo, una fecha con su evento) para usarlo de
 * etiqueta. Corta en un espacio si puede, para no partir palabras; el texto
 * completo queda en la descripción del nodo.
 */
export function recortar(texto: string, maximo = LARGO_ETIQUETA): string {
  const limpio = limpiarEtiqueta(texto);
  if (limpio.length <= maximo) return limpio;
  const corte = limpio.slice(0, maximo - 1);
  const espacio = corte.lastIndexOf(' ');
  return `${(espacio > maximo / 2 ? corte.slice(0, espacio) : corte).trimEnd()}…`;
}

/**
 * Palabras que delatan una persona jurídica en Ecuador (sociedades,
 * instituciones públicas). Una parte sin ninguna de ellas se toma como
 * persona natural: es lo más común en los contratos de un estudio jurídico.
 */
const PERSONA_JURIDICA =
  /(^|[\s,.(])(s\.?\s?a\.?(\s?s\.?)?|c[ií]a\.?|ltda\.?|corp\.?|inc\.?|banco|cooperativa|compa[ñn][ií]a|sociedad|fundaci[oó]n|asociaci[oó]n|corporaci[oó]n|empresa|municipio|ministerio|gad|consorcio|universidad|instituto|superintendencia)($|[\s,.)])/i;

export const tipoDeParte = (
  nombre: string,
): Extract<TipoNodoGrafo, 'persona' | 'empresa'> =>
  PERSONA_JURIDICA.test(limpiarEtiqueta(nombre)) ? 'empresa' : 'persona';

export type NivelRiesgo = 'bajo' | 'medio' | 'alto';

/** El nivel que mande el análisis; cualquier otro valor cuenta como medio. */
export function nivelDeRiesgo(nivel: string | undefined): NivelRiesgo {
  const limpio = normalizarEtiqueta(nivel ?? '');
  return limpio === 'bajo' || limpio === 'alto' ? limpio : 'medio';
}

/** Peso de la arista TIENE_RIESGO: la app la dibuja más gruesa si es más grave. */
export const PESO_RIESGO: Record<NivelRiesgo, number> = {
  bajo: 1,
  medio: 2,
  alto: 3,
};
