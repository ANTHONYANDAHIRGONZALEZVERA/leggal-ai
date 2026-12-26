import { t } from '@lingui/core/macro';
import { View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';

import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { useEnPausa } from '@/components/use-en-pausa';
import { colors, gradients, sizes } from '@/theme';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';

// @keyframes "pulse" del diseño: un halo que crece y se apaga alrededor del
// micrófono. Como anillo con scale y opacidad (no box-shadow animado).
const latir: CSSAnimationKeyframes = {
  from: { opacity: 0.45, transform: [{ scale: 1 }] },
  to: { opacity: 0, transform: [{ scale: 1.45 }] },
};

type Props = {
  /** Tocar la caja: abre el chat del asistente. */
  onPreguntar: () => void;
  /** Tocar el micrófono: pide el permiso la primera vez (use-microfono). */
  onMicrofono: () => void;
  pausada?: boolean;
};

// Caja "Pregunta sobre tus casos…" con el micrófono, como en el diseño. La
// caja abre el chat del asistente; el micrófono pide su permiso (la primera
// vez) y avisa que la voz llega pronto.
export function CajaPregunta({ onPreguntar, onMicrofono, pausada: pausaPedida }: Props) {
  // Quieta si se pide o si el Inicio no está al frente.
  const pausada = useEnPausa(pausaPedida);
  const reducido = useMovimientoReducido();

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 60,
        marginHorizontal: 16,
        paddingLeft: 18,
        paddingRight: 8,
        borderRadius: 22,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
        boxShadow: '0 14px 34px -16px rgba(60,40,140,0.45)',
      }}>
      <Presionable
        accessibilityLabel={t`Pregunta sobre tus casos`}
        accessibilityHint={t`El asistente estará disponible pronto`}
        onPress={onPreguntar}
        style={{ flex: 1, alignSelf: 'stretch', justifyContent: 'center' }}>
        <Texto variante="cuerpo" numberOfLines={1} style={{ color: colors.textoSecundario }}>
          {t`Pregunta sobre tus casos…`}
        </Texto>
      </Presionable>
      <Presionable
        accessibilityLabel={t`Hablar con el asistente`}
        onPress={onMicrofono}
        style={{ width: sizes.tactilMinimo, height: sizes.tactilMinimo, alignItems: 'center', justifyContent: 'center' }}>
        {!reducido && (
          <Animated.View
            style={{
              position: 'absolute',
              width: sizes.tactilMinimo,
              height: sizes.tactilMinimo,
              borderRadius: sizes.tactilMinimo / 2,
              backgroundColor: 'rgba(91,61,245,0.45)',
              animationName: latir,
              animationDuration: 2600,
              animationIterationCount: 'infinite',
              animationTimingFunction: 'ease-out',
              animationPlayState: pausada ? 'paused' : 'running',
            }}
          />
        )}
        <View
          style={{
            width: sizes.tactilMinimo,
            height: sizes.tactilMinimo,
            borderRadius: sizes.tactilMinimo / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundImage: gradients.botonMorado,
            boxShadow: '0 10px 24px -8px rgba(75,47,224,0.6)',
          }}>
          <Icono nombre="microfono" tamano={20} color={colors.superficie} />
        </View>
      </Presionable>
    </View>
  );
}
