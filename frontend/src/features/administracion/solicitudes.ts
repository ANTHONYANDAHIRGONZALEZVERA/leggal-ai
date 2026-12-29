import type { OrigenSolicitud } from './contrato';

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/** "Hace 5 min", "Hace 1 h", "Ayer", "Hace 3 días", como en el diseño. */
export function haceCuanto(iso: string, ahora = Date.now()) {
  const pasado = Math.max(0, ahora - Date.parse(iso));
  if (pasado < MINUTO) return 'Ahora';
  if (pasado < HORA) return `Hace ${Math.floor(pasado / MINUTO)} min`;
  if (pasado < DIA) return `Hace ${Math.floor(pasado / HORA)} h`;
  const dias = Math.floor(pasado / DIA);
  return dias === 1 ? 'Ayer' : `Hace ${dias} días`;
}

/** De dónde vino: "Código ACC-7K2" o "Dominio @accons.ec". */
export const textoOrigen = (origen: OrigenSolicitud) => (origen.tipo === 'codigo' ? `Código ${origen.codigo}` : `Dominio @${origen.dominio}`);

export const textoPendientes = (n: number) => (n === 0 ? 'Todo al día' : `${n} ${n === 1 ? 'pendiente' : 'pendientes'}`);
