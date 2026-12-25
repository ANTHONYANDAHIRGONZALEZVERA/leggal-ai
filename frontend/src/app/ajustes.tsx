import { i18n } from '@lingui/core';
import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { FilaInterruptor } from '@/components/filas';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { opcionesDeHabla, prepararVoz } from '@/features/asistente/voz';
import { EncabezadoAdmin, GrupoFilas, Seccion, SEPARADOR_FILA } from '@/features/administracion/piezas';
import { CLAVES_CUENTA, consultarAjustes } from '@/features/cuenta/api';
import { type AjustesApi, VELOCIDADES, VOCES } from '@/features/cuenta/contrato';
import { useGuardarAjustes } from '@/features/cuenta/use-cuenta';
import { usePreferencias } from '@/services/preferencias';
import { aplicarCambioApariencia, type CambioApariencia } from '@/services/cambio-apariencia';
import { type Idioma, useIdioma } from '@/services/idioma';
import { colors, fontFamily, gradients, type ModoTema, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

// Cambiar el tema o el idioma rearma toda la app y tarda un momento: se
// confirma primero y luego se ve "Aplicando…" (services/cambio-apariencia.ts),
// para que no parezca que se trabó.
function confirmarCambio(cambio: CambioApariencia, titulo: string) {
  Alert.alert(titulo, t`La app se vuelve a dibujar con el cambio. Tarda un momento.`, [
    { text: t`Cancelar`, style: 'cancel' },
    { text: t`Aceptar`, onPress: () => void aplicarCambioApariencia(cambio) },
  ]);
}

function confirmarTema(valor: ModoTema) {
  confirmarCambio({ tipo: 'tema', valor }, valor === 'oscuro' ? t`¿Cambiar al tema oscuro?` : t`¿Cambiar al tema claro?`);
}

function confirmarIdioma(valor: Idioma) {
  confirmarCambio({ tipo: 'idioma', valor }, valor === 'en' ? t`¿Cambiar el idioma a English?` : t`¿Cambiar el idioma a Español?`);
}

// Cada idioma se escribe en su propio idioma: así lo encuentra quien no lee el otro.
const IDIOMAS: { valor: Idioma; titulo: string }[] = [
  { valor: 'es', get titulo() { return t`Español`; } },
  { valor: 'en', get titulo() { return t`English`; } },
];

// "Ajustes" (diseño Ajustes). La voz, la velocidad, citar documentos y los
// avisos se guardan en la cuenta (valen en todos sus teléfonos) al tocarlos.
// El tema y "Animaciones reducidas" son de este teléfono: no viajan al
// servidor, igual que el idioma (Español o English).
export default function Ajustes() {
  const { top, bottom } = useSafeAreaInsets();
  const consulta = useQuery({ queryKey: CLAVES_CUENTA.ajustes, queryFn: consultarAjustes });
  const guardar = useGuardarAjustes();
  const tema = usePreferencias((p) => p.tema);
  const idioma = useIdioma();
  const reducidas = usePreferencias((p) => p.animacionesReducidas);
  const cambiarReducidas = usePreferencias((p) => p.cambiarAnimacionesReducidas);
  const muestra = useMuestraVoz();
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  const ajustes = consulta.data;
  // Dentro del componente: se leen en el idioma activo (no al cargar el archivo).
  const temas = [
    { valor: 'claro', titulo: t`Claro` },
    { valor: 'oscuro', titulo: t`Oscuro` },
  ] as const;
  const voces = VOCES.map((voz) => ({ valor: voz.valor, titulo: i18n._(voz.titulo) }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={{ paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto={t`Tus`} destacado={t`ajustes`} respaldo="/mas" />

        <Aparecer>
          <Seccion>{t`Apariencia`}</Seccion>
          <GrupoFilas>
            <View style={{ padding: 14, gap: 10 }}>
              <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                {t`Tema`}
              </Texto>
              <SelectorPestanas
                tipo="opciones"
                accessibilityLabel={t`Tema`}
                opciones={temas}
                valor={tema}
                onCambiar={(valor) => valor !== tema && confirmarTema(valor)}
              />
            </View>
            <View style={[{ padding: 14, gap: 10 }, SEPARADOR_FILA]}>
              <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                {t`Idioma`}
              </Texto>
              <SelectorPestanas
                tipo="opciones"
                accessibilityLabel={t`Idioma`}
                opciones={IDIOMAS}
                valor={idioma}
                onCambiar={(valor) => valor !== idioma && confirmarIdioma(valor)}
              />
            </View>
          </GrupoFilas>
        </Aparecer>

        {ajustes && (
          <Aparecer retraso={60}>
            <Seccion>{t`Asistente`}</Seccion>
            <GrupoFilas>
              <View style={{ padding: 14, gap: 10 }}>
                <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                  {t`Voz`}
                </Texto>
                <SelectorPestanas
                  tipo="opciones"
                  accessibilityLabel={t`Voz del asistente`}
                  opciones={voces}
                  valor={ajustes.asistente.voz}
                  onCambiar={(voz) => {
                    guardar.mutate({ asistente: { voz } });
                    muestra.escuchar({ ...ajustes.asistente, voz });
                  }}
                />
              </View>
              <Velocidad
                valor={ajustes.asistente.velocidad}
                onCambiar={(velocidad) => {
                  guardar.mutate({ asistente: { velocidad } });
                  muestra.escuchar({ ...ajustes.asistente, velocidad });
                }}
              />
              {/* Para escuchar la voz elegida sin tener que cambiarla. */}
              <View style={[{ paddingHorizontal: 14, paddingVertical: 10 }, SEPARADOR_FILA]}>
                <Presionable
                  accessibilityRole="button"
                  accessibilityLabel={muestra.sonando ? t`Detener el ejemplo` : t`Escuchar un ejemplo de la voz`}
                  onPress={() => (muestra.sonando ? muestra.detener() : muestra.escuchar(ajustes.asistente))}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    alignSelf: 'flex-start',
                    gap: 8,
                    height: 40,
                    paddingHorizontal: 16,
                    borderRadius: 999,
                    backgroundColor: colors.tonos.violeta.fondo,
                  }}>
                  <Icono nombre={muestra.sonando ? 'detener' : 'altavoz'} tamano={18} color={colors.acento} />
                  <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14, color: colors.acento }}>
                    {muestra.sonando ? t`Detener` : t`Escuchar ejemplo`}
                  </Texto>
                </Presionable>
              </View>
              <FilaInterruptor
                separada
                titulo={t`Citar siempre el documento`}
                detalle={t`Cada respuesta dice de qué documento sale`}
                activo={ajustes.asistente.citarSiempre}
                onCambiar={(citarSiempre) => guardar.mutate({ asistente: { citarSiempre } })}
              />
            </GrupoFilas>

            <Seccion>{t`Notificaciones`}</Seccion>
            <GrupoFilas>
              <FilaInterruptor
                titulo={t`Plazos y audiencias`}
                detalle={t`Te avisamos antes de que venzan`}
                activo={ajustes.notificaciones.plazos}
                onCambiar={(plazos) => guardar.mutate({ notificaciones: { plazos } })}
              />
              <FilaInterruptor
                separada
                titulo={t`Asignaciones`}
                detalle={t`Cuando te asignan un caso o tarea`}
                activo={ajustes.notificaciones.asignaciones}
                onCambiar={(asignaciones) => guardar.mutate({ notificaciones: { asignaciones } })}
              />
              <FilaInterruptor
                separada
                titulo={t`Resumen diario`}
                detalle={t`Un resumen de tu día cada mañana`}
                activo={ajustes.notificaciones.resumenDiario}
                onCambiar={(resumenDiario) => guardar.mutate({ notificaciones: { resumenDiario } })}
              />
            </GrupoFilas>
          </Aparecer>
        )}

        <Aparecer retraso={120}>
          <Seccion>{t`Accesibilidad`}</Seccion>
          <GrupoFilas>
            <FilaInterruptor
              titulo={t`Animaciones reducidas`}
              detalle={t`Detiene figuras, olas y textos en movimiento`}
              activo={reducidas}
              onCambiar={cambiarReducidas}
            />
          </GrupoFilas>
        </Aparecer>
      </ScrollView>
    </View>
  );
}

