import { useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';

import { CLAVES_AVISOS, consultarNoLeidas, marcarLeida, marcarTodasLeidas } from './api';
import type { PaginaAvisos } from './contrato';

type Paginas = InfiniteData<PaginaAvisos, string | null>;

/** Cuántos avisos sin leer tiene la persona en la empresa activa (la campana del Inicio). */
export function useNoLeidas(activa = true) {
  return useQuery({
    enabled: activa,
    queryKey: CLAVES_AVISOS.noLeidas,
    queryFn: consultarNoLeidas,
    // La campana se ve en cada vuelta al Inicio: medio minuto evita pedirlo en cada una.
    staleTime: 30_000,
    select: (d) => d.noLeidas,
  });
}

/**
 * Marca como leído en la caché, antes de que responda el servidor: la persona
 * toca un aviso y se va a otra pantalla, no tiene que esperar. `id` null: todos.
 * Con un id, solo se llama si ese aviso estaba sin leer: la cuenta baja en uno.
 */
function marcarEnCache(cliente: QueryClient, id: string | null) {
  const restar = (n: number) => (id === null ? 0 : Math.max(0, n - 1));
  // Todas las listas: el mismo aviso puede estar en "Todas" y en "Plazos".
  cliente.setQueriesData<Paginas>({ queryKey: [...CLAVES_AVISOS.todas, 'lista'] }, (d) =>
    d
      ? {
          ...d,
          pages: d.pages.map((p) => ({
            ...p,
            noLeidas: restar(p.noLeidas),
            avisos: p.avisos.map((a) => (a.leida || (id !== null && a.id !== id) ? a : { ...a, leida: true })),
          })),
        }
      : d,
  );
  cliente.setQueryData<{ noLeidas: number }>(CLAVES_AVISOS.noLeidas, (d) => (d ? { noLeidas: restar(d.noLeidas) } : d));
}

export function useMarcarAvisos() {
  const cliente = useQueryClient();
  // Si el servidor no lo guardó, se vuelve a pedir: la caché no queda mintiendo.
  const corregir = () => void cliente.invalidateQueries({ queryKey: CLAVES_AVISOS.todas });
  return {
    /** Solo para un aviso sin leer: así no se gasta una petición al volver a tocarlo. */
    una: (id: string) => {
      marcarEnCache(cliente, id);
      marcarLeida(id).catch(corregir);
    },
    todas: () => {
      marcarEnCache(cliente, null);
      marcarTodasLeidas().catch(corregir);
    },
  };
}
