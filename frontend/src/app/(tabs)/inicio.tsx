import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Anillo } from '@/components/anillo';
import { Aparecer } from '@/components/aparecer';
import { CargaEntrada, SALIDA_CARGA_MS, useListaUnaVez } from '@/components/carga-entrada';
import { Esfera } from '@/components/esfera';
import { Icono } from '@/components/icono';
import { Ondas } from '@/components/ondas';
import { PausaDeFondo } from '@/components/pausa-de-fondo';
import { Texto } from '@/components/texto';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { useTrasTransicion } from '@/components/use-tras-transicion';
import { CajaPregunta } from '@/features/inicio/caja-pregunta';
import { EncabezadoInicio } from '@/features/inicio/encabezado-inicio';
import { useEspacioActivo } from '@/features/inicio/espacio';
import { SugerenciasAsistente } from '@/features/inicio/sugerencias-asistente';
import { ModalPermisoMicrofono } from '@/features/microfono/modal-permiso';
import { useMicrofono } from '@/features/microfono/use-microfono';
import { fotoDePerfil } from '@/services/api';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, destacado, fontFamily, gradients, motion } from '@/theme';
import { primerNombre } from '@/utils/texto';

const ALTO_ESCENA = 262;

// Inicio (F12, diseño "Main"): encabezado con el espacio activo y el avatar,
// la esfera, el saludo y el asistente (sugerencias y caja de pregunta, que se
// ven pero todavía no funcionan: el asistente llega después del plan actual).
export default function Inicio() {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const x = width / 390;
  const usuario = useSesion((s) => s.usuario);
  const { espacio, cargando } = useEspacioActivo();
  // Micrófono: la primera vez explica y pide el permiso; con permiso abre la voz.
  const microfono = useMicrofono({ alTenerPermiso: () => router.push('/voz') });
  const reducido = useMovimientoReducido();
  // Al entrar a la app (login o fin del onboarding) se ve una carga hasta que
  // lo de atrás esté listo: la transición terminó (las esferas ya se dibujan)
  // y llegó el espacio activo. Una sola vez: cambiar de espacio después no la
  // vuelve a mostrar. Esferas, ondas, sugerencias y micrófono se pausan solos
  // en otra pestaña (use-en-pausa): Inicio no se redibuja entero al cambiar.
  const trasTransicion = useTrasTransicion();
  const lista = useListaUnaVez(trasTransicion && !cargando);

  const nombre = usuario?.nombreVisible ?? usuario?.nombre ?? '';
  const paraQuien = espacio?.tipo === 'empresa' ? t`Personalizado para tu despacho` : t`Personalizado para ti`;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.fondo,
        backgroundImage: gradients.brilloInicio,
      }}>
      <StatusBar style="auto" />
      {/* Con el permiso del micrófono abierto, esferas, ondas y sugerencias se
          detienen: el modal es otra ventana y el teléfono pintaría las dos. */}
      <PausaDeFondo value={microfono.aviso !== null}>
        {/* Mientras se va la carga, el contenido sube un poco: entra suave, no de golpe. */}
        <Animated.View
          testID="contenido-inicio"
          style={{
            flex: 1,
            transform: [{ translateY: lista || reducido ? 0 : 16 }],
            ...(!reducido && {
              transitionProperty: 'transform',
              transitionDuration: SALIDA_CARGA_MS + 150,
              transitionTimingFunction: motion.curvaSalida,
            }),
          }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + 10 }}>
            <EncabezadoInicio espacio={espacio} cargando={cargando} nombre={nombre} foto={fotoDePerfil(usuario?.fotoUrl)} onProximamente={avisar} />

            {/* Escena decorativa: esfera grande, anillo, esfera chica y ondas. */}
            <View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ height: ALTO_ESCENA, overflow: 'hidden' }}>
              <Anillo ancho={230 * x} alto={150 * x} style={{ position: 'absolute', left: -70 * x, top: 96 }} />
              <Esfera ancho={318 * x} alto={204 * x} ciclo={14000} flotar style={{ position: 'absolute', left: 36 * x, top: 18 }} />
              <Esfera ancho={150 * x} alto={96 * x} ciclo={11000} style={{ position: 'absolute', right: -46 * x, top: 150 }} />
              <Ondas juego="inicio" style={{ position: 'absolute', left: 0, right: 0, bottom: 6 }} />
              <View
                style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 110, backgroundImage: gradients.desvanecer }}
              />
            </View>

            <View style={{ alignItems: 'center', gap: 10, marginTop: -26, paddingHorizontal: 20 }}>
              <Aparecer>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    height: 30,
                    paddingHorizontal: 12,
                    borderRadius: 999,
                    backgroundColor: colors.superficieVidrio,
                    borderWidth: 1,
                    borderColor: colors.superficie,
                  }}>
                  <Icono nombre="chispa" tamano={14} color={colors.acento} />
                  <Texto variante="nota" style={{ color: colors.etiqueta }}>
                    {paraQuien}
                  </Texto>
                </View>
              </Aparecer>
              <Aparecer retraso={120} style={{ alignItems: 'center', gap: 6 }}>
                <View
                  accessible
                  accessibilityRole="header"
                  accessibilityLabel={t`Hola, ${primerNombre(nombre)}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'baseline',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                    columnGap: 8,
                  }}>
                  <Texto variante="titulo" style={{ fontSize: 36, lineHeight: 42, letterSpacing: -1.1 }}>
                    {t`Hola,`}
                  </Texto>
                  <Texto variante="titulo" numberOfLines={1} style={[destacado, { fontSize: 42, lineHeight: 50, paddingRight: 4 }]}>
                    {primerNombre(nombre)}
                  </Texto>
                </View>
                <Texto variante="subtitulo" style={{ fontSize: 15, fontFamily: fontFamily.medium }}>
                  {t`¿En qué proceso trabajamos hoy?`}
                </Texto>
              </Aparecer>
            </View>

            <Aparecer retraso={240} style={{ marginTop: 22 }}>
              <SugerenciasAsistente />
            </Aparecer>

            {/* El brillo turquesa va aquí y no en el fondo de la pantalla: el
                desvanecido de las esferas y los bordes de las sugerencias
                terminan en color liso, y un brillo detrás dejaba una línea recta
                donde acaban. Empieza transparente arriba, así no se corta. */}
            <View
              style={{
                flex: 1,
                justifyContent: 'flex-end',
                paddingTop: 16,
                paddingBottom: 16,
                backgroundImage: gradients.brilloTurquesa,
              }}>
              <CajaPregunta onPreguntar={() => router.push('/chat')} onMicrofono={() => void microfono.tocar()} />
            </View>
          </ScrollView>
        </Animated.View>
      </PausaDeFondo>

      <ModalPermisoMicrofono microfono={microfono} />
      <CargaEntrada lista={lista} />
    </View>
  );
}
