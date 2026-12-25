import { t } from '@lingui/core/macro';
import { mesCorto } from '@/utils/calendario';
import { colors, vivo } from '@/theme';

import { z } from 'zod';

import { MATERIAS } from '@/features/onboarding/esquemas';
import { quitarAcentos } from '@/utils/texto';

import { ESTADOS_CASO, type CambioCaso, type CasoResumen, type EstadoCaso } from './contrato';

const materias = MATERIAS.map((m) => m.valor) as [CambioCaso['materia'], ...CambioCaso['materia'][]];
const estados = ESTADOS_CASO.map((e) => e.valor) as [EstadoCaso, ...EstadoCaso[]];

// "Nuevo caso" / "Editar caso" (diseño CasoForm).
export const esquemaCaso = z
  .object({
    titulo: z.string().trim().min(3, { error: () => t`Ingresa el título del caso` }).max(120, { error: () => t`Máximo 120 caracteres` }),
    materia: z.enum(materias, { error: () => t`Elige la materia` }),
    estado: z.enum(estados),
    clienteId: z.string().nullable(),
    responsableId: z.string({ error: () => t`Elige quién lo lleva` }).min(1, { error: () => t`Elige quién lo lleva` }),
    // Número del proceso en la Función Judicial (ej. 17230-2024-01234): números, letras y guiones.
    numeroJudicial: z
      .string()
      .trim()
      .max(40, { error: () => t`Máximo 40 caracteres` })
      .regex(/^[\p{L}\d\- ]*$/u, { error: () => t`Usa solo números, letras y guiones` }),
    descripcion: z.string().trim().max(2000, { error: () => t`Máximo 2000 caracteres` }),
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
export const TONOS_ESTADO: Record<EstadoCaso, { fondo: string; texto: string }> = vivo({
  en_tramite: { get fondo() { return colors.tonos.turquesa.fondo; }, get texto() { return colors.exito; } },
  pendiente: { get fondo() { return colors.tonos.ambar.fondo; }, get texto() { return colors.tonos.ambar.texto; } },
  cerrado: { get fondo() { return colors.superficieSuave; }, get texto() { return colors.textoSecundario; } },
});

const DIA = 24 * 60 * 60 * 1000;
const soloFecha = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());

/** "Hoy", "Mañana", "En 3 días", "Venció ayer", "Venció hace 4 días" (por días de calendario). */
export function textoPlazo(fecha: string, ahora = new Date()) {
  const dias = Math.round((soloFecha(new Date(fecha)) - soloFecha(ahora)) / DIA);
  if (dias === 0) return t`Hoy`;
  if (dias === 1) return t`Mañana`;
  if (dias > 1) return t`En ${dias} días`;
  return dias === -1 ? t`Venció ayer` : t`Venció hace ${-dias} días`;
}

/** Fecha corta para la trazabilidad: "3 dic 2026". */
export function fechaCorta(fecha: string) {
  const d = new Date(fecha);
  return `${d.getDate()} ${mesCorto(d.getMonth())} ${d.getFullYear()}`;
}

export const FILTROS_ESTADO: { titulo: string; estado: EstadoCaso | null }[] = [
  { get titulo() { return t`Todos`; }, estado: null },
  { get titulo() { return t`En trámite`; }, estado: 'en_tramite' },
  { get titulo() { return t`Pendientes`; }, estado: 'pendiente' },
  { get titulo() { return t`Cerrados`; }, estado: 'cerrado' },
];

export const ORDENES = [
  { valor: 'recientes', get titulo() { return t`Más recientes`; } },
  { valor: 'plazo', get titulo() { return t`Plazo más cercano`; } },
  { valor: 'numero', get titulo() { return t`Número de caso`; } },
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
