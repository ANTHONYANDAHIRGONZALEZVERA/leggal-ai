import { Canvas, DashPathEffect, Group, Path } from '@shopify/react-native-skia';
import { t } from '@lingui/core/macro';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { BotonCircular } from '@/components/boton-circular';
import { DespuesDeTransicion } from '@/components/despues-de-transicion';
import { Esfera } from '@/components/esfera';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { colors, fontFamily } from '@/theme';

import { CENTRAL, MARGEN, PILDORA, type Acomodo } from './acomodo';
import type { AristaGrafo, NodoGrafo } from './contrato';
import { ESTILO_TIPO } from './tipos';

/** Ni tan lejos que no se lea, ni tan cerca que una píldora tape la pantalla. */
export const ESCALA_MINIMA = 0.45;
export const ESCALA_MAXIMA = 2.2;

type Props = {
  nodos: NodoGrafo[];
  aristas: AristaGrafo[];
  acomodo: Acomodo;
  elegidoId: string | null;
  onElegir: (id: string) => void;
};

/** Volver a ver todo el mapa: movimiento en pantalla, corto. */
const RECENTRAR_MS = 300;
const DESLIZAR = Easing.bezier(0.77, 0, 0.175, 1);

/** Aire entre el mapa y el borde de la pantalla al abrirlo. */
const AIRE = 16;

/**
 * Escala para ver todo el mapa, sin achicarlo tanto que no se lea. Mide lo
 * dibujado, no el lienzo: el margen del lienzo es para arrastrar, no para ver.
 */
export function escalaInicial(acomodo: Pick<Acomodo, 'ancho' | 'alto'>, vista: { ancho: number; alto: number }) {
  if (!acomodo.ancho || !vista.ancho) return 1;
  const ancho = acomodo.ancho - MARGEN * 2 + AIRE * 2;
  const alto = acomodo.alto - MARGEN * 2 + AIRE * 2;
  return Math.min(1, Math.max(0.6, Math.min(vista.ancho / ancho, vista.alto / alto)));
}

/**
 * Qué punto del lienzo va al medio de la pantalla: si todo el mapa cabe, su
 * centro (así no queda corrido hacia un lado); si no cabe, el nodo central.
 */
export function puntoAlMedio(acomodo: Acomodo, vista: { ancho: number; alto: number }, escala: number) {
  const cabe = (acomodo.ancho - MARGEN * 2) * escala <= vista.ancho && (acomodo.alto - MARGEN * 2) * escala <= vista.alto;
  const centro = acomodo.centroId ? acomodo.posiciones.get(acomodo.centroId) : undefined;
  if (cabe || !centro) return { x: acomodo.ancho / 2, y: acomodo.alto / 2 };
  return centro;
}

/** Cómo se ve el mapa al abrirlo: escala y corrimiento para que todo quede a la vista. */
export function encuadre(acomodo: Acomodo, vista: { ancho: number; alto: number }) {
  const escala = escalaInicial(acomodo, vista);
  const medio = puntoAlMedio(acomodo, vista, escala);
  return { escala, x: vista.ancho / 2 - medio.x * escala, y: vista.alto / 2 - medio.y * escala };
}

/** Las líneas como un solo trazo SVG: un Path de Skia para todas, no uno por línea. */
function trazo(aristas: AristaGrafo[], acomodo: Acomodo) {
  let d = '';
  for (const a of aristas) {
    const o = acomodo.posiciones.get(a.origenId);
    const f = acomodo.posiciones.get(a.destinoId);
    if (o && f) d += `M${o.x.toFixed(1)} ${o.y.toFixed(1)}L${f.x.toFixed(1)} ${f.y.toFixed(1)}`;
  }
  return d;
}

