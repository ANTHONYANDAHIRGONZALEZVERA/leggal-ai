import { HttpStatus, Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import type { Prisma } from '../generated/prisma/client';
import { avisoSolicitud } from '../notificaciones/avisos';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  aRolEmpresa,
  empresaDeEquipo,
  filaAuditoria,
  rolDeLaEmpresa,
} from './administracion';
import type { SolicitudEmpresa } from './esquemas';
import { ESTADO_SOLICITUD } from './invitaciones.service';

type Tx = Prisma.TransactionClient;

const CON_SOLICITANTE = {
  rol: true,
  usuario: {
    select: { id: true, nombre: true, nombreUsuario: true, correo: true },
  },
} as const;

type MembresiaConSolicitante = Prisma.MembresiaGetPayload<{
  include: typeof CON_SOLICITANTE;
}>;

/**
 * B40: "Solicitudes de acceso" de la empresa activa (solo Administración).
 * Una solicitud es una membresía en_espera; decidirla cambia su estado, y la
 * persona lo ve en GET /join-requests/me. Al aprobarla entra con
 * POST /auth/switch-tenant (o en su próximo login).
 */
@Injectable()
export class SolicitudesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificaciones: NotificacionesService,
  ) {}

  /** GET /join-requests: pendientes, la más antigua primero (orden de llegada). */
  async pendientes(sesion: SesionActual): Promise<SolicitudEmpresa[]> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const membresias = await this.prisma.membresia.findMany({
      where: { tenantId, estado: 'en_espera' },
      include: CON_SOLICITANTE,
      orderBy: { creadoEn: 'asc' },
    });
    return membresias.map(aSolicitudEmpresa);
  }

  /**
   * POST /join-requests/:id/approve. Con `rolId` entra con ese rol (de la
   * misma empresa); sin él, con el rol del código que usó.
   */
  async aprobar(
    id: string,
    rolId: string | undefined,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<SolicitudEmpresa> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const aprobada = await this.prisma.$transaction(async (tx) => {
      const rol = rolId ? await rolDeLaEmpresa(tx, tenantId, rolId) : null;
      const solicitud = await this.buscar(tx, id, tenantId);
      await this.decidir(tx, id, tenantId, {
        estado: 'activa',
        aprobadoPorId: sesion.usuarioId,
        aprobadoEn: new Date(),
        ...(rol && { rolId: rol.id }),
      });
      await tx.auditoria.createMany({
        data: filaAuditoria(
          tenantId,
          sesion,
          contexto,
          'membresia.aprobar',
          { tipo: 'membresia', id },
          {
            rolId: rol?.id ?? solicitud.rolId,
            rolSolicitadoId: solicitud.rolId,
            enLote: false,
          },
        ),
      });
      return aSolicitudEmpresa(await this.buscar(tx, id, tenantId));
    });
    await this.avisar(tenantId, [aprobada]);
    return aprobada;
  }

  /**
   * POST /join-requests/:id/reject. La membresía queda rechazada (no se
   * borra): la persona puede volver a pedir con un código y se reutiliza la
   * misma fila (B39). Quién la rechazó queda en la bitácora.
   */
  async rechazar(
    id: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<SolicitudEmpresa> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const rechazada = await this.prisma.$transaction(async (tx) => {
      await this.buscar(tx, id, tenantId);
      await this.decidir(tx, id, tenantId, {
        estado: 'rechazada',
        aprobadoPorId: null,
        aprobadoEn: null,
      });
      await tx.auditoria.createMany({
        data: filaAuditoria(
          tenantId,
          sesion,
          contexto,
          'membresia.rechazar',
          { tipo: 'membresia', id },
          {},
        ),
      });
      return aSolicitudEmpresa(await this.buscar(tx, id, tenantId));
    });
    await this.avisar(tenantId, [rechazada]);
    return rechazada;
  }

  /**
   * POST /join-requests/approve-all. Aprueba todas las pendientes de una vez,
   * cada una con el rol de su código, en una sola transacción: o entran
   * todas, o ninguna. Solo cuenta las que siguen en espera en ese instante
   * (si alguien canceló justo antes, no se aprueba). Sin pendientes devuelve
   * la lista vacía.
   */
  async aprobarTodas(
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<SolicitudEmpresa[]> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const aprobadas = await this.prisma.$transaction(async (tx) => {
      const aprobadas = await tx.membresia.updateManyAndReturn({
        where: { tenantId, estado: 'en_espera' },
        data: {
          estado: 'activa',
          aprobadoPorId: sesion.usuarioId,
          aprobadoEn: new Date(),
        },
        select: { id: true, rolId: true },
      });
      if (aprobadas.length === 0) return [];
      await tx.auditoria.createMany({
        data: aprobadas.map((m) =>
          filaAuditoria(
            tenantId,
            sesion,
            contexto,
            'membresia.aprobar',
            { tipo: 'membresia', id: m.id },
            { rolId: m.rolId, rolSolicitadoId: m.rolId, enLote: true },
          ),
        ),
      });
      const membresias = await tx.membresia.findMany({
        where: { tenantId, id: { in: aprobadas.map((m) => m.id) } },
        include: CON_SOLICITANTE,
        orderBy: { creadoEn: 'asc' },
      });
      return membresias.map(aSolicitudEmpresa);
    });
    await this.avisar(tenantId, aprobadas);
    return aprobadas;
  }

  /**
   * Avisa a quien pidió unirse, ya con la decisión confirmada (después del
   * commit). La respuesta no espera a Expo, y un aviso que falla no deshace
   * nada: aprobar sigue aprobado.
   */
  private async avisar(
    tenantId: string,
    decididas: SolicitudEmpresa[],
  ): Promise<void> {
    if (decididas.length === 0) return;
    // Si esta lectura falla, se queda sin aviso; la decisión ya está guardada.
    const empresa = await this.prisma.empresa
      .findUnique({ where: { id: tenantId }, select: { nombre: true } })
      .catch(() => null);
    if (!empresa) return;
    for (const solicitud of decididas) {
      if (solicitud.estado !== 'aprobada' && solicitud.estado !== 'rechazada') {
        continue;
      }
      this.notificaciones.avisarSinEsperar(
        solicitud.solicitante.id,
        avisoSolicitud(empresa.nombre, solicitud.id, solicitud.estado),
      );
    }
  }

  /**
   * La solicitud dentro de la empresa activa. La de otra empresa responde
   * 404, como si no existiera. La del creador no es una solicitud.
   */
  private async buscar(
    tx: Tx,
    id: string,
    tenantId: string,
  ): Promise<MembresiaConSolicitante> {
    const membresia = await tx.membresia.findFirst({
      where: { id, tenantId, origen: { not: 'creador' } },
      include: CON_SOLICITANTE,
    });
    if (!membresia) {
      throw new ErrorApi(
        HttpStatus.NOT_FOUND,
        'NO_ENCONTRADO',
        'No encontramos esa solicitud.',
      );
    }
    return membresia;
  }

  /**
   * Cambia el estado solo si sigue en espera. Condicional en la misma
   * sentencia: si la persona la canceló o otro administrador la decidió en
   * ese instante, no se pisa y responde 409.
   */
  private async decidir(
    tx: Tx,
    id: string,
    tenantId: string,
    data: Prisma.MembresiaUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.membresia.updateMany({
      where: { id, tenantId, estado: 'en_espera' },
      data,
    });
    if (count === 0) {
      throw new ErrorApi(
        HttpStatus.CONFLICT,
        'SOLICITUD_NO_PENDIENTE',
        'Esta solicitud ya no está pendiente. Actualiza la lista.',
      );
    }
  }
}

function aSolicitudEmpresa(
  membresia: MembresiaConSolicitante,
): SolicitudEmpresa {
  return {
    id: membresia.id,
    estado: ESTADO_SOLICITUD[membresia.estado],
    solicitante: membresia.usuario,
    rol: aRolEmpresa(membresia.rol),
    origen: membresia.origen,
    creadaEn: membresia.creadoEn.toISOString(),
  };
}
