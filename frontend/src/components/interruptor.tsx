import Animated from 'react-native-reanimated';

import { colors, motion, sizes } from '@/theme';

import { Presionable } from './presionable';
import { useMovimientoReducido } from './use-movimiento-reducido';

type Props = {
  activo: boolean;
  onCambiar: (activo: boolean) => void;
  accessibilityLabel: string;
  deshabilitado?: boolean;
};

const ANCHO = 52;
const ALTO = 32;
const PERILLA = 24;

// Interruptor del diseño (.sw): pista lila que se vuelve morada y perilla
// blanca que se desliza. Solo cambian el color de la pista y el transform de
// la perilla, con transiciones CSS en el hilo de UI. Van en vistas internas:
// el Presionable ya usa su propia transición para la escala al tocar.
export function Interruptor({ activo, onCambiar, accessibilityLabel, deshabilitado }: Props) {
  const reducido = useMovimientoReducido();
  const transicion = (propiedad: 'backgroundColor' | 'transform') =>
    reducido
      ? {}
      : ({
          transitionProperty: propiedad,
          transitionDuration: motion.entrada,
          transitionTimingFunction: motion.curvaSalida,
        } as const);

  return (
    <Presionable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: activo, disabled: deshabilitado }}
      disabled={deshabilitado}
      onPress={() => onCambiar(!activo)}
      hitSlop={(sizes.tactilMinimo - ALTO) / 2}>
      <Animated.View
        style={{
          width: ANCHO,
          height: ALTO,
          borderRadius: ALTO / 2,
          backgroundColor: activo ? colors.acentoFondo : colors.apagado,
          ...transicion('backgroundColor'),
        }}>
        <Animated.View
          testID="perilla"
          style={{
            position: 'absolute',
            left: 4,
            top: 4,
            width: PERILLA,
            height: PERILLA,
            borderRadius: PERILLA / 2,
            backgroundColor: colors.sobreOscuro, // blanca en los dos temas, como en el sistema
            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
            transform: [{ translateX: activo ? ANCHO - PERILLA - 8 : 0 }],
            ...transicion('transform'),
          }}
        />
      </Animated.View>
    </Presionable>
  );
}
