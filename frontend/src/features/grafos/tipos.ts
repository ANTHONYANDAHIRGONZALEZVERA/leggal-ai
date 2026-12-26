import { t } from '@lingui/core/macro';

import type { Href } from 'expo-router';

import type { NombreIcono } from '@/components/icono';
import { colors, vivo } from '@/theme';

import type { NodoGrafo, RelacionGrafo, TipoNodo } from './contrato';

type Tono = (typeof colors.tonos)[keyof typeof colors.tonos];

// Cómo se ve cada tipo de nodo: nombre, color (el punto de la píldora, el
// filtro y la tarjeta) e ícono (solo en la tarjeta: un Icono es un Canvas de
// Skia y sesenta en el mapa pesarían en un celular barato).
export const ESTILO_TIPO: Record<TipoNodo, { readonly nombre: string; tono: Tono; icono: NombreIcono }> = vivo({
  cliente: { get nombre() { return t`Cliente`; }, tono: colors.tonos.turquesa, icono: 'maletin' },
  caso: { get nombre() { return t`Caso`; }, tono: colors.tonos.violeta, icono: 'carpeta' },
  documento: { get nombre() { return t`Documento`; }, tono: colors.tonos.rosa, icono: 'documento' },
  persona: { get nombre() { return t`Persona`; }, tono: colors.tonos.ambar, icono: 'personas' },
  empresa: { get nombre() { return t`Empresa`; }, tono: colors.tonos.azul, icono: 'cuadricula' },
  clausula: { get nombre() { return t`Cláusula`; }, tono: colors.tonos.violeta, icono: 'lista' },
  norma: { get nombre() { return t`Norma`; }, tono: colors.tonos.turquesa, icono: 'balanza' },
  riesgo: { get nombre() { return t`Riesgo`; }, tono: colors.tonos.rojo, icono: 'alerta' },
});

/** La relación leída desde el nodo elegido: "Firma", "Pertenece a"... */
export function nombreRelacion(relacion: RelacionGrafo): string {
  switch (relacion) {
    case 'FIRMA':
      return t`Firma`;
    case 'REPRESENTA_A':
      return t`Representa a`;
    case 'CONTIENE_CLAUSULA':
      return t`Contiene la cláusula`;
    case 'CITA_NORMA':
      return t`Cita la norma`;
    case 'TIENE_RIESGO':
      return t`Tiene el riesgo`;
    case 'VENCE_EN':
      return t`Vence en`;
    case 'DEL_CLIENTE':
      return t`Caso del cliente`;
    case 'PERTENECE_A':
      return t`Pertenece a`;
    default:
      return t`Relacionado con`;
  }
}

/** "1 relación" / "3 relaciones" (sin `plural` de Lingui: Hermes no trae Intl.PluralRules). */
export const textoRelaciones = (n: number) => (n === 1 ? t`1 relación` : t`${n} relaciones`);
export const textoNodos = (n: number) => (n === 1 ? t`1 nodo` : t`${n} nodos`);

/** A dónde lleva "Abrir": la ficha del cliente, el caso o el documento; los demás nodos solo viven en el grafo. */
export function rutaDeNodo(nodo: Pick<NodoGrafo, 'tipo' | 'referenciaId'>): Href | null {
  if (!nodo.referenciaId) return null;
  if (nodo.tipo === 'cliente') return `/cliente/${nodo.referenciaId}`;
  if (nodo.tipo === 'caso') return `/caso/${nodo.referenciaId}`;
  if (nodo.tipo === 'documento') return `/documento/${nodo.referenciaId}`;
  return null;
}
