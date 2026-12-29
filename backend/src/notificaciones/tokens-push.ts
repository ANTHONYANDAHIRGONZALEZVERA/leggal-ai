import type { Prisma } from '../generated/prisma/client';

type Bd = Pick<Prisma.TransactionClient, 'tokenPush'>;

/** Qué teléfonos: los de una sesión, todos menos los de una, o todos. */
export type FiltroSesion = { sesionId: string } | { exceptoSesionId: string };

/**
 * Deja de avisar a los teléfonos de una persona: los de una sesión (logout,
 * DELETE /users/me/push-tokens), los de las demás (logout-others) o todos
 * (restablecer la contraseña, robo de sesión detectado). Es una función y no un servicio para poder usarla dentro
 * de las transacciones de auth sin crear dependencias circulares.
 */
export function desactivarTokensPush(
  bd: Bd,
  usuarioId: string,
  filtro?: FiltroSesion,
): Prisma.PrismaPromise<Prisma.BatchPayload> {
  const sesion =
    filtro && 'sesionId' in filtro
      ? { sesionId: filtro.sesionId }
      : filtro
        ? { sesionId: { not: filtro.exceptoSesionId } }
        : {};
  return bd.tokenPush.updateMany({
    // usuarioId siempre: un sid ajeno no desactiva nada.
    where: { usuarioId, activo: true, ...sesion },
    data: { activo: false },
  });
}
