import { useIsFocused } from 'expo-router';
import { use } from 'react';

import { PausaDeFondo } from './pausa-de-fondo';

/**
 * true si una decoración animada debe quedarse quieta: porque quien la usa lo
 * pide, porque su pantalla no está al frente o porque un modal la tapa
 * (`PausaDeFondo`). En un Stack las pantallas de
 * atrás siguen montadas (en el onboarding, al llegar al 5/5 siguen vivas la
 * 1/5 a la 4/5): sin esto sus esferas seguirían animándose sin verse y le
 * quitarían cuadros a la pantalla visible en un celular de gama baja.
 */
export function useEnPausa(pausada = false) {
  const enfocada = useIsFocused();
  const tapada = use(PausaDeFondo);
  return pausada || tapada || !enfocada;
}
