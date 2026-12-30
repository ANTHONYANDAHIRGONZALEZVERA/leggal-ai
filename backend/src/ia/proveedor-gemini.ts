import { z } from '../comun/validacion/zod-es';
import {
  estimarTokens,
  FalloProveedorIa,
  type FuenteWeb,
  type PeticionIa,
  type ProveedorIa,
  type RespuestaIa,
} from './proveedor-ia';

export interface OpcionesGemini {
  apiKey: string;
  /** IA_BASE_URL: de ahí salen el host y la versión (v1beta). */
  baseUrl: string;
  modelo: string;
  tiempoMaximoMs: number;
}

/** Máximo de fuentes web que se devuelven: más no ayudan a quien lee. */
const MAX_FUENTES_WEB = 8;

/**
 * URL de generateContent a partir de IA_BASE_URL. Se acepta la URL de la API
 * compatible con OpenAI (…/v1beta/openai/) para no obligar a cambiar el .env:
 * solo se toman el host y la versión.
 */
export function urlGenerateContent(baseUrl: string, modelo: string): string {
  const url = new URL(baseUrl);
  const version =
    url.pathname.split('/').find((parte) => /^v\d/.test(parte)) ?? 'v1beta';
  return `${url.origin}/${version}/models/${encodeURIComponent(modelo)}:generateContent`;
}

