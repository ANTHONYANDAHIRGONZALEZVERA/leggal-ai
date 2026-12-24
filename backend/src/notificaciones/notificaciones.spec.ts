import { Logger } from '@nestjs/common';
import { validarEntorno } from '../config/entorno';
import type { PrismaService } from '../prisma/prisma.service';
import { esquemaTokenPush } from '../usuarios/esquemas';
import { avisoSolicitud } from './avisos';
import { crearTransportePush } from './notificaciones.module';
import { NotificacionesService } from './notificaciones.service';
import {
  type AvisoPush,
  NO_REGISTRADO,
  TransporteConsola,
  TransporteExpo,
  TransporteMemoria,
  type TransportePush,
} from './transportes';

const BASE = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  JWT_SECRETO: 'x'.repeat(32),
  VERSION_TERMINOS: '1.0',
  VERSION_PRIVACIDAD: '1.0',
  // En producción es obligatorio (B32).
  GOOGLE_CLIENT_ID: 'prueba.apps.googleusercontent.com',
  // En producción también es obligatoria (src/ia).
  IA_API_KEY: 'clave-de-prueba',
};

const token = (n: number) => `ExponentPushToken[tok${n}]`;
const aviso = (n: number): AvisoPush => ({
  para: token(n),
  titulo: 'Solicitud aprobada',
  cuerpo: 'ACCONS S.A.S. aprobó tu solicitud.',
  datos: { tipo: 'solicitud', id: 'sol-1', estado: 'aprobada' },
});

const respuestaExpo = (data: unknown[], status = 200) =>
  new Response(JSON.stringify({ data }), { status });

describe('Formato del token push', () => {
  it.each([
    'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
    'ExpoPushToken[AbC-12_z]',
    '  ExponentPushToken[abc]  ',
  ])('acepta %s', (valor) => {
    expect(
      esquemaTokenPush.safeParse({ token: valor, plataforma: 'android' })
        .success,
    ).toBe(true);
  });

  it.each([
    'ExponentPushToken[]',
    'ExponentPushToken[abc] extra',
    'ExponentPushToken[a"b]',
    'fcm:abcdef',
    `ExponentPushToken[${'a'.repeat(300)}]`,
    '',
  ])('rechaza %j', (valor) => {
    expect(
      esquemaTokenPush.safeParse({ token: valor, plataforma: 'ios' }).success,
    ).toBe(false);
  });

  it('solo android o ios, y sin campos de más', () => {
    const ok = { token: token(1), plataforma: 'android' };
    expect(
      esquemaTokenPush.safeParse({ ...ok, plataforma: 'web' }).success,
    ).toBe(false);
    expect(esquemaTokenPush.safeParse({ ...ok, usuarioId: 'x' }).success).toBe(
      false,
    );
  });
});

describe('Textos de los avisos', () => {
  it('aprobada y rechazada: solo la empresa y el resultado; datos con tipo e id', () => {
    expect(avisoSolicitud('ACCONS S.A.S.', 'sol-1', 'aprobada')).toEqual({
      titulo: 'Solicitud aprobada',
      cuerpo:
        'ACCONS S.A.S. aprobó tu solicitud. Ya puedes trabajar con tu equipo.',
      datos: { tipo: 'solicitud', id: 'sol-1', estado: 'aprobada' },
    });
    expect(avisoSolicitud('ACCONS S.A.S.', 'sol-1', 'rechazada')).toMatchObject(
      {
        cuerpo: 'Tu solicitud a ACCONS S.A.S. no fue aprobada.',
        datos: { estado: 'rechazada' },
      },
    );
  });
});

