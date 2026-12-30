import { t } from '@lingui/core/macro';
import { useMutation } from '@tanstack/react-query';
import { RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, type StyleProp, Text, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Esfera } from '@/components/esfera';
import { Icono, type NombreIcono } from '@/components/icono';
import { Ondas } from '@/components/ondas';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { consultarIa, transcribirConIa } from '@/features/asistente/api';
import { MAXIMOS_IA, type Conversacion } from '@/features/asistente/contrato';
import { idLocal, tituloDe, useCuentaAsistente, useHistorialAsistente } from '@/features/asistente/historial-local';
import { OndaVoz } from '@/features/asistente/onda-voz';
import {
  AUDIO_MINIMO_MS,
  ETIQUETA_ESTADO,
  type EstadoVoz,
  movimientoEsfera,
  nivelDesdeDb,
  opcionesDeHabla,
  prepararVoz,
  partirPregunta,
  textoParaLeer,
} from '@/features/asistente/voz';
import { useAjustesAsistente } from '@/features/cuenta/use-cuenta';
import { useEspacioActivo } from '@/features/inicio/espacio';
import { ErrorApi } from '@/services/api';
import { avisar } from '@/services/avisos';
import { colors, destacado, gradients, spacing, type, vivo } from '@/theme';

/** La esfera del diseño mide 210; en pantallas bajas o angostas se achica para que los botones no se salgan. */
const ESFERA_MAX = 210;
const MARGEN_ARO = 34;
// Cada cuánto se lee el medidor del micrófono. 10 veces por segundo alcanza
// para que las barras sigan la voz sin cargar el celular.
const MEDIR_CADA_MS = 100;

const PUNTO: Record<EstadoVoz, string> = vivo({
  get preparando() { return colors.textoSecundario; },
  get escuchando() { return colors.verdeAzulado; },
  get pensando() { return colors.acento; },
  get respondiendo() { return colors.acento; },
  get listo() { return colors.textoSecundario; },
});

