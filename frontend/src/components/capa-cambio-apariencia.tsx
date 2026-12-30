import { t } from '@lingui/core/macro';
import { ActivityIndicator, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { type CambioApariencia, useCambioApariencia } from '@/services/cambio-apariencia';
import { useIdioma } from '@/services/idioma';
import { useModoTema } from '@/services/tema';
import { colors, fontFamily } from '@/theme';

import { Texto } from './texto';
import { useMovimientoReducido } from './use-movimiento-reducido';

function texto(cambio: CambioApariencia) {
  if (cambio.tipo === 'tema') return cambio.valor === 'oscuro' ? t`Aplicando el tema oscuro` : t`Aplicando el tema claro`;
  // Cada idioma en su propio idioma, igual que en Ajustes.
  return cambio.valor === 'en' ? 'Switching to English' : 'Cambiando a Español';
}

// Capa "Aplicando…" mientras cambian el tema o el idioma
// (services/cambio-apariencia.ts). Está montada en app/_layout.tsx, fuera de
// las pantallas que se vuelven a montar, así sigue a la vista durante el cambio.
// El fondo es opaco: tapa el instante en que las pantallas se rearman.
export function CapaCambioApariencia() {
  // Esta capa no se vuelve a montar al cambiar el tema (así no parpadea), y el
  // compilador de React guardaría el estilo con los colores de la primera vez:
  // en oscuro se vería clara. Sin memo, cada dibujo lee los colores actuales.
  'use no memo';
  const aplicando = useCambioApariencia((s) => s.aplicando);
  const reducido = useMovimientoReducido();
  // Se suscribe a propósito: al cambiar, la capa se vuelve a dibujar con los colores y el idioma nuevos antes de irse.
  useModoTema();
  useIdioma();
  if (!aplicando) return null;

  return (
    <Animated.View
      entering={reducido ? undefined : FadeIn.duration(150)}
      exiting={reducido ? undefined : FadeOut.duration(200)}
      accessibilityViewIsModal
      accessibilityLiveRegion="polite"
      testID="capa-cambio-apariencia"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.fondo, alignItems: 'center', justifyContent: 'center', gap: 14 }]}>
      <ActivityIndicator size="large" color={colors.acento} />
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, color: colors.texto }}>
        {texto(aplicando)}
      </Texto>
    </Animated.View>
  );
}
