import { t } from '@lingui/core/macro';
import type { PersonaRef } from '@/features/casos/contrato';
import type { CasoRef, DocumentoResumen } from '@/features/documentos/contrato';

// Agenda (diseños Agenda, ActividadDetalle y ActividadForm). Propuesta del
// frontend: docs/api/docs-agenda-asistente-borrador-frontend.md. Permiso "actividades".

export const RUTAS_AGENDA = {
  lista: '/activities',
  una: (id: string) => `/activities/${encodeURIComponent(id)}`,
} as const;

export const TIPOS_ACTIVIDAD = [
  { valor: 'audiencia', get titulo() { return t`Audiencia`; } },
  { valor: 'plazo', get titulo() { return t`Plazo`; } },
  { valor: 'tarea', get titulo() { return t`Tarea`; } },
  { valor: 'reunion', get titulo() { return t`Reunión`; } },
] as const;
export type TipoActividad = (typeof TIPOS_ACTIVIDAD)[number]['valor'];

export const RECORDATORIOS = [
  { valor: '1d', get titulo() { return t`1 día`; } },
  { valor: '3d', get titulo() { return t`3 días`; } },
  { valor: '1s', get titulo() { return t`1 semana`; } },
] as const;
export type Recordatorio = (typeof RECORDATORIOS)[number]['valor'];

export type ActividadResumen = {
  id: string;
  tipo: TipoActividad;
  titulo: string;
  /** Fecha y hora (ISO). */
  fecha: string;
  lugar: string | null;
  caso: CasoRef | null;
  responsable: PersonaRef;
  completada: boolean;
};

export type PasoPreparacion = { id: string; texto: string; hecho: boolean };

export type Actividad = ActividadResumen & {
  notas: string | null;
  recordatorios: Recordatorio[];
  preparacion: PasoPreparacion[];
  documentos: DocumentoResumen[];
  creadoEn: string;
};

/** Cuerpo de POST /activities y del formulario en PATCH /activities/:id. */
export type CambioActividad = {
  tipo: TipoActividad;
  titulo: string;
  fecha: string;
  lugar: string | null;
  casoId: string | null;
  responsableId: string;
  recordatorios: Recordatorio[];
  notas: string | null;
};

/** PATCH /activities/:id también acepta solo esto (marcar completada o un paso). */
export type CambioRapido = { completada?: boolean; preparacion?: PasoPreparacion[] };
