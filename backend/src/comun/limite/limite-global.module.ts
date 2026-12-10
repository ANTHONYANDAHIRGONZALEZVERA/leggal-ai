import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { type Entorno, ENTORNO } from '../../config/entorno';
import { AlmacenLimites } from './almacen-limites';

const MINUTO_MS = 60_000;

/** Para que ThrottlerModule reciba el almacén ya construido con Redis. */
@Module({ providers: [AlmacenLimites], exports: [AlmacenLimites] })
class AlmacenLimitesModule {}

/**
 * Límite global de peticiones por IP (B12): LIMITE_PETICIONES_POR_MINUTO en
 * toda la API, sumando todas las rutas. Es un piso contra abusos; los límites
 * propios de login, códigos y consultas siguen aparte y son más estrictos.
 * Al pasarse responde 429 DEMASIADOS_INTENTOS con Retry-After (lo pone el
 * guard; el filtro de errores arma el cuerpo).
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      imports: [AlmacenLimitesModule],
      inject: [ENTORNO, AlmacenLimites],
      useFactory: (entorno: Entorno, almacen: AlmacenLimites) => ({
        throttlers: [
          { ttl: MINUTO_MS, limit: entorno.LIMITE_PETICIONES_POR_MINUTO },
        ],
        storage: almacen,
        // Por defecto la clave lleva la ruta y el límite sería por ruta. Aquí
        // es uno solo por IP para toda la API.
        generateKey: (_contexto, ip, nombre) => `${nombre}:${ip}`,
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class LimiteGlobalModule {}
