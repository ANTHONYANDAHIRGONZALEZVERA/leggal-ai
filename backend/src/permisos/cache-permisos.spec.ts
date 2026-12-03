import type { PrismaService } from '../prisma/prisma.service';
import type { RedisService } from '../redis/redis.service';
import { CachePermisos, claveCache, VIDA_ENTRADA_MS } from './cache-permisos';

// La caché con un Redis en memoria y una base falsa: corre en CI sin
// servicios. Las e2e (test/cache-permisos.e2e-spec.ts) la prueban con el
// Redis y el PostgreSQL de docker compose.
const EMPRESA = 'e-1';
const USUARIO = 'u-1';

/** Lo justo de ioredis que usa la caché, guardado en un Map. */
class RedisEnMemoria {
  readonly hashes = new Map<string, Map<string, string>>();
  falla = false;

  private hash(clave: string) {
    if (!this.hashes.has(clave)) this.hashes.set(clave, new Map());
    return this.hashes.get(clave)!;
  }

  hmget(clave: string, ...campos: string[]) {
    if (this.falla) return Promise.reject(new Error('ECONNREFUSED'));
    return Promise.resolve(
      campos.map((c) => this.hashes.get(clave)?.get(c) ?? null),
    );
  }

  multi() {
    const ops: (() => void)[] = [];
    const cadena = {
      hset: (clave: string, campo: string, valor: string) => {
        ops.push(() => this.hash(clave).set(campo, valor));
        return cadena;
      },
      hincrby: (clave: string, campo: string, n: number) => {
        ops.push(() =>
          this.hash(clave).set(
            campo,
            String(Number(this.hash(clave).get(campo) ?? 0) + n),
          ),
        );
        return cadena;
      },
      expire: () => cadena,
      exec: () => {
        if (this.falla) return Promise.reject(new Error('ECONNREFUSED'));
        ops.forEach((op) => op());
        return Promise.resolve([]);
      },
    };
    return cadena;
  }
}

function filaMembresia(estado = 'activa') {
  return {
    id: 'm-1',
    estado,
    rol: {
      id: 'r-1',
      clave: 'abogado',
      permisos: [
        { moduloClave: 'casos', nivel: 'editar' },
        { moduloClave: 'auditoria', nivel: 'ninguno' },
      ],
    },
  };
}

function armar(opciones: { conRedis?: boolean; estado?: string | null } = {}) {
  const redis = new RedisEnMemoria();
  const avisar = jest.fn();
  const findUnique = jest
    .fn()
    .mockImplementation(() =>
      Promise.resolve(
        opciones.estado === null ? null : filaMembresia(opciones.estado),
      ),
    );
  const cache = new CachePermisos(
    { membresia: { findUnique } } as unknown as PrismaService,
    {
      cliente: opciones.conRedis === false ? null : redis,
      avisar,
    } as unknown as RedisService,
  );
  return { cache, redis, findUnique, avisar };
}

const ESPERADO = {
  membresiaId: 'm-1',
  rolId: 'r-1',
  rolClave: 'abogado',
  permisos: { casos: 'editar', auditoria: 'ninguno' },
};

describe('CachePermisos (B43)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('la primera vez lee la base; la segunda sale de Redis', async () => {
    const { cache, findUnique } = armar();
    expect(await cache.obtener(EMPRESA, USUARIO)).toEqual(ESPERADO);
    expect(await cache.obtener(EMPRESA, USUARIO)).toEqual(ESPERADO);
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId_usuarioId: { tenantId: EMPRESA, usuarioId: USUARIO },
        },
      }),
    );
  });

  it('invalidar la empresa obliga a leer la base otra vez', async () => {
    const { cache, findUnique, redis } = armar();
    await cache.obtener(EMPRESA, USUARIO);
    await cache.invalidar(EMPRESA);
    expect(redis.hashes.get(claveCache(EMPRESA))?.get('version')).toBe('1');
    await cache.obtener(EMPRESA, USUARIO);
    expect(findUnique).toHaveBeenCalledTimes(2);
    // Y con la versión nueva vuelve a servir desde Redis.
    await cache.obtener(EMPRESA, USUARIO);
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it('carrera: si se invalida mientras se lee la base, lo leído no se usa después', async () => {
    const { cache, findUnique } = armar();
    // El cambio se confirma (e invalida) justo mientras esta lectura está en
    // la base: lo que vuelve puede ser el dato viejo.
    findUnique.mockImplementationOnce(async () => {
      await cache.invalidar(EMPRESA);
      return filaMembresia();
    });
    await cache.obtener(EMPRESA, USUARIO);
    await cache.obtener(EMPRESA, USUARIO);
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it(`una entrada de más de ${VIDA_ENTRADA_MS / 1000} s se descarta aunque nadie invalide`, async () => {
    const { cache, findUnique } = armar();
    const ahora = Date.now();
    const reloj = jest.spyOn(Date, 'now').mockReturnValue(ahora);
    await cache.obtener(EMPRESA, USUARIO);
    reloj.mockReturnValue(ahora + VIDA_ENTRADA_MS - 1);
    await cache.obtener(EMPRESA, USUARIO);
    expect(findUnique).toHaveBeenCalledTimes(1);
    reloj.mockReturnValue(ahora + VIDA_ENTRADA_MS);
    await cache.obtener(EMPRESA, USUARIO);
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it.each(['en_espera', 'suspendida', 'rechazada', 'cancelada', null])(
    'membresía %s: null y no se guarda (siempre se consulta la base)',
    async (estado) => {
      const { cache, findUnique, redis } = armar({ estado });
      expect(await cache.obtener(EMPRESA, USUARIO)).toBeNull();
      expect(await cache.obtener(EMPRESA, USUARIO)).toBeNull();
      expect(findUnique).toHaveBeenCalledTimes(2);
      expect(redis.hashes.get(claveCache(EMPRESA))?.has(USUARIO)).toBeFalsy();
    },
  );

  it('sin REDIS_URL: siempre la base, sin fallar', async () => {
    const { cache, findUnique } = armar({ conRedis: false });
    expect(await cache.obtener(EMPRESA, USUARIO)).toEqual(ESPERADO);
    await cache.obtener(EMPRESA, USUARIO);
    await expect(cache.invalidar(EMPRESA)).resolves.toBeUndefined();
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it('Redis caído: usa la base, avisa y no rompe la petición', async () => {
    const { cache, findUnique, redis, avisar } = armar();
    redis.falla = true;
    expect(await cache.obtener(EMPRESA, USUARIO)).toEqual(ESPERADO);
    await expect(cache.invalidar(EMPRESA)).resolves.toBeUndefined();
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(avisar).toHaveBeenCalled();
  });

  it('cada empresa tiene su propia versión: invalidar una no toca la otra', async () => {
    const { cache, findUnique } = armar();
    await cache.obtener('e-1', USUARIO);
    await cache.obtener('e-2', USUARIO);
    await cache.invalidar('e-1');
    await cache.obtener('e-2', USUARIO);
    expect(findUnique).toHaveBeenCalledTimes(2);
  });
});
