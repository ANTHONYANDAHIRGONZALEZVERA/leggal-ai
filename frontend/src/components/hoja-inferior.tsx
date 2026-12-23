import type { ReactNode } from 'react';
import { Modal, Pressable, View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fontFamily, motion, spacing } from '@/theme';

import { Texto } from './texto';
import { useMovimientoReducido } from './use-movimiento-reducido';

type Props = {
  visible: boolean;
  onCerrar: () => void;
  titulo: string;
  children: ReactNode;
};

// La hoja sube desde abajo. El fondo oscuro lo pone el Modal con su fundido
// nativo; aquí solo se mueve la hoja (transform), en el hilo de UI.
const subir: CSSAnimationKeyframes = {
  from: { transform: [{ translateY: 320 }] },
  to: { transform: [{ translateY: 0 }] },
};

/**
 * Hoja que sube desde abajo, encima de la pantalla, con contenido propio
 * (tarjetas con ícono y explicación). Para una lista simple de acciones está
 * HojaOpciones (nativa). Se cierra tocando el fondo o con el "atrás" del teléfono.
 */
export function HojaInferior({ visible, onCerrar, titulo, children }: Props) {
  const { bottom } = useSafeAreaInsets();
  const reducido = useMovimientoReducido();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCerrar}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          onPress={onCerrar}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(23, 20, 46, 0.45)' }}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            {
              gap: spacing.md,
              paddingHorizontal: spacing.md,
              paddingTop: 10,
              paddingBottom: bottom + spacing.md,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              borderCurve: 'continuous',
              backgroundColor: colors.fondo,
            },
            !reducido && {
              animationName: subir,
              animationDuration: motion.entrada,
              animationTimingFunction: motion.curvaSalida,
            },
          ]}>
          <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borde }} />
          <Texto variante="cuerpo" accessibilityRole="header" style={{ fontSize: 17, fontFamily: fontFamily.extrabold }}>
            {titulo}
          </Texto>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}