/**
 * Ejemplo de la voz del asistente: suena al cambiar la voz o la velocidad, o
 * con "Escuchar ejemplo". La frase es de dos oraciones para que se note el
 * ritmo. Un toque nuevo corta el ejemplo anterior, y al salir de Ajustes se calla.
 */
function useMuestraVoz() {
  const [sonando, setSonando] = useState(false);
  // Al cortar un ejemplo, su aviso de "terminó" puede llegar después de que
  // empezó el nuevo: solo cuenta el aviso del último.
  const ultimo = useRef(0);
  useEffect(() => {
    // El motor de voz se enciende al abrir Ajustes, no al primer toque.
    void prepararVoz();
    return () => void Speech.stop();
  }, []);

  function escuchar(asistente: AjustesApi['asistente']) {
    void Speech.stop();
    const id = ++ultimo.current;
    const termino = () => {
      if (id === ultimo.current) setSonando(false);
    };
    // Se marca al tocar, sin esperar al sintetizador (en un celular lento tarda en arrancar).
    setSonando(true);
    // El ejemplo va en el idioma de la app; las respuestas del asistente siguen en español.
    Speech.speak(t`Hola, soy tu asistente legal. Así sonará cuando te lea una respuesta.`, {
      ...opcionesDeHabla(i18n.locale === 'en' ? 'en' : 'es', asistente),
      onDone: termino,
      onStopped: termino,
      onError: termino,
    });
  }

  function detener() {
    ultimo.current++;
    void Speech.stop();
    setSonando(false);
  }

  return { sonando, escuchar, detener };
}

