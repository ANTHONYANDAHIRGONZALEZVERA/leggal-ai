import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type request from 'supertest';
import { type Entorno, ENTORNO } from './../src/config/entorno';
import { MAXIMOS_IA } from './../src/ia/esquemas';
import { crearProveedorVoz } from './../src/ia/ia.module';
import {
  PROVEEDOR_VOZ,
  type ProveedorVoz,
  ProveedorVozGemini,
} from './../src/ia/proveedor-voz';
import { VOCES_GEMINI } from './../src/ia/voz';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

// Voz del asistente (docs/api/ia.md "Voz" y docs/api/usuarios.md): las
// preferencias en /users/me/voice y POST /ia/tts con el proveedor de voz
// simulado (entorno-pruebas.ts fuerza IA_MOCK=true), Gemini contra un
// servidor falso para los fallos, y una app sin clave de Gemini.

const DOMINIO = '@pruebas-voz.leggal.test';
const DOMINIO_SIN_CLAVE = '@pruebas-voz-sin-clave.leggal.test';
const TEXTO_SENSIBLE = 'Juan Pérez, cédula 1712345678, apela en diez días';

/** supertest no junta audio/wav solo: se lee como Buffer. */
const binario = (
  respuesta: request.Response,
  listo: (error: Error | null, cuerpo: Buffer) => void,
) => {
  const partes: Buffer[] = [];
  respuesta.on('data', (parte: Buffer) => partes.push(parte));
  respuesta.on('end', () => listo(null, Buffer.concat(partes)));
};

