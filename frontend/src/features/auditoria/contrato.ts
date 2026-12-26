// Bitácora de auditoría (B46 y B47). Contrato del backend: docs/api/auditoria.md.

export const RUTA_AUDITORIA = '/audit';

export type EventoAuditoria = {
  id: string;
  /** Verbo con prefijo: "membresia.suspender". El backend puede sumar otros. */
  accion: string;
  entidad: string | null;
  /** En los de `membresia`, el id de la membresía (el mismo de GET /members). */
  entidadId: string | null;
  /** null si esa persona ya no existe. */
  actor: { id: string; nombre: string } | null;
  dispositivo: { plataforma?: string; cliente?: string; navegador?: string | null } | null;
  /** Datos de la acción; cambian según `accion`. Trae ids, no nombres. */
  detalle: Record<string, unknown>;
  ip: string | null;
  creadoEn: string;
};

/** `siguiente` es un cursor opaco; null si no hay más. */
export type PaginaAuditoria = { eventos: EventoAuditoria[]; siguiente: string | null };

/** Se combinan. `accion` puede ser toda una entidad ("membresia"). */
export type FiltroAuditoria = { accion?: string; usuarioId?: string; desde?: string };

/** Páginas cortas: en un celular lento, 50 filas de golpe se sienten. */
export const EVENTOS_POR_PAGINA = 30;
