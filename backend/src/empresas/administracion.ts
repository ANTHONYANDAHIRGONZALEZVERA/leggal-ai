import { HttpStatus, InternalServerErrorException } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import {
  type EntidadAuditada,
  filaAuditoria as fila,
} from '../auditoria/fila-auditoria';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import type { Prisma, Rol } from '../generated/prisma/client';
import { aRolAsignado } from './invitaciones.service';
import type { RolEmpresa } from './esquemas';

// Piezas comunes de las rutas de administración de la empresa activa:
// códigos (B38) y solicitudes (B40). Todas van detrás de @RequierePermiso(),
// así que la membresía activa y el permiso ya están revisados.

type Bd = Prisma.TransactionClient;

/**
 * La empresa activa (tid del token) si es de equipo. El espacio personal es
 * de una sola persona: no genera códigos ni recibe solicitudes, aunque su
 * dueño sea Administrador. Devuelve el tenant_id para no repetir la lectura
 * del token en cada servicio.
 */
export async function empresaDeEquipo(
  bd: Bd,
  sesion: SesionActual,
): Promise<string> {
  // PermisosGuard ya cortó con 403 EMPRESA_NO_ELEGIDA: llegar aquí sin tid es
  // un error de programación (la ruta se quedó sin @RequierePermiso()).
  if (!sesion.empresaId || !sesion.membresia) {
    throw new InternalServerErrorException(
      'Ruta de administración sin @RequierePermiso()',
    );
  }
  const empresa = await bd.empresa.findUniqueOrThrow({
    where: { id: sesion.empresaId },
    select: { tipo: true },
  });
  if (empresa.tipo === 'personal') {
    throw new ErrorApi(
      HttpStatus.FORBIDDEN,
      'ESPACIO_PERSONAL',
      'Tu espacio personal es solo tuyo: no tiene códigos ni solicitudes. Cambia a una empresa.',
    );
  }
  return sesion.empresaId;
}

/**
 * El rol tiene que ser de la misma empresa. Si es de otra (o no existe) se
 * responde igual, 400 en el campo rolId, para no revelar ids de otras
 * empresas. La llave compuesta (tenant_id, rol_id) lo impediría igual en la
 * base, pero con un 500.
 */
export async function rolDeLaEmpresa(
  bd: Bd,
  tenantId: string,
  rolId: string,
): Promise<Rol> {
  const rol = await bd.rol.findFirst({ where: { id: rolId, tenantId } });
  if (!rol) {
    throw ErrorApi.validacion({ rolId: 'Elige un rol de tu empresa' });
  }
  return rol;
}

export const aRolEmpresa = (rol: Rol): RolEmpresa => ({
  id: rol.id,
  ...aRolAsignado(rol),
});

/**
 * Fila de la bitácora para una acción del administrador en la empresa
 * activa (atajo de auditoria/fila-auditoria.ts). `detalle` nunca lleva
 * códigos en claro ni su huella; el dispositivo va dentro de él.
 */
export const filaAuditoria = (
  tenantId: string,
  sesion: SesionActual,
  contexto: ContextoPeticion,
  accion: string,
  entidad: { tipo: EntidadAuditada; id: string },
  detalle: Prisma.InputJsonObject,
): Prisma.AuditoriaCreateManyInput =>
  fila({
    tenantId,
    actorId: sesion.usuarioId,
    accion,
    entidad,
    contexto,
    detalle,
  });
