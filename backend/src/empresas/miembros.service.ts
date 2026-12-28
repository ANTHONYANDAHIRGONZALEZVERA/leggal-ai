import { HttpStatus, Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import type { EstadoMembresia, Prisma } from '../generated/prisma/client';
import { CachePermisos } from '../permisos/cache-permisos';
import { PrismaService } from '../prisma/prisma.service';
import {
  aRolEmpresa,
  empresaDeEquipo,
  filaAuditoria,
  rolDeLaEmpresa,
} from './administracion';
import type { DetalleMiembro, FiltroMiembros, Miembro } from './esquemas';

type Tx = Prisma.TransactionClient;

/**
 * Estados de un miembro. Las demás membresías (en espera, rechazadas,
 * canceladas) son solicitudes y se ven en "Solicitudes de acceso" (B40).
 */
const ESTADOS_MIEMBRO: EstadoMembresia[] = ['activa', 'suspendida'];

const CLAVE_ADMINISTRADOR = 'administrador';

const CON_PERSONA = {
  rol: true,
  usuario: {
    select: {
      id: true,
      nombre: true,
      nombreVisible: true,
      nombreUsuario: true,
      correo: true,
    },
  },
} as const;

const CON_DETALLE = {
  ...CON_PERSONA,
  aprobadoPor: { select: { id: true, nombre: true } },
} as const;

type MembresiaConPersona = Prisma.MembresiaGetPayload<{
  include: typeof CON_PERSONA;
}>;
type MembresiaConDetalle = Prisma.MembresiaGetPayload<{
  include: typeof CON_DETALLE;
}>;

const noEncontrado = () =>
  new ErrorApi(
    HttpStatus.NOT_FOUND,
    'NO_ENCONTRADO',
    'No encontramos a esa persona en tu empresa.',
  );

/** Tiene ahora mismo el rol Administrador y puede usarlo (membresía activa). */
const esAdministradorActivo = (membresia: MembresiaConPersona) =>
  membresia.estado === 'activa' && membresia.rol.clave === CLAVE_ADMINISTRADOR;

/**
 * B41: "Miembros y roles" y "Detalle de miembro" de la empresa activa (solo
 * Administración). Regla que no se puede romper: la empresa siempre conserva
 * al menos un Administrador activo.
 */
@Injectable()
export class MiembrosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CachePermisos,
  ) {}

  /** GET /members: con búsqueda y filtros, por nombre. */
  async listar(
    filtro: FiltroMiembros,
    sesion: SesionActual,
  ): Promise<Miembro[]> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    // Prisma arma un LIKE con el texto tal cual: "%" (cualquier texto) y "_"
    // (cualquier carácter) serían comodines, y @carla_ruiz encontraría a
    // carlaxruiz. Se escapan, junto con "\", para buscar el texto literal.
    const contiene = (texto: string) => ({
      contains: texto.replace(/[\\%_]/g, '\\$&'),
      mode: 'insensitive' as const,
    });
    const membresias = await this.prisma.membresia.findMany({
      where: {
        tenantId,
        estado: filtro.estado ?? { in: ESTADOS_MIEMBRO },
        ...(filtro.rolId && { rolId: filtro.rolId }),
        ...(filtro.q && {
          usuario: {
            OR: [
              { nombre: contiene(filtro.q) },
              { nombreVisible: contiene(filtro.q) },
              { nombreUsuario: contiene(filtro.q) },
              { correo: contiene(filtro.q) },
            ],
          },
        }),
      },
      include: CON_PERSONA,
      orderBy: [{ usuario: { nombre: 'asc' } }, { id: 'asc' }],
    });
    return membresias.map((m) => aMiembro(m, sesion.usuarioId));
  }

  /** GET /members/:id. */
  async detalle(id: string, sesion: SesionActual): Promise<DetalleMiembro> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    return this.leer(id, tenantId, sesion);
  }

  private async leer(id: string, tenantId: string, sesion: SesionActual) {
    return aDetalle(
      await this.buscar(this.prisma, id, tenantId),
      sesion.usuarioId,
    );
  }

  /**
   * PATCH /members/:id: cambia el rol. Si es el mismo, no hace nada (ni deja
   * fila en la bitácora). Quitarle el rol Administrador al último que queda
   * responde 409 ULTIMO_ADMINISTRADOR.
   */
  async cambiarRol(
    id: string,
    rolId: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<DetalleMiembro> {
    return this.modificar(sesion, async (tx, tenantId) => {
      const rol = await rolDeLaEmpresa(tx, tenantId, rolId);
      const miembro = await this.buscar(tx, id, tenantId);
      if (miembro.rolId === rol.id) return null;
      if (esAdministradorActivo(miembro) && rol.clave !== CLAVE_ADMINISTRADOR) {
        await this.exigirOtroAdministrador(tx, tenantId, miembro.id);
      }
      await tx.membresia.update({
        where: { id: miembro.id },
        data: { rolId: rol.id },
      });
      return filaAuditoria(
        tenantId,
        sesion,
        contexto,
        'membresia.cambiar_rol',
        { tipo: 'membresia', id: miembro.id },
        {
          usuarioId: miembro.usuarioId,
          rolAnteriorId: miembro.rolId,
          rolId: rol.id,
        },
      );
    }).then((tenantId) => this.leer(id, tenantId, sesion));
  }

  /**
   * POST /members/:id/suspend. Idempotente. La persona deja de entrar a la
   * empresa en su siguiente petición (el guard revisa la membresía cada vez)
   * y sus sesiones abiertas en esta empresa quedan sin empresa activa: el
   * próximo refresh le da un token sin tid. Sus otras empresas no se tocan.
   * El motivo, si viene, queda solo en la bitácora.
   */
  async suspender(
    id: string,
    motivo: string | undefined,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<DetalleMiembro> {
    return this.modificar(sesion, async (tx, tenantId) => {
      const miembro = await this.buscar(tx, id, tenantId);
      if (miembro.estado === 'suspendida') return null;
      if (esAdministradorActivo(miembro)) {
        await this.exigirOtroAdministrador(tx, tenantId, miembro.id);
      }
      await tx.membresia.update({
        where: { id: miembro.id },
        data: { estado: 'suspendida' },
      });
      await sacarDeLaEmpresa(tx, tenantId, miembro.usuarioId);
      return filaAuditoria(
        tenantId,
        sesion,
        contexto,
        'membresia.suspender',
        { tipo: 'membresia', id: miembro.id },
        {
          usuarioId: miembro.usuarioId,
          rolId: miembro.rolId,
          ...(motivo && { motivo }),
        },
      );
    }).then((tenantId) => this.leer(id, tenantId, sesion));
  }

  /** POST /members/:id/reactivate. Idempotente. */
  async reactivar(
    id: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<DetalleMiembro> {
    return this.modificar(sesion, async (tx, tenantId) => {
      const miembro = await this.buscar(tx, id, tenantId);
      if (miembro.estado === 'activa') return null;
      await tx.membresia.update({
        where: { id: miembro.id },
        data: { estado: 'activa' },
      });
      return filaAuditoria(
        tenantId,
        sesion,
        contexto,
        'membresia.reactivar',
        { tipo: 'membresia', id: miembro.id },
        { usuarioId: miembro.usuarioId, rolId: miembro.rolId },
      );
    }).then((tenantId) => this.leer(id, tenantId, sesion));
  }

  /**
   * DELETE /members/:id: quita a la persona de la empresa. Se borra la
   * membresía (no hay un estado "quitada"): así puede volver más adelante con
   * un código, como cualquiera. Lo que pasó queda en la bitácora.
   */
  async quitar(
    id: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<void> {
    await this.modificar(sesion, async (tx, tenantId) => {
      const miembro = await this.buscar(tx, id, tenantId);
      if (esAdministradorActivo(miembro)) {
        await this.exigirOtroAdministrador(tx, tenantId, miembro.id);
      }
      await tx.membresia.delete({ where: { id: miembro.id } });
      await sacarDeLaEmpresa(tx, tenantId, miembro.usuarioId);
      // Que el próximo login no intente volver a esta empresa.
      await tx.usuario.updateMany({
        where: { id: miembro.usuarioId, ultimaEmpresaId: tenantId },
        data: { ultimaEmpresaId: null },
      });
      return filaAuditoria(
        tenantId,
        sesion,
        contexto,
        'membresia.quitar',
        { tipo: 'membresia', id: miembro.id },
        {
          usuarioId: miembro.usuarioId,
          rolId: miembro.rolId,
          estado: miembro.estado,
        },
      );
    });
  }

  /**
   * Transacción de cada cambio. El candado por empresa ordena los cambios de
   * miembros: sin él, dos administradores que se quitan el rol al mismo
   * tiempo verían cada uno "queda otro" y la empresa quedaría sin ninguno.
   * El cambio devuelve la fila de la bitácora, o null si no cambió nada. Si
   * cambió, invalida la caché de permisos de la empresa. Devuelve el tenant
   * para leer el resultado sin volver a consultarlo.
   */
  private async modificar(
    sesion: SesionActual,
    cambio: (
      tx: Tx,
      tenantId: string,
    ) => Promise<Prisma.AuditoriaCreateManyInput | null>,
  ): Promise<string> {
    const tenantId = await empresaDeEquipo(this.prisma, sesion);
    const huboCambio = await this.prisma.$transaction(async (tx) => {
      const clave = `miembros:${tenantId}`;
      await tx.$executeRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${clave}::text))`;
      const evento = await cambio(tx, tenantId);
      if (evento) await tx.auditoria.createMany({ data: evento });
      return evento !== null;
    });
    // Después del commit: el guard de la persona tiene que ver el cambio en
    // su siguiente petición, no cuando venza la caché (B43).
    if (huboCambio) await this.cache.invalidar(tenantId);
    return tenantId;
  }

  /** Un miembro (activo o suspendido) de la empresa; si no, 404. */
  private async buscar(
    bd: Tx,
    id: string,
    tenantId: string,
  ): Promise<MembresiaConDetalle> {
    const membresia = await bd.membresia.findFirst({
      where: { id, tenantId, estado: { in: ESTADOS_MIEMBRO } },
      include: CON_DETALLE,
    });
    if (!membresia) throw noEncontrado();
    return membresia;
  }

  private async exigirOtroAdministrador(
    tx: Tx,
    tenantId: string,
    excepto: string,
  ): Promise<void> {
    const otros = await tx.membresia.count({
      where: {
        tenantId,
        estado: 'activa',
        rol: { clave: CLAVE_ADMINISTRADOR },
        id: { not: excepto },
      },
    });
    if (otros === 0) {
      throw new ErrorApi(
        HttpStatus.CONFLICT,
        'ULTIMO_ADMINISTRADOR',
        'Es el único Administrador activo de la empresa. Nombra a otro antes de hacer este cambio.',
      );
    }
  }
}

/**
 * Las sesiones abiertas de la persona que estaban en esta empresa quedan sin
 * empresa activa. No se cierran: puede seguir en sus otras empresas.
 */
const sacarDeLaEmpresa = (tx: Tx, tenantId: string, usuarioId: string) =>
  tx.sesion.updateMany({
    where: { usuarioId, empresaActivaId: tenantId, revocadoEn: null },
    data: { empresaActivaId: null },
  });

function aMiembro(membresia: MembresiaConPersona, yo: string): Miembro {
  return {
    id: membresia.id,
    usuario: membresia.usuario,
    rol: aRolEmpresa(membresia.rol),
    // Solo se leen miembros (ESTADOS_MIEMBRO).
    estado: membresia.estado as Miembro['estado'],
    origen: membresia.origen,
    esYo: membresia.usuarioId === yo,
    miembroDesde: (membresia.aprobadoEn ?? membresia.creadoEn).toISOString(),
  };
}

const aDetalle = (
  membresia: MembresiaConDetalle,
  yo: string,
): DetalleMiembro => ({
  ...aMiembro(membresia, yo),
  aprobadoPor: membresia.aprobadoPor,
  actualizadoEn: membresia.actualizadoEn.toISOString(),
});
