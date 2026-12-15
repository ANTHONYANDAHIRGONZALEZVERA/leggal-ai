import { useIsFocused } from 'expo-router';

/**
 * true si una decoración animada debe quedarse quieta: porque quien la usa lo
 * pide o porque su pantalla no está al frente. En un Stack las pantallas de
 * atrás siguen montadas (en el onboarding, al llegar al 5/5 siguen vivas la
 * 1/5 a la 4/5): sin esto sus esferas seguirían animándose sin verse y le
 * quitarían cuadros a la pantalla visible en un celular de gama baja.
 */
export function useEnPausa(pausada = false) {
  const enfocada = useIsFocused();
  return pausada || !enfocada;
}