/** Velocidad de la voz: − y + con 5 pasos. La barra es fija (sin animación). */
function Velocidad({ valor, onCambiar }: { valor: number; onCambiar: (v: number) => void }) {
  const nombre = i18n._(VELOCIDADES[valor] ?? VELOCIDADES[2]);
  return (
    <View style={[{ padding: 14, gap: 10 }, SEPARADOR_FILA]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Texto variante="cuerpo" style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 14 }}>
          {t`Velocidad de la voz`}
        </Texto>
        <Texto variante="nota" style={{ fontFamily: fontFamily.bold, color: colors.acento }}>
          {nombre}
        </Texto>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t`Velocidad de la voz`}
        accessibilityValue={{ min: 0, max: 4, now: valor, text: nombre }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'increment' && valor < 4) onCambiar(valor + 1);
          if (nativeEvent.actionName === 'decrement' && valor > 0) onCambiar(valor - 1);
        }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BotonPaso icono="menos" etiqueta={t`Más lenta`} deshabilitado={valor <= 0} onPress={() => onCambiar(valor - 1)} />
        <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
          {VELOCIDADES.map((v, i) => (
            <View
              key={v.id}
              style={{
                flex: 1,
                height: 6,
                borderRadius: 3,
                backgroundColor: i <= valor ? undefined : colors.pista,
                backgroundImage: i <= valor ? gradients.progreso : undefined,
              }}
            />
          ))}
        </View>
        <BotonPaso icono="mas" etiqueta={t`Más rápida`} deshabilitado={valor >= 4} onPress={() => onCambiar(valor + 1)} />
      </View>
    </View>
  );
}

function BotonPaso({
  icono,
  etiqueta,
  deshabilitado,
  onPress,
}: {
  icono: 'mas' | 'menos';
  etiqueta: string;
  deshabilitado: boolean;
  onPress: () => void;
}) {
  return (
    <Presionable
      accessibilityLabel={etiqueta}
      accessibilityState={{ disabled: deshabilitado }}
      disabled={deshabilitado}
      onPress={onPress}
      hitSlop={6}
      style={{
        width: 36,
        height: 36,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.tonos.violeta.fondo,
      }}>
      <Icono nombre={icono} tamano={16} color={colors.acento} />
    </Presionable>
  );
}
