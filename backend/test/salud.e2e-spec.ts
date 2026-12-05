import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';
import { RedisService } from './../src/redis/redis.service';
import { ESPERA_SALUD_MS } from './../src/salud/salud.service';

// B21 contra PostgreSQL y Redis reales (docker compose up -d). Las fallas se
// simulan sobre los clientes de la app de prueba, sin apagar los contenedores
// que usan las demás suites en paralelo.

async function crearApp(): Promise<INestApplication<App>> {
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ESPERA_SALUD_MS)
    .useValue(300)
    .compile();
  const app = modulo.createNestApplication<INestApplication<App>>();
  await app.init();
  return app;
}

describe('B21: GET /health/live y /health/ready (e2e)', () => {
  let app: INestApplication<App>;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await crearApp();
  });
  afterAll(() => app.close());
  afterEach(() => jest.restoreAllMocks());

  it('live: 200 sin token, sin caché y sin detalles del servidor', async () => {
    const { body, headers } = await http().get('/health/live').expect(200);
    expect(Object.keys(body).sort()).toEqual(['status', 'timestamp']);
    expect(body.status).toBe('ok');
    expect(headers['cache-control']).toBe('no-store');
  });

  it('ready: 200 con PostgreSQL y Redis respondiendo de verdad', async () => {
    // Recién creada la app, Redis puede estar conectándose (y con las otras
    // suites en paralelo la base tarda más): ese 503 inicial es correcto.
    // Como un monitor, se reintenta hasta que quede lista.
    let respuesta = await http().get('/health/ready');
    for (let i = 0; i < 20 && respuesta.status !== 200; i++) {
      await new Promise((r) => setTimeout(r, 250));
      respuesta = await http().get('/health/ready');
    }
    const { body } = respuesta;
    expect(respuesta.status).toBe(200);
    expect(body).toEqual({
      status: 'ok',
      timestamp: expect.any(String),
      componentes: { baseDatos: 'ok', redis: 'ok' },
    });
  });

  it('ready: 503 si Redis no responde, mientras live sigue en 200', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const cliente = app.get(RedisService).cliente!;
    jest.spyOn(cliente, 'ping').mockRejectedValue(new Error('ECONNREFUSED'));

    const { body } = await http().get('/health/ready').expect(503);
    expect(body).toMatchObject({
      status: 'error',
      componentes: { baseDatos: 'ok', redis: 'error' },
    });
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
    await http().get('/health/live').expect(200);
  });

  it('ready: 503 si la consulta a la base falla, sin filtrar el error', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest
      .spyOn(app.get(PrismaService), '$queryRaw')
      .mockRejectedValue(
        new Error('password authentication failed for user "leggal"'),
      );

    const { body } = await http().get('/health/ready').expect(503);
    expect(body).toMatchObject({
      status: 'error',
      componentes: { baseDatos: 'error', redis: 'ok' },
    });
    expect(JSON.stringify(body)).not.toMatch(/password|leggal/);
  });

  it('ready: 503 a tiempo si la base se cuelga (no deja colgado al monitor)', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest
      .spyOn(app.get(PrismaService), '$queryRaw')
      .mockReturnValue(new Promise(() => undefined) as never);

    const inicio = Date.now();
    const { body } = await http().get('/health/ready').expect(503);
    expect(Date.now() - inicio).toBeLessThan(2_000);
    expect(body.componentes.baseDatos).toBe('error');
  });

  it('ready: con un Redis real apagado (puerto cerrado) también responde 503', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const original = process.env.REDIS_URL;
    process.env.REDIS_URL = 'redis://127.0.0.1:1';
    const sinRedis = await crearApp();
    try {
      const { body } = await request(sinRedis.getHttpServer())
        .get('/health/ready')
        .expect(503);
      expect(body.componentes).toEqual({ baseDatos: 'ok', redis: 'error' });
    } finally {
      process.env.REDIS_URL = original;
      await sinRedis.close();
    }
  });
});
