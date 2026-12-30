import type { OperacionIa } from '../generated/prisma/enums';

// Contrato entre IaService y quien de verdad responde (Gemini, Groq,
// OpenRouter o el simulado de las pruebas). IaService no sabe qué proveedor
// hay detrás: cambiarlo es cambiar IA_BASE_URL e IA_MODELO, no el código.

export interface MensajeIa {
  rol: 'sistema' | 'usuario' | 'asistente';
  contenido: string;
}

export interface PeticionIa {
  /** Para qué es: el simulado arma la respuesta según esto. */
  operacion: Exclude<OperacionIa, 'sintetizar_voz'>;
  mensajes: MensajeIa[];
  /** json: el proveedor tiene que devolver un objeto JSON (y nada más). */
  formato: 'texto' | 'json';
  /** Tope de tokens de la respuesta. */
  maxTokensSalida: number;
  /**
   * Buscar en internet para responder (Google Search en Gemini). Solo lo
   * pide /ia/consultar con buscarActualizado, y solo si el proveedor puede
   * (`buscaEnWeb`).
   */
  buscarEnWeb?: boolean;
}

/** Una página que el proveedor usó al buscar en internet. */
export interface FuenteWeb {
  titulo: string;
  url: string | null;
}

export interface RespuestaIa {
  texto: string;
  tokensEntrada: number;
  tokensSalida: number;
  /** Solo con buscarEnWeb: las páginas que respaldan la respuesta. */
  fuentesWeb?: FuenteWeb[];
}

export interface ProveedorIa {
  /** Se guarda en consumos_ia.proveedor: gemini, groq, simulado... */
  readonly nombre: string;
  readonly modelo: string;
  /** true si atiende `buscarEnWeb` (hoy: Gemini nativo y el simulado). */
  readonly buscaEnWeb: boolean;
  completar(peticion: PeticionIa): Promise<RespuestaIa>;
}

export const PROVEEDOR_IA = Symbol('PROVEEDOR_IA');

/**
 * Por qué falló el proveedor. IaService lo traduce al error de la API:
 * - tiempo:        no respondió dentro de IA_TIEMPO_MAXIMO_MS, o no hubo conexión → 503
 * - saturado:      respondió 503 (el modelo tiene demasiada demanda en ese momento) → 503
 * - cuota:         respondió 429 (se acabó la cuota gratuita o el límite por minuto) → 503
 * - externo:       cualquier otro error suyo (clave inválida, modelo inexistente,
 *                  otros 5xx, respuesta vacía) → 502
 */
export type MotivoFalloIa = 'tiempo' | 'saturado' | 'cuota' | 'externo';

export class FalloProveedorIa extends Error {
  constructor(
    readonly motivo: MotivoFalloIa,
    /** Para el log. Nunca trae la clave ni el texto de la consulta. */
    readonly detalle: string,
    /** Segundos que pidió esperar el proveedor (Retry-After), si los dio. */
    readonly reintentarEnSegundos?: number,
  ) {
    super(`IA: ${motivo} (${detalle})`);
  }
}

/** Estimación cuando el proveedor no informa tokens: ~4 caracteres por token. */
export const estimarTokens = (texto: string): number =>
  Math.ceil(texto.length / 4);
