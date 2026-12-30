import { HttpStatus } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { AlmacenLimites } from '../comun/limite/almacen-limites';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Entorno, validarEntorno } from '../config/entorno';
import type { PrismaService } from '../prisma/prisma.service';
import {
  esquemaCambioPreferenciasVoz,
  esquemaTts,
  MAXIMOS_IA,
} from './esquemas';
import { crearProveedorVoz } from './ia.module';
import { IaService } from './ia.service';
import { FalloProveedorIa, type ProveedorIa } from './proveedor-ia';
import {
  cuerpoVozGemini,
  type ProveedorVoz,
  ProveedorVozGemini,
  ProveedorVozSimulado,
} from './proveedor-voz';
import type { RagService } from './rag.service';
import {
  duracionPcmMs,
  frecuenciaDe,
  pcmAWav,
  preferenciasVoz,
  VOCES_GEMINI,
} from './voz';

// Voz del asistente (POST /ia/tts, docs/api/ia.md "Voz"): reglas puras,
// validación, proveedor Gemini con fetch falso y IaService con todo simulado.

const BASE = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRETO: 'x'.repeat(32),
  VERSION_TERMINOS: '1.0',
  VERSION_PRIVACIDAD: '1.0',
};
const SESION: SesionActual = {
  usuarioId: '11111111-1111-4111-8111-111111111111',
  sesionId: '22222222-2222-4222-8222-222222222222',
  empresaId: '33333333-3333-4333-8333-333333333333',
};
const CONTEXTO: ContextoPeticion = {
  dispositivo: { plataforma: 'android', cliente: 'app' } as never,
  versionApp: '1.0.0',
  ip: '127.0.0.1',
};
const TEXTO_SENSIBLE =
  'Juan Pérez, cédula 1712345678, debe apelar en diez días';

const campos = (r: {
  success: boolean;
  error?: { issues: { path: PropertyKey[] }[] };
}) => (r.error?.issues ?? []).map((i) => i.path.join('.'));

describe('Voz: reglas puras', () => {
  it('preferenciasVoz: lo guardado si vale; si no, Kore y 1', () => {
    expect(preferenciasVoz(null)).toEqual({ voz: 'Kore', velocidad: 1 });
    expect(preferenciasVoz({ vozAsistente: null, velocidadVoz: null })).toEqual(
      {
        voz: 'Kore',
        velocidad: 1,
      },
    );
    expect(
      preferenciasVoz({ vozAsistente: 'Puck', velocidadVoz: 1.5 }),
    ).toEqual({
      voz: 'Puck',
      velocidad: 1.5,
    });
    // Una voz retirada de la lista o una velocidad fuera de rango no rompen nada.
    expect(preferenciasVoz({ vozAsistente: 'Vieja', velocidadVoz: 9 })).toEqual(
      {
        voz: 'Kore',
        velocidad: 1,
      },
    );
  });

  it('frecuenciaDe: lee rate= del mimeType de Gemini; si no, 24 kHz', () => {
    expect(frecuenciaDe('audio/L16;codec=pcm;rate=24000')).toBe(24_000);
    expect(frecuenciaDe('audio/L16;rate=16000')).toBe(16_000);
    expect(frecuenciaDe(undefined)).toBe(24_000);
    expect(frecuenciaDe('audio/L16;rate=1')).toBe(24_000);
  });

  it('pcmAWav: cabecera RIFF/WAVE de 44 bytes, PCM 16 bits mono, con el audio detrás', () => {
    const pcm = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]);
    const wav = pcmAWav(pcm, 24_000);
    expect(wav.length).toBe(44 + pcm.length);
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.readUInt32LE(4)).toBe(36 + pcm.length);
    expect(wav.toString('ascii', 8, 16)).toBe('WAVEfmt ');
    expect(wav.readUInt16LE(20)).toBe(1); // PCM
    expect(wav.readUInt16LE(22)).toBe(1); // mono
    expect(wav.readUInt32LE(24)).toBe(24_000);
    expect(wav.readUInt32LE(28)).toBe(48_000); // bytes por segundo
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.toString('ascii', 36, 40)).toBe('data');
    expect(wav.readUInt32LE(40)).toBe(pcm.length);
    expect(wav.subarray(44)).toEqual(pcm);
  });

  it('duracionPcmMs: 48 000 bytes a 24 kHz son 1 000 ms', () => {
    expect(duracionPcmMs(Buffer.alloc(48_000), 24_000)).toBe(1_000);
  });
});

