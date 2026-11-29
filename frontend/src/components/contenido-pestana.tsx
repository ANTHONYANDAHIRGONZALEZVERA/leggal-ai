import type { ReactNode } from 'react';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { motion } from '@/theme';

import { useEnPausa } from './use-en-pausa';

/** Corto: se cambia de pestaña muchas veces al día. */
export const FUNDIDO_PESTANA_MS = 180;

/**
 * Contenido de una pestaña. Android cambia de pestaña de golpe y, al volver,
 * las esferas (Skia) tardan un cuadro en redibujarse: se veía un parpadeo. Al
 * volver, el contenido aparece con un fundido corto (solo opacidad, en el hilo
 * de UI). La primera vez ya está a la vista: no espera nada.
 */
export function ContenidoPestana({ children }: { children: ReactNode }) {
  const oculta = useEnPausa();
  const reducido = useReducedMotion();

  return (
    <Animated.View
      testID="contenido-pestana"
      style={{
        flex: 1,
        opacity: oculta ? 0 : 1,
        ...(!reducido && {
          transitionProperty: 'opacity',
          transitionDuration: FUNDIDO_PESTANA_MS,
          transitionTimingFunction: motion.curvaSalida,
        }),
      }}>
      {children}
    </Animated.View>
  );
}
