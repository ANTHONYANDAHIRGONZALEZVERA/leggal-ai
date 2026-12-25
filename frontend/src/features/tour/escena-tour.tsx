import { t } from '@lingui/core/macro';
import { Canvas, DashPathEffect, Group, Line, vec } from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type CSSAnimationKeyframes,
  type SharedValue,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { DespuesDeTransicion } from '@/components/despues-de-transicion';
import { Esfera } from '@/components/esfera';
import { Texto } from '@/components/texto';
import { colors, fontFamily, gradients, motion, vivo } from '@/theme';
import { bucleDesde } from '@/utils/animacion';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';

// Escena del Tour (F32, diseño "Tour"). Medidas del diseño: recuadro de
// 350 × 380; todo se escala al tamaño real. Una sola esfera queda montada y se
// mueve de una diapositiva a otra con una transición de transform (barata y
// sin volver a crear el dibujo de Skia).

export const DIAPOSITIVAS = 3;
const ANCHO_DISENO = 350;
const ALTO_DISENO = 380;
const ESFERA = { ancho: 160, alto: 150 };
const PATRON = 10; // trazo "4 6" del diseño

// Dónde va la esfera en cada diapositiva (centro y ancho, en medidas del diseño).
const POSE_ESFERA = [
  { x: 175, y: 190, ancho: 160 }, // centro, grande
  { x: 175, y: 190, ancho: 100 }, // centro, chica: el grafo la rodea
  { x: 350 + 30 - 75, y: -20 + 70, ancho: 150 }, // arriba a la derecha
] as const;

// Líneas del grafo (diapositiva 2), desde el centro.
const EXTREMOS = [
  [70, 80],
  [280, 90],
  [290, 280],
  [70, 290],
] as const;

const entrar: CSSAnimationKeyframes = {
  from: { opacity: 0, transform: [{ translateX: 30 }] },
  to: { opacity: 1, transform: [{ translateX: 0 }] },
};
const subir: CSSAnimationKeyframes = {
  from: { opacity: 0, transform: [{ translateY: 12 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
};
const flotar: CSSAnimationKeyframes = {
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: -7 }] },
  '100%': { transform: [{ translateY: 0 }] },
};
const ecualizar: CSSAnimationKeyframes = {
  '0%': { transform: [{ scaleY: 0.3 }] },
  '50%': { transform: [{ scaleY: 1 }] },
  '100%': { transform: [{ scaleY: 0.3 }] },
};

const BARRAS = [18, 34, 26, 42, 22, 36, 16];
const NODOS = vivo([
  {
    get texto() { return t`Cliente`; },
    get color() { return colors.tonos.turquesa.fondo; },
    izquierda: 22,
    arriba: 62,
  },
  { get texto() { return t`Demanda.pdf`; }, get color() { return colors.tonos.rosa.fondo; }, derecha: 18, arriba: 72 },
  { get texto() { return t`Audiencia`; }, get color() { return colors.tonos.azul.fondo; }, derecha: 20, arriba: 262 },
  {
    get texto() { return t`Responsable`; },
    get color() { return colors.tonos.ambar.fondo; },
    izquierda: 18,
    arriba: 272,
  },
]);
const EVENTOS = vivo([
  { get texto() { return t`IA analizó Demanda.pdf`; }, get color() { return colors.tonos.rosa.color; } },
  { get texto() { return t`Pendiente de revisión`; }, get color() { return colors.tonos.ambar.color; } },
  { get texto() { return t`Aprobado por el abogado`; }, get color() { return colors.verdeAzulado; } },
  { get texto() { return t`Vinculado al proceso`; }, get color() { return colors.acento; } },
]);

type Props = { diapositiva: number };

