import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { type CSSAnimationKeyframes, useReducedMotion } from 'react-native-reanimated';

import { motion } from '@/theme';

import { useTrasTransicion } from './use-tras-transicion';

const fundido: CSSAnimationKeyframes = {
  from: { opacity: 0 },
  to: { opacity: 1 },
};

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Dibuja lo pesado (Skia) cuando la pantalla terminó de entrar y lo hace
 * aparecer con un fundido corto. Mientras tanto no dibuja nada: así la
 * transición tiene el celular para ella sola y no se traba en gama baja.
 * Quien lo usa conserva su tamaño, por eso nada se mueve de lugar.
 */
export function DespuesDeTransicion({ children, style }: Props) {
  const lista = useTrasTransicion();
  const reducido = useReducedMotion();
  if (!lista) return null;
  return (
    <Animated.View
      style={[
        style,
        !reducido && {
          animationName: fundido,
          animationDuration: 300,
          animationFillMode: 'both',
          animationTimingFunction: motion.curvaSalida,
        },
      ]}>
      {children}
    </Animated.View>
  );
}