// Consulta por voz (diseño "Voz"). Al abrir ya escucha: el permiso se pidió
// antes, en el botón del micrófono (Inicio o chat). La esfera y el aro laten
// con la voz y las barras la siguen; cuando la IA responde, la respuesta se
// lee en voz alta y las barras se mueven con ella.
export default function Voz() {
  const { top, bottom } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const esfera = Math.round(Math.min(ESFERA_MAX, height * 0.26, width * 0.56));
  const aro = esfera + MARGEN_ARO;
  const reducido = useMovimientoReducido();
  const { espacio } = useEspacioActivo();
  const cuenta = useCuentaAsistente();
  // Voz y velocidad de Ajustes; se piden al abrir para tenerlas al responder.
  const asistente = useAjustesAsistente();
  const guardar = useHistorialAsistente((s) => s.guardar);
  const grabadora = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const [estado, setEstado] = useState<EstadoVoz>('preparando');
  const [pregunta, setPregunta] = useState('');
  const [respuesta, setRespuesta] = useState<{ texto: string; advertencia: string } | null>(null);
  const nivel = useSharedValue(0);
  const grabando = useRef(false);
  // Si la persona sale mientras se piensa la respuesta, al llegar no se lee:
  // sonaría en otra pantalla.
  const abierta = useRef(true);
  // Cada arranque del micrófono lleva un número: si mientras se prepara se
  // cierra la pantalla, la app pasa a segundo plano o se pide otro, el
  // arranque viejo no llega a grabar.
  const arranque = useRef(0);

  const calmar = () => {
    cancelAnimation(nivel);
    nivel.set(withTiming(0, { duration: 250 }));
  };

  async function soltarMicrofono() {
    if (!grabando.current) return;
    grabando.current = false;
    try {
      await grabadora.stop();
    } catch {
      // Ya estaba detenida (por ejemplo, la pantalla se cerró a mitad).
    }
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
  }

  /** Prende el micrófono. El estado cambia recién cuando ya está grabando. */
  function grabar() {
    const este = ++arranque.current;
    const sigueVigente = () => este === arranque.current && abierta.current && AppState.currentState !== 'background';
    // En cadena de promesas: el estado cambia en la respuesta del sistema, no
    // al llamar (así también se puede arrancar desde el efecto de abrir).
    return setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true })
      .then(() => grabadora.prepareToRecordAsync())
      .then(() => {
        if (!sigueVigente()) return;
        grabadora.record();
        grabando.current = true;
        setEstado('escuchando');
      })
      .catch(() => {
        if (!sigueVigente()) return;
        avisar(t`No se pudo usar el micrófono. Inténtalo de nuevo.`, 'error');
        router.back();
      });
  }

  /** "Preguntar otra vez": limpia lo anterior y vuelve a grabar. */
  function escuchar() {
    setRespuesta(null);
    setPregunta('');
    setEstado('preparando');
    void grabar();
  }

  function hablar(texto: string) {
    setEstado('respondiendo');
    // El sintetizador no da el volumen: las barras laten a ritmo de habla.
    nivel.set(
      reducido
        ? 0.5
        : withRepeat(withSequence(withTiming(0.85, { duration: 260 }), withTiming(0.35, { duration: 220 })), -1, true),
    );
    const fin = () => {
      calmar();
      setEstado('listo');
    };
    // Las respuestas llegan del servidor en español: se leen con la voz en español.
    Speech.speak(textoParaLeer(texto), {
      ...opcionesDeHabla('es', asistente),
      onDone: fin,
      onStopped: fin,
      onError: fin,
    });
  }

  const preguntar = useMutation({
    mutationFn: async ({ audio, duracionMs }: { audio: string; duracionMs: number }) => {
      const { texto } = await transcribirConIa({ audio, formato: 'm4a', duracionMs });
      setPregunta(texto);
      return { texto, r: await consultarIa({ consulta: texto }) };
    },
    onSuccess: ({ texto, r }) => {
      if (!abierta.current) return;
      setRespuesta({ texto: r.respuesta, advertencia: r.advertenciaLegal });
      // Se guarda como las del chat, de tipo "voz".
      if (cuenta) {
        const ahora = new Date().toISOString();
        const conversacion: Conversacion = {
          id: idLocal('voz'),
          titulo: tituloDe(texto),
          tipo: 'voz',
          caso: null,
          documento: null,
          actualizadaEn: ahora,
          redaccion: null,
          mensajes: [
            { id: idLocal('msg'), rol: 'persona', texto, creadoEn: ahora, advertencia: null },
            {
              id: idLocal('msg'),
              rol: 'asistente',
              texto: r.respuesta,
              creadoEn: ahora,
              advertencia: r.advertenciaLegal,
            },
          ],
        };
        guardar(cuenta, conversacion);
      }
      hablar(r.respuesta);
    },
    onError: (error) => {
      if (!abierta.current) return;
      // Con el servidor real, /ia/transcribir todavía no existe (pedido en el borrador).
      if (error instanceof ErrorApi && error.estado === 404)
        avisar(t`La consulta por voz todavía no está lista en el servidor. Puedes escribir tu pregunta.`);
      else avisarFallo(error);
      setEstado('listo');
    },
  });

  async function terminar() {
    if (!grabando.current) return;
    setEstado('pensando');
    calmar();
    const duracionMs = Math.round(grabadora.getStatus().durationMillis);
    await soltarMicrofono();
    const uri = grabadora.uri;
    if (!uri || duracionMs < AUDIO_MINIMO_MS) {
      avisar(t`No te escuché bien. Acerca el teléfono y vuelve a intentarlo.`);
      setEstado('listo');
      return;
    }
    try {
      const audio = await new File(uri).base64();
      preguntar.mutate({ audio, duracionMs: Math.min(duracionMs, MAXIMOS_IA.audioMs) });
    } catch {
      avisar(t`No se pudo leer la grabación. Inténtalo de nuevo.`, 'error');
      setEstado('listo');
    }
  }

  function salir(destino?: '/chat') {
    void Speech.stop();
    void soltarMicrofono();
    if (destino) router.replace(destino);
    else router.back();
  }

  // Al abrir, escucha. Al cerrar, suelta el micrófono y calla la respuesta.
  useEffect(() => {
    abierta.current = true;
    void grabar();
    // Mientras la persona habla se enciende el motor de voz: la respuesta suena sin demora.
    void prepararVoz();
    return () => {
      abierta.current = false;
      // Es un contador, no un nodo de la pantalla: tiene que ser el valor de ahora.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      arranque.current++;
      void Speech.stop();
      void soltarMicrofono();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // En segundo plano no se graba ni se habla (lo promete el aviso del permiso):
  // se corta lo que esté pasando y queda en "Listo" para volver a preguntar.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (estadoApp) => {
      if (estadoApp === 'active') return;
      void Speech.stop();
      // Si el micrófono se estaba preparando, ese arranque ya no graba.
      arranque.current++;
      setEstado((antes) => (antes === 'preparando' ? 'listo' : antes));
      if (!grabando.current) return;
      void soltarMicrofono();
      calmar();
      setEstado('listo');
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mientras escucha, el medidor alimenta el nivel (en el hilo de UI, sin
  // volver a dibujar la pantalla). Al minuto se envía sola.
  useEffect(() => {
    if (estado !== 'escuchando') return;
    const intervalo = setInterval(() => {
      const s = grabadora.getStatus();
      nivel.set(withTiming(nivelDesdeDb(s.metering), { duration: MEDIR_CADA_MS + 20 }));
      if (s.durationMillis >= MAXIMOS_IA.audioMs) void terminar();
    }, MEDIR_CADA_MS);
    return () => clearInterval(intervalo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  // Mientras escucha o responde la esfera no se deforma (es lo más caro) y solo late con
  // la voz. Con "reducir movimiento" quedan quietas: las barras ya muestran que hay voz.
  const { quieta, crece } = movimientoEsfera(estado);
  const latidoEsfera = useAnimatedStyle(() => ({
    transform: [{ scale: reducido ? 1 : 1 + nivel.get() * crece }],
  }));
  const latidoAro = useAnimatedStyle(() => ({
    opacity: 0.55 + nivel.get() * 0.45,
    transform: [{ scale: reducido ? 1 : 1 + nivel.get() * 0.1 }],
  }));

  const botonCentral: Record<EstadoVoz, { icono: NombreIcono; etiqueta: string; accion?: () => void }> = {
    preparando: { icono: 'pausa', etiqueta: t`Preparando el micrófono` },
    escuchando: { icono: 'pausa', etiqueta: t`Terminar de hablar`, accion: () => void terminar() },
    pensando: { icono: 'pausa', etiqueta: t`Pensando la respuesta` },
    respondiendo: { icono: 'pausa', etiqueta: t`Detener la respuesta`, accion: () => void Speech.stop() },
    listo: { icono: 'microfono', etiqueta: t`Preguntar otra vez`, accion: escuchar },
  };
  const central = botonCentral[estado];
  const ocupado = estado === 'preparando' || estado === 'pensando';

  const [inicio, resto] = partirPregunta(pregunta);

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <Ondas juego="voz" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }} />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: top + spacing.xs,
          paddingHorizontal: spacing.md,
        }}>
        <BotonRedondo
          icono="cerrar"
          etiqueta={t`Cerrar`}
          onPress={() => salir()}
          style={{ position: 'absolute', left: spacing.md, top: top + spacing.xs }}
        />
        <View
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingHorizontal: 14,
            paddingVertical: 8,
            marginTop: 4,
            borderRadius: 999,
            backgroundColor: colors.superficie,
          }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: PUNTO[estado] }} />
          <Texto variante="chip" style={{ color: colors.texto }}>
            {ETIQUETA_ESTADO[estado]}
          </Texto>
        </View>
      </View>

      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.lg,
          paddingHorizontal: spacing.lg,
        }}>
        <View style={{ width: aro, height: aro, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View
            style={[
              {
                position: 'absolute',
                width: aro,
                height: aro,
                borderRadius: aro / 2,
                borderWidth: 1.5,
                borderColor: '#8B7BFF',
              },
              latidoAro,
            ]}
          />
          <Animated.View style={latidoEsfera}>
            <Esfera ancho={esfera} alto={esfera} ciclo={11000} flotar pausada={quieta} />
          </Animated.View>
        </View>

        <OndaVoz nivel={nivel} activa={estado === 'escuchando' || estado === 'respondiendo'} />

        <View style={{ alignItems: 'center', gap: spacing.sm, alignSelf: 'stretch' }}>
          {pregunta ? (
            <Text
              accessibilityRole="header"
              style={[type.titulo, { fontSize: 24, lineHeight: 32, textAlign: 'center' }]}>
              {inicio}
              {resto ? <Text style={[destacado, { fontSize: 28 }]}> {resto}</Text> : null}
            </Text>
          ) : (
            <Text style={[type.titulo, { fontSize: 24, textAlign: 'center' }]}>
              {estado === 'listo' ? t`Toca el micrófono ` : t`Te escucho, `}
              <Text style={[destacado, { fontSize: 28 }]}>{estado === 'listo' ? t`y pregunta` : t`pregunta`}</Text>
            </Text>
          )}
          {respuesta ? (
            <ScrollView style={{ maxHeight: 150, alignSelf: 'stretch' }} contentContainerStyle={{ gap: 8 }}>
              <Texto variante="cuerpo" selectable style={{ textAlign: 'center', lineHeight: 22 }}>
                {respuesta.texto}
              </Texto>
              <Texto variante="nota" style={{ textAlign: 'center' }}>
                {respuesta.advertencia}
              </Texto>
            </ScrollView>
          ) : (
            <Texto variante="nota" numberOfLines={1}>
              {espacio ? t`Espacio: ${espacio.nombre}` : t`Habla con calma, hasta un minuto`}
            </Texto>
          )}
        </View>
      </View>

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 28,
          paddingTop: spacing.md,
          paddingBottom: bottom + spacing.lg,
        }}>
        <BotonRedondo icono="teclado" etiqueta={t`Escribir`} onPress={() => salir('/chat')} />
        <Presionable
          accessibilityLabel={central.etiqueta}
          disabled={ocupado}
          onPress={() => central.accion?.()}
          style={{
            width: 76,
            height: 76,
            borderRadius: 38,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundImage: gradients.botonMorado,
            boxShadow: '0 10px 24px rgba(75, 47, 224, 0.35)',
            opacity: ocupado ? 0.6 : 1,
          }}>
          <Icono nombre={central.icono} tamano={26} color={colors.sobreOscuro} />
        </Presionable>
        <BotonRedondo icono="cerrar" etiqueta={t`Cancelar`} color={colors.error} onPress={() => salir()} />
      </View>
    </View>
  );
}

function BotonRedondo({
  icono,
  etiqueta,
  color = colors.texto,
  onPress,
  style,
}: {
  icono: NombreIcono;
  etiqueta: string;
  color?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Presionable
      accessibilityLabel={etiqueta}
      onPress={onPress}
      style={[
        {
          width: 52,
          height: 52,
          borderRadius: 26,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.superficie,
          boxShadow: '0 6px 16px rgba(20, 16, 60, 0.08)',
        },
        style,
      ]}>
      <Icono nombre={icono} tamano={20} color={color} />
    </Presionable>
  );
}
