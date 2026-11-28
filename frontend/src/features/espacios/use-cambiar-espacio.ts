import { useMutation, useQueryClient } from '@tanstack/react-query';

import { claveYo } from '@/features/inicio/espacio';
import { useSesion } from '@/services/sesion';

import { cambiarEspacio } from './api';

/**
 * Cambiar de espacio sin que quede nada del anterior:
 * 1. Guarda los tokens nuevos (con el `tid` del espacio elegido).
 * 2. Vacía la caché de todo lo demás: cada dato era de la empresa anterior.
 *    Lo que está en pantalla se vuelve a pedir con el token nuevo.
 * 3. Espera a que `/auth/me` traiga el espacio nuevo. Recién ahí termina, así
 *    el Inicio nunca muestra ni un instante la empresa anterior.
 */
export function useCambiarEspacio({ alTerminar }: { alTerminar?: () => void } = {}) {
  const clienteConsultas = useQueryClient();
  return useMutation({
    mutationFn: cambiarEspacio,
    onSuccess: async (sesion) => {
      useSesion.getState().iniciar(sesion);
      await Promise.all([
        clienteConsultas.resetQueries({ predicate: (consulta) => consulta.queryKey[0] !== claveYo[0] }),
        clienteConsultas.invalidateQueries({ queryKey: claveYo }),
      ]);
      alTerminar?.();
    },
  });
}
