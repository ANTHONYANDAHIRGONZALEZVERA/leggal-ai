import { useReducedMotion } from 'react-native-reanimated';

import { usePreferencias } from '@/services/preferencias';

/**
 * Si la app debe quedarse quieta: lo pidió el sistema (accesibilidad del
 * teléfono) o la persona en Ajustes → "Animaciones reducidas". Reemplaza a
 * useReducedMotion de Reanimated en toda la app.
 */
export function useMovimientoReducido() {
  const sistema = useReducedMotion();
  const ajuste = usePreferencias((p) => p.animacionesReducidas);
  return sistema || ajuste;
}
