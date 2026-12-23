import { colors } from '@/theme';

import type { RevisionIa, TipoRevision, VistaRevision } from './contrato';

export const VISTAS: readonly { valor: VistaRevision; titulo: string }[] = [
  { valor: 'pendientes', titulo: 'Pendientes' },
  { valor: 'aprobadas', titulo: 'Aprobadas' },
  { valor: 'corregidas', titulo: 'Corregidas' },
];

/** Colores del diseño (BandejaRevision) para la etiqueta de cada tipo. */
export const TIPOS: Record<TipoRevision, { titulo: string; fondo: string; texto: string }> = {
  escrito: { titulo: 'Borrador de escrito', get fondo() { return colors.tonos.ambar.fondo; }, get texto() { return colors.tonos.ambar.texto; } },
  documento: { titulo: 'Extracción de datos', get fondo() { return colors.tonos.turquesa.fondo; }, get texto() { return colors.exito; } },
};

export const textoPendientesRevision = (n: number) =>
  n === 0 ? 'Nada pendiente de revisión' : `${n} ${n === 1 ? 'pendiente' : 'pendientes'} de revisión`;

/** El sello de una revisión ya decidida, con quién la decidió. */
export function selloDe(r: RevisionIa) {
  const quien = r.revisadoPor ? ` por ${r.revisadoPor.nombre}` : '';
  if (r.estado === 'aprobada') return { texto: `Aprobado${quien}`, fondo: colors.tonos.turquesa.fondo, color: colors.exito };
  if (r.estado === 'corregida') return { texto: `Corregido${quien}`, fondo: colors.tonos.violeta.fondo, color: colors.tonos.violeta.fuerte };
  if (r.estado === 'rechazada') return { texto: `Rechazado${quien}`, fondo: colors.tonos.rosa.fondo, color: colors.tonos.rosa.fuerte };
  return null;
}

/** "Proceso 0142" o "Sin caso", como en el diseño. */
export const textoCaso = (r: RevisionIa) => (r.caso ? `Proceso ${r.caso.numero}` : 'Sin caso');

/** Debajo del texto: el archivo del que salió, o lo que la IA pidió completar. */
export function textoFuente(r: RevisionIa) {
  if (r.tipo === 'documento') return r.titulo;
  const n = r.notas.length;
  return n === 0 ? r.titulo : `${r.titulo} · ${n} ${n === 1 ? 'dato' : 'datos'} por completar`;
}
