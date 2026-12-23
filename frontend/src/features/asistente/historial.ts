import { t } from '@lingui/core/macro';
import { diaCorto } from '@/utils/calendario';
import { quitarAcentos } from '@/utils/texto';

import type { ConversacionResumen, TipoConversacion } from './contrato';

export const TIPOS_CONVERSACION: Record<TipoConversacion, string> = {
  get texto() { return t`Texto`; },
  get documento() { return t`Con documento`; },
  get voz() { return t`Por voz`; },
  get redaccion() { return t`Redacción`; },
};

export const FILTROS_HISTORIAL: { titulo: string; tipo: TipoConversacion | null }[] = [
  { get titulo() { return t`Todos`; }, tipo: null },
  { get titulo() { return t`Con documentos`; }, tipo: 'documento' },
  { get titulo() { return t`Redacciones`; }, tipo: 'redaccion' },
];

const DIA = 24 * 60 * 60 * 1000;
const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Hoy", "Esta semana" (últimos 7 días) o "Antes". */
export function grupoDe(fecha: string, ahora = new Date()) {
  const dias = (inicioDelDia(ahora) - inicioDelDia(new Date(fecha))) / DIA;
  if (dias <= 0) return t`Hoy`;
  return dias < 7 ? t`Esta semana` : t`Antes`;
}

/** "10:24" hoy, "Lun" esta semana, "3/11" antes. */
export function cuando(fecha: string, ahora = new Date()) {
  const d = new Date(fecha);
  // Se decide por los días, no por el texto del grupo (que cambia con el idioma).
  const dias = (inicioDelDia(ahora) - inicioDelDia(d)) / DIA;
  if (dias <= 0) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (dias < 7) return diaCorto(d.getDay());
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

/** Filtra por tipo y texto (título o respuesta) y agrupa por cuándo, lo más nuevo primero. */
export function agruparHistorial(
  lista: ConversacionResumen[],
  busqueda: string,
  tipo: TipoConversacion | null,
  ahora = new Date(),
) {
  const buscado = quitarAcentos(busqueda).toLowerCase().trim();
  const filtrada = lista
    .filter(
      (c) => (!tipo || c.tipo === tipo) && (!buscado || quitarAcentos(`${c.titulo} ${c.ultimo}`).toLowerCase().includes(buscado)),
    )
    .sort((a, b) => b.actualizadaEn.localeCompare(a.actualizadaEn));
  return [t`Hoy`, t`Esta semana`, t`Antes`]
    .map((title) => ({ title, data: filtrada.filter((c) => grupoDe(c.actualizadaEn, ahora) === title) }))
    .filter((g) => g.data.length > 0);
}
