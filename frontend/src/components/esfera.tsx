import {
  Blur,
  drawAsImage,
  Group,
  Oval,
  Path,
  RadialGradient,
  Shadow,
  Skia,
  SweepGradient,
  vec,
  type SkPathBuilder,
} from '@shopify/react-native-skia';
import { useEffect, useState } from 'react';
import { Image, PixelRatio, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';

import { motion } from '@/theme';

import { APARICION_MS, DespuesDeTransicion } from './despues-de-transicion';
import { useEnPausa } from './use-en-pausa';
import { useMovimientoReducido } from './use-movimiento-reducido';

// Esfera cromada del diseño, dibujada con Skia en lugar de exportarla como
// imagen de diseño: se ve nítida en cualquier pantalla y tamaño.
//
// Skia la pinta UNA sola vez, fuera de pantalla, a la densidad del celular, y
// se muestra como una imagen común que se anima moviendo la vista entera
// (transform): eso lo hace la tarjeta gráfica sin volver a dibujar.
// Antes era un Canvas en pantalla que se deformaba y giraba su reflejo: Skia
// la repintaba en cada cuadro, con 4 desenfoques, en el hilo que también
// atiende los toques; y aun quieta, un Canvas transparente encarecía cada
// cuadro. En el emulador de gama baja el Inicio iba a ~41 cuadros por segundo
// (casi la mitad lentos) y sin esferas a ~60 (docs/pruebas/fluidez.md).

// Forma de la esfera (la 1.ª pose del @keyframes "morph" del diseño), como
// fracciones del ancho (esquinas sup-izq, sup-der, inf-der, inf-izq) y del
// alto (mismo orden).
const FORMA = [0.46, 0.54, 0.6, 0.4, 0.45, 0.4, 0.6, 0.55] as const;

// Constante para aproximar un cuarto de elipse con una curva cúbica.
const K = 0.5523;

const IRIS = ['#5fe3f2', '#8b7bff', '#f4a3e6', '#5fe3f2'];

const paletas = {
  // Pantallas claras (login, registro, onboarding): reflejo más suave, como en el diseño.
  claro: {
    colores: ['#ffffff', '#f3f0fb', '#b9b3d3', '#fcfbff', '#8a83b2', '#e7e3f4'],
    posiciones: [0, 0.2, 0.4, 0.55, 0.73, 0.92],
    sombra: 'rgba(64,52,128,0.38)',
    brillo: 'rgba(255,255,255,0.95)',
    halo: 'rgba(60,40,150,0.35)',
    iris: 0.5,
  },
  // Splash sobre fondo oscuro: más contraste y halo morado.
  oscuro: {
    colores: ['#ffffff', '#dcd7f0', '#837cae', '#eeebf9', '#4b4580', '#bdb6dc'],
    posiciones: [0, 0.18, 0.4, 0.55, 0.74, 0.93],
    sombra: 'rgba(10,6,40,0.55)',
    brillo: 'rgba(255,255,255,0.8)',
    halo: 'rgba(124,92,255,0.6)',
    iris: 0.95,
  },
} as const;

// @keyframes "intro" del Splash: la esfera aparece creciendo y enderezándose.
const intro: CSSAnimationKeyframes = {
  from: { opacity: 0, transform: [{ scale: 0.6 }, { rotate: '-30deg' }] },
  to: { opacity: 1, transform: [{ scale: 1 }, { rotate: '0deg' }] },
};

// Reemplaza al "morph": se estira y gira apenas, así el reflejo se mueve y la
// esfera se ve viva sin repintarse.
const respiracion: CSSAnimationKeyframes = {
  '0%': { transform: [{ rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] },
  '33%': { transform: [{ rotate: '-5deg' }, { scaleX: 1.04 }, { scaleY: 0.96 }] },
  '66%': { transform: [{ rotate: '4deg' }, { scaleX: 0.97 }, { scaleY: 1.03 }] },
  '100%': { transform: [{ rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] },
};

// @keyframes "drift": vaivén lento, como si flotara.
const flotacion: CSSAnimationKeyframes = {
  '0%': { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
  '50%': { transform: [{ translateX: -12 }, { translateY: 10 }, { rotate: '8deg' }] },
  '100%': { transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
};

type Props = {
  ancho: number;
  alto: number;
  tono?: keyof typeof paletas;
  /** Duración de un ciclo de respiración, en ms (el diseño usa 8–13 s). */
  ciclo?: number;
  /** Aparece creciendo al montar la pantalla (solo la esfera principal del Splash). */
  entrada?: boolean;
  /** Se desplaza suavemente en bucle. */
  flotar?: boolean;
  /** Posición dentro de la pantalla (normalmente absoluta). */
  style?: StyleProp<ViewStyle>;
  /** Detiene la animación sin perder la pose (pantalla que no está a la vista). */
  pausada?: boolean;
};

function trazarForma(p: SkPathBuilder, r: readonly number[], x: number, y: number, w: number, h: number) {
  const [a, b, c, d] = [r[0] * w, r[1] * w, r[2] * w, r[3] * w];
  const [e, f, g, i] = [r[4] * h, r[5] * h, r[6] * h, r[7] * h];
  p.moveTo(x + a, y);
  p.lineTo(x + w - b, y);
  p.cubicTo(x + w - b + b * K, y, x + w, y + f - f * K, x + w, y + f);
  p.lineTo(x + w, y + h - g);
  p.cubicTo(x + w, y + h - g + g * K, x + w - c + c * K, y + h, x + w - c, y + h);
  p.lineTo(x + d, y + h);
  p.cubicTo(x + d - d * K, y + h, x, y + h - i + i * K, x, y + h - i);
  p.lineTo(x, y + e);
  p.cubicTo(x, y + e - e * K, x + a - a * K, y, x + a, y);
  p.close();
}

/** Margen alrededor para que el halo exterior no quede cortado. */
const margen = (w: number, h: number) => Math.max(w, h) * 0.3;

type Paleta = (typeof paletas)[keyof typeof paletas];

/** El dibujo de la esfera, en puntos, con su margen. */
function Dibujo({ w, h, paleta }: { w: number; h: number; paleta: Paleta }) {
  const m = margen(w, h);
  // Las sombras del diseño están pensadas para una esfera de ~250 px de ancho.
  const s = w / 250;
  const p = Skia.PathBuilder.Make();
  trazarForma(p, FORMA, m, m, w, h);
  const forma = p.build();
  const centroIris = vec(m + w * 0.28 + (w * 0.58) / 2, m + h * 0.12 + (h * 0.6) / 2);
  return (
    <>
      {/* Halo exterior bajo la esfera. */}
      <Path path={forma} color="transparent">
        <Shadow dx={0} dy={34 * s} blur={30 * s} color={paleta.halo} shadowOnly />
      </Path>

      {/* Cuerpo cromado con luz arriba a la izquierda y volumen por sombras internas. */}
      <Path path={forma}>
        <RadialGradient
          c={vec(m + w * 0.3, m + h * 0.22)}
          r={w * 1.2}
          colors={[...paleta.colores]}
          positions={[...paleta.posiciones]}
          transform={[{ scaleY: (h * 0.9) / (w * 1.2) }]}
          origin={vec(m + w * 0.3, m + h * 0.22)}
        />
        <Shadow dx={-26 * s} dy={-30 * s} blur={25 * s} color={paleta.sombra} inner />
        <Shadow dx={22 * s} dy={18 * s} blur={15 * s} color={paleta.brillo} inner />
      </Path>

      {/* Reflejo tornasol: degradado cónico desenfocado que tiñe la esfera. */}
      <Group clip={forma} blendMode="color" opacity={paleta.iris}>
        <Oval x={m + w * 0.28} y={m + h * 0.12} width={w * 0.58} height={h * 0.6}>
          <SweepGradient c={centroIris} colors={IRIS} />
          <Blur blur={9 * s} />
        </Oval>
      </Group>
    </>
  );
}

// Imágenes ya pintadas, por tamaño, tono y densidad: la misma esfera en otra
// pantalla (o al volver) aparece al instante. Pocas: cada una ocupa memoria.
const MAX_IMAGENES = 12;
const imagenes = new Map<string, Promise<string | null>>();
const listas = new Map<string, string>();

const claveDe = (w: number, h: number, tono: keyof typeof paletas) => `${w}|${h}|${tono}|${PixelRatio.get()}`;

/** Pinta la esfera una vez (fuera de pantalla) y la devuelve como PNG en data URI. */
export function pintarEsfera(w: number, h: number, tono: keyof typeof paletas): Promise<string | null> {
  const clave = claveDe(w, h, tono);
  const guardada = imagenes.get(clave);
  if (guardada) return guardada;
  const densidad = PixelRatio.get();
  const m = margen(w, h);
  const promesa = drawAsImage(
    <Group transform={[{ scale: densidad }]}>
      <Dibujo w={w} h={h} paleta={paletas[tono]} />
    </Group>,
    { width: Math.ceil((w + m * 2) * densidad), height: Math.ceil((h + m * 2) * densidad) },
  )
    .then((imagen) => {
      if (!imagen) return null;
      const uri = `data:image/png;base64,${imagen.encodeToBase64()}`;
      imagen.dispose();
      listas.set(clave, uri);
      return uri;
    })
    // Sin Skia (pruebas) o sin memoria: sin esfera, la pantalla sigue igual.
    .catch(() => {
      imagenes.delete(clave);
      return null;
    });
  imagenes.set(clave, promesa);
  // La más vieja se olvida primero (un Map recuerda el orden de llegada).
  if (imagenes.size > MAX_IMAGENES) {
    const vieja = imagenes.keys().next().value as string;
    imagenes.delete(vieja);
    listas.delete(vieja);
  }
  return promesa;
}

// La imagen aparece con un fundido corto cuando está lista.
const aparecer: CSSAnimationKeyframes = { from: { opacity: 0 }, to: { opacity: 1 } };

function ImagenEsfera({ w, h, tono, reducido }: { w: number; h: number; tono: keyof typeof paletas; reducido: boolean }) {
  const clave = claveDe(w, h, tono);
  const [pintada, setPintada] = useState(() => ({ clave, uri: listas.get(clave) ?? null }));

  useEffect(() => {
    let vigente = true;
    pintarEsfera(w, h, tono).then((uri) => {
      if (vigente) setPintada({ clave, uri });
    });
    return () => {
      vigente = false;
    };
  }, [clave, w, h, tono]);

  // Si cambió el tamaño, no se muestra la imagen del tamaño anterior.
  const uri = pintada.clave === clave ? pintada.uri : null;
  if (!uri) return null;
  const m = margen(w, h);
  return (
    <Animated.View
      style={[
        { margin: -m },
        !reducido && { animationName: aparecer, animationDuration: APARICION_MS, animationTimingFunction: motion.curvaSalida },
      ]}>
      {/* Android le pone su propio fundido de 300 ms; ya hay uno. */}
      <Image testID="esfera-imagen" source={{ uri }} fadeDuration={0} style={{ width: w + m * 2, height: h + m * 2 }} />
    </Animated.View>
  );
}

export function Esfera({ ancho: w, alto: h, tono = 'claro', ciclo = 9000, entrada, flotar, pausada: pausaPedida, style }: Props) {
  const reducido = useMovimientoReducido();
  // Quieta si se pide o si su pantalla no está al frente (use-en-pausa).
  const pausada = useEnPausa(pausaPedida);
  const quieta = reducido || pausada;

  // Tres capas: la entrada, la flotación y la respiración, para que sus
  // transformaciones no se pisen entre sí.
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width: w, height: h },
        style,
        entrada &&
          !reducido && {
            animationName: intro,
            animationDuration: 1400,
            animationFillMode: 'both',
            animationTimingFunction: motion.curvaEntrada,
          },
      ]}>
      {/* Se dibuja cuando la pantalla terminó de entrar (DespuesDeTransicion). */}
      <DespuesDeTransicion>
        {() => (
          <Animated.View
            style={
              flotar &&
              !reducido && {
                animationName: flotacion,
                animationDuration: 8000,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease-in-out',
                animationPlayState: quieta ? 'paused' : 'running',
              }
            }>
            <Animated.View
              testID="esfera-respiracion"
              style={
                !reducido && {
                  animationName: respiracion,
                  animationDuration: ciclo,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'ease-in-out',
                  animationPlayState: quieta ? 'paused' : 'running',
                }
              }>
              <ImagenEsfera w={w} h={h} tono={tono} reducido={reducido} />
            </Animated.View>
          </Animated.View>
        )}
      </DespuesDeTransicion>
    </Animated.View>
  );
}