describe('Voz del asistente (e2e)', () => {
  let a: AyudasEmpresa;
  let empresaA: Empresa;
  let empresaB: Empresa;
  let abogadoA: Sesion;
  let contadorA: Sesion;

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    empresaA = await a.empresaNueva('Estudio A (voz)');
    empresaB = await a.empresaNueva('Estudio B (voz)');
    abogadoA = await a.miembroCon(empresaA, 'abogado', 'Abogado de A');
    contadorA = await a.miembroCon(empresaA, 'contador', 'Contadora de A');
  });
  afterAll(() => a.limpiarYCerrar());

  const voz = (token: string) => a.con(a.http().get('/users/me/voice'), token);
  const cambiarVoz = (token: string, cuerpo: object) =>
    a.con(a.http().patch('/users/me/voice'), token).send(cuerpo);
  const tts = (token: string, cuerpo: object) =>
    a
      .con(a.http().post('/ia/tts'), token)
      .send(cuerpo)
      .buffer(true)
      .parse(binario);
  /** Los errores llegan en JSON aunque la ruta devuelva audio. */
  const ttsError = (token: string, cuerpo: object) =>
    a.con(a.http().post('/ia/tts'), token).send(cuerpo);

  describe('preferencias: GET/PATCH /users/me/voice', () => {
    it('sin token: 401', async () => {
      await a.http().get('/users/me/voice').expect(401);
      await a
        .http()
        .patch('/users/me/voice')
        .send({ vozAsistente: 'Puck' })
        .expect(401);
    });

    it('sin elegir nada: Kore y 1, con las opciones para el selector', async () => {
      const { body } = await voz(abogadoA.tokenAcceso).expect(200);
      expect(body).toEqual({
        preferencias: { vozAsistente: 'Kore', velocidadVoz: 1 },
        opciones: {
          voces: [...VOCES_GEMINI],
          velocidad: { minimo: 0.5, maximo: 2, porDefecto: 1 },
          vozPorDefecto: 'Kore',
        },
      });
    });

    it('PATCH guarda voz y velocidad (también sin empresa elegida) y GET las devuelve', async () => {
      const sinEmpresa = await a.registrar();
      const { body } = await cambiarVoz(sinEmpresa.tokenAcceso, {
        vozAsistente: 'Puck',
        velocidadVoz: 1.25,
      }).expect(200);
      expect(body.preferencias).toEqual({
        vozAsistente: 'Puck',
        velocidadVoz: 1.25,
      });
      expect(
        (await voz(sinEmpresa.tokenAcceso).expect(200)).body.preferencias,
      ).toEqual({
        vozAsistente: 'Puck',
        velocidadVoz: 1.25,
      });
      // Un campo solo no borra el otro; null vuelve al valor por defecto.
      await cambiarVoz(sinEmpresa.tokenAcceso, { velocidadVoz: 0.75 }).expect(
        200,
      );
      const despues = await cambiarVoz(sinEmpresa.tokenAcceso, {
        vozAsistente: null,
      }).expect(200);
      expect(despues.body.preferencias).toEqual({
        vozAsistente: 'Kore',
        velocidadVoz: 0.75,
      });
      const fila = await a.prisma.perfil.findUniqueOrThrow({
        where: { usuarioId: sinEmpresa.usuario.id },
      });
      expect(fila).toMatchObject({ vozAsistente: null, velocidadVoz: 0.75 });
    });

    it.each([
      ['voz fuera de la lista', { vozAsistente: 'Alexa' }, 'vozAsistente'],
      ['velocidad 0.4', { velocidadVoz: 0.4 }, 'velocidadVoz'],
      ['velocidad 2.5', { velocidadVoz: 2.5 }, 'velocidadVoz'],
      ['velocidad en texto', { velocidadVoz: 'rápida' }, 'velocidadVoz'],
    ])(
      'PATCH con %s: 400 VALIDACION en el campo',
      async (_caso, cuerpo, campo) => {
        const { body } = await cambiarVoz(abogadoA.tokenAcceso, cuerpo).expect(
          400,
        );
        expect(body.codigo).toBe('VALIDACION');
        expect(body.campos).toHaveProperty(campo);
      },
    );

    it('PATCH vacío o con campos de más: 400 VALIDACION', async () => {
      expect(
        (await cambiarVoz(abogadoA.tokenAcceso, {}).expect(400)).body.codigo,
      ).toBe('VALIDACION');
      expect(
        (
          await cambiarVoz(abogadoA.tokenAcceso, {
            vozAsistente: 'Puck',
            usuarioId: randomUUID(),
          }).expect(400)
        ).body.codigo,
      ).toBe('VALIDACION');
    });
  });

  describe('POST /ia/tts', () => {
    it('sin token: 401; sin empresa: 403 EMPRESA_NO_ELEGIDA; contador: 403 SIN_PERMISO sin gastar', async () => {
      await a.http().post('/ia/tts').send({ texto: 'Hola' }).expect(401);
      const sinEmpresa = await a.registrar();
      expect(
        (await ttsError(sinEmpresa.tokenAcceso, { texto: 'Hola' }).expect(403))
          .body.codigo,
      ).toBe('EMPRESA_NO_ELEGIDA');
      expect(
        (await ttsError(contadorA.tokenAcceso, { texto: 'Hola' }).expect(403))
          .body.codigo,
      ).toBe('SIN_PERMISO');
      expect(
        await a.prisma.consumoIa.count({
          where: { usuarioId: contadorA.usuario.id },
        }),
      ).toBe(0);
    });

    it.each([
      ['sin texto', {}, 'texto'],
      ['texto en blanco', { texto: '   ' }, 'texto'],
      ['texto de más', { texto: 'a'.repeat(MAXIMOS_IA.tts + 1) }, 'texto'],
      ['voz fuera de la lista', { texto: 'Hola', voz: 'Alexa' }, 'voz'],
      ['velocidad 0.1', { texto: 'Hola', velocidad: 0.1 }, 'velocidad'],
      ['velocidad 3', { texto: 'Hola', velocidad: 3 }, 'velocidad'],
      [
        'tenantId en el cuerpo',
        { texto: 'Hola', tenantId: randomUUID() },
        'tenantId',
      ],
    ])(
      '%s: 400 VALIDACION en el campo, sin gastar',
      async (_caso, cuerpo, campo) => {
        const antes = await a.prisma.consumoIa.count({
          where: { usuarioId: abogadoA.usuario.id },
        });
        const { body } = await ttsError(abogadoA.tokenAcceso, cuerpo).expect(
          400,
        );
        expect(body.codigo).toBe('VALIDACION');
        expect(body.campos).toHaveProperty(campo);
        expect(
          await a.prisma.consumoIa.count({
            where: { usuarioId: abogadoA.usuario.id },
          }),
        ).toBe(antes);
      },
    );

    it('texto de exactamente el máximo: 200', async () => {
      await tts(abogadoA.tokenAcceso, {
        texto: 'a'.repeat(MAXIMOS_IA.tts),
      }).expect(200);
    });

    it('sin voz ni velocidad: audio WAV con la voz y la velocidad del perfil', async () => {
      await cambiarVoz(abogadoA.tokenAcceso, {
        vozAsistente: 'Charon',
        velocidadVoz: 1.5,
      }).expect(200);
      const respuesta = await tts(abogadoA.tokenAcceso, {
        texto: 'El término es de diez días.',
      }).expect(200);
      expect(respuesta.headers['content-type']).toBe('audio/wav');
      expect(respuesta.headers['x-voz']).toBe('Charon');
      expect(respuesta.headers['x-velocidad-voz']).toBe('1.5');
      expect(respuesta.headers['cache-control']).toBe('no-store');
      expect(Number(respuesta.headers['x-duracion-audio-ms'])).toBeGreaterThan(
        0,
      );
      expect(Number(respuesta.headers['x-tokens-usados'])).toBeGreaterThan(0);

      const wav = respuesta.body as Buffer;
      expect(Number(respuesta.headers['content-length'])).toBe(wav.length);
      expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
      expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
      expect(wav.readUInt32LE(24)).toBe(24_000);
      expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
    });

    it('voz y velocidad en el cuerpo mandan sobre el perfil', async () => {
      const respuesta = await tts(abogadoA.tokenAcceso, {
        texto: 'Hola',
        voz: 'Zephyr',
        velocidad: 0.8,
      }).expect(200);
      expect(respuesta.headers['x-voz']).toBe('Zephyr');
      expect(respuesta.headers['x-velocidad-voz']).toBe('0.8');
    });

    it('registra el consumo (sintetizar_voz) en la empresa del token y la bitácora sin el texto', async () => {
      const persona = await a.miembroCon(
        empresaA,
        'abogado',
        'Abogada del consumo',
      );
      await tts(persona.tokenAcceso, { texto: TEXTO_SENSIBLE }).expect(200);

      const consumos = await a.prisma.consumoIa.findMany({
        where: { usuarioId: persona.usuario.id },
      });
      expect(consumos).toEqual([
        expect.objectContaining({
          tenantId: empresaA.id,
          operacion: 'sintetizar_voz',
          proveedor: 'simulado',
          modelo: 'simulado-tts-1',
        }),
      ]);
      const [evento] = await a.auditoria('ia.sintetizar_voz', consumos[0].id);
      expect(evento).toMatchObject({
        tenantId: empresaA.id,
        actorId: persona.usuario.id,
        detalle: expect.objectContaining({
          voz: 'Kore',
          velocidad: 1,
          caracteresEntrada: TEXTO_SENSIBLE.length,
        }),
      });
      expect(JSON.stringify([consumos, evento])).not.toMatch(
        /Pérez|1712345678/,
      );

      // Aparece en el consumo del mes de A, y no en el de B.
      const deA = await a
        .con(a.http().get('/ia/consumo'), empresaA.admin.tokenAcceso)
        .expect(200);
      expect(
        deA.body.porOperacion.find(
          (o: { operacion: string }) => o.operacion === 'sintetizar_voz',
        ).peticiones,
      ).toBeGreaterThan(0);
      const deB = await a
        .con(a.http().get('/ia/consumo'), empresaB.admin.tokenAcceso)
        .expect(200);
      expect(deB.body.peticiones).toBe(0);
    });

    it('límite por minuto (compartido con el chat): 429 DEMASIADOS_INTENTOS con Retry-After', async () => {
      const persona = await a.miembroCon(
        empresaA,
        'abogado',
        `Abogada ${randomUUID().slice(0, 4)}`,
      );
      // IA_LIMITE_USUARIO_POR_MINUTO por defecto: 10.
      for (let i = 0; i < 10; i++) {
        await tts(persona.tokenAcceso, { texto: `Frase ${i}` }).expect(200);
      }
      const { body, headers } = await ttsError(persona.tokenAcceso, {
        texto: 'Una más',
      }).expect(429);
      expect(body.codigo).toBe('DEMASIADOS_INTENTOS');
      expect(Number(headers['retry-after'])).toBeGreaterThan(0);
    });
  });

  describe('Gemini contra un servidor falso', () => {
    let servidor: Server;
    let url: string;
    let modo: 'audio' | 'cuota' | 'saturado' | 'caido' | 'sin_audio' = 'audio';
    let ultimoCuerpo: Record<string, unknown> | null = null;
    let ultimaClave: string | undefined;
    const PCM = Buffer.alloc(4_800); // 100 ms a 24 kHz

    beforeAll(async () => {
      servidor = createServer((peticion, respuesta) => {
        const partes: Buffer[] = [];
        peticion.on('data', (p: Buffer) => partes.push(p));
        peticion.on('end', () => {
          ultimoCuerpo = JSON.parse(Buffer.concat(partes).toString()) as Record<
            string,
            unknown
          >;
          ultimaClave = peticion.headers['x-goog-api-key'] as
            string | undefined;
          const json = (
            status: number,
            cuerpo: unknown,
            extra: Record<string, string> = {},
          ) =>
            respuesta
              .writeHead(status, {
                'content-type': 'application/json',
                ...extra,
              })
              .end(JSON.stringify(cuerpo));
          if (modo === 'audio') {
            json(200, {
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        inlineData: {
                          mimeType: 'audio/L16;codec=pcm;rate=24000',
                          data: PCM.toString('base64'),
                        },
                      },
                    ],
                  },
                },
              ],
              usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 },
            });
          } else if (modo === 'cuota') {
            json(
              429,
              { error: { status: 'RESOURCE_EXHAUSTED' } },
              { 'retry-after': '30' },
            );
          } else if (modo === 'saturado') {
            json(503, { error: { status: 'UNAVAILABLE' } });
          } else if (modo === 'sin_audio') {
            json(200, { candidates: [{ finishReason: 'OTHER' }] });
          } else {
            json(500, { error: { message: 'boom' } });
          }
        });
      });
      await new Promise<void>((listo) =>
        servidor.listen(0, '127.0.0.1', listo),
      );
      url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1beta`;
    });
    afterAll(async () => {
      servidor.closeAllConnections();
      await new Promise((listo) => servidor.close(listo));
    });

    /** La app sigue igual; solo la voz pasa a ser la real contra el servidor falso. */
    async function conGemini(fn: () => Promise<void>) {
      const proveedor = a.app.get<ProveedorVoz>(PROVEEDOR_VOZ);
      const real = new ProveedorVozGemini({
        apiKey: 'clave-falsa',
        baseUrl: url,
        modelo: 'modelo-tts-falso',
        tiempoMaximoMs: 2_000,
      });
      const espia = jest
        .spyOn(proveedor, 'sintetizar')
        .mockImplementation((p) => real.sintetizar(p));
      try {
        await fn();
      } finally {
        espia.mockRestore();
      }
    }

    it('audio de Gemini: lo pide con AUDIO y la voz, y lo entrega como WAV', async () => {
      modo = 'audio';
      await conGemini(async () => {
        const respuesta = await tts(abogadoA.tokenAcceso, {
          texto: 'Hola',
          voz: 'Puck',
        }).expect(200);
        const wav = respuesta.body as Buffer;
        expect(wav.length).toBe(44 + PCM.length);
        expect(respuesta.headers['x-duracion-audio-ms']).toBe('100');
        expect(respuesta.headers['x-tokens-usados']).toBe('10');
      });
      expect(ultimaClave).toBe('clave-falsa');
      expect(ultimoCuerpo).toMatchObject({
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
          },
        },
      });
    });

    it.each([
      ['cuota agotada (429)', 'cuota', 503, 'IA_CUOTA_AGOTADA', '30'],
      ['modelo saturado (503)', 'saturado', 503, 'IA_NO_DISPONIBLE', '10'],
      [
        'error del proveedor (500)',
        'caido',
        502,
        'IA_ERROR_PROVEEDOR',
        undefined,
      ],
      [
        'respuesta sin audio',
        'sin_audio',
        502,
        'IA_ERROR_PROVEEDOR',
        undefined,
      ],
    ] as const)(
      '%s: %i %s, sin registrar consumo',
      async (_caso, m, status, codigo, retryAfter) => {
        modo = m;
        const persona = await a.miembroCon(
          empresaA,
          'abogado',
          `Abogada ${randomUUID().slice(0, 4)}`,
        );
        await conGemini(async () => {
          const { body, headers } = await ttsError(persona.tokenAcceso, {
            texto: 'Hola',
          }).expect(status);
          expect(body.codigo).toBe(codigo);
          expect(headers['retry-after']).toBe(retryAfter);
          expect(JSON.stringify(body)).not.toContain('clave-falsa');
        });
        expect(
          await a.prisma.consumoIa.count({
            where: { usuarioId: persona.usuario.id },
          }),
        ).toBe(0);
      },
    );
  });
});

describe('Voz del asistente sin clave de Gemini (e2e)', () => {
  let a: AyudasEmpresa;
  let empresa: Empresa;

  beforeAll(async () => {
    // El mismo entorno, pero sin IA_MOCK ni IA_API_KEY: como un servidor sin clave.
    a = await AyudasEmpresa.iniciar(DOMINIO_SIN_CLAVE, (m) =>
      m.overrideProvider(PROVEEDOR_VOZ).useFactory({
        inject: [ENTORNO],
        factory: (entorno: Entorno) =>
          crearProveedorVoz({
            ...entorno,
            IA_MOCK: false,
            IA_API_KEY: undefined,
          }),
      }),
    );
    empresa = await a.empresaNueva('Estudio sin clave (voz)');
  });
  afterAll(() => a.limpiarYCerrar());

  it('la API arranca y responde; POST /ia/tts da 503 IA_VOZ_NO_DISPONIBLE sin gastar', async () => {
    await a.http().get('/health/live').expect(200);
    const { body } = await a
      .con(a.http().post('/ia/tts'), empresa.admin.tokenAcceso)
      .send({ texto: 'Hola' })
      .expect(503);
    expect(body.codigo).toBe('IA_VOZ_NO_DISPONIBLE');
    expect(
      await a.prisma.consumoIa.count({ where: { tenantId: empresa.id } }),
    ).toBe(0);
    // Las preferencias siguen funcionando: no dependen de la clave.
    await a
      .con(a.http().patch('/users/me/voice'), empresa.admin.tokenAcceso)
      .send({ vozAsistente: 'Leda' })
      .expect(200);
  });
});
