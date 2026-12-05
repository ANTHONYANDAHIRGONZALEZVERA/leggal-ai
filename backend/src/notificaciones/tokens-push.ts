import type { Prisma } from '../generated/prisma/client';

type Bd = Pick<Prisma.TransactionClient, 'tokenPush'>;

/**
 * Deja de avisar a los teléfonos de una persona: los de una sesión (logout,
 * DELETE /users/me/push-tokens) o todos (restablecer la contraseña, robo de
 * sesión detectado). Es una función y no un servicio para poder usarla dentro
 * de las transacciones de auth sin crear dependencias circulares.
 */
export function desactivarTokensPush(
  bd: Bd,
  usuarioId: string,
  sesionId?: string,
): Prisma.PrismaPromise<Prisma.BatchPayload> {
  return bd.tokenPush.updateMany({
    // usuarioId siempre: un sid ajeno no desactiva nada.
    where: { usuarioId, activo: true, ...(sesionId && { sesionId }) },
    data: { activo: false },
  });
}
