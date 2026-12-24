import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, type SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useEnPausa } from '@/components/use-en-pausa';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { bucleDesde } from '@/utils/animacion';

const BARRAS = 25;
const ALTO = 48;
// Más altas al centro, como en el diseño.
const PERFIL = Array.from({ length: BARRAS }, (_, i) => 0.35 + 0.65 * Math.sin((Math.PI * (i + 0.5)) / BARRAS));

/**
 * Ondas de audio que siguen el nivel de la voz (`nivel`, 0 a 1). Todo corre en
 * el hilo de UI: React no se vuelve a dibujar mientras la persona habla. Una
 * fase que da vueltas hace que las barras no suban todas iguales.
 */
export function OndaVoz({ nivel, activa }: { nivel: SharedValue<number>; activa: boolean }) {
  const reducido = useMovimientoReducido();
  const pausada = useEnPausa(!activa || reducido);
  const fase = useSharedValue(0);

  useEffect(() => {
    if (pausada) return;
    fase.set(bucleDesde(fase.get(), 2 * Math.PI, 1400));
    return () => cancelAnimation(fase);
  }, [pausada, fase]);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: ALTO, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {PERFIL.map((perfil, i) => (
        <Barra key={i} indice={i} perfil={perfil} nivel={nivel} fase={fase} />
      ))}
    </View>
  );
}

function Barra({
  indice,
  perfil,
  nivel,
  fase,
}: {
  indice: number;
  perfil: number;
  nivel: SharedValue<number>;
  fase: SharedValue<number>;
}) {
  const estilo = useAnimatedStyle(() => {
    const vaiven = 0.55 + 0.45 * Math.abs(Math.sin(fase.get() + indice * 0.7));
    return { transform: [{ scaleY: 0.12 + 0.88 * nivel.get() * perfil * vaiven }] };
  });
  return (
    <Animated.View
      style={[
        {
          width: 4,
          height: ALTO,
          borderRadius: 2,
          backgroundImage: 'linear-gradient(180deg, #7C5CFF 0%, #0E8FA3 100%)',
        },
        estilo,
      ]}
    />
  );
}
