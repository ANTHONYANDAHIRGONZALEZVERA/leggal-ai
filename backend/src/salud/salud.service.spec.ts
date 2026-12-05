import { Logger } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { SaludService } from './salud.service';

const nunca = () => new Promise<never>(() => undefined);

function servicio({
  base = () => Promise.resolve([{ '?column?': 1 }]),
  ping = (() => Promise.resolve('PONG')) as (() => Promise<string>) | null,
  esperaMs = 50,
} = {}) {
  const prisma = { $queryRaw: jest.fn(base) } as unknown as PrismaService;
  const redis = {
    cliente: ping ? { ping: jest.fn(ping) } : null,
  } as unknown as RedisService;
  return new SaludService(prisma, redis, esperaMs);
}

describe('SaludService (B21)', () => {
  let aviso: jest.SpyInstance;
  beforeEach(() => {
    aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => jest.restoreAllMocks());

  it('vivo: ok con la hora, sin consultar nada', () => {
    const salud = servicio({
      base: () => Promise.reject(new Error('no debería consultarse')),
    });
    const respuesta = salud.vivo();
    expect(respuesta.status).toBe('ok');
    expect(Number.isNaN(Date.parse(respuesta.timestamp))).toBe(false);
  });

  it('listo: ok con PostgreSQL y Redis respondiendo', async () => {
    expect(await servicio().listo()).toMatchObject({
      status: 'ok',
      componentes: { baseDatos: 'ok', redis: 'ok' },
    });
  });

  it('listo: sin REDIS_URL, Redis no cuenta como falla', async () => {
    expect(await servicio({ ping: null }).listo()).toMatchObject({
      status: 'ok',
      componentes: { baseDatos: 'ok', redis: 'no_configurado' },
    });
  });

  it('listo: error si la base falla, sin el mensaje en la respuesta', async () => {
    const respuesta = await servicio({
      base: () =>
        Promise.reject(new Error('password authentication failed for leggal')),
    }).listo();
    expect(respuesta).toMatchObject({
      status: 'error',
      componentes: { baseDatos: 'error', redis: 'ok' },
    });
    expect(JSON.stringify(respuesta)).not.toContain('password');
    // El detalle queda solo en el log del servidor.
    expect(aviso).toHaveBeenCalledWith(
      expect.stringContaining('PostgreSQL no está listo'),
    );
  });

  it('listo: error si Redis está configurado y no responde', async () => {
    expect(
      await servicio({
        ping: () => Promise.reject(new Error('Connection is closed.')),
      }).listo(),
    ).toMatchObject({
      status: 'error',
      componentes: { baseDatos: 'ok', redis: 'error' },
    });
  });

  it('listo: un componente colgado se corta al tiempo máximo', async () => {
    const inicio = Date.now();
    const respuesta = await servicio({ base: nunca, ping: nunca }).listo();
    expect(Date.now() - inicio).toBeLessThan(1_000);
    expect(respuesta.componentes).toEqual({
      baseDatos: 'error',
      redis: 'error',
    });
  });
});
