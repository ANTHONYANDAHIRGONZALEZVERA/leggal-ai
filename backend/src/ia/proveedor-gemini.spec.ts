import {
  cuerpoGemini,
  ProveedorGemini,
  urlGenerateContent,
} from './proveedor-gemini';
import type { PeticionIa } from './proveedor-ia';

// Gemini nativo (generateContent): cuerpo de la petición, lectura de la
// respuesta, fuentes de Google Search y traducción de errores. fetch va
// simulado: nada sale a internet.

const CLAVE = 'clave-de-prueba-que-no-debe-aparecer';

const PETICION: PeticionIa = {
  operacion: 'consultar',
  mensajes: [
    { rol: 'sistema', contenido: 'Instrucciones' },
    { rol: 'usuario', contenido: 'Hola' },
    { rol: 'asistente', contenido: 'Hola, ¿en qué te ayudo?' },
    { rol: 'usuario', contenido: '¿Plazo para apelar?' },
  ],
  formato: 'texto',
  maxTokensSalida: 2_048,
};

const crear = (tiempoMaximoMs = 1_000) =>
  new ProveedorGemini({
    apiKey: CLAVE,
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    modelo: 'gemini-3.5-flash-lite',
    tiempoMaximoMs,
  });

const json = (
  estado: number,
  cuerpo: unknown,
  cabeceras: Record<string, string> = {},
) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { 'content-type': 'application/json', ...cabeceras },
  });

