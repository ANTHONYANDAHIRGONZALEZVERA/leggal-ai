import { quitarAcentos } from '@/utils/texto';

import type { ConversacionResumen, TipoConversacion } from './contrato';

export const TIPOS_CONVERSACION: Record<TipoConversacion, string> = {
  texto: 'Texto',
  documento: 'Con documento',
  voz: 'Por voz',
  redaccion: 'Redacción',
};

export const FILTROS_HISTORIAL: { titulo: string; tipo: TipoConversacion | null }[] = [
  { titulo: 'Todos', tipo: null },
  { titulo: 'Con documentos', tipo: 'documento' },
  { titulo: 'Redacciones', tipo: 'redaccion' },
];

const DIA = 24 * 60 * 60 * 1000;
const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Hoy", "Esta semana" (últimos 7 días) o "Antes". */
export function grupoDe(fecha: string, ahora = new Date()) {
  const dias = (inicioDelDia(ahora) - inicioDelDia(new Date(fecha))) / DIA;
  if (dias <= 0) return 'Hoy';
  return dias < 7 ? 'Esta semana' : 'Antes';
}

/** "10:24" hoy, "Lun" esta semana, "3/11" antes. */
export function cuando(fecha: string, ahora = new Date()) {
  const d = new Date(fecha);
  const grupo = grupoDe(fecha, ahora);
  if (grupo === 'Hoy') return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (grupo === 'Esta semana') return DIAS_CORTOS[d.getDay()];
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
  return ['Hoy', 'Esta semana', 'Antes']
    .map((title) => ({ title, data: filtrada.filter((c) => grupoDe(c.actualizadaEn, ahora) === title) }))
    .filter((g) => g.data.length > 0);
}
