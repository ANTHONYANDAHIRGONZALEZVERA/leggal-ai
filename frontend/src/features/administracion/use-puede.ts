import { useQuery } from '@tanstack/react-query';

import { CLAVES, consultarMisPermisos } from './api';
import { alcanzaNivel, type ClaveModulo } from './catalogo';

/**
 * ¿Su rol puede editar este módulo? Sirve para esconder "Nuevo caso" o
 * "Editar" a quien solo puede ver. Mientras no se sabe, no se muestra. Igual
 * el servidor revisa cada acción: esto es solo para no ofrecer lo imposible.
 */
export function usePuedeEditar(modulo: ClaveModulo) {
  const mios = useQuery({
    queryKey: CLAVES.misPermisos,
    queryFn: consultarMisPermisos,
    staleTime: 30_000,
    meta: { accesoPropio: true },
  });
  return !!mios.data && alcanzaNivel(mios.data.permisos[modulo], 'editar');
}
