import { z } from 'zod';

import {
  RECORDATORIOS,
  TIPOS_ACTIVIDAD,
  type ActividadResumen,
  type CambioActividad,
  type Recordatorio,
  type TipoActividad,
} from './contrato';

const tipos = TIPOS_ACTIVIDAD.map((t) => t.valor) as [TipoActividad, ...TipoActividad[]];
const recordatorios = RECORDATORIOS.map((r) => r.valor) as [Recordatorio, ...Recordatorio[]];

// "Nueva actividad" / "Editar actividad" (diseño ActividadForm).
export const esquemaActividad = z
  .object({
    tipo: z.enum(tipos),
    titulo: z.string().trim().min(3, 'Ingresa el título').max(120, 'Máximo 120 caracteres'),
    fecha: z.date({ error: 'Elige la fecha y la hora' }),
    lugar: z.string().trim().max(120, 'Máximo 120 caracteres'),
    casoId: z.string().nullable(),
    responsableId: z.string({ error: 'Elige quién la lleva' }).min(1, 'Elige quién la lleva'),
    recordatorios: z.array(z.enum(recordatorios)),
    notas: z.string().trim().max(1000, 'Máximo 1000 caracteres'),
  })
  .transform((d): CambioActividad => ({
    tipo: d.tipo,
    titulo: d.titulo,
    fecha: d.fecha.toISOString(),
    lugar: d.lugar || null,
    casoId: d.casoId,
    responsableId: d.responsableId,
    recordatorios: RECORDATORIOS.map((r) => r.valor).filter((r) => d.recordatorios.includes(r)),
    notas: d.notas || null,
  }));

export type DatosActividad = z.input<typeof esquemaActividad>;

/** Colores de cada tipo, como en el diseño. */
export const TONOS_ACTIVIDAD: Record<TipoActividad, { color: string; fondo: string }> = {
  audiencia: { color: '#2B55C9', fondo: '#E4ECFF' },
  plazo: { color: '#A15C00', fondo: '#FFF1DC' },
  tarea: { color: '#4B2FE0', fondo: '#ECE7FF' },
  reunion: { color: '#0B7A8B', fondo: '#DDF4F6' },
};

export const tituloTipo = (tipo: TipoActividad) => TIPOS_ACTIVIDAD.find((t) => t.valor === tipo)?.titulo ?? tipo;

const DIA = 24 * 60 * 60 * 1000;
export const DIAS_SEMANA = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Medianoche (hora local) del día de esa fecha. */
export function inicioDelDia(fecha: Date) {
  const d = new Date(fecha);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** El lunes de la semana de esa fecha. */
export function lunesDe(fecha: Date) {
  const d = inicioDelDia(fecha);
  const desdeLunes = (d.getDay() + 6) % 7;
  return new Date(d.getTime() - desdeLunes * DIA);
}

/** Los 7 días (lunes a domingo) de la semana que empieza en `lunes`. */
export function diasDeLaSemana(lunes: Date) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(lunes);
    d.setDate(lunes.getDate() + i);
    return d;
  });
}

export const mismoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** "diciembre 2026" para el encabezado (el mes del jueves, como en los calendarios). */
export function mesDeLaSemana(lunes: Date) {
  const jueves = new Date(lunes);
  jueves.setDate(lunes.getDate() + 3);
  return `${MESES[jueves.getMonth()]} ${jueves.getFullYear()}`;
}

/** "09:30". */
export const hora = (fecha: string | Date) => {
  const d = new Date(fecha);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** "martes 3 de diciembre". */
export function fechaLarga(fecha: string | Date) {
  const d = new Date(fecha);
  return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
}

/** Actividades de ese día, por hora. */
export const delDia = (actividades: ActividadResumen[], dia: Date) =>
  actividades.filter((a) => mismoDia(new Date(a.fecha), dia)).sort((a, b) => a.fecha.localeCompare(b.fecha));

/** "2026-11-3": el día (hora local) como clave, para agrupar. */
export const claveDia = (fecha: string | Date) => {
  const d = new Date(fecha);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/**
 * Agrupa por día en una sola pasada (y cada día por hora). Con años de
 * actividades, tocar un día o pintar los puntos de la semana es una búsqueda
 * en el mapa, no recorrer toda la lista otra vez.
 */
export function porDia(actividades: ActividadResumen[]) {
  const mapa = new Map<string, ActividadResumen[]>();
  for (const a of actividades) {
    const clave = claveDia(a.fecha);
    const dia = mapa.get(clave);
    if (dia) dia.push(a);
    else mapa.set(clave, [a]);
  }
  for (const dia of mapa.values()) dia.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return mapa;
}

/** Plazos y audiencias que ya pasaron sin marcarse como completados. */
export const vencidas = (actividades: ActividadResumen[], ahora = new Date()) =>
  actividades.filter((a) => !a.completada && (a.tipo === 'plazo' || a.tipo === 'audiencia') && new Date(a.fecha) < ahora);

export const textoRecordatorios = (r: Recordatorio[]) =>
  r.length === 0
    ? 'Sin recordatorio'
    : `Recordatorio: ${r.map((x) => RECORDATORIOS.find((y) => y.valor === x)?.titulo).join(', ')} antes`;
