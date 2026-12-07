import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Entorno, ENTORNO } from '../config/entorno';
import {
  type Empresa,
  type EstadoMembresia,
  type Membresia,
  Prisma,
  type Rol,
} from '../generated/prisma/client';
import {
  fijarContextoBd,
  usarEmpresaEnTransaccion,
} from '../prisma/contexto-bd';
import { PrismaService } from '../prisma/prisma.service';
import { estadoCodigo, hashCodigo } from './codigo-invitacion';
import type {
  RespuestaCanje,
  RolAsignado,
  Solicitud,
  VistaPrevia,
} from './esquemas';

type Tx = Prisma.TransactionClient;

/** Límite común de vista previa y canje (plan B39): por persona y por hora. */
export const INTENTOS_POR_HORA = 5;
const HORA_MS = 60 * 60 * 1000;
/** Cada intento queda en la bitácora: sirve de contador y de evidencia (B46). */
export const ACCION_INTENTO = 'invitacion.intento';

/** Estados desde los que se puede volver a pedir con un código. */
const PUEDE_PEDIR_DE_NUEVO: EstadoMembresia[] = ['rechazada', 'cancelada'];

/**
 * Estado de la membresía → estado de la solicitud que ve la app. Lo comparten
 * "Mis solicitudes" (B39) y "Solicitudes de acceso" del administrador (B40).
 */
export const ESTADO_SOLICITUD: Record<EstadoMembresia, Solicitud['estado']> = {
  en_espera: 'en_espera',
  activa: 'aprobada',
  // La solicitud sí se aprobó; la suspensión es otra cosa (403 al entrar).
  suspendida: 'aprobada',
  rechazada: 'rechazada',
  cancelada: 'cancelada',
};

type InvitacionCompleta = Prisma.InvitacionGetPayload<{
  include: { empresa: true; rol: true };
}>;

const solicitudExistente = () =>
  new ErrorApi(
    HttpStatus.CONFLICT,
    'SOLICITUD_EXISTENTE',
    'Ya enviaste una solicitud a esta empresa. Espera a que la revisen.',
  );

