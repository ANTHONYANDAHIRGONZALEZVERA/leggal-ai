import { t } from '@lingui/core/macro';
import { colors, vivo } from '@/theme';
import { mesCorto, nombreDia, nombreMes } from '@/utils/calendario';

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
    titulo: z.string().trim().min(3, { error: () => t`Ingresa el título` }).max(120, { error: () => t`Máximo 120 caracteres` }),
    fecha: z.date({ error: () => t`Elige la fecha y la hora` }),
    lugar: z.string().trim().max(120, { error: () => t`Máximo 120 caracteres` }),
    casoId: z.string().nullable(),
    responsableId: z.string({ error: () => t`Elige quién la lleva` }).min(1, { error: () => t`Elige quién la lleva` }),
    recordatorios: z.array(z.enum(recordatorios)),
    notas: z.string().trim().max(1000, { error: () => t`Máximo 1000 caracteres` }),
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
export const TONOS_ACTIVIDAD: Record<TipoActividad, { color: string; fondo: string }> = vivo({
  audiencia: { get color() { return colors.tonos.azul.color; }, get fondo() { return colors.tonos.azul.fondo; } },
  plazo: { get color() { return colors.tonos.ambar.color; }, get fondo() { return colors.tonos.ambar.fondo; } },
  tarea: { get color() { return colors.acento; }, get fondo() { return colors.tonos.violeta.fondo; } },
  reunion: { get color() { return colors.tonos.turquesa.color; }, get fondo() { return colors.tonos.turquesa.fondo; } },
});

export const tituloTipo = (tipo: TipoActividad) => TIPOS_ACTIVIDAD.find((t) => t.valor === tipo)?.titulo ?? tipo;

const DIA = 24 * 60 * 60 * 1000;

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

const mesDe = (d: Date) => mesCorto(d.getMonth());

/**
 * "21 – 27 dic" o, si la semana cruza de mes, "28 dic – 3 ene". El año solo
 * aparece si no es el de `hoy`: así una semana entre diciembre y enero no se
 * lee como "diciembre" a secas.
 */
export function rangoDeLaSemana(lunes: Date, hoy = new Date()) {
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);
  const inicio = lunes.getMonth() === domingo.getMonth() ? `${lunes.getDate()}` : `${lunes.getDate()} ${mesDe(lunes)}`;
  const anio = domingo.getFullYear() === hoy.getFullYear() ? '' : ` ${domingo.getFullYear()}`;
  return `${inicio} – ${domingo.getDate()} ${mesDe(domingo)}${anio}`;
}

/** "Esta semana", "Próxima semana", "Semana pasada", "En 3 semanas" o "Hace 3 semanas". */
export function semanaRelativa(lunes: Date, hoy = new Date()) {
  // Redondeado: un cambio de horario deja la diferencia en 6,96 o 7,04 días.
  const n = Math.round((lunes.getTime() - lunesDe(hoy).getTime()) / (7 * DIA));
  if (n === 0) return t`Esta semana`;
  if (n === 1) return t`Próxima semana`;
  if (n === -1) return t`Semana pasada`;
  return n > 1 ? t`En ${n} semanas` : t`Hace ${-n} semanas`;
}

/** El mismo día de la semana, `semanas` más adelante (o atrás si es negativo). */
export function moverSemanas(dia: Date, semanas: number) {
  const d = new Date(dia);
  d.setDate(dia.getDate() + semanas * 7);
  return d;
}

/** "09:30". */
export const hora = (fecha: string | Date) => {
  const d = new Date(fecha);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** "martes 3 de diciembre". */
export function fechaLarga(fecha: string | Date) {
  const d = new Date(fecha);
  const dia = nombreDia(d.getDay());
  const mes = nombreMes(d.getMonth());
  const numero = d.getDate();
  return t`${dia} ${numero} de ${mes}`;
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Hoy", "Ayer", "Lunes 14 de diciembre"; de otro año, también el año. */
export function tituloDia(fecha: string, ahora = new Date()) {
  const ayer = new Date(ahora);
  ayer.setDate(ahora.getDate() - 1);
  if (claveDia(fecha) === claveDia(ahora)) return t`Hoy`;
  if (claveDia(fecha) === claveDia(ayer)) return t`Ayer`;
  const anio = new Date(fecha).getFullYear();
  return mayuscula(fechaLarga(fecha)) + (anio === ahora.getFullYear() ? '' : t` de ${anio}`);
}

/** Por día, en el orden en que llegan del servidor (lo más nuevo primero). Bitácora y notificaciones. */
export function agruparPorDia<T extends { creadoEn: string }>(eventos: T[], ahora = new Date()) {
  const dias: { clave: string; title: string; data: T[] }[] = [];
  for (const e of eventos) {
    const clave = claveDia(e.creadoEn);
    const ultimo = dias.at(-1);
    if (ultimo?.clave === clave) ultimo.data.push(e);
    else dias.push({ clave, title: tituloDia(e.creadoEn, ahora), data: [e] });
  }
  return dias;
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
    ? t`Sin recordatorio`
    : t`Recordatorio: ${r.map((x) => RECORDATORIOS.find((y) => y.valor === x)?.titulo).join(', ')} antes`;
