import {
  type ContextoPeticion,
  detalleConDispositivo,
} from '../comun/peticion/contexto-peticion';
import type { Prisma } from '../generated/prisma/client';

/** A qué se refiere el evento. Lista cerrada: GET /audit filtra por ella. */
export type EntidadAuditada =
  | 'usuario'
  | 'empresa'
  | 'invitacion'
  | 'membresia'
  | 'rol'
  | 'consumo_ia'
  | 'nodo_grafo'
  | 'arista_grafo'
  | 'cliente';

export interface EventoAuditoria {
  /** null en lo que pasa antes de elegir empresa (registro, login). */
  tenantId: string | null;
  /** null en un intento fallido sin cuenta conocida. */
  actorId: string | null;
  /** Verbo con prefijo de la entidad: auth.login, membresia.suspender... */
  accion: string;
  entidad?: { tipo: EntidadAuditada; id: string };
  contexto: ContextoPeticion;
  /** Datos de la acción. Nunca contraseñas, tokens, códigos ni su huella. */
  detalle?: Prisma.InputJsonObject;
}

/**
 * Una fila de `auditoria` (B46). Todas las acciones la arman igual: con la
 * IP y el dispositivo en `detalle.dispositivo` (jsonb), que es lo que GET
 * /audit filtra y muestra.
 */
export function filaAuditoria(
  evento: EventoAuditoria,
): Prisma.AuditoriaCreateManyInput {
  return {
    tenantId: evento.tenantId,
    actorId: evento.actorId,
    accion: evento.accion,
    entidad: evento.entidad?.tipo ?? null,
    entidadId: evento.entidad?.id ?? null,
    detalle: detalleConDispositivo(evento.contexto, evento.detalle),
    ip: evento.contexto.ip,
  };
}
