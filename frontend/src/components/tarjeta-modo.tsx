import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { colors, fontFamily, motion } from '@/theme';

import { Icono } from './icono';
import { Presionable } from './presionable';
import { Texto } from './texto';

/** Cambio de elección: entre 150 y 200 ms, como un toggle. */
const DURACION = 180;
export const SOMBRA_ELEGIDA = '0 0 0 5px rgba(91,61,245,0.14), 0 20px 40px -24px rgba(60,40,140,0.7)';

type Props = {
  titulo: string;
  descripcion: string;
  ilustracion: ReactNode;
  /** Píldoras grises al pie (por ejemplo "Multiempresa", "Roles"). */
  etiquetas?: string[];
  seleccionada: boolean;
  onPress: () => void;
};

// Tarjeta grande del onboarding 3/5: ilustración arriba, título y descripción
// con un círculo de selección a la derecha. Elegida: borde morado, halo y
// sombra, y el círculo lleno con check. Se elige una sola: radio.
//
// Al cambiar de elección todo pasa con una transición corta en el hilo de UI.
// La sombra grande vive en su propia capa, siempre dibujada, y solo cambia su
// opacidad: prender y apagar un boxShadow de 40 px obliga a Android a volver
// a calcularlo y en un celular de gama baja el toque se ve trabado.
export function TarjetaModo({ titulo, descripcion, ilustracion, etiquetas, seleccionada, onPress }: Props) {
  const reducido = useReducedMotion();
  const transicion = (...propiedades: ('opacity' | 'transform' | 'borderColor' | 'backgroundColor')[]) =>
    reducido
      ? {}
      : { transitionProperty: propiedades, transitionDuration: DURACION, transitionTimingFunction: motion.curvaSalida };

  return (
    <Presionable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: seleccionada }}
      accessibilityLabel={titulo}
      accessibilityHint={descripcion}
      style={{
        gap: 12,
        padding: 18,
        borderRadius: 26,
        borderCurve: 'continuous',
        borderWidth: 2,
        borderColor: seleccionada ? colors.acento : colors.superficie,
        backgroundColor: seleccionada ? colors.superficie : colors.superficieVidrio,
        ...transicion('borderColor', 'backgroundColor'),
      }}>
      {/* Halo y sombra de la elegida: capa fija detrás, solo cambia su opacidad. */}
      <Animated.View
        testID="halo-elegida"
        pointerEvents="none"
        style={{
          position: 'absolute',
          inset: -2,
          borderRadius: 26,
          borderCurve: 'continuous',
          boxShadow: SOMBRA_ELEGIDA,
          opacity: seleccionada ? 1 : 0,
          ...transicion('opacity'),
        }}
      />
      {ilustracion}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Texto variante="cuerpo" style={{ fontSize: 17, fontFamily: fontFamily.extrabold }}>
            {titulo}
          </Texto>
          <Texto variante="subtitulo" style={{ fontSize: 13, lineHeight: 18 }}>
            {descripcion}
          </Texto>
        </View>
        <Animated.View
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            borderWidth: 2,
            borderColor: seleccionada ? colors.acento : '#C9C0EE',
            backgroundColor: seleccionada ? colors.acento : colors.superficie,
            alignItems: 'center',
            justifyContent: 'center',
            ...transicion('borderColor', 'backgroundColor'),
          }}>
          {/* El check siempre está montado: aparece con fundido y escala, sin montar nada al tocar. */}
          <Animated.View
            testID="check-elegida"
            style={{
              opacity: seleccionada ? 1 : 0,
              transform: [{ scale: seleccionada ? 1 : 0.6 }],
              ...transicion('opacity', 'transform'),
            }}>
            <Icono nombre="check" tamano={14} color={colors.sobreOscuro} />
          </Animated.View>
        </Animated.View>
      </View>

      {etiquetas && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {etiquetas.map((etiqueta) => (
            <View
              key={etiqueta}
              style={{ height: 26, paddingHorizontal: 10, justifyContent: 'center', borderRadius: 999, backgroundColor: colors.fondo }}>
              <Texto variante="nota" style={{ fontFamily: fontFamily.bold, color: colors.etiqueta }}>
                {etiqueta}
              </Texto>
            </View>
          ))}
        </View>
      )}
    </Presionable>
  );
}
