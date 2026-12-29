import { useEffect, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Easing, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useTrasTransicion } from './use-tras-transicion';
import { useMovimientoReducido } from './use-movimiento-reducido';

/** Lo que tarda lo de Skia en aparecer cuando ya se puede dibujar. */
export const APARICION_MS = 300;
const SALIDA = Easing.bezier(0.23, 1, 0.32, 1);

type Props = {
  /** Recibe la opacidad de aparición (0 → 1) para usarla dentro del Canvas. */
  children: (aparicion: SharedValue<number>) => ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Dibuja lo pesado (Skia) cuando la pantalla terminó de entrar: así la
 * transición tiene el celular para ella sola y no se traba en gama baja.
 *
 * El fundido va dentro del dibujo (`<Group opacity={aparicion}>`), nunca en
 * una vista con opacidad 0 alrededor del Canvas: en Android, un Canvas que se
 * crea dentro de una vista invisible a veces no llega a dibujarse y la esfera
 * quedaba en blanco. Quien lo usa conserva su tamaño: nada se mueve de lugar.
 */
export function DespuesDeTransicion({ children, style }: Props) {
  const lista = useTrasTransicion();
  if (!lista) return null;
  return <Aparecida style={style}>{children}</Aparecida>;
}

function Aparecida({ children, style }: Props) {
  const reducido = useMovimientoReducido();
  const aparicion = useSharedValue(reducido ? 1 : 0);

  useEffect(() => {
    if (!reducido) aparicion.set(withTiming(1, { duration: APARICION_MS, easing: SALIDA }));
  }, [reducido, aparicion]);

  return (
    <View testID="despues-de-transicion" style={style}>
      {children(aparicion)}
    </View>
  );
}
