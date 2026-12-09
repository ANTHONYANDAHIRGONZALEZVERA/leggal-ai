import { useEffect } from 'react';

import { useSesion } from '@/services/sesion';

import { registrarTokenPush } from './push';
import { usePermisoNotificaciones } from './use-permiso-notificaciones';

/**
 * Mantiene registrado el token push mientras haya sesión y permiso. Se registra:
 * - al abrir la app con la sesión guardada, o al entrar (cada sesión nueva
 *   necesita el suyo: el logout da de baja el de la anterior);
 * - en cuanto el permiso pasa a concedido (onboarding, o al volver de Ajustes).
 * Nunca pide el permiso: eso se hace en el momento oportuno (onboarding 4/5 y 5/5).
 * Si falla (sin red), se reintenta la próxima vez que cambie algo de lo anterior.
 */
export function useRegistroPush(): void {
  // El id solo con tokens: sin ellos no hay sesión a la cual ligar el token.
  const usuarioId = useSesion(({ tokens, usuario }) => (tokens ? usuario?.id : undefined));
  const { estado } = usePermisoNotificaciones();

  useEffect(() => {
    if (!usuarioId || estado !== 'concedido') return;
    registrarTokenPush().catch(() => {
      // Ver arriba: no es motivo para molestar a la persona.
    });
  }, [usuarioId, estado]);
}