describe('Voz: validación', () => {
  it('POST /ia/tts: solo texto es válido; voz y velocidad opcionales', () => {
    expect(esquemaTts.parse({ texto: '  Hola  ' })).toEqual({ texto: 'Hola' });
    expect(
      esquemaTts.parse({ texto: 'Hola', voz: 'Zephyr', velocidad: 1.234 }),
    ).toEqual({ texto: 'Hola', voz: 'Zephyr', velocidad: 1.23 });
  });

  it.each([
    ['texto vacío', { texto: '   ' }, 'texto'],
    ['texto de más', { texto: 'a'.repeat(MAXIMOS_IA.tts + 1) }, 'texto'],
    ['voz fuera de la lista', { texto: 'Hola', voz: 'Alexa' }, 'voz'],
    ['voz en minúsculas', { texto: 'Hola', voz: 'kore' }, 'voz'],
    ['velocidad baja', { texto: 'Hola', velocidad: 0.4 }, 'velocidad'],
    ['velocidad alta', { texto: 'Hola', velocidad: 2.1 }, 'velocidad'],
    ['velocidad en texto', { texto: 'Hola', velocidad: '1' }, 'velocidad'],
    ['campo desconocido', { texto: 'Hola', tenantId: SESION.empresaId }, ''],
  ])('POST /ia/tts rechaza %s', (_caso, cuerpo, campo) => {
    const r = esquemaTts.safeParse(cuerpo);
    expect(r.success).toBe(false);
    expect(campos(r)).toContain(campo);
  });

  it('el límite de texto es 2 000 caracteres (exactos pasan)', () => {
    expect(MAXIMOS_IA.tts).toBe(2_000);
    expect(esquemaTts.safeParse({ texto: 'a'.repeat(2_000) }).success).toBe(
      true,
    );
  });

  it('PATCH /users/me/voice: uno o los dos campos; null restablece; vacío no', () => {
    expect(
      esquemaCambioPreferenciasVoz.parse({ vozAsistente: 'Puck' }),
    ).toEqual({
      vozAsistente: 'Puck',
    });
    expect(
      esquemaCambioPreferenciasVoz.parse({
        vozAsistente: null,
        velocidadVoz: null,
      }),
    ).toEqual({ vozAsistente: null, velocidadVoz: null });
    expect(esquemaCambioPreferenciasVoz.safeParse({}).success).toBe(false);
    expect(
      esquemaCambioPreferenciasVoz.safeParse({ velocidadVoz: 3 }).success,
    ).toBe(false);
    expect(
      esquemaCambioPreferenciasVoz.safeParse({ vozAsistente: 'Siri' }).success,
    ).toBe(false);
  });

  it('las 30 voces prebuilt de Gemini, sin repetir', () => {
    expect(VOCES_GEMINI).toHaveLength(30);
    expect(new Set(VOCES_GEMINI).size).toBe(30);
  });
});

