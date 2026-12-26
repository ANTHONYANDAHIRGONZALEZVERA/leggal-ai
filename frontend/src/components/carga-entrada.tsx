import { t } from '@lingui/core/macro';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';

import { colors, gradients, motion, radius } from '@/theme';

import { Icono } from './icono';
import { Texto } from './texto';
import { useMovimientoReducido } from './use-movimiento-reducido';

/** Lo que tarda en desvanecerse: lento a propósito, es una vez por entrada. */
export const SALIDA_CARGA_MS = 600;
/** Un respiro para que las esferas ya dibujadas den su primer cuadro. */
const ESPERA_PRIMER_CUADRO_MS = 150;

const respirar: CSSAnimationKeyframes = {
  from: { opacity: 0.75, transform: [{ scale: 0.94 }] },
  to: { opacity: 1, transform: [{ scale: 1 }] },
};

/**
 * true desde que todo estuvo listo por primera vez (la transición terminó y
 * llegaron los datos). Queda fijo: si después vuelve a cargar (otro espacio),
 * la carga no tapa otra vez la pantalla.
 */
export function useListaUnaVez(listo: boolean) {
  const [revelado, setRevelado] = useState(false);
  if (listo && !revelado) setRevelado(true);
  return revelado || listo;
}

type Props = {
  /** true cuando todo lo de atrás está listo (datos y decoraciones). */
  lista: boolean;
};

/**
 * Pantalla de carga al entrar a la app (después de iniciar sesión o de
 * terminar el onboarding). Tapa el Inicio mientras se arma detrás (datos del
 * espacio, esferas y ondas) y, cuando está listo, se desvanece despacio: así
 * no se ve nada aparecer de golpe ni a medio dibujar.
 */
export function CargaEntrada({ lista }: Props) {
  const reducido = useMovimientoReducido();
  // Si ya estaba todo listo al montar, no se muestra.
  const [montada, setMontada] = useState(!lista);

  useEffect(() => {
    if (!lista) return;
    // Se quita al terminar de desvanecerse: deja de animar y de tapar.
    const quitar = setTimeout(() => setMontada(false), ESPERA_PRIMER_CUADRO_MS + SALIDA_CARGA_MS + 50);
    return () => clearTimeout(quitar);
  }, [lista]);

  if (!montada) return null;

  return (
    <Animated.View
      pointerEvents={lista ? 'none' : 'auto'}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t`Preparando tu espacio`}
      style={[
        StyleSheet.absoluteFill,
        {
          zIndex: 10,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          backgroundColor: colors.fondo,
          backgroundImage: gradients.fondoClaro,
          opacity: lista ? 0 : 1,
        },
        !reducido && {
          transitionProperty: 'opacity',
          transitionDuration: SALIDA_CARGA_MS,
          transitionDelay: ESPERA_PRIMER_CUADRO_MS,
          transitionTimingFunction: motion.curvaSalida,
        },
      ]}>
      <Animated.View
        style={[
          {
            width: 56,
            height: 56,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radius.logo,
            borderCurve: 'continuous',
            backgroundImage: gradients.logo,
          },
          !reducido && {
            animationName: respirar,
            animationDuration: 900,
            animationIterationCount: 'infinite',
            animationDirection: 'alternate',
            animationTimingFunction: 'ease-in-out',
          },
        ]}>
        <Icono nombre="balanza" tamano={28} color={colors.sobreOscuro} />
      </Animated.View>
      <View>
        <Texto variante="nota" style={{ color: colors.textoSecundario }}>
          {t`Preparando tu espacio…`}
        </Texto>
      </View>
    </Animated.View>
  );
}
