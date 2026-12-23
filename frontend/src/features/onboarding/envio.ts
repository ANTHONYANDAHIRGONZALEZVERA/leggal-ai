import { t } from '@lingui/core/macro';
import { api } from '@/services/api';
import { crearEspacioPersonal } from '@/features/empresas/api';
import type { UsuarioApi } from '@/services/api/contrato';
import { marcarTourPendiente } from '@/services/entrada';
import { useSesion } from '@/services/sesion';

import { useBorradorOnboarding } from './borrador';
import type { AreaValidada, Modo, PreferenciasValidadas } from './esquemas';

// Envío final del onboarding (F31): todo lo de los 5 pasos en una sola
// petición (B34), según el contrato del backend (docs/api/empresas.md).

export const RUTA_ONBOARDING = '/users/me/onboarding';

/** Cuerpo de PATCH /users/me/onboarding. */
export type DatosOnboarding = {
  nombreVisible: string;
  nombreUsuario: string;
  perfilProfesional: AreaValidada;
  modo: Modo;
  preferencias: PreferenciasValidadas;
};

/**
 * ¿Hace falta el espacio personal? Siempre en modo Personal (plan, B35); y en
 * Colaborativo si todavía no tiene empresa (no creó una ni lo aprobaron), para
 * que tenga dónde trabajar mientras espera.
 */
export function necesitaEspacioPersonal({
  modo,
  empresaCreada,
  solicitudAprobada,
}: {
  modo: Modo;
  empresaCreada: boolean;
  solicitudAprobada: boolean;
}) {
  return modo === 'personal' || (!empresaCreada && !solicitudAprobada);
}

/**
 * Crea el espacio personal si hace falta y envía el onboarding. Al terminar,
 * la sesión trae el usuario con el onboarding hecho y la navegación lleva sola
 * a Inicio. Si algo falla, lanza el ErrorApi y no se pierde el borrador.
 */
export async function enviarOnboarding(preferencias: PreferenciasValidadas) {
  const { perfil, area, modo, empresa, solicitud, vaciar } = useBorradorOnboarding.getState();
  if (!perfil || !area || !modo) throw new Error(t`Faltan pasos del onboarding`);

  if (necesitaEspacioPersonal({ modo, empresaCreada: Boolean(empresa), solicitudAprobada: solicitud?.estado === 'aprobada' })) {
    // Idempotente en el servidor: si ya existe, devuelve el mismo espacio.
    await crearEspacioPersonal();
  }

  const datos: DatosOnboarding = {
    nombreVisible: perfil.nombre,
    nombreUsuario: perfil.usuario,
    perfilProfesional: area,
    modo,
    preferencias,
  };
  const { usuario } = await api.peticion<{ usuario: UsuarioApi }>(RUTA_ONBOARDING, { metodo: 'PATCH', cuerpo: datos });

  // Antes de actualizar la sesión: al cambiar, la navegación decide a dónde
  // ir (app/index.tsx) y lo primero es el Tour (F32).
  marcarTourPendiente();
  useSesion.getState().actualizarUsuario(usuario);
  vaciar();
}