export function EscenaTour({ diapositiva }: Props) {
  const reducido = useMovimientoReducido();
  const [medida, setMedida] = useState({ ancho: 0, alto: 0 });
  const { ancho, alto } = medida;
  const ex = ancho / ANCHO_DISENO;
  const ey = alto / ALTO_DISENO;

  const pose = POSE_ESFERA[diapositiva];
  const escala = (pose.ancho / ESFERA.ancho) * ex;
  const conMovimiento = (props: object) => (reducido ? {} : props);

  return (
    <View
      testID="escena-tour"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e: LayoutChangeEvent) => setMedida({ ancho: e.nativeEvent.layout.width, alto: e.nativeEvent.layout.height })}
      style={{
        flex: 1,
        maxHeight: ALTO_DISENO,
        minHeight: 240,
        marginHorizontal: 20,
        borderRadius: 32,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundImage:
          gradients.escenaTour,
      }}>
      {ancho > 0 && (
        <>
          <LineasGrafo ancho={ancho} alto={alto} visible={diapositiva === 1} reducido={reducido} />

          {/* La misma esfera en las tres: se mueve y cambia de tamaño. */}
          <Animated.View
            testID="esfera-tour"
            style={{
              position: 'absolute',
              left: -ESFERA.ancho / 2,
              top: -ESFERA.alto / 2,
              transform: [{ translateX: pose.x * ex }, { translateY: pose.y * ey }, { scale: escala }],
              ...conMovimiento({
                transitionProperty: 'transform',
                transitionDuration: 600,
                transitionTimingFunction: motion.curvaEntrada,
              }),
            }}>
            <Esfera ancho={ESFERA.ancho} alto={ESFERA.alto} ciclo={8000} />
          </Animated.View>

          {/* Lo propio de cada diapositiva entra deslizando un poco desde la derecha. */}
          <Animated.View
            key={diapositiva}
            pointerEvents="none"
            style={{
              position: 'absolute',
              inset: 0,
              ...conMovimiento({
                animationName: entrar,
                animationDuration: 600,
                animationFillMode: 'both',
                animationTimingFunction: motion.curvaEntrada,
              }),
            }}>
            {diapositiva === 0 && <Conversacion ex={ex} ey={ey} conMovimiento={conMovimiento} />}
            {diapositiva === 1 && <Nodos ex={ex} ey={ey} conMovimiento={conMovimiento} />}
            {diapositiva === 2 && <Eventos ey={ey} conMovimiento={conMovimiento} />}
          </Animated.View>
        </>
      )}
    </View>
  );
}

type Escalas = { ex: number; ey: number; conMovimiento: (props: object) => object };

const burbuja = {
  position: 'absolute',
  paddingVertical: 10,
  paddingHorizontal: 14,
  borderRadius: 18,
  boxShadow: '0 12px 28px -16px rgba(60,40,140,0.6)',
} as const;

function Conversacion({ ex, ey, conMovimiento }: Escalas) {
  const flotando = (retraso: number) =>
    conMovimiento({
      animationName: flotar,
      animationDuration: 4000,
      animationDelay: retraso,
      animationIterationCount: 'infinite',
      animationTimingFunction: 'ease-in-out',
    });
  return (
    <>
      <Animated.View style={[burbuja, { left: 22 * ex, top: 48 * ey, backgroundColor: colors.superficie }, flotando(0)]}>
        <Texto variante="nota" style={{ fontSize: 13, color: colors.texto, fontFamily: fontFamily.bold }}>
          {t`Resume este contrato`}
        </Texto>
      </Animated.View>
      <Animated.View style={[burbuja, { right: 22 * ex, top: 110 * ey, backgroundColor: colors.acentoFondo }, flotando(-1500)]}>
        <Texto variante="nota" style={{ fontSize: 13, color: colors.sobreOscuro, fontFamily: fontFamily.bold }}>
          {t`Listo: 4 fechas clave`}
        </Texto>
      </Animated.View>
      {/* Ecualizador de voz. */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 46 * ey,
          height: 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}>
        {BARRAS.map((altoBarra, i) => (
          <Animated.View
            key={i}
            style={[
              { width: 5, height: altoBarra, borderRadius: 3, backgroundImage: 'linear-gradient(180deg, #7C5CFF, #0E8FA3)' },
              conMovimiento({
                animationName: ecualizar,
                animationDuration: 1100,
                animationDelay: i * 100,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease-in-out',
              }),
            ]}
          />
        ))}
      </View>
    </>
  );
}

