import { Logger } from '@nestjs/common';
import { validarEntorno } from '../../config/entorno';
import type { RedisService } from '../../redis/redis.service';
import { AlmacenLimites } from '../limite/almacen-limites';
import { origenPermitido } from './origenes';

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
const PRODUCCION = { ...BASE, NODE_ENV: 'production', RESEND_API_KEY: 're_x' };

describe('Orígenes de CORS (B12)', () => {
  it.each([
    'http://localhost:8081',
    'http://127.0.0.1:19006',
    'http://192.168.11.5:8081',
    'http://10.0.0.20:8081',
    'http://172.20.1.4:8081',
  ])('en desarrollo acepta %s (Expo web en la PC o la red local)', (origen) => {
    expect(origenPermitido(origen, [], false)).toBe(true);
  });

  it.each([
    'https://malicioso.example',
    'http://192.168.11.5.malicioso.example',
    'http://localhost.malicioso.example',
    'http://172.32.0.1:8081',
    'null',
  ])('en desarrollo rechaza %s', (origen) => {
    expect(origenPermitido(origen, [], false)).toBe(false);
  });

  it('en producción solo la lista: ni localhost ni la red local', () => {
    const lista = ['https://app.leggal.ai'];
    expect(origenPermitido('https://app.leggal.ai', lista, true)).toBe(true);
    expect(origenPermitido('http://localhost:8081', lista, true)).toBe(false);
    expect(origenPermitido('http://192.168.1.2:8081', lista, true)).toBe(false);
    expect(origenPermitido('https://app.leggal.ai.evil.io', lista, true)).toBe(
      false,
    );
  });
});

describe('Variables de seguridad HTTP (B12)', () => {
  it('CORS_ORIGENES: lista separada por comas, sin espacios ni barra final', () => {
    expect(
      validarEntorno({
        ...BASE,
        CORS_ORIGENES: ' https://app.leggal.ai/ , http://localhost:8081',
      }).CORS_ORIGENES,
    ).toEqual(['https://app.leggal.ai', 'http://localhost:8081']);
    expect(validarEntorno(BASE).CORS_ORIGENES).toEqual([]);
  });

  it.each([
    '*',
    'https://app.leggal.ai/ruta',
    'app.leggal.ai',
    'https://*.leggal.ai',
  ])('CORS_ORIGENES rechaza %j', (valor) => {
    expect(() => validarEntorno({ ...BASE, CORS_ORIGENES: valor })).toThrow(
      'CORS_ORIGENES',
    );
  });

  it('en producción los orígenes tienen que ser https', () => {
    expect(() =>
      validarEntorno({ ...PRODUCCION, CORS_ORIGENES: 'http://app.leggal.ai' }),
    ).toThrow('CORS_ORIGENES: en producción solo orígenes https://');
    expect(
      validarEntorno({ ...PRODUCCION, CORS_ORIGENES: 'https://app.leggal.ai' })
        .CORS_ORIGENES,
    ).toEqual(['https://app.leggal.ai']);
  });

  it('límite y proxies por defecto, y validados', () => {
    const entorno = validarEntorno(BASE);
    expect(entorno.LIMITE_PETICIONES_POR_MINUTO).toBe(300);
    expect(entorno.PROXIES_DE_CONFIANZA).toBe(0);
    expect(() =>
      validarEntorno({ ...BASE, LIMITE_PETICIONES_POR_MINUTO: '0' }),
    ).toThrow('LIMITE_PETICIONES_POR_MINUTO');
    expect(() =>
      validarEntorno({ ...BASE, PROXIES_DE_CONFIANZA: '9' }),
    ).toThrow('PROXIES_DE_CONFIANZA');
  });
});

describe('AlmacenLimites (B12)', () => {
  afterEach(() => jest.restoreAllMocks());

  const conRedis = (evaluar: jest.Mock) => {
    const avisar = jest.fn();
    const redis = {
      cliente: { eval: evaluar },
      avisar,
    } as unknown as RedisService;
    return { almacen: new AlmacenLimites(redis), avisar };
  };

  it('con Redis: bloquea al pasar el límite y da los segundos que faltan', async () => {
    const { almacen } = conRedis(
      jest
        .fn()
        .mockResolvedValueOnce([2, 40_100])
        .mockResolvedValueOnce([3, 39_000]),
    );
    expect(await almacen.increment('k', 60_000, 2, 60_000, 'default')).toEqual({
      totalHits: 2,
      timeToExpire: 41,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(await almacen.increment('k', 60_000, 2, 60_000, 'default')).toEqual({
      totalHits: 3,
      timeToExpire: 39,
      isBlocked: true,
      timeToBlockExpire: 39,
    });
    almacen.onApplicationShutdown();
  });

  it('si Redis falla, cuenta en memoria y avisa en el log (el límite sigue activo)', async () => {
    const { almacen, avisar } = conRedis(
      jest.fn().mockRejectedValue(new Error('Connection is closed.')),
    );
    const resultados = [];
    for (let i = 0; i < 3; i++) {
      resultados.push(
        await almacen.increment('k', 60_000, 2, 60_000, 'default'),
      );
    }
    expect(resultados.map((r) => r.isBlocked)).toEqual([false, false, true]);
    expect(avisar).toHaveBeenCalled();
    almacen.onApplicationShutdown();
  });

  it('sin REDIS_URL, en memoria', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const almacen = new AlmacenLimites({
      cliente: null,
    } as unknown as RedisService);
    const r = await almacen.increment('k', 60_000, 1, 60_000, 'default');
    expect(r.totalHits).toBe(1);
    expect(
      (await almacen.increment('k', 60_000, 1, 60_000, 'default')).isBlocked,
    ).toBe(true);
    almacen.onApplicationShutdown();
  });
});
