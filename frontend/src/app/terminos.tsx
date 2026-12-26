import { t } from '@lingui/core/macro';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { EncabezadoAdmin } from '@/features/administracion/piezas';
import { PRIVACIDAD, TERMINOS, VIGENCIA } from '@/features/legal/textos';
import { colors, fontFamily, gradients, spacing } from '@/theme';

type Pestana = 'terminos' | 'privacidad';
const PESTANAS = [
  { valor: 'terminos', get titulo() { return t`Términos`; } },
  { valor: 'privacidad', get titulo() { return t`Privacidad`; } },
] as const;

const volver = () => (router.canGoBack() ? router.back() : router.replace('/'));

// "Términos y privacidad" (diseño Terminos). Se abre desde Registro (sin
// sesión), Privacidad y Más. La barra de lectura sigue al scroll en el hilo
// de UI (valor compartido → scaleX): React no se vuelve a dibujar al deslizar.
export default function Terminos() {
  const { top, bottom } = useSafeAreaInsets();
  const params = useLocalSearchParams<{ pestana?: string }>();
  const [pestana, setPestana] = useState<Pestana>(params.pestana === 'privacidad' ? 'privacidad' : 'terminos');
  const progreso = useSharedValue(0);

  const alDeslizar = useAnimatedScrollHandler((e) => {
    const recorrido = e.contentSize.height - e.layoutMeasurement.height;
    progreso.set(recorrido > 0 ? Math.min(1, Math.max(0, e.contentOffset.y / recorrido)) : 1);
  });
  const barra = useAnimatedStyle(() => ({ transform: [{ scaleX: progreso.get() }] }));

  function cambiar(p: Pestana) {
    setPestana(p);
    progreso.set(0);
  }

  const secciones = pestana === 'terminos' ? TERMINOS : PRIVACIDAD;

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <EncabezadoAdmin texto={t`Términos`} destacado={t`y privacidad`} subtitulo={t`Vigente desde ${VIGENCIA}`} respaldo="/" />

      <View style={{ paddingHorizontal: spacing.md, gap: 12 }}>
        <SelectorPestanas opciones={PESTANAS} valor={pestana} onCambiar={cambiar} accessibilityLabel={t`Documento`} />
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.pista }}>
          <Animated.View
            testID="progreso-lectura"
            style={[
              {
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: '100%',
                transformOrigin: 'left',
                backgroundImage: gradients.progreso,
              },
              barra,
            ]}
          />
        </View>
      </View>

      <Animated.ScrollView
        // Otra pestaña es otro documento: empieza arriba.
        key={pestana}
        onScroll={alDeslizar}
        scrollEventThrottle={16}
        contentContainerStyle={{ gap: 18, padding: spacing.md, paddingBottom: spacing.xl }}>
        {secciones.map((s) => (
          <View key={s.titulo} style={{ gap: 6 }}>
            <Texto variante="cuerpo" accessibilityRole="header" style={{ fontFamily: fontFamily.bold }}>
              {s.titulo}
            </Texto>
            <Texto variante="subtitulo" selectable>
              {s.texto}
            </Texto>
          </View>
        ))}
      </Animated.ScrollView>

      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: bottom + spacing.md }}>
        <Boton titulo={t`Aceptar`} onPress={volver} />
      </View>
    </View>
  );
}
