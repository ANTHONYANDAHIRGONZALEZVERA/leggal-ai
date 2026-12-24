import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { type Entorno, ENTORNO } from '../config/entorno';

/** Cada cuánto, como mucho, se avisa en el log que Redis no responde. */
const AVISO_CADA_MS = 60_000;

/**
 * Cliente de Redis compartido (B43). Redis es una **ayuda** y nunca un
 * requisito: si REDIS_URL no está definida, `cliente` es null; si Redis se
 * cae, los comandos fallan al momento (sin cola ni reintentos) y quien lo usa
 * sigue con la base. Así una caída de Redis vuelve la API más lenta, pero no
 * la tumba ni deja peticiones colgadas.
 *
 * Como Prisma, no espera a conectarse para arrancar.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly cliente: Redis | null;
  private ultimoAviso = 0;

  constructor(@Inject(ENTORNO) entorno: Entorno) {
    if (!entorno.REDIS_URL) {
      this.logger.warn(
        'REDIS_URL no está definida: la caché de permisos queda apagada.',
      );
      this.cliente = null;
      return;
    }
    this.cliente = new Redis(entorno.REDIS_URL, {
      // Sin conexión, el comando falla en el acto en vez de esperar en cola.
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      connectTimeout: 2_000,
      commandTimeout: 500,
      // Reintenta la conexión en segundo plano, cada vez más espaciado.
      retryStrategy: (intento) => Math.min(intento * 500, 5_000),
    });
    // Sin este manejador, ioredis escribe cada reintento como error no
    // atendido. Se avisa una vez por minuto, no en cada reintento.
    this.cliente.on('error', (error: Error) => this.avisar(error));
  }

  /** Para quien usa Redis: registra el fallo sin inundar el log. */
  avisar(error: unknown): void {
    const ahora = Date.now();
    if (ahora - this.ultimoAviso < AVISO_CADA_MS) return;
    this.ultimoAviso = ahora;
    const detalle = error instanceof Error ? error.message : String(error);
    this.logger.warn(`Redis no responde, se usa la base: ${detalle}`);
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.cliente) return;
    // quit() espera a que Redis confirme; si está caído, se corta en seco.
    await this.cliente.quit().catch(() => this.cliente?.disconnect());
  }
}