describe('Voz: proveedor Gemini', () => {
  const OPCIONES = {
    apiKey: 'clave-secreta-de-prueba',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    modelo: 'gemini-2.5-flash-preview-tts',
    tiempoMaximoMs: 5_000,
  };
  let fetchFalso: jest.SpiedFunction<typeof fetch>;
  beforeEach(() => {
    fetchFalso = jest.spyOn(globalThis, 'fetch');
  });
  afterEach(() => fetchFalso.mockRestore());

  const json = (
    cuerpo: unknown,
    status = 200,
    cabeceras: Record<string, string> = {},
  ) =>
    new Response(JSON.stringify(cuerpo), {
      status,
      headers: { 'content-type': 'application/json', ...cabeceras },
    });
  const conAudio = (
    pcm: Buffer,
    mimeType = 'audio/L16;codec=pcm;rate=24000',
  ) => ({
    candidates: [
      {
        content: {
          parts: [{ inlineData: { mimeType, data: pcm.toString('base64') } }],
        },
      },
    ],
    usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 50 },
  });

  it('cuerpo: responseModalities AUDIO y la voz en speechConfig', () => {
    expect(cuerpoVozGemini({ texto: 'Hola', voz: 'Puck' })).toEqual({
      contents: [{ role: 'user', parts: [{ text: 'Hola' }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
        },
      },
    });
  });

  it('llama a generateContent del modelo de voz con la clave en la cabecera y devuelve el PCM', async () => {
    const pcm = Buffer.from([1, 0, 2, 0]);
    fetchFalso.mockResolvedValue(
      json(conAudio(pcm, 'audio/L16;codec=pcm;rate=16000')),
    );
    const audio = await new ProveedorVozGemini(OPCIONES).sintetizar({
      texto: 'Hola',
      voz: 'Kore',
    });
    expect(audio).toEqual({
      pcm,
      frecuencia: 16_000,
      tokensEntrada: 12,
      tokensSalida: 50,
    });
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent',
    );
    expect(String(url)).not.toContain(OPCIONES.apiKey);
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      OPCIONES.apiKey,
    );
  });

  it.each([
    [
      '429 → cuota (con Retry-After)',
      json({ error: {} }, 429, { 'retry-after': '20' }),
      'cuota',
    ],
    [
      '503 → saturado',
      json({ error: { status: 'UNAVAILABLE' } }, 503),
      'saturado',
    ],
    [
      '403 → externo',
      json({ error: { status: 'PERMISSION_DENIED' } }, 403),
      'externo',
    ],
    [
      'sin audio → externo',
      json({ candidates: [{ finishReason: 'SAFETY' }] }),
      'externo',
    ],
    [
      'audio impar → externo',
      json(conAudio(Buffer.from([1, 2, 3]))),
      'externo',
    ],
    [
      'no es JSON → externo',
      new Response('<html>', { status: 200 }),
      'externo',
    ],
  ])('%s', async (_caso, respuesta, motivo) => {
    fetchFalso.mockResolvedValue(respuesta);
    const fallo = await new ProveedorVozGemini(OPCIONES)
      .sintetizar({ texto: 'Hola', voz: 'Kore' })
      .catch((e: unknown) => e);
    expect(fallo).toBeInstanceOf(FalloProveedorIa);
    expect(fallo).toMatchObject({ motivo });
    expect(String((fallo as Error).message)).not.toContain(OPCIONES.apiKey);
  });

  it('sin conexión o tiempo agotado → tiempo', async () => {
    fetchFalso.mockRejectedValue(new DOMException('timeout', 'TimeoutError'));
    await expect(
      new ProveedorVozGemini(OPCIONES).sintetizar({
        texto: 'Hola',
        voz: 'Kore',
      }),
    ).rejects.toMatchObject({ motivo: 'tiempo' });
  });
});

describe('Voz: qué proveedor se usa (crearProveedorVoz)', () => {
  const entorno = (extra: Record<string, string>) =>
    validarEntorno({ ...BASE, NODE_ENV: 'development', ...extra }) as Entorno;

  it('IA_MOCK=true: el simulado', () => {
    expect(crearProveedorVoz(entorno({ IA_MOCK: 'true' }))).toBeInstanceOf(
      ProveedorVozSimulado,
    );
  });

  it('sin IA_API_KEY: null (la API arranca; la ruta responde 503)', () => {
    expect(crearProveedorVoz(entorno({}))).toBeNull();
  });

  it('con clave pero un chat que no es Gemini (Groq): null', () => {
    expect(
      crearProveedorVoz(
        entorno({
          IA_API_KEY: 'k',
          IA_BASE_URL: 'https://api.groq.com/openai/v1',
        }),
      ),
    ).toBeNull();
  });

  it('con clave de Gemini: Gemini con IA_MODELO_VOZ (por defecto el TTS flash)', () => {
    const voz = crearProveedorVoz(entorno({ IA_API_KEY: 'k' }));
    expect(voz).toBeInstanceOf(ProveedorVozGemini);
    expect(voz?.modelo).toBe('gemini-2.5-flash-preview-tts');
    expect(
      crearProveedorVoz(entorno({ IA_API_KEY: 'k', IA_MODELO_VOZ: 'otro-tts' }))
        ?.modelo,
    ).toBe('otro-tts');
  });

  it('el simulado devuelve PCM par y cuenta tokens', async () => {
    const audio = await new ProveedorVozSimulado().sintetizar({
      texto: 'uno dos tres',
      voz: 'Kore',
    });
    expect(audio.pcm.length % 2).toBe(0);
    expect(audio.pcm.length).toBeGreaterThan(0);
    expect(audio.frecuencia).toBe(24_000);
  });
});

