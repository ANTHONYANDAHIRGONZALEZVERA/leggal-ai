import type { CasoRef, DocumentoResumen } from '@/features/documentos/contrato';

// Asistente jurídico (diseños Chat y HistorialIA). Propuesta:
// docs/api/docs-agenda-asistente-borrador-frontend.md. Permiso "asistente_ia":
// ver para leer el historial, editar para preguntar.

export const RUTAS_ASISTENTE = {
  conversaciones: '/assistant/conversations',
  una: (id: string) => `/assistant/conversations/${encodeURIComponent(id)}`,
  mensajes: (id: string) => `/assistant/conversations/${encodeURIComponent(id)}/messages`,
} as const;

export type TipoConversacion = 'texto' | 'documento' | 'voz' | 'redaccion';

export type ConversacionResumen = {
  id: string;
  titulo: string;
  /** Inicio de la última respuesta, para la lista. */
  ultimo: string;
  tipo: TipoConversacion;
  caso: CasoRef | null;
  actualizadaEn: string;
};

/** Lo que respondió la IA, ordenado para dibujarlo (no solo texto). */
export type RespuestaIa = {
  titulo: string | null;
  texto: string;
  datos: { titulo: string; valor: string }[];
  /** De dónde sale (cláusula y página), para revisarlo. */
  citas: string[];
  /** Siguientes pasos que la app ofrece como botones. */
  acciones: AccionSugerida[];
};

export type AccionSugerida = 'crear_actividad' | 'ver_riesgos' | 'redactar_notificacion' | 'comparar';

export type Mensaje = {
  id: string;
  rol: 'persona' | 'asistente';
  texto: string;
  creadoEn: string;
  /** Solo en las del asistente. */
  respuesta: RespuestaIa | null;
};

export type Conversacion = Omit<ConversacionResumen, 'ultimo'> & {
  documento: DocumentoResumen | null;
  mensajes: Mensaje[];
};

/** POST /assistant/conversations. */
export type NuevaConversacion = { casoId: string | null; documentoId: string | null };

/** POST /assistant/conversations/:id/messages → la pregunta y la respuesta. */
export type RespuestaMensajes = { mensajes: [Mensaje, Mensaje]; conversacion: ConversacionResumen };
