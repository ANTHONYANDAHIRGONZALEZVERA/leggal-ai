import { createHash } from 'node:crypto';
import OpenAI, {
  APIConnectionError,
  APIError,
  APIUserAbortError,
} from 'openai';
import {
  estimarTokens,
  FalloProveedorIa,
  type PeticionIa,
  type ProveedorIa,
  type RespuestaIa,
} from './proveedor-ia';

/**
 * El host es el dominio o uno de sus subdominios. Comparar con el punto delante
 * evita que un host como `malgroq.com` pase por `groq.com`.
 */
function esDominio(host: string, dominio: string): boolean {
  return host === dominio || host.endsWith(`.${dominio}`);
}

/** Nombre corto del proveedor según la URL, para consumos_ia.proveedor. */
export function nombreProveedor(baseUrl: string): string {
  const host = new URL(baseUrl).hostname;
  if (esDominio(host, 'generativelanguage.googleapis.com')) return 'gemini';
  if (esDominio(host, 'groq.com')) return 'groq';
  if (esDominio(host, 'openrouter.ai')) return 'openrouter';
  if (esDominio(host, 'openai.com')) return 'openai';
  return host.slice(0, 40);
}

export interface OpcionesOpenAiCompatible {
  apiKey: string;
  baseUrl: string;
  modelo: string;
  tiempoMaximoMs: number;
}

/**
 * Cualquier proveedor con la API de chat de OpenAI. Google Gemini, Groq y
 * OpenRouter la ofrecen, así que basta cambiar IA_BASE_URL e IA_MODELO.
 */
export class ProveedorOpenAiCompatible implements ProveedorIa {
  readonly nombre: string;
  readonly modelo: string;
  private readonly cliente: OpenAI;

  constructor(opciones: OpcionesOpenAiCompatible) {
    this.nombre = nombreProveedor(opciones.baseUrl);
    this.modelo = opciones.modelo;
    this.cliente = new OpenAI({
      apiKey: opciones.apiKey,
      baseURL: opciones.baseUrl,
      timeout: opciones.tiempoMaximoMs,
      // Sin reintentos: un 429 reintentado gasta más cuota, y la persona
      // espera el doble. La app decide si vuelve a intentar.
      maxRetries: 0,
    });
  }

  async completar(peticion: PeticionIa): Promise<RespuestaIa> {
    let respuesta: OpenAI.Chat.Completions.ChatCompletion;
    try {
      respuesta = await this.cliente.chat.completions.create({
        model: this.modelo,
        messages: peticion.mensajes.map(({ rol, contenido }) => ({
          role:
            rol === 'sistema'
              ? 'system'
              : rol === 'asistente'
                ? 'assistant'
                : 'user',
          content: contenido,
        })),
        max_tokens: peticion.maxTokensSalida,
        temperature: 0.2,
        ...(peticion.formato === 'json' && {
          response_format: { type: 'json_object' as const },
        }),
      });
    } catch (error) {
      throw traducirError(error);
    }

    const texto = respuesta.choices[0]?.message?.content?.trim() ?? '';
    if (!texto) {
      // Pasa si el modelo gastó todos los tokens "pensando" o si lo cortó
      // un filtro de contenido.
      throw new FalloProveedorIa(
        'externo',
        `respuesta vacía (finish_reason=${respuesta.choices[0]?.finish_reason ?? 'ninguno'})`,
      );
    }
    const entrada = peticion.mensajes.map((m) => m.contenido).join('\n');
    return {
      texto,
      tokensEntrada:
        respuesta.usage?.prompt_tokens ?? estimarTokens(entrada),
      tokensSalida:
        respuesta.usage?.completion_tokens ?? estimarTokens(texto),
    };
  }
}

/** Error del SDK → motivo. El mensaje del proveedor solo va al log. */
export function traducirError(error: unknown): FalloProveedorIa {
  if (error instanceof FalloProveedorIa) return error;
  // El tiempo agotado llega como error de conexión (APIConnectionTimeoutError).
  if (error instanceof APIConnectionError || error instanceof APIUserAbortError) {
    return new FalloProveedorIa('tiempo', error.constructor.name);
  }
  if (error instanceof APIError) {
    if (error.status === 429) {
      const segundos = Number(error.headers?.get('retry-after'));
      return new FalloProveedorIa(
        'cuota',
        'HTTP 429',
        Number.isFinite(segundos) && segundos > 0 ? segundos : undefined,
      );
    }
    return new FalloProveedorIa('externo', `HTTP ${error.status ?? '?'}`);
  }
  return new FalloProveedorIa(
    'externo',
    error instanceof Error ? error.name : 'desconocido',
  );
}

/**
 * Proveedor de mentira: responde siempre lo mismo para la misma entrada, sin
 * red ni cuota. Se usa sin IA_API_KEY o con IA_MOCK=true (pruebas, CI y
 * desarrollo sin clave). Nunca repite el texto que recibió: la respuesta
 * solo lleva una huella corta para distinguir una consulta de otra.
 */
export class ProveedorSimulado implements ProveedorIa {
  readonly nombre = 'simulado';
  readonly modelo = 'simulado-1';

  completar(peticion: PeticionIa): Promise<RespuestaIa> {
    const entrada = peticion.mensajes.map((m) => m.contenido).join('\n');
    const huella = createHash('sha256').update(entrada).digest('hex').slice(0, 8);
    const texto = this.armar(peticion, huella);
    return Promise.resolve({
      texto,
      tokensEntrada: estimarTokens(entrada),
      tokensSalida: estimarTokens(texto),
    });
  }

  private armar({ operacion }: PeticionIa, huella: string): string {
    switch (operacion) {
      case 'consultar':
        return `Respuesta simulada (${huella}). Revisa la norma aplicable en Ecuador y confirma los plazos con un abogado.`;
      case 'analizar_documento':
        return JSON.stringify({
          resumen: `Resumen simulado del documento (${huella}).`,
          partes: [{ nombre: 'Parte A', rol: 'Arrendador' }],
          fechasClave: [{ fecha: '2026-01-31', descripcion: 'Vencimiento simulado' }],
          riesgos: [{ descripcion: 'Riesgo simulado', nivel: 'medio' }],
          recomendaciones: ['Recomendación simulada'],
        });
      case 'redactar':
        return JSON.stringify({
          borrador: `Borrador simulado (${huella}).`,
          notasRevision: ['Revisar datos de las partes'],
        });
    }
  }
}
