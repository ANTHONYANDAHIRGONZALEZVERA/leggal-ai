import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
} from 'react-native-reanimated';

import { Icono, type NombreIcono } from '@/components/icono';
import { Texto } from '@/components/texto';
import { useEnPausa } from '@/components/use-en-pausa';
import { colors, fontFamily } from '@/theme';
import { bucleDesde } from '@/utils/animacion';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';

type Tono = { fondo: string; color: string };
// Se guarda el tono entero y sus colores se leen al dibujar: así cambian con
// el tema (copiarlos aquí los dejaría fijos en el de al abrir la app).
type Sugerencia = { accion: string; resto: string; icono: NombreIcono; tono: Tono };

const { violeta: VIOLETA, turquesa: TURQUESA, rosa: ROSA, ambar: AMBAR } = colors.tonos;
// Textos por traducir (msg): se leen al dibujar, en el idioma activo.
const s = (accion: MessageDescriptor, resto: MessageDescriptor, icono: NombreIcono, tono: Tono): Sugerencia => ({
  get accion() { return i18n._(accion); },
  get resto() { return i18n._(resto); },
  icono,
  tono,
});

// Las del diseño, sin datos inventados ("del caso 0142" → "de un caso").
type Fila = { sugerencias: Sugerencia[]; duracion: number; haciaDerecha: boolean };
export const FILAS: Fila[] = [
  {
    sugerencias: [
      s(msg`Resume`, msg`este contrato`, 'documento', VIOLETA),
      s(msg`Extrae`, msg`fechas clave`, 'calendario', TURQUESA),
      s(msg`Revisa`, msg`cláusulas de riesgo`, 'balanza', ROSA),
      s(msg`Busca`, msg`en mis expedientes`, 'lupa', AMBAR),
    ],
    duracion: 34_000,
    haciaDerecha: true,
  },
  {
    sugerencias: [
      s(msg`Plazos`, msg`de esta semana`, 'reloj', TURQUESA),
      s(msg`Redacta`, msg`un escrito`, 'lapiz', VIOLETA),
      s(msg`Compara`, msg`dos versiones`, 'comparar', AMBAR),
      s(msg`Partes`, msg`del proceso`, 'personas', ROSA),
    ],
    duracion: 42_000,
    haciaDerecha: false,
  },
  {
    sugerencias: [
      s(msg`Mapa`, msg`de un caso`, 'red', ROSA),
      s(msg`Audiencias`, msg`pendientes`, 'calendario', VIOLETA),
      s(msg`Notifica`, msg`al responsable`, 'campana', TURQUESA),
      s(msg`Genera`, msg`informe al cliente`, 'documento', AMBAR),
    ],
    duracion: 34_000,
    haciaDerecha: true,
  },
];

const SEPARACION = 10;

/** Texto que lee el lector de pantalla: las sugerencias una sola vez, sin el movimiento. */
export const descripcionSugerencias = () => {
  const ejemplos = FILAS.flatMap((f) => f.sugerencias.map((x) => `${x.accion} ${x.resto}`)).join(', ');
  return t`Ejemplos de lo que podrás pedirle al asistente: ${ejemplos}.`;
};

function Chip({ accion, resto, icono, tono }: Sugerencia) {
  const { fondo, color } = tono;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 44,
        paddingLeft: 6,
        paddingRight: 16,
        borderRadius: 999,
        backgroundColor: colors.superficieVidrio,
        borderWidth: 1,
        borderColor: colors.bordeVidrio,
        boxShadow: '0 6px 18px -10px rgba(60,40,140,0.35)',
      }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: fondo,
        }}>
        <Icono nombre={icono} tamano={16} color={color} />
      </View>
      <Texto variante="cuerpo" style={{ fontSize: 14, fontFamily: fontFamily.bold }}>
        {accion}{' '}
        <Texto variante="cuerpo" style={{ fontSize: 14, color: colors.textoSecundario }}>
          {resto}
        </Texto>
      </Texto>
    </View>
  );
}

// Va antes que las demás: el plugin de worklets las vuelve constantes y no
// se pueden usar antes de declararlas.
/** Lleva cualquier avance a una vuelta (0 → 1): 1.25 → 0.25 y −0.25 → 0.75. */
export function enVuelta(avance: number) {
  'worklet';
  return ((avance % 1) + 1) % 1;
}