@Injectable()
export class InvitacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
  ) {}

  /** B39, POST /invitations/preview: qué hay detrás del código, sin canjearlo. */
  async vistaPrevia(
    codigo: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<VistaPrevia> {
    await this.contarIntento(sesion, contexto);
    this.abrirCodigo(codigo);
    const invitacion = await this.buscarVigente(this.prisma, codigo);
    await this.revisarMembresia(
      this.prisma,
      invitacion.tenantId,
      sesion.usuarioId,
    );
    return {
      empresa: aEmpresaResumen(invitacion.empresa),
      rol: aRolAsignado(invitacion.rol),
      requiereAprobacion: invitacion.requiereAprobacion,
    };
  }

  /**
   * B39, POST /invitations/redeem. Si la empresa pide aprobación, queda una
   * solicitud en espera; si no, la persona entra en el momento y recibe la
   * sesión con el tid de la empresa (como al crearla).
   */
  async canjear(
    codigo: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaCanje> {
    await this.contarIntento(sesion, contexto);
    this.abrirCodigo(codigo);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const invitacion = await this.buscarVigente(tx, codigo);
        // Cruce explícito de RLS (B36): el código es válido, así que en esta
        // transacción se escribe en su empresa (membresía, uso del código y
        // bitácora) aunque el token todavía no la tenga.
        await usarEmpresaEnTransaccion(
          tx,
          invitacion.tenantId,
          'canjear_codigo',
        );
        const previa = await this.revisarMembresia(
          tx,
          invitacion.tenantId,
          sesion.usuarioId,
        );
        await this.gastarUso(tx, invitacion);

        const ahora = new Date();
        const estado = invitacion.requiereAprobacion ? 'en_espera' : 'activa';
        const datos = {
          rolId: invitacion.rolId,
          estado,
          origen: 'codigo',
          invitacionId: invitacion.id,
          aprobadoPorId: null,
          aprobadoEn: estado === 'activa' ? ahora : null,
          // Una solicitud nueva (también al volver a pedir) va al final de la
          // cola de "Solicitudes pendientes", que se ordena por esta fecha.
          creadoEn: ahora,
        } as const;

        let membresia: Membresia;
        if (previa) {
          // Condicional: si otra petición la cambió en este instante, no se pisa.
          const { count } = await tx.membresia.updateMany({
            where: { id: previa.id, estado: { in: PUEDE_PEDIR_DE_NUEVO } },
            data: datos,
          });
          if (count === 0) throw solicitudExistente();
          membresia = await tx.membresia.findUniqueOrThrow({
            where: { id: previa.id },
          });
        } else {
          membresia = await tx.membresia.create({
            data: {
              ...datos,
              tenantId: invitacion.tenantId,
              usuarioId: sesion.usuarioId,
            },
          });
        }

        // El canje en la bitácora de la empresa (B46). El intento ya quedó
        // aparte, sin empresa, para el límite por hora.
        await tx.auditoria.createMany({
          data: filaAuditoria({
            tenantId: invitacion.tenantId,
            actorId: sesion.usuarioId,
            accion: 'invitacion.canjear',
            entidad: { tipo: 'membresia', id: membresia.id },
            contexto,
            detalle: {
              invitacionId: invitacion.id,
              rolId: invitacion.rolId,
              estado,
            },
          }),
        });

        return {
          solicitud: aSolicitud({
            ...membresia,
            empresa: invitacion.empresa,
            rol: invitacion.rol,
          }),
          sesion:
            estado === 'activa'
              ? await this.auth.entrarAEmpresa(
                  tx,
                  sesion,
                  invitacion.tenantId,
                  contexto,
                )
              : null,
        };
      });
    } catch (error) {
      // Dos canjes al mismo tiempo para la misma empresa: el índice único
      // (empresa, persona) deja pasar solo uno.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw solicitudExistente();
      }
      throw error;
    }
  }

  /** B39, GET /join-requests/me: las solicitudes de la persona, la más nueva primero. */
  async misSolicitudes(usuarioId: string): Promise<Solicitud[]> {
    const membresias = await this.prisma.membresia.findMany({
      where: { usuarioId, origen: 'codigo' },
      include: { empresa: true, rol: true },
      orderBy: { creadoEn: 'desc' },
    });
    return membresias.map(aSolicitud);
  }

  /**
   * B39, DELETE /join-requests/me/:id. Solo cancela una solicitud en espera;
   * si ya se decidió o se canceló, no cambia nada y responde igual
   * (idempotente). Una membresía ya activa nunca se toca por aquí.
   */
  async cancelar(id: string, usuarioId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const membresia = await tx.membresia.findFirst({
        // usuarioId: la solicitud de otra persona responde 404, como si no
        // existiera. RLS tampoco la mostraría (solo las membresías propias).
        where: { id, usuarioId, origen: 'codigo' },
        select: { tenantId: true },
      });
      if (!membresia) {
        throw new ErrorApi(
          HttpStatus.NOT_FOUND,
          'NO_ENCONTRADO',
          'No encontramos esa solicitud.',
        );
      }
      // Cruce explícito de RLS (B36): la persona solo **lee** sus membresías
      // de otras empresas; para cancelar la suya se escribe en esa empresa,
      // solo en esta transacción.
      await usarEmpresaEnTransaccion(
        tx,
        membresia.tenantId,
        'cancelar_solicitud',
      );
      await tx.membresia.updateMany({
        where: { id, usuarioId, estado: 'en_espera' },
        data: { estado: 'cancelada' },
      });
    });
  }

  /**
   * Cuenta el intento y corta en el sexto de la hora (429 con Retry-After).
   * Va en su propia transacción y se guarda aunque después el código falle:
   * justamente los intentos fallidos son los que hay que limitar. El candado
   * por persona evita que varias peticiones simultáneas se salten el límite.
   */
  private async contarIntento(
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const clave = `intentos-codigo:${sesion.usuarioId}`;
      await tx.$executeRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${clave}::text))`;
      const recientes = await tx.auditoria.findMany({
        where: {
          tenantId: null,
          actorId: sesion.usuarioId,
          accion: ACCION_INTENTO,
          creadoEn: { gt: new Date(Date.now() - HORA_MS) },
        },
        orderBy: { creadoEn: 'asc' },
        select: { creadoEn: true },
        take: INTENTOS_POR_HORA,
      });
      if (recientes.length >= INTENTOS_POR_HORA) {
        // Se libera un intento cuando el más antiguo de la hora cumple una hora.
        const libreEnMs =
          recientes[0].creadoEn.getTime() + HORA_MS - Date.now();
        throw new ErrorApi(
          HttpStatus.TOO_MANY_REQUESTS,
          'DEMASIADOS_INTENTOS',
          'Hiciste demasiados intentos con códigos. Prueba de nuevo más tarde.',
          null,
          libreEnMs / 1000,
        );
      }
      // Sin el código: la bitácora nunca guarda códigos (ni su hash).
      await tx.auditoria.createMany({
        data: filaAuditoria({
          tenantId: null,
          actorId: sesion.usuarioId,
          accion: ACCION_INTENTO,
          contexto,
        }),
      });
    });
  }

  /**
   * RLS (B36): las consultas de la petición pueden leer la invitación de este
   * código (y su rol), y ninguna otra. Va antes de abrir la transacción del
   * canje, que copia el contexto al empezar.
   */
  private abrirCodigo(codigo: string): void {
    fijarContextoBd({
      hashInvitacion: hashCodigo(codigo, this.entorno.JWT_SECRETO),
    });
  }

  /** El código existe y todavía sirve (404 CODIGO_INVALIDO o 410 CODIGO_VENCIDO). */
  private async buscarVigente(
    bd: Tx,
    codigo: string,
  ): Promise<InvitacionCompleta> {
    const invitacion = await bd.invitacion.findUnique({
      where: { hashCodigo: hashCodigo(codigo, this.entorno.JWT_SECRETO) },
      include: { empresa: true, rol: true },
    });
    // El espacio personal es de una sola persona: sus códigos no sirven. Se
    // responde como si no existiera para no revelar que el código es real.
    if (!invitacion || invitacion.empresa.tipo === 'personal') {
      throw new ErrorApi(
        HttpStatus.NOT_FOUND,
        'CODIGO_INVALIDO',
        'No encontramos ese código. Revísalo con quien te lo dio.',
      );
    }
    if (estadoCodigo(invitacion) !== 'vigente') throw codigoVencido();
    return invitacion;
  }

  /**
   * La membresía que ya tenga la persona en esa empresa. Si está rechazada o
   * cancelada, puede volver a pedir (se reutiliza la fila: hay una sola por
   * empresa y persona); en los demás casos, el error del contrato.
   */
  private async revisarMembresia(
    bd: Tx,
    tenantId: string,
    usuarioId: string,
  ): Promise<Membresia | null> {
    const membresia = await bd.membresia.findUnique({
      where: { tenantId_usuarioId: { tenantId, usuarioId } },
    });
    switch (membresia?.estado) {
      case undefined:
      case 'rechazada':
      case 'cancelada':
        return membresia;
      case 'activa':
        throw new ErrorApi(
          HttpStatus.CONFLICT,
          'YA_ES_MIEMBRO',
          'Ya eres parte de esta empresa.',
        );
      case 'en_espera':
        throw solicitudExistente();
      case 'suspendida':
        // Un código no sirve para saltarse una suspensión.
        throw new ErrorApi(
          HttpStatus.FORBIDDEN,
          'SIN_ACCESO_EMPRESA',
          'Tu acceso a esta empresa está suspendido. Habla con su administrador.',
        );
    }
  }

  /**
   * Suma un uso al código. Condicional: si dos personas canjean el último uso
   * a la vez, solo una lo consigue y la otra recibe 410.
   */
  private async gastarUso(bd: Tx, invitacion: InvitacionCompleta) {
    const { count } = await bd.invitacion.updateMany({
      where: {
        id: invitacion.id,
        revocadoEn: null,
        ...(invitacion.usosMaximos !== null && {
          usos: { lt: invitacion.usosMaximos },
        }),
      },
      data: { usos: { increment: 1 } },
    });
    if (count === 0) throw codigoVencido();
  }
}

const codigoVencido = () =>
  new ErrorApi(
    HttpStatus.GONE,
    'CODIGO_VENCIDO',
    'Este código ya no sirve. Pide uno nuevo a tu empresa.',
  );

export const aEmpresaResumen = (empresa: Empresa) => ({
  id: empresa.id,
  nombre: empresa.nombre,
  verificada: empresa.verificada,
});

export const aRolAsignado = (rol: Rol): RolAsignado => ({
  codigo: rol.clave,
  nombre: rol.nombre,
});

function aSolicitud(
  membresia: Membresia & { empresa: Empresa; rol: Rol },
): Solicitud {
  return {
    id: membresia.id,
    estado: ESTADO_SOLICITUD[membresia.estado],
    empresa: aEmpresaResumen(membresia.empresa),
    rol: aRolAsignado(membresia.rol),
    creadaEn: membresia.creadoEn.toISOString(),
  };
}
