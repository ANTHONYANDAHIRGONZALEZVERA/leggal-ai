import { Canvas, DashPathEffect, Group, Line, vec } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { cancelAnimation, useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { gradients } from '@/theme';
import { bucleDesde } from '@/utils/animacion';

import { DespuesDeTransicion } from './despues-de-transicion';
import { Esfera } from './esfera';
import { useEnPausa } from './use-en-pausa';
import { useMovimientoReducido } from './use-movimiento-reducido';

const ALTO = 96;
// Esferas pequeñas alrededor de la central, medidas desde el centro del
// recuadro (en el diseño mide 320 × 96 y el centro está en 160, 48).
const NODOS = [
  { x: -70, y: -18, lado: 28 },
  { x: 73, y: -21, lado: 30 },
  { x: 50, y: 26, lado: 24 },
  { x: -56, y: 26, lado: 24 },
];
// Trazo punteado "3 5" del diseño: el patrón mide 8 y avanza sin salto.
const PATRON = 8;

/** Recuadro con degradado lavanda → celeste donde va cada ilustración. */
function Recuadro({ children, onLayout }: { children: React.ReactNode; onLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <View
      onLayout={onLayout}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height: ALTO,
        borderRadius: 18,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundImage: gradients.ilustracion,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {children}
    </View>
  );
}

// "Personal": una sola esfera en el centro.
export function IlustracionPersonal() {
  return (
    <Recuadro>
      <Esfera ancho={64} alto={60} ciclo={7000} />
    </Recuadro>
  );
}

// "Colaborativo": una esfera central unida a cuatro más chicas con líneas
// punteadas que avanzan hacia afuera, como un equipo conectado.
export function IlustracionEquipo() {
  const reducido = useMovimientoReducido();
  // Quietas cuando el 3/5 queda detrás de los pasos siguientes; al volver
  // siguen desde donde iban.
  const pausada = useEnPausa();
  const [ancho, setAncho] = useState(0);
  const avance = useSharedValue(0);
  // Fase negativa: los puntos avanzan del centro hacia afuera.
  const fase = useDerivedValue(() => -avance.get());

  useEffect(() => {
    if (reducido || pausada) return;
    avance.set(bucleDesde(avance.get(), PATRON, 1400));
    return () => cancelAnimation(avance);
  }, [reducido, pausada, avance]);

  const cx = ancho / 2;
  const cy = ALTO / 2;

  return (
    <Recuadro onLayout={(e) => setAncho(e.nativeEvent.layout.width)}>
      {ancho > 0 && (
        // Skia: las líneas se dibujan cuando la pantalla terminó de entrar.
        <DespuesDeTransicion style={{ position: 'absolute', left: 0, top: 0, width: ancho, height: ALTO }}>
          {(aparicion) => (
            <Canvas style={{ width: ancho, height: ALTO }}>
              <Group opacity={aparicion}>
                {NODOS.map(({ x, y }) => (
                  <Line
                    key={`${x},${y}`}
                    p1={vec(cx, cy)}
                    p2={vec(cx + x, cy + y)}
                    color="#9C8FE8"
                    strokeWidth={1.5}
                    style="stroke">
                    <DashPathEffect intervals={[3, 5]} phase={fase} />
                  </Line>
                ))}
              </Group>
            </Canvas>
          )}
        </DespuesDeTransicion>
      )}
      {ancho > 0 &&
        NODOS.map(({ x, y, lado }) => (
          <Esfera
            key={`${x},${y}`}
            ancho={lado}
            alto={lado}
            // Tan chicas que su movimiento casi no se ve y cuesta lo mismo que
            // el de una grande: quedan quietas y solo se anima la del centro.
            pausada
            style={{ position: 'absolute', left: cx + x - lado / 2, top: cy + y - lado / 2 }}
          />
        ))}
      <Esfera ancho={52} alto={48} ciclo={8000} />
    </Recuadro>
  );
}
