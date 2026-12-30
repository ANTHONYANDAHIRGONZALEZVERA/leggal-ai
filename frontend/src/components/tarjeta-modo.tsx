import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { colors, fontFamily, motion } from '@/theme';

import { Icono } from './icono';
import { Presionable } from './presionable';
import { Texto } from './texto';
import { useMovimientoReducido } from './use-movimiento-reducido';

/** Cambio de elección: entre 150 y 200 ms, como un toggle. */
const DURACION = 180;
export const SOMBRA_ELEGIDA = '0 0 0 5px rgba(91,61,245,0.14), 0 20px 40px -24px rgba(60,40,140,0.7)';
const RADIO = 26;
const LADO_CIRCULO = 26;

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
// Para que elegir se vea fluido en gama baja, la tarjeta nunca cambia de
// estilo: el aspecto de "elegida" (borde, fondo, halo y sombra) es una capa
// fija encima de la base y solo cambia su opacidad, lo más barato de animar.
// Prender y apagar un boxShadow de 40 px obligaba a Android a recalcularlo y
// el cambio de color de borde y fondo saltaba de golpe.
export function TarjetaModo({ titulo, descripcion, ilustracion, etiquetas, seleccionada, onPress }: Props) {
  const reducido = useMovimientoReducido();
  const aparecer = (visible: boolean) => ({
    opacity: visible ? 1 : 0,
    ...(!reducido && {
      transitionProperty: 'opacity',
      transitionDuration: DURACION,
      transitionTimingFunction: motion.curvaSalida,
    }),
  });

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
        borderRadius: RADIO,
        borderCurve: 'continuous',
        borderWidth: 2,
        borderColor: colors.superficie,
        backgroundColor: colors.superficieVidrio,
      }}>
      {/* Aspecto de elegida: capa fija detrás del contenido, solo cambia su opacidad. */}
      <Animated.View
        testID="capa-elegida"
        pointerEvents="none"
        style={{
          position: 'absolute',
          inset: -2,
          borderRadius: RADIO,
          borderCurve: 'continuous',
          borderWidth: 2,
          borderColor: colors.acento,
          backgroundColor: colors.superficie,
          boxShadow: SOMBRA_ELEGIDA,
          ...aparecer(seleccionada),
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
        {/* Círculo vacío de base y, encima, el lleno con check que aparece. */}
        <View
          style={{
            width: LADO_CIRCULO,
            height: LADO_CIRCULO,
            borderRadius: LADO_CIRCULO / 2,
            borderWidth: 2,
            borderColor: colors.apagado,
            backgroundColor: colors.superficie,
          }}>
          <Animated.View
            testID="check-elegida"
            style={{
              position: 'absolute',
              inset: -2,
              borderRadius: LADO_CIRCULO / 2,
              backgroundColor: colors.acentoFondo,
              alignItems: 'center',
              justifyContent: 'center',
              ...aparecer(seleccionada),
            }}>
            <Icono nombre="check" tamano={14} color={colors.sobreOscuro} />
          </Animated.View>
        </View>
      </View>

      {etiquetas && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {etiquetas.map((etiqueta) => (
            <View
              key={etiqueta}
              style={{
                height: 26,
                paddingHorizontal: 10,
                justifyContent: 'center',
                borderRadius: 999,
                backgroundColor: colors.fondo,
              }}>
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
