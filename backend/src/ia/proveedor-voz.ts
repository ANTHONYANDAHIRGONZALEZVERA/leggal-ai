import { z } from '../comun/validacion/zod-es';
import { falloHttp, urlGenerateContent } from './proveedor-gemini';
import { estimarTokens, FalloProveedorIa } from './proveedor-ia';
import { FRECUENCIA_POR_DEFECTO, frecuenciaDe, type VozGemini } from './voz';

// Síntesis de voz del asistente (POST /ia/tts). Solo Gemini: usa la misma
// clave (IA_API_KEY) y el mismo host que el chat, con un modelo de voz
// (IA_MODELO_VOZ). Sin clave, o con un proveedor de chat que no es Gemini,
// no hay proveedor de voz y la ruta responde 503 IA_VOZ_NO_DISPONIBLE.

export interface PeticionVoz {
  texto: string;
  voz: VozGemini;
}

export interface AudioIa {
  /** PCM lineal de 16 bits, mono, little-endian. */
  pcm: Buffer;
  frecuencia: number;
  tokensEntrada: number;
  tokensSalida: number;
}

export interface ProveedorVoz {
  /** Se guarda en consumos_ia.proveedor. */
  readonly nombre: string;
  readonly modelo: string;
  sintetizar(peticion: PeticionVoz): Promise<AudioIa>;
}

/** null: no hay voz con esta configuración (la API arranca igual). */
export const PROVEEDOR_VOZ = Symbol('PROVEEDOR_VOZ');

export interface OpcionesVozGemini {
  apiKey: string;
  baseUrl: string;
  modelo: string;
  tiempoMaximoMs: number;
}

const esquemaRespuestaVoz = z.looseObject({
  candidates: z
    .array(
      z.looseObject({
        content: z
          .looseObject({
            parts: z
              .array(
                z.looseObject({
                  inlineData: z
                    .looseObject({
                      mimeType: z.string().optional(),
                      data: z.string().optional(),
                    })
                    .optional(),
                }),
              )
              .optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .looseObject({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
  promptFeedback: z
    .looseObject({ blockReason: z.string().optional() })
    .optional(),
});

/** El cuerpo de generateContent para un modelo de voz de Gemini. */
export function cuerpoVozGemini(
  peticion: PeticionVoz,
): Record<string, unknown> {
  return {
    contents: [{ role: 'user', parts: [{ text: peticion.texto }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: peticion.voz } },
      },
    },
  };
}

/**
 * Gemini TTS por la API nativa (generateContent con responseModalities
 * AUDIO). Devuelve PCM en base64 (inlineData). La velocidad no se manda:
 * Gemini no tiene un parámetro exacto para eso, la aplica el reproductor de
 * la app (cabecera X-Velocidad-Voz).
 */
export class ProveedorVozGemini implements ProveedorVoz {
  readonly nombre = 'gemini';
  readonly modelo: string;
  private readonly url: string;

  constructor(private readonly opciones: OpcionesVozGemini) {
    this.modelo = opciones.modelo;
    this.url = urlGenerateContent(opciones.baseUrl, opciones.modelo);
  }

  async sintetizar(peticion: PeticionVoz): Promise<AudioIa> {
    let respuesta: Response;
    try {
      respuesta = await fetch(this.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.opciones.apiKey,
        },
        body: JSON.stringify(cuerpoVozGemini(peticion)),
        signal: AbortSignal.timeout(this.opciones.tiempoMaximoMs),
      });
    } catch (error) {
      const nombre =
        typeof error === 'object' && error !== null && 'name' in error
          ? String(error.name)
          : 'desconocido';
      throw new FalloProveedorIa('tiempo', nombre);
    }
    if (!respuesta.ok) throw await falloHttp(respuesta);

    let datos: z.output<typeof esquemaRespuestaVoz>;
    try {
      datos = esquemaRespuestaVoz.parse(await respuesta.json());
    } catch {
      throw new FalloProveedorIa(
        'externo',
        'respuesta que no es JSON o no tiene la forma esperada',
      );
    }
    return leerAudio(datos, peticion);
  }
}

function leerAudio(
  datos: z.output<typeof esquemaRespuestaVoz>,
  peticion: PeticionVoz,
): AudioIa {
  const candidato = datos.candidates?.[0];
  const partes = (candidato?.content?.parts ?? []).filter(
    (p) => p.inlineData?.data,
  );
  const pcm = Buffer.concat(
    partes.map((p) => Buffer.from(p.inlineData!.data!, 'base64')),
  );
  // Menos de una muestra (o un número impar de bytes) no es audio de 16 bits.
  if (pcm.length < 2 || pcm.length % 2 !== 0) {
    const motivo =
      datos.promptFeedback?.blockReason ?? candidato?.finishReason ?? 'ninguno';
    throw new FalloProveedorIa('externo', `audio vacío o inválido (${motivo})`);
  }
  const uso = datos.usageMetadata;
  return {
    pcm,
    frecuencia: frecuenciaDe(partes[0].inlineData?.mimeType),
    tokensEntrada: uso?.promptTokenCount ?? estimarTokens(peticion.texto),
    // Gemini cobra el audio a ~25 tokens por segundo.
    tokensSalida:
      uso?.candidatesTokenCount ??
      Math.ceil((pcm.length / 2 / FRECUENCIA_POR_DEFECTO) * 25),
  };
}

/**
 * Voz de mentira para pruebas y CI (IA_MOCK=true): un tono corto, siempre
 * igual para el mismo texto. Sin red ni cuota.
 */
export class ProveedorVozSimulado implements ProveedorVoz {
  readonly nombre = 'simulado';
  readonly modelo = 'simulado-tts-1';

  sintetizar(peticion: PeticionVoz): Promise<AudioIa> {
    const frecuencia = FRECUENCIA_POR_DEFECTO;
    // 20 ms de audio por palabra, entre 0,2 y 2 segundos.
    const palabras = peticion.texto.split(/\s+/).filter(Boolean).length;
    const muestras = Math.round(
      frecuencia * Math.min(2, Math.max(0.2, palabras * 0.02)),
    );
    const pcm = Buffer.alloc(muestras * 2);
    for (let i = 0; i < muestras; i++) {
      pcm.writeInt16LE(
        Math.round(Math.sin((2 * Math.PI * 440 * i) / frecuencia) * 3_000),
        i * 2,
      );
    }
    return Promise.resolve({
      pcm,
      frecuencia,
      tokensEntrada: estimarTokens(peticion.texto),
      tokensSalida: Math.ceil((muestras / frecuencia) * 25),
    });
  }
}