// El mapa: las líneas en un Canvas de Skia (quieto, punteado como en el
// diseño, sin animar: en gama baja cada cuadro cuenta) y encima las píldoras.
// Arrastrar y pellizcar mueven todo en el hilo de UI con valores compartidos:
// React no se entera mientras el dedo se mueve.
export function LienzoGrafo({ nodos, aristas, acomodo, elegidoId, onElegir }: Props) {
  const [vista, setVista] = useState({ ancho: 0, alto: 0 });
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const escala = useSharedValue(1);

  // Al llegar un mapa nuevo (o recentrar), todo el mapa a la vista. Si solo
  // cambió el tamaño de la vista (la tarjeta de abajo crece al elegir otro
  // nodo), se corre lo justo y se conserva el zoom que hizo la persona.
  const ultimo = useRef<{ acomodo: Acomodo; vista: typeof vista } | null>(null);
  useEffect(() => {
    if (!acomodo.centroId || !vista.ancho) return;
    const antes = ultimo.current;
    ultimo.current = { acomodo, vista };
    if (antes?.acomodo === acomodo) {
      tx.set(tx.get() + (vista.ancho - antes.vista.ancho) / 2);
      ty.set(ty.get() + (vista.alto - antes.vista.alto) / 2);
      return;
    }
    const inicio = encuadre(acomodo, vista);
    escala.set(inicio.escala);
    tx.set(inicio.x);
    ty.set(inicio.y);
  }, [acomodo, vista, escala, tx, ty]);

  // El botón de la mira: si la persona se fue lejos arrastrando o acercó
  // mucho, vuelve a ver todo el mapa como al abrirlo. Se desliza (no salta)
  // para que se entienda adónde volvió; con "reducir movimiento", al instante.
  const reducido = useMovimientoReducido();
  const recentrar = () => {
    if (!acomodo.centroId || !vista.ancho) return;
    const inicio = encuadre(acomodo, vista);
    const ir = (v: number) => (reducido ? v : withTiming(v, { duration: RECENTRAR_MS, easing: DESLIZAR }));
    escala.set(ir(inicio.escala));
    tx.set(ir(inicio.x));
    ty.set(ir(inicio.y));
  };

  const arrastre = usePanGesture({
    onUpdate: (e) => {
      'worklet';
      tx.set(tx.get() + e.changeX);
      ty.set(ty.get() + e.changeY);
    },
  });
  // Acercar alrededor de los dedos: el punto entre ellos no se mueve.
  const pellizco = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      const antes = escala.get();
      const despues = Math.min(ESCALA_MAXIMA, Math.max(ESCALA_MINIMA, antes * e.scaleChange));
      const f = despues / antes;
      tx.set(e.focalX - (e.focalX - tx.get()) * f);
      ty.set(e.focalY - (e.focalY - ty.get()) * f);
      escala.set(despues);
    },
  });
  const gestos = useSimultaneousGestures(arrastre, pellizco);

  const estilo = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: escala.get() }],
  }));

  const todas = useMemo(() => trazo(aristas, acomodo), [aristas, acomodo]);
  const delElegido = useMemo(
    () => trazo(aristas.filter((a) => a.origenId === elegidoId || a.destinoId === elegidoId), acomodo),
    [aristas, acomodo, elegidoId],
  );

  return (
    <GestureDetector gesture={gestos}>
      <View
        testID="lienzo-grafo"
        collapsable={false}
        onLayout={(e) => setVista({ ancho: e.nativeEvent.layout.width, alto: e.nativeEvent.layout.height })}
        style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View
          style={[
            { position: 'absolute', left: 0, top: 0, width: acomodo.ancho, height: acomodo.alto, transformOrigin: 'left top' },
            estilo,
          ]}>
          <DespuesDeTransicion style={{ position: 'absolute', left: 0, top: 0, width: acomodo.ancho, height: acomodo.alto }}>
            {(aparicion) => (
              <Canvas style={{ width: acomodo.ancho, height: acomodo.alto }}>
                <Group opacity={aparicion}>
                  {/* Gruesa a propósito: el mapa se ve achicado (hasta 0,6) y una de 1,6 desaparecía. */}
                  <Path path={todas} style="stroke" strokeWidth={2.6} strokeCap="round" color={colors.acentoClaro} opacity={0.75}>
                    <DashPathEffect intervals={[7, 7]} />
                  </Path>
                  {delElegido !== '' && <Path path={delElegido} style="stroke" strokeWidth={3.2} strokeCap="round" color={colors.acentoClaro} />}
                </Group>
              </Canvas>
            )}
          </DespuesDeTransicion>
          {nodos.map((n) => {
            const p = acomodo.posiciones.get(n.id);
            if (!p) return null;
            return n.id === acomodo.centroId ? (
              <NodoCentral key={n.id} nodo={n} x={p.x} y={p.y} onElegir={onElegir} />
            ) : (
              <Pildora key={n.id} nodo={n} x={p.x} y={p.y} elegido={n.id === elegidoId} onElegir={onElegir} />
            );
          })}
        </Animated.View>
        <View style={{ position: 'absolute', right: 16, bottom: 16 }}>
          <BotonCircular icono="centrar" accessibilityLabel={t`Ver todo el mapa`} onPress={recentrar} />
        </View>
      </View>
    </GestureDetector>
  );
}