// Lo que se lee de la respuesta de Google. Todo opcional: un campo que falte
// no debe romper la lectura (se decide después si la respuesta sirve).
const esquemaRespuestaGemini = z.looseObject({
  candidates: z
    .array(
      z.looseObject({
        content: z
          .looseObject({
            parts: z
              .array(
                z.looseObject({
                  text: z.string().optional(),
                  thought: z.boolean().optional(),
                }),
              )
              .optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
        groundingMetadata: z
          .looseObject({
            groundingChunks: z
              .array(
                z.looseObject({
                  web: z
                    .looseObject({
                      uri: z.string().optional(),
                      title: z.string().optional(),
                    })
                    .optional(),
                }),
              )
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .looseObject({
      promptTokenCount: z.number().optional(),
      toolUsePromptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      thoughtsTokenCount: z.number().optional(),
    })
    .optional(),
  promptFeedback: z
    .looseObject({ blockReason: z.string().optional() })
    .optional(),
});
type RespuestaGemini = z.output<typeof esquemaRespuestaGemini>;

const esquemaErrorGemini = z.looseObject({
  error: z
    .looseObject({
      status: z.string().optional(),
      details: z
        .array(z.looseObject({ retryDelay: z.string().optional() }))
        .optional(),
    })
    .optional(),
});

/**
 * Gemini con su API nativa (generateContent). Es la única que acepta la
 * herramienta google_search, con la que el modelo busca en Google y devuelve
 * las páginas que usó (groundingMetadata).
 *
 * La clave va en la cabecera x-goog-api-key, nunca en la URL: así no queda en
 * logs de proxies ni en mensajes de error.
 */
export class ProveedorGemini implements ProveedorIa {
  readonly nombre = 'gemini';
  readonly modelo: string;
  readonly buscaEnWeb = true;
  private readonly url: string;

  constructor(private readonly opciones: OpcionesGemini) {
    this.modelo = opciones.modelo;
    this.url = urlGenerateContent(opciones.baseUrl, opciones.modelo);
  }

  async completar(peticion: PeticionIa): Promise<RespuestaIa> {
    let respuesta: Response;
    try {
      respuesta = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.opciones.apiKey,
        },
        body: JSON.stringify(cuerpoGemini(peticion)),
        signal: AbortSignal.timeout(this.opciones.tiempoMaximoMs),
      });
    } catch (error) {
      // Tiempo agotado (TimeoutError, un DOMException) o sin conexión
      // (TypeError de fetch). Se lee `name` sin instanceof: DOMException no
      // siempre hereda de Error.
      const nombre =
        typeof error === 'object' && error !== null && 'name' in error
          ? String(error.name)
          : 'desconocido';
      throw new FalloProveedorIa('tiempo', nombre);
    }

    if (!respuesta.ok) throw await falloHttp(respuesta);

    let datos: RespuestaGemini;
    try {
      datos = esquemaRespuestaGemini.parse(await respuesta.json());
    } catch {
      throw new FalloProveedorIa(
        'externo',
        'respuesta que no es JSON o no tiene la forma esperada',
      );
    }
    return leerRespuesta(datos, peticion);
  }
}

/** El cuerpo de generateContent a partir de la petición neutra de IaService. */
export function cuerpoGemini(peticion: PeticionIa): Record<string, unknown> {
  const sistema = peticion.mensajes
    .filter((m) => m.rol === 'sistema')
    .map((m) => m.contenido)
    .join('\n\n');
  const contents = peticion.mensajes
    .filter((m) => m.rol !== 'sistema')
    .map((m) => ({
      role: m.rol === 'asistente' ? 'model' : 'user',
      parts: [{ text: m.contenido }],
    }));
  return {
    ...(sistema && { systemInstruction: { parts: [{ text: sistema }] } }),
    contents,
    generationConfig: {
      maxOutputTokens: peticion.maxTokensSalida,
      temperature: 0.2,
      ...(peticion.formato === 'json' && {
        responseMimeType: 'application/json',
      }),
    },
    ...(peticion.buscarEnWeb && { tools: [{ google_search: {} }] }),
  };
}

function leerRespuesta(
  datos: RespuestaGemini,
  peticion: PeticionIa,
): RespuestaIa {
  const candidato = datos.candidates?.[0];
  // Las partes "thought" son el razonamiento del modelo, no la respuesta.
  const texto = (candidato?.content?.parts ?? [])
    .filter((parte) => !parte.thought)
    .map((parte) => parte.text ?? '')
    .join('')
    .trim();
  if (!texto) {
    // Pasa si el modelo gastó todos los tokens "pensando", si lo cortó un
    // filtro de contenido o si Google bloqueó la consulta.
    const motivo =
      datos.promptFeedback?.blockReason ?? candidato?.finishReason ?? 'ninguno';
    throw new FalloProveedorIa('externo', `respuesta vacía (${motivo})`);
  }

  const uso = datos.usageMetadata;
  const entrada = peticion.mensajes.map((m) => m.contenido).join('\n');
  const tokensEntrada =
    uso?.promptTokenCount !== undefined
      ? uso.promptTokenCount + (uso.toolUsePromptTokenCount ?? 0)
      : estimarTokens(entrada);
  // El razonamiento se cobra como salida: cuenta para el consumo.
  const tokensSalida =
    uso?.candidatesTokenCount !== undefined
      ? uso.candidatesTokenCount + (uso.thoughtsTokenCount ?? 0)
      : estimarTokens(texto);

  return {
    texto,
    tokensEntrada,
    tokensSalida,
    ...(peticion.buscarEnWeb && {
      fuentesWeb: fuentesDe(
        candidato?.groundingMetadata?.groundingChunks ?? [],
      ),
    }),
  };
}

/** Las páginas citadas, sin repetir. Google da una URL suya que redirige a la página. */
function fuentesDe(
  chunks: NonNullable<
    NonNullable<
      NonNullable<RespuestaGemini['candidates']>[number]['groundingMetadata']
    >['groundingChunks']
  >,
): FuenteWeb[] {
  const vistas = new Set<string>();
  const fuentes: FuenteWeb[] = [];
  for (const { web } of chunks) {
    if (!web?.uri && !web?.title) continue;
    const clave = web.uri ?? web.title ?? '';
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    fuentes.push({
      titulo: web.title ?? web.uri ?? 'Fuente web',
      url: web.uri ?? null,
    });
    if (fuentes.length === MAX_FUENTES_WEB) break;
  }
  return fuentes;
}

/**
 * Error HTTP de Google → motivo. Al log va solo el código HTTP y el estado
 * de Google (PERMISSION_DENIED, NOT_FOUND...), nunca el cuerpo completo.
 */
export async function falloHttp(respuesta: Response): Promise<FalloProveedorIa> {
  const cuerpo = esquemaErrorGemini.safeParse(
    await respuesta.json().catch(() => null),
  );
  const error = cuerpo.success ? cuerpo.data.error : undefined;
  const detalle = `HTTP ${respuesta.status}${error?.status ? ` ${error.status}` : ''}`;
  switch (respuesta.status) {
    case 429:
      return new FalloProveedorIa(
        'cuota',
        detalle,
        segundosDeEspera(respuesta, error?.details),
      );
    case 503:
      return new FalloProveedorIa('saturado', detalle);
    default:
      // 400 (petición mal armada), 401/403 (clave inválida o sin permiso),
      // 404 (modelo inexistente) y demás 5xx.
      return new FalloProveedorIa('externo', detalle);
  }
}

/** Retry-After, o el retryDelay ("33s") que Google pone en los detalles del 429. */
function segundosDeEspera(
  respuesta: Response,
  detalles: { retryDelay?: string }[] | undefined,
): number | undefined {
  const cabecera = Number(respuesta.headers.get('retry-after'));
  if (Number.isFinite(cabecera) && cabecera > 0) return cabecera;
  const demora = detalles?.find((d) => d.retryDelay)?.retryDelay;
  const segundos = demora ? Math.ceil(Number.parseFloat(demora)) : NaN;
  return Number.isFinite(segundos) && segundos > 0 ? segundos : undefined;
}
