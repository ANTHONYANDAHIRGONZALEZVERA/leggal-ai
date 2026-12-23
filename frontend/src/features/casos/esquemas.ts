import { colors } from '@/theme';

import { z } from 'zod';

import { MATERIAS } from '@/features/onboarding/esquemas';
import { quitarAcentos } from '@/utils/texto';

import { ESTADOS_CASO, type CambioCaso, type CasoResumen, type EstadoCaso } from './contrato';

const materias = MATERIAS.map((m) => m.valor) as [CambioCaso['materia'], ...CambioCaso['materia'][]];
const estados = ESTADOS_CASO.map((e) => e.valor) as [EstadoCaso, ...EstadoCaso[]];

// "Nuevo caso" / "Editar caso" (diseño CasoForm).
export const esquemaCaso = z
  .object({
    titulo: z.string().trim().min(3, 'Ingresa el título del caso').max(120, 'Máximo 120 caracteres'),
    materia: z.enum(materias, { error: 'Elige la materia' }),
    estado: z.enum(estados),
    clienteId: z.string().nullable(),
    responsableId: z.string({ error: 'Elige quién lo lleva' }).min(1, 'Elige quién lo lleva'),
    // Número del proceso en la Función Judicial (ej. 17230-2024-01234): números, letras y guiones.
    numeroJudicial: z
      .string()
      .trim()
      .max(40, 'Máximo 40 caracteres')
      .regex(/^[\p{L}\d\- ]*$/u, 'Usa solo números, letras y guiones'),
    descripcion: z.string().trim().max(2000, 'Máximo 2000 caracteres'),
  })
  .transform((d): CambioCaso => ({
    titulo: d.titulo,
    materia: d.materia,
    estado: d.estado,
    clienteId: d.clienteId,
    responsableId: d.responsableId,
    numeroJudicial: d.numeroJudicial.toUpperCase() || null,
    descripcion: d.descripcion || null,
  }));

export type DatosCaso = z.input<typeof esquemaCaso>;

export const tituloEstado = (estado: EstadoCaso) => ESTADOS_CASO.find((e) => e.valor === estado)?.titulo ?? estado;
export const tituloMateria = (materia: string) => MATERIAS.find((m) => m.valor === materia)?.titulo ?? materia;

/** Colores de la etiqueta de estado, como en el diseño. */
export const TONOS_ESTADO: Record<EstadoCaso, { fondo: string; texto: string }> = {
  en_tramite: { get fondo() { return colors.tonos.turquesa.fondo; }, get texto() { return colors.exito; } },
  pendiente: { get fondo() { return colors.tonos.ambar.fondo; }, get texto() { return colors.tonos.ambar.texto; } },
  cerrado: { get fondo() { return colors.superficieSuave; }, get texto() { return colors.textoSecundario; } },
};

const DIA = 24 * 60 * 60 * 1000;
const soloFecha = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());

/** "Hoy", "Mañana", "En 3 días", "Venció ayer", "Venció hace 4 días" (por días de calendario). */
export function textoPlazo(fecha: string, ahora = new Date()) {
  const dias = Math.round((soloFecha(new Date(fecha)) - soloFecha(ahora)) / DIA);
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  if (dias > 1) return `En ${dias} días`;
  return dias === -1 ? 'Venció ayer' : `Venció hace ${-dias} días`;
}

/** Fecha corta para la trazabilidad: "3 dic 2026". */
export function fechaCorta(fecha: string) {
  const d = new Date(fecha);
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${d.getDate()} ${meses[d.getMonth()]} ${d.getFullYear()}`;
}

export const FILTROS_ESTADO: { titulo: string; estado: EstadoCaso | null }[] = [
  { titulo: 'Todos', estado: null },
  { titulo: 'En trámite', estado: 'en_tramite' },
  { titulo: 'Pendientes', estado: 'pendiente' },
  { titulo: 'Cerrados', estado: 'cerrado' },
];

export const ORDENES = [
  { valor: 'recientes', titulo: 'Más recientes' },
  { valor: 'plazo', titulo: 'Plazo más cercano' },
  { valor: 'numero', titulo: 'Número de caso' },
] as const;
export type Orden = (typeof ORDENES)[number]['valor'];

const normalizar = (texto: string) => quitarAcentos(texto).toLowerCase().trim();

/** Busca por número, título, cliente o materia; filtra por estado y ordena. */
export function filtrarCasos(casos: CasoResumen[], busqueda: string, estado: EstadoCaso | null, orden: Orden = 'recientes') {
  const buscado = normalizar(busqueda).replace(/^n\.?º?\s*/, '');
  const lista = casos.filter((c) => {
    if (estado && c.estado !== estado) return false;
    if (!buscado) return true;
    return normalizar(`${c.numero} ${c.titulo} ${c.cliente?.nombre ?? ''} ${tituloMateria(c.materia)}`).includes(buscado);
  });
  const lejos = Number.MAX_SAFE_INTEGER;
  const comparar: Record<Orden, (a: CasoResumen, b: CasoResumen) => number> = {
    recientes: (a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn),
    plazo: (a, b) =>
      (a.proximoPlazo ? Date.parse(a.proximoPlazo.fecha) : lejos) - (b.proximoPlazo ? Date.parse(b.proximoPlazo.fecha) : lejos),
    numero: (a, b) => b.numero.localeCompare(a.numero),
  };
  return lista.sort(comparar[orden]);
}
