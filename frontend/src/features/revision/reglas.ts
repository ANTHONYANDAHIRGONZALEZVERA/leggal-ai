import type { RevisionIa, TipoRevision, VistaRevision } from './contrato';

export const VISTAS: readonly { valor: VistaRevision; titulo: string }[] = [
  { valor: 'pendientes', titulo: 'Pendientes' },
  { valor: 'aprobadas', titulo: 'Aprobadas' },
  { valor: 'corregidas', titulo: 'Corregidas' },
];

/** Colores del diseño (BandejaRevision) para la etiqueta de cada tipo. */
export const TIPOS: Record<TipoRevision, { titulo: string; fondo: string; texto: string }> = {
  escrito: { titulo: 'Borrador de escrito', fondo: '#FFF1DC', texto: '#7A4300' },
  documento: { titulo: 'Extracción de datos', fondo: '#DDF4F6', texto: '#0B6F7E' },
};

export const textoPendientesRevision = (n: number) =>
  n === 0 ? 'Nada pendiente de revisión' : `${n} ${n === 1 ? 'pendiente' : 'pendientes'} de revisión`;

/** El sello de una revisión ya decidida, con quién la decidió. */
export function selloDe(r: RevisionIa) {
  const quien = r.revisadoPor ? ` por ${r.revisadoPor.nombre}` : '';
  if (r.estado === 'aprobada') return { texto: `Aprobado${quien}`, fondo: '#EAF8F9', color: '#0B6F7E' };
  if (r.estado === 'corregida') return { texto: `Corregido${quien}`, fondo: '#F3F0FF', color: '#3B23C4' };
  if (r.estado === 'rechazada') return { texto: `Rechazado${quien}`, fondo: '#FDF0F7', color: '#9A1F69' };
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