describe('Gemini nativo', () => {
  let fetchFalso: jest.SpiedFunction<typeof fetch>;
  beforeEach(() => {
    fetchFalso = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => fetchFalso.mockRestore());

  it('urlGenerateContent: toma el host y la versión de IA_BASE_URL, aunque sea la URL compatible con OpenAI', () => {
    expect(
      urlGenerateContent(
        'https://generativelanguage.googleapis.com/v1beta/openai/',
        'gemini-3.5-flash',
      ),
    ).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent',
    );
    expect(urlGenerateContent('http://127.0.0.1:9999/v1', 'm')).toBe(
      'http://127.0.0.1:9999/v1/models/m:generateContent',
    );
    expect(urlGenerateContent('https://ejemplo.test/', 'm')).toBe(
      'https://ejemplo.test/v1beta/models/m:generateContent',
    );
  });

  it('cuerpo: instrucciones en systemInstruction, roles user/model, JSON y google_search solo cuando hacen falta', () => {
    expect(cuerpoGemini(PETICION)).toEqual({
      systemInstruction: { parts: [{ text: 'Instrucciones' }] },
      contents: [
        { role: 'user', parts: [{ text: 'Hola' }] },
        { role: 'model', parts: [{ text: 'Hola, ¿en qué te ayudo?' }] },
        { role: 'user', parts: [{ text: '¿Plazo para apelar?' }] },
      ],
      generationConfig: { maxOutputTokens: 2_048, temperature: 0.2 },
    });
    expect(
      cuerpoGemini({ ...PETICION, formato: 'json', buscarEnWeb: true }),
    ).toMatchObject({
      generationConfig: { responseMimeType: 'application/json' },
      tools: [{ google_search: {} }],
    });
  });

  it('manda la clave en x-goog-api-key (nunca en la URL), salta el razonamiento y suma sus tokens a la salida', async () => {
    fetchFalso.mockResolvedValue(
      json(200, {
        candidates: [
          {
            content: {
              parts: [
                { text: 'Pensando…', thought: true },
                { text: 'Diez días ' },
                { text: 'hábiles.' },
              ],
            },
            finishReason: 'STOP',
          },
        ],
        usageMetadata: {
          promptTokenCount: 40,
          candidatesTokenCount: 6,
          thoughtsTokenCount: 20,
        },
      }),
    );
    const respuesta = await crear().completar(PETICION);

    const [url, opciones] = fetchFalso.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(url).not.toContain(CLAVE);
    expect((opciones.headers as Record<string, string>)['x-goog-api-key']).toBe(
      CLAVE,
    );
    expect(respuesta).toEqual({
      texto: 'Diez días hábiles.',
      tokensEntrada: 40,
      tokensSalida: 26,
    });
  });

  it('con buscarEnWeb: devuelve las páginas de groundingMetadata sin repetir', async () => {
    fetchFalso.mockResolvedValue(
      json(200, {
        candidates: [
          {
            content: { parts: [{ text: 'Según el Registro Oficial…' }] },
            groundingMetadata: {
              groundingChunks: [
                {
                  web: {
                    uri: 'https://vertexaisearch.cloud.google.com/a',
                    title: 'registroficial.gob.ec',
                  },
                },
                {
                  web: {
                    uri: 'https://vertexaisearch.cloud.google.com/a',
                    title: 'registroficial.gob.ec',
                  },
                },
                {
                  web: {
                    uri: 'https://vertexaisearch.cloud.google.com/b',
                    title: 'funcionjudicial.gob.ec',
                  },
                },
                {},
              ],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 10,
          toolUsePromptTokenCount: 5,
          candidatesTokenCount: 8,
        },
      }),
    );
    const respuesta = await crear().completar({
      ...PETICION,
      buscarEnWeb: true,
    });
    expect(respuesta.tokensEntrada).toBe(15);
    expect(respuesta.fuentesWeb).toEqual([
      {
        titulo: 'registroficial.gob.ec',
        url: 'https://vertexaisearch.cloud.google.com/a',
      },
      {
        titulo: 'funcionjudicial.gob.ec',
        url: 'https://vertexaisearch.cloud.google.com/b',
      },
    ]);
  });

  it('sin usageMetadata estima los tokens; una respuesta vacía o bloqueada es un error externo', async () => {
    fetchFalso.mockResolvedValueOnce(
      json(200, {
        candidates: [{ content: { parts: [{ text: 'Respuesta' }] } }],
      }),
    );
    expect(await crear().completar(PETICION)).toMatchObject({
      tokensEntrada: expect.any(Number),
      tokensSalida: 3,
    });

    fetchFalso.mockResolvedValueOnce(
      json(200, {
        candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [] } }],
      }),
    );
    await expect(crear().completar(PETICION)).rejects.toMatchObject({
      motivo: 'externo',
      detalle: 'respuesta vacía (MAX_TOKENS)',
    });

    fetchFalso.mockResolvedValueOnce(
      json(200, { promptFeedback: { blockReason: 'SAFETY' } }),
    );
    await expect(crear().completar(PETICION)).rejects.toMatchObject({
      detalle: 'respuesta vacía (SAFETY)',
    });
  });

  it.each([
    [
      '429 con retryDelay de Google',
      429,
      {
        error: {
          status: 'RESOURCE_EXHAUSTED',
          details: [{ retryDelay: '33s' }],
        },
      },
      {},
      'cuota',
      33,
    ],
    ['429 con Retry-After', 429, {}, { 'retry-after': '12' }, 'cuota', 12],
    [
      '503: modelo saturado',
      503,
      { error: { status: 'UNAVAILABLE' } },
      {},
      'saturado',
      undefined,
    ],
    [
      '401: clave inválida',
      401,
      { error: { status: 'UNAUTHENTICATED' } },
      {},
      'externo',
      undefined,
    ],
    [
      '403: sin permiso',
      403,
      { error: { status: 'PERMISSION_DENIED' } },
      {},
      'externo',
      undefined,
    ],
    [
      '404: modelo inexistente',
      404,
      { error: { status: 'NOT_FOUND' } },
      {},
      'externo',
      undefined,
    ],
    ['500 de Google', 500, {}, {}, 'externo', undefined],
  ] as const)(
    '%s → %s',
    async (_caso, estado, cuerpo, cabeceras, motivo, segundos) => {
      fetchFalso.mockResolvedValue(json(estado, cuerpo, cabeceras));
      const fallo = await crear()
        .completar(PETICION)
        .catch((e: unknown) => e);
      expect(fallo).toMatchObject({ motivo, reintentarEnSegundos: segundos });
      // Al log solo va el código y el estado de Google, nunca la clave.
      expect(JSON.stringify(fallo)).not.toContain(CLAVE);
      expect((fallo as Error).message).toContain(`HTTP ${estado}`);
    },
  );

  it('sin conexión o sin respuesta a tiempo → tiempo', async () => {
    fetchFalso.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(crear().completar(PETICION)).rejects.toMatchObject({
      motivo: 'tiempo',
      detalle: 'TypeError',
    });

    // fetch de verdad respeta la señal: aquí se simula con una promesa que solo
    // termina cuando la señal se cancela.
    fetchFalso.mockImplementationOnce(
      (_url, opciones) =>
        new Promise((_resolver, rechazar) => {
          opciones?.signal?.addEventListener('abort', () =>
            rechazar(opciones.signal?.reason),
          );
        }),
    );
    await expect(crear(50).completar(PETICION)).rejects.toMatchObject({
      motivo: 'tiempo',
      detalle: 'TimeoutError',
    });
  });

  it('un cuerpo que no es JSON → externo', async () => {
    fetchFalso.mockResolvedValue(new Response('<html>', { status: 200 }));
    await expect(crear().completar(PETICION)).rejects.toMatchObject({
      motivo: 'externo',
    });
  });
});
