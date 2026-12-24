import type { CasoRef, DocumentoResumen } from '@/features/documentos/contrato';

// Asistente de IA (contrato de Joel: docs/api/ia.md, PR #67). El servidor no
// guarda las conversaciones: la app las conserva en el teléfono
// (historial-local.ts) y manda los últimos mensajes en `historial`.
// Permiso "asistente_ia" en editar para las tres operaciones.

export const RUTAS_IA = {
  consultar: '/ia/consultar',
  analizar: '/ia/analizar-documento',
  redactar: '/ia/redactar',
  // Propuesta del frontend, todavía no está en docs/api/ia.md (ver el borrador).
  transcribir: '/ia/transcribir',
  consumo: '/ia/consumo',
} as const;

/** Topes del servidor en caracteres (esquemas.ts del backend). */
export const MAXIMOS_IA = {
  consulta: 4_000,
  contexto: 20_000,
  mensajesHistorial: 20,
  mensajeHistorial: 4_000,
  documento: 50_000,
  instrucciones: 4_000,
  datosPartes: 20,
  claveParte: 60,
  valorParte: 500,
  tipo: 100,
  titulo: 200,
  /** Voz: una pregunta dura como mucho un minuto. */
  audioMs: 60_000,
} as const;

/** El modelo puede tardar: el servidor corta a los 60 s; la app espera un poco más. */
export const LIMITE_IA_MS = 75_000;

/** POST /ia/transcribir (propuesto): el audio grabado, en base64. */
export type PedidoTranscripcion = { audio: string; formato: 'm4a'; duracionMs: number };
export type RespuestaTranscripcion = { texto: string };

export type MensajeHistorial = { rol: 'usuario' | 'asistente'; contenido: string };

/** POST /ia/consultar. */
export type PedidoConsulta = { consulta: string; contexto?: string; historial?: MensajeHistorial[] };
export type RespuestaConsulta = { respuesta: string; advertenciaLegal: string; tokensUsados: number };

/** POST /ia/analizar-documento. */
export type PedidoAnalisis = { titulo?: string; tipoDocumento?: string; contenido: string };
export type NivelRiesgo = 'bajo' | 'medio' | 'alto';
export type RespuestaAnalisis = {
  resumen: string;
  partes: { nombre: string; rol: string }[];
  fechasClave: { fecha: string; descripcion: string }[];
  riesgos: { descripcion: string; nivel: NivelRiesgo }[];
  recomendaciones: string[];
  advertenciaLegal: string;
  tokensUsados: number;
};

/** POST /ia/redactar. */
export type PedidoRedaccion = {
  tipoEscrito: string;
  jurisdiccion?: string;
  instrucciones: string;
  datosPartes?: Record<string, string>;
};
export type RespuestaRedaccion = { borrador: string; notasRevision: string[]; advertenciaLegal: string; tokensUsados: number };

/** GET /ia/consumo: el mes en curso de la empresa (hora de Ecuador). Administración en ver. */
export type OperacionIa = 'consultar' | 'analizar_documento' | 'redactar';
export type TotalesConsumo = { peticiones: number; tokensEntrada: number; tokensSalida: number; tokensTotales: number };
export type RespuestaConsumo = TotalesConsumo & {
  /** `hasta` no se incluye (es el primer día del mes siguiente). */
  periodo: { desde: string; hasta: string; zonaHoraria: string };
  /** Siempre las tres, aunque estén en 0. */
  porOperacion: (TotalesConsumo & { operacion: OperacionIa })[];
};

// --- Lo que guarda el teléfono.

export type TipoConversacion = 'texto' | 'documento' | 'voz' | 'redaccion';

export type Mensaje = {
  id: string;
  rol: 'persona' | 'asistente';
  texto: string;
  creadoEn: string;
  /** Solo en las del asistente: la pone el servidor y siempre se muestra. */
  advertencia: string | null;
};

/** Un borrador de "Redactar escrito", para retomarlo desde el historial. */
export type Redaccion = { pedido: PedidoRedaccion; borrador: string; notasRevision: string[]; advertencia: string };

export type Conversacion = {
  id: string;
  titulo: string;
  tipo: TipoConversacion;
  caso: CasoRef | null;
  documento: Pick<DocumentoResumen, 'id' | 'nombre' | 'tipo' | 'paginas'> | null;
  actualizadaEn: string;
  mensajes: Mensaje[];
  /** Solo en las de tipo "redaccion". */
  redaccion: Redaccion | null;
};

export type ConversacionResumen = Omit<Conversacion, 'mensajes' | 'redaccion'> & { ultimo: string };
