import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { avisarFallo } from '@/features/administracion/use-acciones';

import { CLAVES_CUENTA, consultarAjustes, guardarAjustes, guardarConsentimientos } from './api';
import type { AjustesApi, CambioAjustes, ConsentimientosApi } from './contrato';

// Con varios toques seguidos (el "+" de la velocidad) las respuestas pueden
// llegar tarde o en desorden: solo la del último toque se copia a la pantalla.
// Si se copiara la de un toque anterior, la barra retrocedería un instante.
let ultimoToque = 0;

/**
 * Guarda un ajuste al tocarlo, sin botón "Guardar": la pantalla cambia al
 * instante y, si el servidor falla, vuelve a lo anterior y avisa.
 */
export function useGuardarAjustes() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: guardarAjustes,
    onMutate: async (cambio: CambioAjustes) => {
      await cliente.cancelQueries({ queryKey: CLAVES_CUENTA.ajustes });
      const antes = cliente.getQueryData<AjustesApi>(CLAVES_CUENTA.ajustes);
      if (antes) {
        cliente.setQueryData<AjustesApi>(CLAVES_CUENTA.ajustes, {
          asistente: { ...antes.asistente, ...cambio.asistente },
          notificaciones: { ...antes.notificaciones, ...cambio.notificaciones },
        });
      }
      return { antes, toque: ++ultimoToque };
    },
    onError: (error, _cambio, contexto) => {
      // Solo el último toque deshace; si otros fallaron antes, se vuelve a
      // pedir lo que de verdad quedó guardado.
      if (contexto?.toque === ultimoToque) {
        if (contexto.antes) cliente.setQueryData(CLAVES_CUENTA.ajustes, contexto.antes);
        void cliente.invalidateQueries({ queryKey: CLAVES_CUENTA.ajustes });
      }
      avisarFallo(error);
    },
    onSuccess: (ajustes, _cambio, contexto) => {
      if (contexto.toque === ultimoToque) cliente.setQueryData(CLAVES_CUENTA.ajustes, ajustes);
    },
  });
}

/** La voz y la velocidad con que el asistente lee sus respuestas (Ajustes). */
export function useAjustesAsistente() {
  const consulta = useQuery({
    queryKey: CLAVES_CUENTA.ajustes,
    queryFn: consultarAjustes,
    staleTime: 30_000,
    meta: { accesoPropio: true },
  });
  return consulta.data?.asistente;
}

/** Igual que los ajustes: cada consentimiento se guarda al tocarlo. */
export function useGuardarConsentimientos() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: guardarConsentimientos,
    onMutate: async (cambio: Partial<ConsentimientosApi>) => {
      await cliente.cancelQueries({ queryKey: CLAVES_CUENTA.consentimientos });
      const antes = cliente.getQueryData<ConsentimientosApi>(CLAVES_CUENTA.consentimientos);
      if (antes) cliente.setQueryData<ConsentimientosApi>(CLAVES_CUENTA.consentimientos, { ...antes, ...cambio });
      return { antes };
    },
    onError: (error, _cambio, contexto) => {
      if (contexto?.antes) cliente.setQueryData(CLAVES_CUENTA.consentimientos, contexto.antes);
      avisarFallo(error);
    },
    onSuccess: (datos) => cliente.setQueryData(CLAVES_CUENTA.consentimientos, datos),
  });
}
