import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma } from '../generated/prisma/client';

/**
 * Lo que PostgreSQL necesita saber para aplicar la seguridad a nivel de fila
 * (B36, docs/api/rls.md). Cada consulta de la API lo copia a la transacción
 * con set_config(..., true) antes de ejecutarse.
 */
export interface ContextoBd {
  /** app.tenant_id: la empresa activa, el `tid` del JWT. */
  tenantId: string | null;
  /** app.usuario_id: la persona, el `sub` del JWT. Abre sus membresías en todas sus empresas. */
  usuarioId: string | null;
  /** app.hash_invitacion: el hash del código que se está viendo o canjeando. */
  hashInvitacion: string | null;
}

const vacio = (): ContextoBd => ({
  tenantId: null,
  usuarioId: null,
  hashInvitacion: null,
});

const almacen = new AsyncLocalStorage<ContextoBd>();

/** Corre `fn` con un contexto nuevo y vacío: uno por petición HTTP. */
export const conContextoBd = <T>(fn: () => T): T => almacen.run(vacio(), fn);

/** El contexto de la petición en curso (o null fuera de una petición). */
export const contextoBd = (): ContextoBd | null => almacen.getStore() ?? null;

/**
 * Completa el contexto de la petición: el guard pone la persona y la empresa
 * del JWT; el login y el refresh, la persona; los códigos, su hash. Aplica a
 * las consultas que se hagan **después**. Dentro de una transacción ya
 * abierta no cambia nada (ver usarEmpresaEnTransaccion).
 *
 * Fuera de una petición (pruebas unitarias, tareas) crea el contexto.
 */
export function fijarContextoBd(cambios: Partial<ContextoBd>): void {
  const actual = almacen.getStore();
  if (actual) {
    Object.assign(actual, cambios);
  } else {
    almacen.enterWith({ ...vacio(), ...cambios });
  }
}

type ConRaw = Pick<Prisma.TransactionClient, '$executeRaw'>;

/**
 * Copia el contexto a la transacción. `true` en set_config: el valor vive
 * solo hasta el fin de la transacción, así nunca queda pegado en una conexión
 * del pool que después use otra petición. '' cuenta como "sin valor".
 */
export function aplicarContextoBd(bd: ConRaw, contexto = contextoBd()) {
  return bd.$executeRaw`SELECT
    set_config('app.tenant_id', ${contexto?.tenantId ?? ''}, true),
    set_config('app.usuario_id', ${contexto?.usuarioId ?? ''}, true),
    set_config('app.hash_invitacion', ${contexto?.hashInvitacion ?? ''}, true)`;
}

/**
 * Los únicos flujos autenticados que escriben en una empresa que todavía no
 * es la del JWT. Cada uno valida antes, en el código, que puede hacerlo.
 * Lista cerrada a propósito: un cruce nuevo se agrega aquí y en CLAUDE.md.
 */
export type CruceDeEmpresa =
  /** POST /tenants: la empresa recién creada recibe sus roles y su administrador. */
  | 'crear_empresa'
  /** POST /invitations/redeem: el código ya se validó; se crea la membresía y se gasta un uso. */
  | 'canjear_codigo'
  /** DELETE /join-requests/me/:id: la solicitud es de la persona (se buscó por su usuario). */
  | 'cancelar_solicitud';

/**
 * Contexto de sistema explícito: dentro de **esta transacción** la empresa
 * pasa a ser `tenantId`. No toca el contexto de la petición, así que al
 * terminar la transacción el cruce se acaba solo.
 */
export async function usarEmpresaEnTransaccion(
  tx: ConRaw,
  tenantId: string,
  _cruce: CruceDeEmpresa,
): Promise<void> {
  await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
}
