import { t } from '@lingui/core/macro';
import { Fragment } from 'react';
import { View } from 'react-native';
import Animated, { type CSSAnimationKeyframes } from 'react-native-reanimated';

import { Icono } from '@/components/icono';
import { Texto } from '@/components/texto';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { colors, fontFamily, vivo } from '@/theme';

import type { Mensaje, NivelRiesgo } from './contrato';


/** Marca lo que la IA no sabía y dejó para completar, como "[NOMBRE DEL JUEZ]". */
const MARCADOR = /(\[[^\]\n]{1,80}\])/g;

/** Parte el texto en trozos normales y marcadores (los impares son marcadores). */
export const partirMarcadores = (texto: string) => texto.split(MARCADOR);

/** Texto con los marcadores [...] resaltados en violeta, como en el diseño RedactarIA. */
export function TextoConMarcadores({ texto, tamano = 14 }: { texto: string; tamano?: number }) {
  return (
    <Texto variante="cuerpo" selectable style={{ fontSize: tamano, lineHeight: tamano * 1.6 }}>
      {partirMarcadores(texto).map((trozo, i) =>
        i % 2 === 1 ? (
          <Texto
            key={i}
            variante="cuerpo"
            accessibilityLabel={t`Por completar: ${trozo.slice(1, -1)}`}
            style={{
              fontSize: tamano - 2,
              fontFamily: fontFamily.bold,
              color: colors.tonos.violeta.fuerte,
              backgroundColor: colors.tonos.violeta.fondo,
            }}>
            {trozo}
          </Texto>
        ) : (
          <Fragment key={i}>{trozo}</Fragment>
        ),
      )}
    </Texto>
  );
}

/** Aviso fijo de que lo generó la IA y hay que revisarlo (lo exige el contrato). */
export function AvisoRevision({ texto }: { texto: string }) {
  return (
    <View
      accessibilityRole="text"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 12,
        backgroundColor: colors.tonos.ambar.fondo,
      }}>
      <Icono nombre="alerta" tamano={16} color={colors.tonos.ambar.texto} />
      <Texto variante="nota" style={{ flex: 1, fontSize: 12, color: colors.tonos.ambar.texto, fontFamily: fontFamily.semibold }}>
        {texto}
      </Texto>
    </View>
  );
}

export const TONO_RIESGO: Record<NivelRiesgo, { titulo: string; fondo: string; texto: string }> = vivo({
  alto: {
    get titulo() { return t`Alto`; },
    get fondo() { return colors.tonos.rosa.fondo; },
    get texto() { return colors.tonos.rosa.texto; },
  },
  medio: {
    get titulo() { return t`Medio`; },
    get fondo() { return colors.tonos.ambar.fondo; },
    get texto() { return colors.tonos.ambar.texto; },
  },
  bajo: {
    get titulo() { return t`Bajo`; },
    get fondo() { return colors.tonos.turquesa.fondo; },
    get texto() { return colors.tonos.turquesa.texto; },
  },
});

/** Una burbuja del chat. Sin animación por mensaje (la lista puede ser larga). */
export function Burbuja({ mensaje }: { mensaje: Mensaje }) {
  if (mensaje.rol === 'persona') {
    return (
      <View
        style={{
          alignSelf: 'flex-end',
          maxWidth: '85%',
          padding: 12,
          borderRadius: 18,
          borderBottomRightRadius: 6,
          backgroundColor: colors.inverso,
        }}>
        <Texto variante="cuerpo" selectable style={{ color: colors.sobreOscuro, fontSize: 14 }}>
          {mensaje.texto}
        </Texto>
      </View>
    );
  }
  return (
    <View
      style={{
        alignSelf: 'stretch',
        gap: 10,
        padding: 14,
        borderRadius: 18,
        borderBottomLeftRadius: 6,
        backgroundColor: colors.superficie,
      }}>
      <TextoConMarcadores texto={mensaje.texto} />
      {mensaje.advertencia && (
        <Texto variante="nota" style={{ fontSize: 11 }}>
          {mensaje.advertencia}
        </Texto>
      )}
    </View>
  );
}

// Late suave mientras la IA escribe: solo opacidad, que no recalcula la pantalla.
const latir: CSSAnimationKeyframes = { from: { opacity: 1 }, to: { opacity: 0.35 } };
const ANCHOS_LINEA = ['96%', '88%', '72%'] as const;

/** "Generando…" del diseño RedactarIA: tres líneas que laten. Con "reducir movimiento", quietas. */
export function Generando({ texto = t`Generando…` }: { texto?: string }) {
  const reducido = useMovimientoReducido();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={texto}
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      style={{ gap: 8 }}>
      {ANCHOS_LINEA.map((ancho, i) => (
        <Animated.View
          key={ancho}
          style={{
            width: ancho,
            height: 10,
            borderRadius: 5,
            backgroundColor: colors.tonos.violeta.borde,
            opacity: reducido ? 0.7 : 1,
            ...(!reducido && {
              animationName: latir,
              animationDuration: 800,
              animationDelay: i * 150,
              animationIterationCount: 'infinite',
              animationDirection: 'alternate',
              animationTimingFunction: 'ease-in-out',
            }),
          }}
        />
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 }}>
        <Icono nombre="chispa" tamano={14} color={colors.acento} />
        <Texto variante="nota" style={{ fontFamily: fontFamily.bold, fontSize: 12, color: colors.acento }}>
          {texto}
        </Texto>
      </View>
    </View>
  );
}
