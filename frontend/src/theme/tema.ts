import { cambiarPaleta, type ModoTema } from './colors';
import { recolorearTipografia } from './typography';

/**
 * Cambia los colores de toda la app: paleta, degradados y estilos de texto.
 * Después la raíz vuelve a montar las pantallas para que los lean
 * (app/_layout.tsx). Si el tema ya era ese, no hace nada.
 */
export function aplicarTema(modo: ModoTema) {
  if (cambiarPaleta(modo)) recolorearTipografia();
}
