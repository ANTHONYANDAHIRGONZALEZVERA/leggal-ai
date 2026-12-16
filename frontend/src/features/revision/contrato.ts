import type { PersonaRef } from '@/features/casos/contrato';
import type { CasoRef } from '@/features/documentos/contrato';

// Bandeja de revisión de la IA ("Validación de la IA"). Propuesta del frontend:
// docs/api/revision-ia-borrador-frontend.md. Joel todavía no tiene estas
// rutas (ia.md la deja en "Pendiente: aprobar_ia"); las usa la API simulada.
// Regla 1 de permisos: lo que produce la IA no se usa sin que un abogado lo
// apruebe. Ver la bandeja pide "aprobar_ia" en ver y decidir, en editar.

export const RUTAS_REVISION = {
  lista: '/ai-reviews',
  una: (id: string) => `/ai-reviews/${encodeURIComponent(id)}`,
} as const;

/** escrito: borrador de "Redactar escrito". documento: datos que la IA sacó de un archivo. */
export type TipoRevision = 'escrito' | 'documento';
export type EstadoRevision = 'pendiente' | 'aprobada' | 'corregida' | 'rechazada';
/** Las pestañas del diseño. "corregidas" también trae las rechazadas. */
export type VistaRevision = 'pendientes' | 'aprobadas' | 'corregidas';

export type RevisionIa = {
  id: string;
  tipo: TipoRevision;
  /** Tipo de escrito ("Demanda de alimentos") o nombre del archivo. */
  titulo: string;
  /** El borrador del escrito, o el resumen del documento. */
  texto: string;
  /** Lo que la IA pidió confirmar (notasRevision del escrito). */
  notas: string[];
  caso: CasoRef | null;
  /** Solo en las de tipo documento: se revisan en su pantalla. */
  documentoId: string | null;
  estado: EstadoRevision;
  enviadoPor: PersonaRef;
  enviadoEn: string;
  revisadoPor: PersonaRef | null;
  revisadoEn: string | null;
  /** Por qué se rechazó. */
  motivo: string | null;
};

export type RespuestaRevisiones = { revisiones: RevisionIa[]; pendientes: number };

/** POST /ai-reviews: enviar un borrador de escrito a revisión. */
export type PedidoEnviarRevision = { tipoEscrito: string; texto: string; notasRevision: string[]; casoId?: string };

/** PATCH /ai-reviews/:id (solo escritos). */
export type DecisionRevision =
  | { decision: 'aprobar' }
  | { decision: 'corregir'; texto: string }
  | { decision: 'rechazar'; motivo: string };

export const MAXIMOS_REVISION = { texto: 50_000, motivo: 500, notas: 20 } as const;