describe('Transporte de Expo', () => {
  afterEach(() => jest.restoreAllMocks());

  it('envía a exp.host con el canal de Android y lee los tickets', async () => {
    const fetchFalso = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      respuestaExpo([
        { status: 'ok', id: 'a' },
        { status: 'error', message: 'x', details: { error: NO_REGISTRADO } },
      ]),
    );
    const resultados = await new TransporteExpo('clave-expo').enviar([
      aviso(1),
      aviso(2),
    ]);
    expect(resultados).toEqual([
      { token: token(1), ok: true },
      { token: token(2), ok: false, error: NO_REGISTRADO },
    ]);
    const [url, opciones] = fetchFalso.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://exp.host/--/api/v2/push/send');
    expect(opciones.headers).toMatchObject({
      Authorization: 'Bearer clave-expo',
    });
    expect(JSON.parse(opciones.body as string)[0]).toEqual({
      to: token(1),
      title: 'Solicitud aprobada',
      body: 'ACCONS S.A.S. aprobó tu solicitud.',
      data: { tipo: 'solicitud', id: 'sol-1', estado: 'aprobada' },
      sound: 'default',
      channelId: 'avisos',
    });
  });

  it('sin EXPO_ACCESS_TOKEN no manda Authorization', async () => {
    const fetchFalso = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(respuestaExpo([{ status: 'ok' }]));
    await new TransporteExpo().enviar([aviso(1)]);
    const [, opciones] = fetchFalso.mock.calls[0] as [string, RequestInit];
    expect(opciones.headers).not.toHaveProperty('Authorization');
  });

  it('parte en lotes de 100', async () => {
    const fetchFalso = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((_url, opciones) =>
        Promise.resolve(
          respuestaExpo(
            (JSON.parse(opciones!.body as string) as unknown[]).map(() => ({
              status: 'ok',
            })),
          ),
        ),
      );
    const avisos = Array.from({ length: 205 }, (_, i) => aviso(i));
    const resultados = await new TransporteExpo().enviar(avisos);
    expect(fetchFalso).toHaveBeenCalledTimes(3);
    expect(resultados).toHaveLength(205);
    expect(resultados.every((r) => r.ok)).toBe(true);
  });

  it('una respuesta que no es 2xx es un error, sin el cuerpo', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(token(1), { status: 500 }));
    await expect(new TransporteExpo().enviar([aviso(1)])).rejects.toThrow(
      /^Expo respondió 500$/,
    );
  });

  it.each([
    [{}, TransporteConsola],
    [{ NOTIFICACIONES_TRANSPORTE: 'memoria' }, TransporteMemoria],
    [{ NOTIFICACIONES_TRANSPORTE: 'expo' }, TransporteExpo],
  ])('elige el transporte según el entorno: %j', (variables, clase) => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    expect(
      crearTransportePush(validarEntorno({ ...BASE, ...variables })),
    ).toBeInstanceOf(clase);
  });

  it('en producción es expo por defecto y no arranca con consola', () => {
    const produccion = {
      ...BASE,
      NODE_ENV: 'production',
      RESEND_API_KEY: 're_x',
    };
    expect(crearTransportePush(validarEntorno(produccion))).toBeInstanceOf(
      TransporteExpo,
    );
    expect(() =>
      validarEntorno({ ...produccion, NOTIFICACIONES_TRANSPORTE: 'consola' }),
    ).toThrow(
      'NOTIFICACIONES_TRANSPORTE: en producción tiene que ser expo (no consola)',
    );
  });
});

describe('NotificacionesService.avisar', () => {
  const prismaFalso = (tokens: string[]) => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      tokenPush: {
        findMany: jest
          .fn()
          .mockResolvedValue(tokens.map((t) => ({ token: t }))),
        updateMany,
      },
    } as unknown as PrismaService;
    return { prisma, updateMany };
  };
  const contenido = avisoSolicitud('ACCONS S.A.S.', 'sol-1', 'aprobada');

  it('avisa a cada teléfono activo y da de baja los DeviceNotRegistered', async () => {
    const { prisma, updateMany } = prismaFalso([token(1), token(2)]);
    const memoria = new TransporteMemoria();
    memoria.noRegistrados.add(token(2));
    await new NotificacionesService(prisma, memoria).avisar('usr-1', contenido);
    expect(memoria.enviados.map((a) => a.para)).toEqual([token(1), token(2)]);
    expect(updateMany).toHaveBeenCalledWith({
      where: { token: { in: [token(2)] } },
      data: { activo: false },
    });
  });

  it('sin teléfonos no llama a Expo', async () => {
    const { prisma } = prismaFalso([]);
    const enviar = jest.fn();
    const transporte: TransportePush = { enviar };
    await new NotificacionesService(prisma, transporte).avisar(
      'usr-1',
      contenido,
    );
    expect(enviar).not.toHaveBeenCalled();
  });

  it('si Expo falla no lanza, y otros errores no dan de baja el token', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { prisma, updateMany } = prismaFalso([token(1)]);
    const caido = { enviar: jest.fn().mockRejectedValue(new Error('caído')) };
    await expect(
      new NotificacionesService(prisma, caido).avisar('usr-1', contenido),
    ).resolves.toBeUndefined();

    const limitado = {
      enviar: jest
        .fn()
        .mockResolvedValue([
          { token: token(1), ok: false, error: 'MessageRateExceeded' },
        ]),
    };
    await new NotificacionesService(prisma, limitado).avisar(
      'usr-1',
      contenido,
    );
    expect(updateMany).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });
});
