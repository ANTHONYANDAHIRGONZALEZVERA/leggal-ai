import { useMutation, useQueryClient } from '@tanstack/react-query';

import { avisarFallo } from '@/features/administracion/use-acciones';

import { CLAVES_CUENTA, guardarAjustes, guardarConsentimientos } from './api';
import type { AjustesApi, CambioAjustes, ConsentimientosApi } from './contrato';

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
      return { antes };
    },
    onError: (error, _cambio, contexto) => {
      if (contexto?.antes) cliente.setQueryData(CLAVES_CUENTA.ajustes, contexto.antes);
      avisarFallo(error);
    },
    onSuccess: (ajustes) => cliente.setQueryData(CLAVES_CUENTA.ajustes, ajustes),
  });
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
