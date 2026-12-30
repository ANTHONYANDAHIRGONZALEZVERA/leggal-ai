import { t } from '@lingui/core/macro';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { colors, motion } from '@/theme';

import type { PersonaRef } from './contrato';
import { Iniciales } from './piezas';

/**
 * Elegir quién lleva un caso o una actividad: iniciales del equipo. El aro del
 * elegido es una capa fija que solo cambia su opacidad (regla de selección de fluidez).
 */
export function SelectorResponsable({
  personas,
  valor,
  onCambiar,
}: {
  personas: PersonaRef[];
  valor: string;
  onCambiar: (id: string) => void;
}) {
  const reducido = useMovimientoReducido();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t`Responsable`}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {personas.map((r) => {
        const elegido = r.id === valor;
        return (
          <Presionable
            key={r.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: elegido }}
            accessibilityLabel={r.nombre}
            onPress={() => onCambiar(r.id)}
            style={{ alignItems: 'center', gap: 4, width: 64 }}>
            <View style={{ padding: 4 }}>
              <Iniciales nombre={r.nombre} tamano={40} />
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    position: 'absolute',
                    inset: 0,
                    borderRadius: 24,
                    borderWidth: 2,
                    borderColor: colors.acento,
                    opacity: elegido ? 1 : 0,
                  },
                  !reducido && {
                    transitionProperty: 'opacity',
                    transitionDuration: motion.estado,
                    transitionTimingFunction: 'ease-out',
                  },
                ]}
              />
            </View>
            <Texto
              variante="nota"
              numberOfLines={1}
              style={{ fontSize: 11, color: elegido ? colors.acento : colors.textoSecundario }}>
              {r.nombre.split(' ')[0]}
            </Texto>
          </Presionable>
        );
      })}
    </View>
  );
}