/**
 * Dónde está la fila según su avance en el ciclo (0 → 1). Hacia la izquierda
 * va de 0 a −ancho de una copia; hacia la derecha, de −ancho a 0. Al cerrar el
 * ciclo queda corrida justo una copia: la segunda está donde empezó la primera
 * y el salto no se nota.
 */
export function desplazamiento(avance: number, anchoCopia: number, haciaDerecha: boolean) {
  'worklet';
  // Al arrastrar o con el impulso puede salirse de 0 → 1: se lleva a la vuelta.
  const enCiclo = avance < 0 || avance > 1 ? enVuelta(avance) : avance;
  return haciaDerecha ? -anchoCopia * (1 - enCiclo) : -anchoCopia * enCiclo;
}

/**
 * Avance después de arrastrar la fila `dx` puntos con el dedo desde `inicio`:
 * la fila sigue al dedo punto por punto, vaya hacia donde vaya sola.
 */
export function avanceArrastrado(inicio: number, dx: number, anchoCopia: number, haciaDerecha: boolean) {
  'worklet';
  if (anchoCopia <= 0) return inicio;
  return inicio + (haciaDerecha ? dx : -dx) / anchoCopia;
}

/**
 * Lleva el avance a la vuelta (al arrastrar pudo quedar en 1,3 o −0,4) y la
 * fila sigue sola desde ahí. withTiming parte del valor actual: sin llevarlo
 * antes a la vuelta, desde 1,3 iría hacia atrás.
 */
function reanudar(avance: SharedValue<number>, duracion: number) {
  'worklet';
  avance.set(enVuelta(avance.get()));
  avance.set(bucleDesde(avance.get(), 1, duracion));
}

/**
 * Cuánto frena la fila al soltarla (el de Reanimated por defecto): como una
 * lista de Android, un lanzamiento de 2000 pt/s recorre ~680 pt en ~1 s.
 * Reanimated frena sobre la velocidad ya frenada en cada cuadro: valores como
 * 0,97 la detienen casi al instante.
 */
export const FRENADO = 0.998;

/**
 * Impulso al soltar. Va en puntos por segundo (`velocityFactor` lo pasa a
 * vueltas): Reanimated da por terminado el frenado bajo 1 unidad/s, y en
 * vueltas eso eran ~400 pt/s, así que la fila se cortaba de golpe.
 */
export function impulsoAlSoltar(velocidadX: number, anchoCopia: number, haciaDerecha: boolean) {
  'worklet';
  return {
    velocity: haciaDerecha ? velocidadX : -velocidadX,
    velocityFactor: 1 / Math.max(anchoCopia, 1),
    deceleration: FRENADO,
  };
}

/** El gesto se activa al mover el dedo 10 pt en horizontal; en vertical cede el scroll a la página. */
export const UMBRAL_ARRASTRE = 10;

/**
 * Una fila que se desliza sola y sin fin: la lista va dos veces seguidas y se
 * mueve el ancho de una copia (la mitad de la fila). Con valores compartidos de
 * Reanimated, como la esfera: corre en el hilo de UI y React no vuelve a
 * dibujar nada en cada cuadro.
 */
