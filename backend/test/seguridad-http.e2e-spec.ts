import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { AlmacenLimites } from './../src/comun/limite/almacen-limites';
import { configurarSeguridadHttp } from './../src/comun/seguridad/seguridad-http';
import { type Entorno, ENTORNO, validarEntorno } from './../src/config/entorno';
import { RedisService } from './../src/redis/redis.service';
import { montarSwagger } from './../src/swagger';

// B12: helmet, CORS y límite global, con la app armada igual que en main.ts.
// Estas apps cuentan el límite en memoria (sin REDIS_URL): con Redis, las
// demás suites que corren en paralelo desde 127.0.0.1 sumarían a la misma
// cuenta. El almacén con Redis real se prueba aparte, con claves propias.

const LAN = 'http://192.168.11.5:8081';
const AJENO = 'https://malicioso.example';
const PANEL = 'https://app.leggal.ai';

async function crearApp(
  cambios: Partial<Entorno>,
  swagger = false,
): Promise<INestApplication<App>> {
  const entorno: Entorno = {
    ...validarEntorno(process.env),
    REDIS_URL: undefined,
    ...cambios,
  };
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ENTORNO)
    .useValue(entorno)
    .compile();
  const app = modulo.createNestApplication<INestApplication<App>>({
    logger: false,
  });
  configurarSeguridadHttp(app, entorno);
  if (swagger) montarSwagger(app, 'development');
  await app.init();
  return app;
}

