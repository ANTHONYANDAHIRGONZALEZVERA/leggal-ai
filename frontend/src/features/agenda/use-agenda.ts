import { useMutation, useQueryClient } from '@tanstack/react-query';

import { avisarFallo } from '@/features/administracion/use-acciones';

import { CLAVES_AGENDA, editarActividad } from './api';
import type { Actividad, CambioRapido } from './contrato';

/**
 * Marcar completada o un paso de preparación: cambia al instante y, si el
 * servidor falla, vuelve a lo anterior y avisa. Después se actualizan la
 * agenda y los casos (su próximo plazo y trazabilidad dependen de esto).
 */
export function useCambioRapido(id: string) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (cambio: CambioRapido) => editarActividad(id, cambio),
    onMutate: async (cambio) => {
      await cliente.cancelQueries({ queryKey: CLAVES_AGENDA.una(id) });
      const antes = cliente.getQueryData<Actividad>(CLAVES_AGENDA.una(id));
      if (antes) {
        cliente.setQueryData<Actividad>(CLAVES_AGENDA.una(id), {
          ...antes,
          completada: cambio.completada ?? antes.completada,
          preparacion: antes.preparacion.map((p) => cambio.preparacion?.find((c) => c.id === p.id) ?? p),
        });
      }
      return { antes };
    },
    onError: (error, _c, contexto) => {
      if (contexto?.antes) cliente.setQueryData(CLAVES_AGENDA.una(id), contexto.antes);
      avisarFallo(error);
    },
    onSuccess: (actividad) => {
      cliente.setQueryData(CLAVES_AGENDA.una(id), actividad);
      void cliente.invalidateQueries({ queryKey: CLAVES_AGENDA.lista });
      void cliente.invalidateQueries({ queryKey: ['casos'] });
    },
  });
}
