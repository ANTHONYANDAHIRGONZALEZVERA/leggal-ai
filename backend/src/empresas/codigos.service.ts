import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Entorno, ENTORNO } from '../config/entorno';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  aRolEmpresa,
  empresaDeEquipo,
  filaAuditoria,
  rolDeLaEmpresa,
} from './administracion';
import { estadoCodigo, generarCodigo, hashCodigo } from './codigo-invitacion';
import type {
  CodigoCreado,
  CodigoInvitacion,
  DatosNuevoCodigo,
} from './esquemas';

/**
 * Un choque de códigos es muy raro (unos mil millones de combinaciones), pero
 * posible: se reintenta con otro. Cinco choques seguidos significarían que
 * algo está mal (por ejemplo, el generador), y es mejor un 500 visible.
 */
const INTENTOS_GENERAR = 5;

const CON_ROL_Y_AUTOR = {
  rol: true,
  creadoPor: { select: { id: true, nombre: true } },
} as const;

type InvitacionConRol = Prisma.InvitacionGetPayload<{
  include: typeof CON_ROL_Y_AUTOR;
}>;

const noEncontrado = () =>
  new ErrorApi(
    HttpStatus.NOT_FOUND,
    'NO_ENCONTRADO',
    'No encontramos ese código.',
  );

/** B38: códigos de invitación de la empresa activa (solo Administración). */
@Injectable()
export class CodigosService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
  ) {}

  /**
   * POST /invitations. Genera el código, guarda solo su huella (HMAC) y lo
   * devuelve en claro una única vez: después nadie, ni el servidor, lo puede
   * volver a leer. Si el administrador lo pierde, genera otro.
   */
  async crear(
    datos: DatosNuevoCodigo,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<CodigoCreado> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    await rolDeLaEmpresa(this.prisma, tenantId, datos.rolId);

    for (let intento = 1; ; intento++) {
      const codigo = generarCodigo();
      try {
        const invitacion = await this.prisma.$transaction(async (tx) => {
          const creada = await tx.invitacion.create({
            data: {
              tenantId,
              hashCodigo: hashCodigo(codigo, this.entorno.JWT_SECRETO),
              rolId: datos.rolId,
              requiereAprobacion: datos.requiereAprobacion,
              usosMaximos: datos.usosMaximos,
              venceEn: datos.venceEn,
              creadoPorId: sesion.usuarioId,
            },
            include: CON_ROL_Y_AUTOR,
          });
          await tx.auditoria.createMany({
            data: filaAuditoria(
              tenantId,
              sesion,
              contexto,
              'invitacion.crear',
              { tipo: 'invitacion', id: creada.id },
              {
                rolId: datos.rolId,
                requiereAprobacion: datos.requiereAprobacion,
                usosMaximos: datos.usosMaximos,
                venceEn: datos.venceEn?.toISOString() ?? null,
              },
            ),
          });
          return creada;
        });
        return { invitacion: { ...aCodigoInvitacion(invitacion), codigo } };
      } catch (error) {
        // El único índice único que puede chocar es el de la huella del código.
        const choque =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!choque || intento >= INTENTOS_GENERAR) throw error;
      }
    }
  }

  /** GET /invitations: los códigos de la empresa, el más nuevo primero. */
  async listar(sesion: SesionActual): Promise<CodigoInvitacion[]> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const invitaciones = await this.prisma.invitacion.findMany({
      where: { tenantId },
      include: CON_ROL_Y_AUTOR,
      orderBy: { creadoEn: 'desc' },
    });
    const ahora = new Date();
    return invitaciones.map((i) => aCodigoInvitacion(i, ahora));
  }

  /**
   * POST /invitations/:id/revoke. Idempotente: si ya estaba revocado responde
   * igual y no deja otra fila en la bitácora (la app puede reintentar). Las
   * solicitudes que ya entraron con el código siguen en la cola: revocar
   * corta los canjes nuevos, no decide sobre los que ya pidieron.
   */
  async revocar(
    id: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<CodigoInvitacion> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    return this.prisma.$transaction(async (tx) => {
      // tenantId en el filtro: el código de otra empresa responde 404.
      const { count } = await tx.invitacion.updateMany({
        where: { id, tenantId, revocadoEn: null },
        data: { revocadoEn: new Date() },
      });
      const invitacion = await tx.invitacion.findFirst({
        where: { id, tenantId },
        include: CON_ROL_Y_AUTOR,
      });
      if (!invitacion) throw noEncontrado();
      if (count > 0) {
        await tx.auditoria.createMany({
          data: filaAuditoria(
            tenantId,
            sesion,
            contexto,
            'invitacion.revocar',
            { tipo: 'invitacion', id },
            { usos: invitacion.usos },
          ),
        });
      }
      return aCodigoInvitacion(invitacion);
    });
  }
}

/** El código como lo ve el administrador: nunca en claro ni su huella. */
function aCodigoInvitacion(
  invitacion: InvitacionConRol,
  ahora = new Date(),
): CodigoInvitacion {
  return {
    id: invitacion.id,
    rol: aRolEmpresa(invitacion.rol),
    requiereAprobacion: invitacion.requiereAprobacion,
    usosMaximos: invitacion.usosMaximos,
    usos: invitacion.usos,
    venceEn: invitacion.venceEn?.toISOString() ?? null,
    estado: estadoCodigo(invitacion, ahora),
    revocadoEn: invitacion.revocadoEn?.toISOString() ?? null,
    creadoPor: invitacion.creadoPor,
    creadoEn: invitacion.creadoEn.toISOString(),
  };
}