// memo: al elegir otro nodo solo se vuelven a dibujar las dos píldoras que cambian.
const Pildora = memo(function Pildora({
  nodo,
  x,
  y,
  elegido,
  onElegir,
}: {
  nodo: NodoGrafo;
  x: number;
  y: number;
  elegido: boolean;
  onElegir: (id: string) => void;
}) {
  const estilo = ESTILO_TIPO[nodo.tipo];
  return (
    <Presionable
      accessibilityRole="button"
      accessibilityLabel={`${estilo.nombre}: ${nodo.etiqueta}`}
      accessibilityState={{ selected: elegido }}
      onPress={() => onElegir(nodo.id)}
      style={{
        position: 'absolute',
        left: x - PILDORA.ancho / 2,
        top: y - PILDORA.alto / 2 + 2,
        width: PILDORA.ancho,
        height: PILDORA.alto - 4,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingLeft: 8,
        paddingRight: 12,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: elegido ? colors.acento : colors.superficie,
        backgroundColor: colors.superficieVidrio,
      }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: estilo.tono.fondo }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: estilo.tono.color }} />
      </View>
      <Texto variante="cuerpo" numberOfLines={1} style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 12, lineHeight: 16 }}>
        {nodo.etiqueta}
      </Texto>
    </Presionable>
  );
});

const NodoCentral = memo(function NodoCentral({
  nodo,
  x,
  y,
  onElegir,
}: {
  nodo: NodoGrafo;
  x: number;
  y: number;
  onElegir: (id: string) => void;
}) {
  return (
    <Presionable
      accessibilityRole="button"
      accessibilityLabel={t`Centro del mapa, ${ESTILO_TIPO[nodo.tipo].nombre}: ${nodo.etiqueta}`}
      onPress={() => onElegir(nodo.id)}
      style={{
        position: 'absolute',
        left: x - CENTRAL.ancho / 2,
        top: y - CENTRAL.alto / 2,
        width: CENTRAL.ancho,
        height: CENTRAL.alto,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {/* Quieta: con el mapa encima, su movimiento no se ve y gasta cuadros. */}
      <Esfera ancho={CENTRAL.ancho} alto={CENTRAL.alto} pausada style={{ position: 'absolute' }} />
      <View pointerEvents="none" style={{ alignItems: 'center', paddingHorizontal: 14 }}>
        <Texto variante="nota" style={{ fontFamily: fontFamily.extrabold, fontSize: 10, letterSpacing: 0.8, color: colors.sobreEsferaSuave }}>
          {ESTILO_TIPO[nodo.tipo].nombre.toUpperCase()}
        </Texto>
        <Texto
          variante="cuerpo"
          numberOfLines={2}
          style={{ textAlign: 'center', fontFamily: fontFamily.extrabold, fontSize: 13, lineHeight: 16, color: colors.sobreEsfera }}>
          {nodo.etiqueta}
        </Texto>
      </View>
    </Presionable>
  );
});
