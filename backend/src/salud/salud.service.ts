import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

/** Cuánto se espera a cada componente antes de darlo por caído. */
export const ESPERA_SALUD_MS = Symbol('ESPERA_SALUD_MS');
export const ESPERA_SALUD_POR_DEFECTO = 2_000;

/**
 * Estado de cada componente. Solo "ok" o "error": nunca el mensaje, la
 * versión ni la dirección, que darían pistas a un atacante (las rutas de
 * salud son públicas). El detalle queda en el log del servidor.
 * "no_configurado": Redis es opcional (sin REDIS_URL la API usa la base).
 */
export type EstadoComponente = 'ok' | 'error' | 'no_configurado';

export interface RespuestaSalud {
  status: 'ok' | 'error';
  timestamp: string;
}

export interface RespuestaListo extends RespuestaSalud {
  componentes: { baseDatos: EstadoComponente; redis: EstadoComponente };
}

/**
 * B21: ¿puede la API atender pedidos? Consulta PostgreSQL y Redis a la vez,
 * cada uno con un tiempo máximo, así un componente colgado no deja colgado
 * al monitor ni al despliegue.
 */
@Injectable()
export class SaludService {
  private readonly logger = new Logger(SaludService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    @Inject(ESPERA_SALUD_MS) private readonly esperaMs: number,
  ) {}

  vivo(): RespuestaSalud {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  async listo(): Promise<RespuestaListo> {
    const cliente = this.redis.cliente;
    const [baseDatos, redis] = await Promise.all([
      this.revisar('PostgreSQL', () => this.prisma.$queryRaw`SELECT 1`),
      cliente
        ? this.revisar('Redis', () => cliente.ping())
        : Promise.resolve<EstadoComponente>('no_configurado'),
    ]);
    const listo = baseDatos === 'ok' && redis !== 'error';
    return {
      status: listo ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      componentes: { baseDatos, redis },
    };
  }

  /** "ok" si responde a tiempo; si falla o tarda, "error" y una línea en el log. */
  private async revisar(
    nombre: string,
    consulta: () => Promise<unknown>,
  ): Promise<EstadoComponente> {
    let reloj: NodeJS.Timeout | undefined;
    const limite = new Promise<never>((_, rechazar) => {
      reloj = setTimeout(
        () => rechazar(new Error(`sin respuesta en ${this.esperaMs} ms`)),
        this.esperaMs,
      );
    });
    try {
      await Promise.race([consulta(), limite]);
      return 'ok';
    } catch (error) {
      this.logger.warn(
        `${nombre} no está listo: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 'error';
    } finally {
      clearTimeout(reloj);
    }
  }
}
