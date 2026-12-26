import { t } from '@lingui/core/macro';
import { colors, vivo } from '@/theme';

import type { RevisionIa, TipoRevision, VistaRevision } from './contrato';

export const VISTAS: readonly { valor: VistaRevision; titulo: string }[] = [
  { valor: 'pendientes', get titulo() { return t`Pendientes`; } },
  { valor: 'aprobadas', get titulo() { return t`Aprobadas`; } },
  { valor: 'corregidas', get titulo() { return t`Corregidas`; } },
];

/** Colores del diseño (BandejaRevision) para la etiqueta de cada tipo. */
export const TIPOS: Record<TipoRevision, { titulo: string; fondo: string; texto: string }> = vivo({
  escrito: {
    get titulo() { return t`Borrador de escrito`; },
    get fondo() { return colors.tonos.ambar.fondo; },
    get texto() { return colors.tonos.ambar.texto; },
  },
  documento: {
    get titulo() { return t`Extracción de datos`; },
    get fondo() { return colors.tonos.turquesa.fondo; },
    get texto() { return colors.exito; },
  },
});

export const textoPendientesRevision = (n: number) =>
  n === 0 ? t`Nada pendiente de revisión` : n === 1 ? t`1 pendiente de revisión` : t`${n} pendientes de revisión`;

/** El sello de una revisión ya decidida, con quién la decidió. */
export function selloDe(r: RevisionIa) {
  const quien = r.revisadoPor ? t` por ${r.revisadoPor.nombre}` : '';
  if (r.estado === 'aprobada') return { texto: t`Aprobado${quien}`, fondo: colors.tonos.turquesa.fondo, color: colors.exito };
  if (r.estado === 'corregida') return { texto: t`Corregido${quien}`, fondo: colors.tonos.violeta.fondo, color: colors.tonos.violeta.fuerte };
  if (r.estado === 'rechazada') return { texto: t`Rechazado${quien}`, fondo: colors.tonos.rosa.fondo, color: colors.tonos.rosa.fuerte };
  return null;
}

/** "Proceso 0142" o "Sin caso", como en el diseño. */
export const textoCaso = (r: RevisionIa) => (r.caso ? t`Proceso ${r.caso.numero}` : t`Sin caso`);

/** Debajo del texto: el archivo del que salió, o lo que la IA pidió completar. */
export function textoFuente(r: RevisionIa) {
  if (r.tipo === 'documento') return r.titulo;
  const n = r.notas.length;
  return n === 0 ? r.titulo : n === 1 ? t`${r.titulo} · 1 dato por completar` : t`${r.titulo} · ${n} datos por completar`;
}
