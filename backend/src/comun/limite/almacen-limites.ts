import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import {
  type ThrottlerStorage,
  ThrottlerStorageService,
} from '@nestjs/throttler';
import { RedisService } from '../../redis/redis.service';

type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

/**
 * Suma un uso y devuelve el total y los milisegundos que le quedan a la
 * ventana. Un solo viaje a Redis y atómico: dos peticiones a la vez nunca
 * leen el mismo total.
 */
const SUMAR = `
local total = redis.call('INCR', KEYS[1])
if total == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { total, redis.call('PTTL', KEYS[1]) }
`;

/**
 * Dónde cuenta el límite global (B12). En Redis, para que varias instancias
 * de la API compartan la cuenta; si Redis no está o falla, en la memoria del
 * proceso (cada instancia cuenta por su lado, pero el límite sigue activo).
 * Ventana fija: al llegar al límite se bloquea hasta que termine la ventana.
 */
@Injectable()
export class AlmacenLimites implements ThrottlerStorage, OnApplicationShutdown {
  private readonly memoria = new ThrottlerStorageService();

  constructor(private readonly redis: RedisService) {}

  async increment(
    clave: string,
    ttlMs: number,
    limite: number,
    duracionBloqueoMs: number,
    nombre: string,
  ): Promise<ThrottlerStorageRecord> {
    const cliente = this.redis.cliente;
    if (cliente) {
      try {
        const [total, restanteMs] = (await cliente.eval(
          SUMAR,
          1,
          `limite:${clave}`,
          ttlMs,
        )) as [number, number];
        const segundos = Math.max(1, Math.ceil(restanteMs / 1000));
        return {
          totalHits: total,
          timeToExpire: segundos,
          isBlocked: total > limite,
          timeToBlockExpire: total > limite ? segundos : 0,
        };
      } catch (error) {
        this.redis.avisar(error);
      }
    }
    return this.memoria.increment(
      clave,
      ttlMs,
      limite,
      duracionBloqueoMs,
      nombre,
    );
  }

  onApplicationShutdown(): void {
    this.memoria.onApplicationShutdown();
  }
}
