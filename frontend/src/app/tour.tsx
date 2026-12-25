import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { BackHandler, View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { DIAPOSITIVAS, EscenaTour } from '@/features/tour/escena-tour';
import { terminarTour } from '@/services/entrada';
import { colors, fontFamily, motion, spacing } from '@/theme';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';

const TEXTOS = [
  {
    get titulo() { return t`Pregunta por texto`; },
    get destacado() { return t`o por voz`; },
    get descripcion() { return t`El asistente resume documentos, extrae datos y responde sobre tus casos.`; },
  },
  {
    get titulo() { return t`Todo`; },
    get destacado() { return t`conectado`; },
    get descripcion() {
      return t`Clientes, procesos, documentos y actividades se enlazan en un grafo que recorres con un toque.`;
    },
  },
  {
    get titulo() { return t`Tú tienes la`; },
    get destacado() { return t`última palabra`; },
    get descripcion() { return t`Cada acción queda registrada y lo que genera la IA se revisa antes de usarse.`; },
  },
] as const;

const subir: CSSAnimationKeyframes = {
  from: { opacity: 0, transform: [{ translateY: 12 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
};

// Tour de bienvenida (F32): tres diapositivas después del onboarding, una
// sola vez. "Omitir" y "Empezar" llevan al Inicio y no se vuelve a mostrar.
export default function Tour() {
  const { top, bottom } = useSafeAreaInsets();
  const reducido = useMovimientoReducido();
  const [i, setI] = useState(0);
  const ultima = i === DIAPOSITIVAS - 1;
  const texto = TEXTOS[i];

  function salir() {
    terminarTour();
    router.replace('/inicio');
  }

  // El "atrás" del teléfono vuelve a la diapositiva anterior; en la primera, omite.
  useEffect(() => {
    const suscripcion = BackHandler.addEventListener('hardwareBackPress', () => {
      if (i > 0) setI(i - 1);
      else salir();
      return true;
    });
    return () => suscripcion.remove();
  });

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, paddingTop: top, paddingBottom: bottom }}>
      <StatusBar style="auto" />
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          paddingTop: spacing.xs,
          paddingHorizontal: spacing.md,
          paddingBottom: 12,
        }}>
        <Presionable
          accessibilityRole="button"
          accessibilityLabel={t`Omitir el tour`}
          onPress={salir}
          style={{
            height: 44,
            paddingHorizontal: 16,
            justifyContent: 'center',
            borderRadius: 999,
            backgroundColor: colors.superficieVidrio,
          }}>
          <Texto variante="nota" style={{ fontSize: 14, color: colors.etiqueta, fontFamily: fontFamily.bold }}>
            {t`Omitir`}
          </Texto>
        </Presionable>
      </View>

      <EscenaTour diapositiva={i} />

      <Animated.View
        key={i}
        style={[
          { paddingTop: 28, paddingHorizontal: 28, gap: 8 },
          !reducido && {
            animationName: subir,
            animationDuration: 600,
            animationDelay: 100,
            animationFillMode: 'both',
            animationTimingFunction: motion.curvaEntrada,
          },
        ]}>
        <TituloDestacado texto={texto.titulo} destacado={texto.destacado} />
        <Texto variante="subtitulo" style={{ fontSize: 15, lineHeight: 22 }}>
          {texto.descripcion}
        </Texto>
      </Animated.View>

      <View style={{ flex: 1, minHeight: spacing.lg }} />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingLeft: 28,
          paddingRight: 24,
          paddingBottom: spacing.xl,
        }}>
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={t`Paso ${i + 1} de ${DIAPOSITIVAS}`}
          style={{ flexDirection: 'row', gap: 6 }}>
          {Array.from({ length: DIAPOSITIVAS }, (_, k) => (
            <Animated.View
              key={k}
              testID={k === i ? 'punto-actual' : undefined}
              style={{
                width: k === i ? 26 : 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: k === i ? colors.acento : colors.apagado,
                // Tres puntos de 8 px: animar su ancho no cuesta nada que se note.
                ...(!reducido && { transitionProperty: ['width', 'backgroundColor'], transitionDuration: 300 }),
              }}
            />
          ))}
        </View>
        {ultima ? (
          <Boton titulo={t`Empezar`} variante="morado" icono="flecha" onPress={salir} style={{ paddingHorizontal: 24 }} />
        ) : (
          <Boton titulo={t`Siguiente`} icono="flecha" onPress={() => setI(i + 1)} style={{ paddingHorizontal: 24 }} />
        )}
      </View>
    </View>
  );
}
