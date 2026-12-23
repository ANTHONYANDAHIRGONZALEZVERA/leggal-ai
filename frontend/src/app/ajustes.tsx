import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { FilaInterruptor, FilaValor } from '@/components/filas';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { SelectorPestanas } from '@/components/selector-pestanas';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { opcionesDeVoz } from '@/features/asistente/voz';
import { EncabezadoAdmin, GrupoFilas, Seccion, SEPARADOR_FILA } from '@/features/administracion/piezas';
import { CLAVES_CUENTA, consultarAjustes } from '@/features/cuenta/api';
import { type AjustesApi, VELOCIDADES, VOCES } from '@/features/cuenta/contrato';
import { useGuardarAjustes } from '@/features/cuenta/use-cuenta';
import { avisar } from '@/services/avisos';
import { usePreferencias } from '@/services/preferencias';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/mas'));

const TEMAS = [
  { valor: 'claro', titulo: 'Claro' },
  { valor: 'oscuro', titulo: 'Oscuro' },
  { valor: 'sistema', titulo: 'Sistema' },
] as const;

// "Ajustes" (diseño Ajustes). La voz, la velocidad, citar documentos y los
// avisos se guardan en la cuenta (valen en todos sus teléfonos) al tocarlos.
// "Animaciones reducidas" es de este teléfono: no viaja al servidor. El tema
// oscuro y otros idiomas todavía no existen en el diseño: avisan "pronto".
export default function Ajustes() {
  const { top, bottom } = useSafeAreaInsets();
  const consulta = useQuery({ queryKey: CLAVES_CUENTA.ajustes, queryFn: consultarAjustes });
  const guardar = useGuardarAjustes();
  const reducidas = usePreferencias((p) => p.animacionesReducidas);
  const cambiarReducidas = usePreferencias((p) => p.cambiarAnimacionesReducidas);
  // La muestra de voz no sigue sonando al salir de Ajustes.
  useEffect(() => () => void Speech.stop(), []);
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  const ajustes = consulta.data;

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto="Tus" destacado="ajustes" respaldo="/mas" />

        <Aparecer>
          <Seccion>Apariencia</Seccion>
          <GrupoFilas>
            <View style={{ padding: 14, gap: 10 }}>
              <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                Tema
              </Texto>
              <SelectorPestanas
                tipo="opciones"
                accessibilityLabel="Tema"
                opciones={TEMAS}
                valor="claro"
                onCambiar={(tema) =>
                  tema !== 'claro' && avisar(`Tema ${tema === 'oscuro' ? 'oscuro' : 'del sistema'}: llega pronto`)
                }
              />
            </View>
            <FilaValor titulo="Idioma" valor="Español" separada onPress={() => avisar('Más idiomas: llegan pronto')} />
          </GrupoFilas>
        </Aparecer>

        {ajustes && (
          <Aparecer retraso={60}>
            <Seccion>Asistente</Seccion>
            <GrupoFilas>
              <View style={{ padding: 14, gap: 10 }}>
                <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                  Voz
                </Texto>
                <SelectorPestanas
                  tipo="opciones"
                  accessibilityLabel="Voz del asistente"
                  opciones={VOCES}
                  valor={ajustes.asistente.voz}
                  onCambiar={(voz) => {
                    guardar.mutate({ asistente: { voz } });
                    probarVoz({ ...ajustes.asistente, voz });
                  }}
                />
              </View>
              <Velocidad
                valor={ajustes.asistente.velocidad}
                onCambiar={(velocidad) => {
                  guardar.mutate({ asistente: { velocidad } });
                  probarVoz({ ...ajustes.asistente, velocidad });
                }}
              />
              <FilaInterruptor
                separada
                titulo="Citar siempre el documento"
                detalle="Cada respuesta dice de qué documento sale"
                activo={ajustes.asistente.citarSiempre}
                onCambiar={(citarSiempre) => guardar.mutate({ asistente: { citarSiempre } })}
              />
            </GrupoFilas>

            <Seccion>Notificaciones</Seccion>
            <GrupoFilas>
              <FilaInterruptor
                titulo="Plazos y audiencias"
                detalle="Te avisamos antes de que venzan"
                activo={ajustes.notificaciones.plazos}
                onCambiar={(plazos) => guardar.mutate({ notificaciones: { plazos } })}
              />
              <FilaInterruptor
                separada
                titulo="Asignaciones"
                detalle="Cuando te asignan un caso o tarea"
                activo={ajustes.notificaciones.asignaciones}
                onCambiar={(asignaciones) => guardar.mutate({ notificaciones: { asignaciones } })}
              />
              <FilaInterruptor
                separada
                titulo="Resumen diario"
                detalle="Un resumen de tu día cada mañana"
                activo={ajustes.notificaciones.resumenDiario}
                onCambiar={(resumenDiario) => guardar.mutate({ notificaciones: { resumenDiario } })}
              />
            </GrupoFilas>
          </Aparecer>
        )}

        <Aparecer retraso={120}>
          <Seccion>Accesibilidad</Seccion>
          <GrupoFilas>
            <FilaInterruptor
              titulo="Animaciones reducidas"
              detalle="Detiene figuras, olas y textos en movimiento"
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
 * Al cambiar la voz o la velocidad se escucha una frase corta, como la leerá
 * el asistente. Un toque nuevo corta la muestra anterior.
 */
function probarVoz(asistente: AjustesApi['asistente']) {
  void Speech.stop();
  Speech.speak('Así sonará tu asistente.', { language: 'es-ES', ...opcionesDeVoz(asistente) });
}

/** Velocidad de la voz: − y + con 5 pasos. La barra es fija (sin animación). */
function Velocidad({ valor, onCambiar }: { valor: number; onCambiar: (v: number) => void }) {
  const nombre = VELOCIDADES[valor] ?? 'Normal';
  return (
    <View style={[{ padding: 14, gap: 10 }, SEPARADOR_FILA]}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Texto variante="cuerpo" style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 14 }}>
          Velocidad de la voz
        </Texto>
        <Texto variante="nota" style={{ fontFamily: fontFamily.bold, color: colors.acento }}>
          {nombre}
        </Texto>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Velocidad de la voz"
        accessibilityValue={{ min: 0, max: 4, now: valor, text: nombre }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'increment' && valor < 4) onCambiar(valor + 1);
          if (nativeEvent.actionName === 'decrement' && valor > 0) onCambiar(valor - 1);
        }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BotonPaso icono="menos" etiqueta="Más lenta" deshabilitado={valor <= 0} onPress={() => onCambiar(valor - 1)} />
        <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
          {VELOCIDADES.map((v, i) => (
            <View
              key={v}
              style={{
                flex: 1,
                height: 6,
                borderRadius: 3,
                backgroundColor: i <= valor ? undefined : '#E8E3F5',
                backgroundImage: i <= valor ? gradients.progreso : undefined,
              }}
            />
          ))}
        </View>
        <BotonPaso icono="mas" etiqueta="Más rápida" deshabilitado={valor >= 4} onPress={() => onCambiar(valor + 1)} />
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
        backgroundColor: '#ECE7FF',
      }}>
      <Icono nombre={icono} tamano={16} color={colors.acento} />
    </Presionable>
  );
}
