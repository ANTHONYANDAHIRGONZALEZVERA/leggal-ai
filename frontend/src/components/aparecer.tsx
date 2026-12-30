import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';

import { motion } from '@/theme';
import { useMovimientoReducido } from './use-movimiento-reducido';

type Props = {
  /** Retraso en ms del diseño (0, 100, 200…). Se acorta: ver `retrasoCorto`. */
  retraso?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

// @keyframes "rise" del diseño: sube un poco y aparece.
const subir: CSSAnimationKeyframes = {
  from: { opacity: 0, transform: [{ translateY: 16 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
};

/**
 * El diseño escalona hasta 600 ms y anima otros 600: la pantalla tardaba más de
 * un segundo en verse completa y se sentía lenta aunque ya estuviera lista. Se
 * conserva el orden, pero todo se ve antes de ~0,35 s.
 */
export const retrasoCorto = (retraso: number) => Math.min(retraso / 4, 100);

// Entrada al montar la pantalla. Usa animación CSS y no `entering`: en Android
// la animación de layout a veces no arrancaba al llegar desde el Splash y el
// bloque quedaba invisible. Con "reducir movimiento" se muestra directo.
export function Aparecer({ retraso = 0, children, style }: Props) {
  const reducido = useMovimientoReducido();
  return (
    <Animated.View
      style={[
        style,
        !reducido && {
          animationName: subir,
          animationDuration: motion.entrada,
          animationDelay: retrasoCorto(retraso),
          animationFillMode: 'both',
          animationTimingFunction: motion.curvaEntrada,
        },
      ]}>
      {children}
    </Animated.View>
  );
}
