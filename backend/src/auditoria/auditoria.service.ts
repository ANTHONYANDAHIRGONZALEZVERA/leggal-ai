import { Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { empresaDeEquipo } from '../empresas/administracion';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { codificarCursor, leerCursor } from './cursor';
import type { EventoApi, FiltroAuditoria, PaginaAuditoria } from './esquemas';

const CON_ACTOR = {
  actor: { select: { id: true, nombre: true } },
} as const;

type FilaConActor = Prisma.AuditoriaGetPayload<{ include: typeof CON_ACTOR }>;

/**
 * B46/B47: la bitácora de la empresa activa, la más nueva primero. Solo los
 * eventos de esa empresa (tenant_id del token): lo que pasa antes de elegir
 * empresa (registro, login) es de la persona y no aparece aquí.
 */
@Injectable()
export class AuditoriaService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(
    filtro: FiltroAuditoria,
    sesion: SesionActual,
  ): Promise<PaginaAuditoria> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const condiciones: Prisma.AuditoriaWhereInput[] = [];

    if (filtro.accion) {
      // "membresia" o "membresia.*": todas las de esa entidad.
      const entidad = filtro.accion.replace(/\.\*$/, '');
      // startsWith arma un LIKE y "_" es su comodín de un carácter: sin
      // escaparlo, "membresi_" encontraría membresia.*. El esquema solo deja
      // pasar [a-z_] y ".", así que "%" y "\" no pueden llegar aquí.
      condiciones.push(
        entidad.includes('.')
          ? { accion: entidad }
          : { accion: { startsWith: `${entidad.replace(/_/g, '\\_')}.` } },
      );
    }
    if (filtro.usuarioId) condiciones.push({ actorId: filtro.usuarioId });
    if (filtro.desde) condiciones.push({ creadoEn: { gte: filtro.desde } });
    if (filtro.hasta) condiciones.push({ creadoEn: { lte: filtro.hasta } });
    // jsonb: detalle->'dispositivo'->>'plataforma'. Sin índice propio: se
    // filtra dentro de las filas de la empresa, que ya acota el índice.
    if (filtro.plataforma) {
      condiciones.push({
        detalle: {
          path: ['dispositivo', 'plataforma'],
          equals: filtro.plataforma,
        },
      });
    }
    if (filtro.cliente) {
      condiciones.push({
        detalle: { path: ['dispositivo', 'cliente'], equals: filtro.cliente },
      });
    }
    if (filtro.cursor) {
      const { creadoEn, id } = leerCursor(filtro.cursor);
      condiciones.push({
        OR: [{ creadoEn: { lt: creadoEn } }, { creadoEn, id: { lt: id } }],
      });
    }

    // Uno de más para saber si hay otra página sin contar todo.
    const filas = await this.prisma.auditoria.findMany({
      where: { tenantId, AND: condiciones },
      include: CON_ACTOR,
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      take: filtro.limite + 1,
    });
    const pagina = filas.slice(0, filtro.limite);
    const ultima = pagina.at(-1);
    return {
      eventos: pagina.map(aEvento),
      siguiente:
        filas.length > filtro.limite && ultima
          ? codificarCursor({ creadoEn: ultima.creadoEn, id: ultima.id })
          : null,
    };
  }
}

function aEvento(fila: FilaConActor): EventoApi {
  const { dispositivo = null, ...detalle } = (fila.detalle ?? {}) as Record<
    string,
    unknown
  >;
  return {
    id: fila.id,
    accion: fila.accion,
    entidad: fila.entidad as EventoApi['entidad'],
    entidadId: fila.entidadId,
    actor: fila.actor,
    dispositivo: dispositivo as EventoApi['dispositivo'],
    detalle,
    ip: fila.ip,
    creadoEn: fila.creadoEn.toISOString(),
  };
}
