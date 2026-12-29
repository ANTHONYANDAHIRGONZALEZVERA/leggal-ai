import { Injectable } from '@nestjs/common';
import type { NivelPermiso } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import type { ModuloClave } from './catalogo';

/** Lo que el guard necesita de una membresía activa para decidir. */
export interface PermisosMembresia {
  membresiaId: string;
  rolId: string;
  rolClave: string | null;
  /** Nivel por módulo. Un módulo sin fila cuenta como "ninguno". */
  permisos: Partial<Record<ModuloClave, NivelPermiso>>;
}

interface Entrada {
  /** Versión de la empresa con la que se leyó de la base. */
  v: string;
  /** Cuándo se guardó (ms). */
  t: number;
  p: PermisosMembresia;
}

/** "Caché corta" del plan: aun sin invalidar, nada vive más de esto. */
export const VIDA_ENTRADA_MS = 60_000;
/** Limpieza de empresas sin movimiento: el hash entero se borra solo. */
const VIDA_HASH_SEGUNDOS = 24 * 60 * 60;
const CAMPO_VERSION = 'version';

export const claveCache = (tenantId: string) => `permisos:${tenantId}`;

/**
 * Caché de permisos del guard (B43). Los permisos no viajan en el JWT: el
 * guard los consulta en cada petición para que un cambio (rol, suspensión,
 * matriz de permisos) aplique **en el momento** y no 15 minutos después.
 * Esta caché evita ir a la base cada vez sin perder eso.
 *
 * Un hash por empresa, `permisos:{tenantId}`:
 *   - `version`: sube con cada cambio en la empresa (invalidar).
 *   - `{usuarioId}`: { v, t, p } con los permisos de esa persona.
 *
 * Una entrada solo sirve si su `v` es la versión actual y tiene menos de
 * 60 s. La versión se lee **antes** de consultar la base: si un cambio se
 * confirma mientras tanto, la entrada queda con la versión vieja y se
 * descarta. Así no hay carrera entre leer e invalidar.
 *
 * Solo se guardan membresías activas: sin membresía (o no activa) el guard
 * siempre consulta la base, así que entrar a una empresa (canje o
 * aprobación) no necesita invalidar nada. **Sí hay que invalidar** cuando
 * cambia una membresía activa (rol, suspender, quitar: MiembrosService) o la
 * matriz de un rol (RolesService).
 *
 * Si Redis no está o falla, se usa la base: más lento, nunca incorrecto.
 */
@Injectable()
export class CachePermisos {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Los permisos de la persona en la empresa, o null si no es miembro activo. */
  async obtener(
    tenantId: string,
    usuarioId: string,
  ): Promise<PermisosMembresia | null> {
    const cliente = this.redis.cliente;
    let version: string | null = null;
    if (cliente) {
      try {
        const [actual, guardada] = await cliente.hmget(
          claveCache(tenantId),
          CAMPO_VERSION,
          usuarioId,
        );
        version = actual ?? '0';
        const entrada = guardada ? (JSON.parse(guardada) as Entrada) : null;
        if (
          entrada?.v === version &&
          Date.now() - entrada.t < VIDA_ENTRADA_MS
        ) {
          return entrada.p;
        }
      } catch (error) {
        this.redis.avisar(error);
        version = null;
      }
    }

    const permisos = await this.leerDeLaBase(tenantId, usuarioId);
    if (cliente && version !== null && permisos) {
      const entrada: Entrada = { v: version, t: Date.now(), p: permisos };
      await cliente
        .multi()
        .hset(claveCache(tenantId), usuarioId, JSON.stringify(entrada))
        .expire(claveCache(tenantId), VIDA_HASH_SEGUNDOS)
        .exec()
        .catch((error: unknown) => this.redis.avisar(error));
    }
    return permisos;
  }

  /**
   * Descarta los permisos guardados de **toda la empresa**. Se llama después
   * de confirmar (commit) cualquier cambio de membresías o de la matriz de
   * permisos. Si Redis falla justo aquí, lo guardado vence solo en 60 s.
   */
  async invalidar(tenantId: string): Promise<void> {
    const cliente = this.redis.cliente;
    if (!cliente) return;
    await cliente
      .multi()
      .hincrby(claveCache(tenantId), CAMPO_VERSION, 1)
      .expire(claveCache(tenantId), VIDA_HASH_SEGUNDOS)
      .exec()
      .catch((error: unknown) => this.redis.avisar(error));
  }

  private async leerDeLaBase(
    tenantId: string,
    usuarioId: string,
  ): Promise<PermisosMembresia | null> {
    const membresia = await this.prisma.membresia.findUnique({
      where: { tenantId_usuarioId: { tenantId, usuarioId } },
      select: {
        id: true,
        estado: true,
        rol: {
          select: {
            id: true,
            clave: true,
            permisos: { select: { moduloClave: true, nivel: true } },
          },
        },
      },
    });
    // Mismo trato si no es miembro o si está en espera, suspendida o
    // rechazada: no tiene acceso (y no se guarda).
    if (membresia?.estado !== 'activa') return null;
    return {
      membresiaId: membresia.id,
      rolId: membresia.rol.id,
      rolClave: membresia.rol.clave,
      permisos: Object.fromEntries(
        membresia.rol.permisos.map((p) => [p.moduloClave, p.nivel]),
      ),
    };
  }
}
