import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { claveYo } from '@/features/inicio/espacio';

import { cambiarEspacio } from './api';

/**
 * Tras recibir tokens de otra empresa (cambiar de espacio, crear una o entrar
 * con un código): todo lo guardado era de la anterior y se vuelve a pedir;
 * `/auth/me` trae el espacio nuevo antes de seguir.
 */
export function olvidarEmpresaAnterior(clienteConsultas: QueryClient) {
  return Promise.all([
    clienteConsultas.resetQueries({ predicate: (consulta) => consulta.queryKey[0] !== claveYo[0] }),
    clienteConsultas.invalidateQueries({ queryKey: claveYo }),
  ]);
}

/**
 * Cambiar de espacio sin que quede nada del anterior:
 * 1. Guarda los tokens nuevos (con el `tid` del espacio elegido): lo hace el
 *    cliente de la API, en la misma cola que el refresh.
 * 2. Vacía la caché de todo lo demás: cada dato era de la empresa anterior.
 *    Lo que está en pantalla se vuelve a pedir con el token nuevo.
 * 3. Espera a que `/auth/me` traiga el espacio nuevo. Recién ahí termina, así
 *    el Inicio nunca muestra ni un instante la empresa anterior.
 *
 * Si falla (por ejemplo SIN_ACCESO_EMPRESA: lo suspendieron con la lista
 * abierta), se vuelve a pedir `/auth/me`, como dice el contrato, para que
 * "Elige tu espacio" deje de ofrecer ese espacio.
 */
export function useCambiarEspacio({ alTerminar }: { alTerminar?: () => void } = {}) {
  const clienteConsultas = useQueryClient();
  return useMutation({
    mutationFn: cambiarEspacio,
    // "Elige tu espacio" muestra su propio error (SIN_ACCESO_EMPRESA): no hace falta llevarla ahí.
    meta: { accesoPropio: true },
    onSuccess: async () => {
      await olvidarEmpresaAnterior(clienteConsultas);
      alTerminar?.();
    },
    onError: () => clienteConsultas.invalidateQueries({ queryKey: claveYo }),
  });
}
