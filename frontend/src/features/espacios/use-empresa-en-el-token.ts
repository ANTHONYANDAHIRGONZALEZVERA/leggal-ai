import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { crearEspacioPersonal } from '@/features/empresas/api';
import { claveYo, queHacerSinEmpresa } from '@/features/inicio/espacio';
import { consultarYo } from '@/features/auth/api';
import { avisar } from '@/services/avisos';

import { useCambiarEspacio } from './use-cambiar-espacio';

/**
 * El token siempre trae una empresa (revisión de Joel en la #34): si /auth/me
 * dice que no, se resuelve sola enseguida, sin que el Inicio muestre una
 * empresa en la que el servidor no la deja trabajar.
 * - Una sola empresa activa: entra a esa con `switch-tenant`.
 * - Varias: lleva a "Elige tu espacio".
 * - Ninguna: crea (o recupera) su espacio personal.
 * Cada situación se atiende una sola vez: si cierra "Elige tu espacio" sin
 * elegir, no se le vuelve a abrir en bucle.
 */
export function useEmpresaEnElToken() {
  const yo = useQuery({ queryKey: claveYo, queryFn: consultarYo, staleTime: 60_000 });
  const cliente = useQueryClient();
  const cambiar = useCambiarEspacio();
  const atendida = useRef<string | null>(null);

  useEffect(() => {
    if (!yo.data) return;
    const que = queHacerSinEmpresa(yo.data);
    if (que.accion === 'listo') {
      atendida.current = null;
      return;
    }
    const clave = JSON.stringify(que);
    if (atendida.current === clave) return;
    atendida.current = clave;

    const fallo = (error: Error) => {
      // Se vuelve a intentar con el próximo /auth/me (por ejemplo, al volver la red).
      atendida.current = null;
      avisar(error.message, 'error');
    };
    if (que.accion === 'entrar') cambiar.mutate(que.empresaId, { onError: fallo });
    else if (que.accion === 'elegir') router.push('/espacios');
    else {
      crearEspacioPersonal()
        .then(() => cliente.invalidateQueries({ queryKey: claveYo }))
        .catch(fallo);
    }
  }, [yo.data, cambiar, cliente]);
}