function FilaEnMovimiento({
  sugerencias,
  duracion,
  haciaDerecha,
  pausada,
  indice,
}: Fila & { pausada?: boolean; indice: number }) {
  const anchoCopia = useSharedValue(0);
  const avance = useSharedValue(0);
  const inicioArrastre = useSharedValue(0);
  // Se mueve sola cuando ya se midió y la pantalla está a la vista. Al
  // reanudar sigue donde quedó, sin saltar. `activa` le dice lo mismo al hilo
  // de UI, que es quien la reanuda después de arrastrarla.
  const [medida, setMedida] = useState(false);
  const activa = useSharedValue(false);
  useEffect(() => {
    activa.set(medida && !pausada);
    if (!medida || pausada) return;
    reanudar(avance, duracion);
    return () => cancelAnimation(avance);
  }, [medida, pausada, duracion, avance, activa]);

  // Arrastre con el dedo, todo en el hilo de UI: React no se entera ni al
  // agarrarla ni al soltarla (en Expo Go eso daba saltos). Al soltar sigue con
  // el impulso del dedo, frena como una lista y vuelve a moverse sola desde ahí.
  const arrastre = usePanGesture({
    testID: `arrastre-fila-${indice}`,
    activeOffsetX: [-UMBRAL_ARRASTRE, UMBRAL_ARRASTRE],
    failOffsetY: [-UMBRAL_ARRASTRE, UMBRAL_ARRASTRE],
    onActivate: () => {
      'worklet';
      cancelAnimation(avance);
      inicioArrastre.set(avance.get());
    },
    onUpdate: (e) => {
      'worklet';
      avance.set(avanceArrastrado(inicioArrastre.get(), e.translationX, anchoCopia.get(), haciaDerecha));
    },
    onDeactivate: (e) => {
      'worklet';
      avance.set(
        withDecay(impulsoAlSoltar(e.velocityX, anchoCopia.get(), haciaDerecha), (terminada) => {
          if (terminada && activa.get()) reanudar(avance, duracion);
        }),
      );
    },
  });

  function medir(ancho: number) {
    if (ancho <= 0 || ancho === anchoCopia.get()) return;
    anchoCopia.set(ancho);
    setMedida(true);
  }

  const estilo = useAnimatedStyle(() => ({
    transform: [{ translateX: desplazamiento(avance.get(), anchoCopia.get(), haciaDerecha) }],
  }));

  // Dos copias seguidas, cada una con su separación al final: así la fila
  // mide justo dos copias y la mitad es una copia exacta.
  const sugerenciasDobles = [...sugerencias, ...sugerencias];

  // El ScrollView horizontal (quieto) deja a la fila tener su ancho real: en
  // un View normal quedaría del ancho de la pantalla y en Android lo que se
  // sale no se dibuja. Se mide la misma vista animada, que Android nunca quita
  // al optimizar (un View simple sí puede quitarlo y su medida no llega).
  // El gesto va en una vista propia: el ScrollView no recibe toques.
  return (
    <GestureDetector gesture={arrastre}>
      <View collapsable={false}>
        <ScrollView horizontal scrollEnabled={false} showsHorizontalScrollIndicator={false} pointerEvents="none">
          <Animated.View
            testID={`fila-${indice}`}
            onLayout={(e) => medir(e.nativeEvent.layout.width / 2)}
            style={[{ flexDirection: 'row', gap: SEPARACION, paddingRight: SEPARACION }, estilo]}>
            {sugerenciasDobles.map((sugerencia, i) => (
              <Chip key={`${sugerencia.accion}-${i}`} {...sugerencia} />
            ))}
          </Animated.View>
        </ScrollView>
      </View>
    </GestureDetector>
  );
}

// Sugerencias del asistente en el Inicio (diseño "Main"). El asistente todavía
// no existe: se muestran sin acción. Cada fila se mueve sola y se puede
// arrastrar con el dedo; con "reducir movimiento" no se mueven solas y se
// deslizan como una lista normal.
export function SugerenciasAsistente({ pausada: pausaPedida }: { pausada?: boolean }) {
  const reducido = useMovimientoReducido();
  // Quietas si se pide o si el Inicio no está al frente (otra pestaña o pantalla encima).
  const pausada = useEnPausa(pausaPedida);

  return (
    <View accessible accessibilityLabel={descripcionSugerencias()} style={{ gap: SEPARACION }}>
      {FILAS.map((fila, indice) =>
        reducido ? (
          <ScrollView
            key={fila.sugerencias[0].accion}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: SEPARACION, paddingHorizontal: 16 }}>
            {fila.sugerencias.map((sugerencia) => (
              <Chip key={sugerencia.accion} {...sugerencia} />
            ))}
          </ScrollView>
        ) : (
          <FilaEnMovimiento key={fila.sugerencias[0].accion} {...fila} indice={indice} pausada={pausada} />
        ),
      )}
      {/* Bordes que se desvanecen, como la máscara del diseño. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 36,
          backgroundImage: `linear-gradient(90deg, ${colors.fondo}, ${colors.fondoTransparente})`,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: 36,
          backgroundImage: `linear-gradient(270deg, ${colors.fondo}, ${colors.fondoTransparente})`,
        }}
      />
    </View>
  );
}