describe('B12: seguridad HTTP (e2e)', () => {
  describe('Cabeceras (helmet)', () => {
    let app: INestApplication<App>;
    beforeAll(async () => {
      app = await crearApp({}, true);
    });
    afterAll(() => app.close());

    it('la API manda las cabeceras de seguridad y oculta X-Powered-By', async () => {
      const { headers } = await request(app.getHttpServer())
        .get('/health/live')
        .expect(200);
      expect(headers['x-powered-by']).toBeUndefined();
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['x-frame-options']).toBe('SAMEORIGIN');
      expect(headers['strict-transport-security']).toContain('max-age=');
      expect(headers['referrer-policy']).toBe('no-referrer');
      expect(headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(headers['content-security-policy']).toBe(
        "default-src 'none';frame-ancestors 'none'",
      );
    });

    it('también en los errores (404)', async () => {
      const { headers } = await request(app.getHttpServer())
        .get('/no-existe')
        .expect(404);
      expect(headers['x-powered-by']).toBeUndefined();
      expect(headers['content-security-policy']).toContain(
        "default-src 'none'",
      );
    });

    it('Swagger (solo desarrollo) recibe una política que le deja cargar sus scripts', async () => {
      const { headers } = await request(app.getHttpServer())
        .get('/docs')
        .expect(200);
      expect(headers['content-security-policy']).toContain("script-src 'self'");
      expect(headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('CORS en desarrollo', () => {
    let app: INestApplication<App>;
    beforeAll(async () => {
      app = await crearApp({ NODE_ENV: 'development', CORS_ORIGENES: [] });
    });
    afterAll(() => app.close());

    it('acepta Expo web desde la red local y expone Retry-After', async () => {
      const { headers } = await request(app.getHttpServer())
        .get('/health/live')
        .set('Origin', LAN)
        .expect(200);
      expect(headers['access-control-allow-origin']).toBe(LAN);
      expect(headers['access-control-expose-headers']).toBe(
        'Retry-After,X-Voz,X-Velocidad-Voz,X-Duracion-Audio-Ms,X-Tokens-Usados',
      );
      expect(headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('preflight permitido: métodos y cabeceras de la app', async () => {
      const { headers } = await request(app.getHttpServer())
        .options('/auth/me')
        .set('Origin', LAN)
        .set('Access-Control-Request-Method', 'GET')
        .set('Access-Control-Request-Headers', 'authorization')
        .expect(204);
      expect(headers['access-control-allow-origin']).toBe(LAN);
      expect(headers['access-control-allow-headers']).toContain(
        'Authorization',
      );
    });

    it('un origen ajeno no recibe Access-Control-Allow-Origin (el navegador corta)', async () => {
      const simple = await request(app.getHttpServer())
        .get('/health/live')
        .set('Origin', AJENO);
      expect(simple.headers['access-control-allow-origin']).toBeUndefined();
      const preflight = await request(app.getHttpServer())
        .options('/auth/me')
        .set('Origin', AJENO)
        .set('Access-Control-Request-Method', 'GET');
      expect(preflight.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('sin Origin (la app nativa, curl) funciona igual', async () => {
      await request(app.getHttpServer()).get('/health/live').expect(200);
    });
  });

  describe('CORS en producción', () => {
    let app: INestApplication<App>;
    beforeAll(async () => {
      app = await crearApp({ NODE_ENV: 'production', CORS_ORIGENES: [PANEL] });
    });
    afterAll(() => app.close());

    it('solo los orígenes de CORS_ORIGENES: ni la red local ni uno ajeno', async () => {
      const servidor = app.getHttpServer();
      const permitido = await request(servidor)
        .get('/health/live')
        .set('Origin', PANEL);
      expect(permitido.headers['access-control-allow-origin']).toBe(PANEL);
      for (const origen of [LAN, 'http://localhost:8081', AJENO]) {
        const { headers } = await request(servidor)
          .get('/health/live')
          .set('Origin', origen);
        expect(headers['access-control-allow-origin']).toBeUndefined();
      }
    });
  });

  describe('Límite global', () => {
    let app: INestApplication<App>;
    beforeAll(async () => {
      app = await crearApp({ LIMITE_PETICIONES_POR_MINUTO: 5 });
    });
    afterAll(() => app.close());

    it('suma todas las rutas por IP; la sexta responde 429 con Retry-After', async () => {
      const http = () => request(app.getHttpServer());
      // Rutas distintas: el límite es uno para toda la API, no por ruta.
      await http().get('/').expect(200);
      await http().get('/health/ready');
      await http().get('/usuarios/disponible').expect(401);
      await http().get('/auth/me').expect(401);
      await http().post('/auth/login').send({}).expect(400);

      // Una ruta que no existe no pasa por los guards: no cuenta ni se bloquea.
      await http().get('/no-existe').expect(404);

      const bloqueada = await http().get('/').expect(429);
      expect(bloqueada.body).toEqual({
        codigo: 'DEMASIADOS_INTENTOS',
        mensaje: expect.any(String),
        campos: null,
      });
      const espera = Number(bloqueada.headers['retry-after']);
      expect(espera).toBeGreaterThan(0);
      expect(espera).toBeLessThanOrEqual(60);
    });

    it('/health/live no cuenta: Docker nunca recibe un 429', async () => {
      for (let i = 0; i < 10; i++) {
        await request(app.getHttpServer()).get('/health/live').expect(200);
      }
    });
  });

  describe('Almacén del límite con Redis real', () => {
    let app: INestApplication<App>;
    beforeAll(async () => {
      const modulo = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = modulo.createNestApplication<INestApplication<App>>();
      await app.init();
    });
    afterAll(() => app.close());

    it('cuenta en Redis, bloquea al pasar el límite y la clave vence sola', async () => {
      const almacen = app.get(AlmacenLimites);
      const redis = app.get(RedisService).cliente!;
      // Espera a que Redis termine de conectarse.
      for (let i = 0; i < 40 && redis.status !== 'ready'; i++) {
        await new Promise((r) => setTimeout(r, 50));
      }
      const clave = `prueba-b12:${randomUUID()}`;
      const sumar = () =>
        almacen.increment(clave, 60_000, 2, 60_000, 'default');
      expect((await sumar()).isBlocked).toBe(false);
      expect((await sumar()).isBlocked).toBe(false);
      const tercera = await sumar();
      expect(tercera).toMatchObject({ totalHits: 3, isBlocked: true });
      expect(tercera.timeToBlockExpire).toBeGreaterThan(0);
      const ttl = await redis.pttl(`limite:${clave}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(60_000);
      await redis.del(`limite:${clave}`);
    });
  });
});
