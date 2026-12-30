import { t } from '@lingui/core/macro';
import type { Materia } from '@/features/onboarding/esquemas';

// Casos (diseños CasosLista, Caso y CasoForm). Propuesta del frontend hasta el
// contrato del backend: docs/api/casos-clientes-borrador-frontend.md. Son datos
// de la empresa: el token debe traer empresa y el rol, permiso en "casos".

export const RUTAS_CASOS = {
  lista: '/cases',
  uno: (id: string) => `/cases/${encodeURIComponent(id)}`,
  responsables: '/cases/responsables',
} as const;

export const ESTADOS_CASO = [
  { valor: 'en_tramite', get titulo() { return t`En trámite`; } },
  { valor: 'pendiente', get titulo() { return t`Pendiente`; } },
  { valor: 'cerrado', get titulo() { return t`Cerrado`; } },
] as const;
export type EstadoCaso = (typeof ESTADOS_CASO)[number]['valor'];

/** Alguien del equipo o un cliente, con lo justo para mostrarlo. */
export type PersonaRef = { id: string; nombre: string };

/** Fila de la lista. `numero` es el interno de la empresa ("0142"). */
export type CasoResumen = {
  id: string;
  numero: string;
  titulo: string;
  materia: Materia;
  estado: EstadoCaso;
  cliente: PersonaRef | null;
  responsable: PersonaRef;
  /** El próximo plazo o audiencia sin cumplir; null si no hay. */
  proximoPlazo: { titulo: string; fecha: string } | null;
  actualizadoEn: string;
};

export const TIPOS_EVENTO = ['creado', 'estado', 'plazo', 'audiencia', 'documento', 'nota'] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

/** Un paso de la trazabilidad del caso (más reciente primero). */
export type EventoCaso = {
  id: string;
  tipo: TipoEvento;
  titulo: string;
  detalle: string | null;
  fecha: string;
  autor: string | null;
};

/** GET /cases/:id. */
export type Caso = CasoResumen & {
  numeroJudicial: string | null;
  descripcion: string | null;
  creadoEn: string;
  eventos: EventoCaso[];
};

/** Cuerpo de POST /cases y PATCH /cases/:id: todo junto, como lo deja el formulario. */
export type CambioCaso = {
  titulo: string;
  materia: Materia;
  estado: EstadoCaso;
  clienteId: string | null;
  responsableId: string;
  numeroJudicial: string | null;
  descripcion: string | null;
};