function Nodos({ ex, ey, conMovimiento }: Escalas) {
  return (
    <>
      {NODOS.map(({ texto, color, izquierda, derecha, arriba }, i) => (
        <Animated.View
          key={texto}
          style={[
            {
              position: 'absolute',
              top: arriba * ey,
              ...(izquierda !== undefined ? { left: izquierda * ex } : { right: (derecha ?? 0) * ex }),
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 6,
              paddingLeft: 6,
              paddingRight: 12,
              borderRadius: 999,
              backgroundColor: colors.superficie,
              boxShadow: '0 10px 24px -14px rgba(60,40,140,0.6)',
            },
            conMovimiento({
              animationName: flotar,
              animationDuration: 5000,
              animationDelay: -1000 * i,
              animationIterationCount: 'infinite',
              animationTimingFunction: 'ease-in-out',
            }),
          ]}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: color }} />
          <Texto variante="nota" style={{ fontSize: 12, color: colors.texto, fontFamily: fontFamily.bold }}>
            {texto}
          </Texto>
        </Animated.View>
      ))}
    </>
  );
}

function Eventos({ ey, conMovimiento }: Omit<Escalas, 'ex'>) {
  return (
    <View style={{ position: 'absolute', left: 24, right: 24, top: 90 * ey, gap: 10 }}>
      {EVENTOS.map(({ texto, color }, i) => (
        <Animated.View
          key={texto}
          style={[
            {
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingVertical: 10,
              paddingHorizontal: 12,
              borderRadius: 16,
              backgroundColor: colors.superficie,
            },
            conMovimiento({
              animationName: subir,
              animationDuration: 600,
              animationDelay: 150 * i,
              animationFillMode: 'both',
              animationTimingFunction: motion.curvaEntrada,
            }),
          ]}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />
          <Texto variante="nota" style={{ fontSize: 13, color: colors.texto, fontFamily: fontFamily.bold }}>
            {texto}
          </Texto>
        </Animated.View>
      ))}
    </View>
  );
}

type LineasProps = { ancho: number; alto: number; visible: boolean; reducido: boolean };

/**
 * Líneas punteadas del grafo. El Canvas queda montado desde el inicio y solo
 * cambia la opacidad dentro del dibujo: un Canvas creado dentro de una vista
 * que aparece (opacidad 0) a veces no se dibuja en Android.
 */
function LineasGrafo({ ancho, alto, visible, reducido }: LineasProps) {
  return (
    <DespuesDeTransicion style={{ position: 'absolute', left: 0, top: 0, width: ancho, height: alto }}>
      {(aparicion) => <Lineas ancho={ancho} alto={alto} visible={visible} reducido={reducido} aparicion={aparicion} />}
    </DespuesDeTransicion>
  );
}

function Lineas({ ancho, alto, visible, reducido, aparicion }: LineasProps & { aparicion: SharedValue<number> }) {
  const ex = ancho / ANCHO_DISENO;
  const ey = alto / ALTO_DISENO;
  const mostrar = useSharedValue(visible ? 1 : 0);
  const avance = useSharedValue(0);
  const opacidad = useDerivedValue(() => aparicion.get() * mostrar.get());
  const fase = useDerivedValue(() => -avance.get());

  useEffect(() => {
    mostrar.set(withTiming(visible ? 1 : 0, { duration: reducido ? 0 : 400, easing: Easing.out(Easing.cubic) }));
    // El trazo solo avanza mientras se ve.
    if (!visible || reducido) return;
    avance.set(bucleDesde(avance.get(), PATRON, 1600));
    return () => cancelAnimation(avance);
  }, [visible, reducido, mostrar, avance]);

  const centro = vec(175 * ex, 190 * ey);
  return (
    <Canvas style={{ width: ancho, height: alto }}>
      <Group opacity={opacidad}>
        {EXTREMOS.map(([x, y]) => (
          <Line key={`${x},${y}`} p1={centro} p2={vec(x * ex, y * ey)} color="#9C8FE8" strokeWidth={1.6} style="stroke">
            <DashPathEffect intervals={[4, 6]} phase={fase} />
          </Line>
        ))}
      </Group>
    </Canvas>
  );
}