describe('IaService.sintetizarVoz', () => {
  function armar(
    opciones: {
      perfil?: {
        vozAsistente: string | null;
        velocidadVoz: number | null;
      } | null;
      voz?: Partial<ProveedorVoz> | null;
      bloqueado?: string;
    } = {},
  ) {
    const consumos: Record<string, unknown>[] = [];
    const eventos: Record<string, unknown>[] = [];
    const tx = {
      consumoIa: {
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          consumos.push(data);
          return { id: '44444444-4444-4444-8444-444444444444' };
        }),
      },
      auditoria: {
        createMany: jest.fn(({ data }: { data: Record<string, unknown>[] }) => {
          eventos.push(...data);
        }),
      },
    };
    const prisma = {
      $transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
      perfil: {
        findUnique: jest.fn(() => Promise.resolve(opciones.perfil ?? null)),
      },
    };
    const claves: string[] = [];
    const limites = {
      increment: jest.fn((clave: string) => {
        claves.push(clave);
        const bloqueado = opciones.bloqueado === clave;
        return Promise.resolve({
          totalHits: 1,
          timeToExpire: 60,
          isBlocked: bloqueado,
          timeToBlockExpire: bloqueado ? 42 : 0,
        });
      }),
    };
    const proveedorVoz =
      opciones.voz === null
        ? null
        : (Object.assign(
            new ProveedorVozSimulado(),
            opciones.voz,
          ) as ProveedorVoz);
    const espia = proveedorVoz ? jest.spyOn(proveedorVoz, 'sintetizar') : null;
    const servicio = new IaService(
      prisma as unknown as PrismaService,
      {} as ProveedorIa,
      validarEntorno({ ...BASE, NODE_ENV: 'test' }) as Entorno,
      limites as unknown as AlmacenLimites,
      {} as RagService,
      proveedorVoz,
    );
    return { servicio, consumos, eventos, claves, espia, prisma };
  }

  it('sin voz ni velocidad: las del perfil', async () => {
    const { servicio, espia } = armar({
      perfil: { vozAsistente: 'Charon', velocidadVoz: 1.5 },
    });
    const audio = await servicio.sintetizarVoz(
      { texto: 'Hola' },
      SESION,
      CONTEXTO,
    );
    expect(espia).toHaveBeenCalledWith({ texto: 'Hola', voz: 'Charon' });
    expect(audio).toMatchObject({ voz: 'Charon', velocidad: 1.5 });
  });

  it('sin perfil (o en null): Kore y 1', async () => {
    const { servicio, espia } = armar({ perfil: null });
    const audio = await servicio.sintetizarVoz(
      { texto: 'Hola' },
      SESION,
      CONTEXTO,
    );
    expect(espia).toHaveBeenCalledWith({ texto: 'Hola', voz: 'Kore' });
    expect(audio).toMatchObject({ voz: 'Kore', velocidad: 1 });
  });

  it('lo del cuerpo manda sobre el perfil', async () => {
    const { servicio, espia } = armar({
      perfil: { vozAsistente: 'Charon', velocidadVoz: 1.5 },
    });
    const audio = await servicio.sintetizarVoz(
      { texto: 'Hola', voz: 'Zephyr', velocidad: 0.75 },
      SESION,
      CONTEXTO,
    );
    expect(espia).toHaveBeenCalledWith({ texto: 'Hola', voz: 'Zephyr' });
    expect(audio).toMatchObject({ voz: 'Zephyr', velocidad: 0.75 });
  });

  it('devuelve un WAV válido con su duración y tokens', async () => {
    const { servicio } = armar();
    const audio = await servicio.sintetizarVoz(
      { texto: 'uno dos tres cuatro' },
      SESION,
      CONTEXTO,
    );
    expect(audio.wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(audio.wav.toString('ascii', 8, 12)).toBe('WAVE');
    expect(audio.duracionAudioMs).toBe(200);
    expect(audio.tokensUsados).toBeGreaterThan(0);
  });

  it('registra el consumo (sintetizar_voz) y la bitácora sin el texto leído', async () => {
    const { servicio, consumos, eventos, claves } = armar();
    await servicio.sintetizarVoz(
      { texto: TEXTO_SENSIBLE, voz: 'Puck' },
      SESION,
      CONTEXTO,
    );
    expect(claves).toEqual([
      `ia:usuario:${SESION.usuarioId}`,
      `ia:empresa:${SESION.empresaId}`,
    ]);
    expect(consumos).toEqual([
      expect.objectContaining({
        tenantId: SESION.empresaId,
        usuarioId: SESION.usuarioId,
        operacion: 'sintetizar_voz',
        proveedor: 'simulado',
        modelo: 'simulado-tts-1',
      }),
    ]);
    expect(eventos).toEqual([
      expect.objectContaining({
        accion: 'ia.sintetizar_voz',
        detalle: expect.objectContaining({
          voz: 'Puck',
          velocidad: 1,
          caracteresEntrada: TEXTO_SENSIBLE.length,
        }),
      }),
    ]);
    expect(JSON.stringify([consumos, eventos])).not.toMatch(/Pérez|1712345678/);
  });

  it('sin proveedor de voz (sin clave): 503 IA_VOZ_NO_DISPONIBLE, sin gastar cupo ni registrar', async () => {
    const { servicio, claves, consumos } = armar({ voz: null });
    const error = await servicio
      .sintetizarVoz({ texto: 'Hola' }, SESION, CONTEXTO)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({
      codigo: 'IA_VOZ_NO_DISPONIBLE',
      status: HttpStatus.SERVICE_UNAVAILABLE,
    });
    expect(claves).toEqual([]);
    expect(consumos).toEqual([]);
  });

  it.each([
    ['tiempo', 503, 'IA_NO_DISPONIBLE'],
    ['saturado', 503, 'IA_NO_DISPONIBLE'],
    ['cuota', 503, 'IA_CUOTA_AGOTADA'],
    ['externo', 502, 'IA_ERROR_PROVEEDOR'],
  ] as const)(
    'falla Gemini (%s): %i %s y no registra consumo',
    async (motivo, status, codigo) => {
      const { servicio, consumos } = armar({
        voz: {
          sintetizar: () =>
            Promise.reject(new FalloProveedorIa(motivo, 'prueba')),
        },
      });
      const error = await servicio
        .sintetizarVoz({ texto: 'Hola' }, SESION, CONTEXTO)
        .catch((e: unknown) => e);
      expect(error).toMatchObject({ codigo, status });
      expect(consumos).toEqual([]);
    },
  );

  it('límite por minuto: 429 DEMASIADOS_INTENTOS sin llamar a Gemini', async () => {
    const { servicio, espia } = armar({
      bloqueado: `ia:usuario:${SESION.usuarioId}`,
    });
    await expect(
      servicio.sintetizarVoz({ texto: 'Hola' }, SESION, CONTEXTO),
    ).rejects.toMatchObject({
      codigo: 'DEMASIADOS_INTENTOS',
      status: HttpStatus.TOO_MANY_REQUESTS,
    });
    expect(espia).not.toHaveBeenCalled();
  });
});
