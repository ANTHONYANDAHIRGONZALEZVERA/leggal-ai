import { t } from '@lingui/core/macro';
import { StatusBar } from 'expo-status-bar';
import { useDeferredValue, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CampoBusqueda } from '@/components/campo-busqueda';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { ChipFiltro, EncabezadoAdmin, GrupoFilas, Seccion, SEPARADOR_FILA } from '@/features/administracion/piezas';
import { filtrarPreguntas, TEMAS_AYUDA, TITULO_TEMA, type Pregunta, type TemaAyuda } from '@/features/ayuda/preguntas';
import { escribirASoporte, reportarProblema, versionApp } from '@/features/ayuda/soporte';
import { colors, fontFamily, gradients, motion, spacing } from '@/theme';

// "Ayuda" (diseño Ayuda): buscar entre las preguntas frecuentes, filtrar por
// tema y escribir a soporte. Las respuestas se abren de una en una y sin
// animar la altura (eso recalcula todo el layout en cada cuadro); solo gira
// el "+" (transform, en el hilo de UI).
export default function Ayuda() {
  const { top, bottom } = useSafeAreaInsets();
  const [busqueda, setBusqueda] = useState('');
  const [tema, setTema] = useState<TemaAyuda | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const diferida = useDeferredValue(busqueda);
  const preguntas = filtrarPreguntas(diferida, tema);

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto={t`¿En qué te`} destacado={t`ayudamos?`} respaldo="/mas" />
        <CampoBusqueda
          valor={busqueda}
          onCambiar={setBusqueda}
          placeholder={t`Busca un tema…`}
          accessibilityLabel={t`Buscar en la ayuda`}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6, paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
          {TEMAS_AYUDA.map((clave) => (
            <ChipFiltro
              key={clave}
              texto={TITULO_TEMA[clave]}
              elegido={tema === clave}
              onPress={() => setTema(tema === clave ? null : clave)}
            />
          ))}
        </ScrollView>

        <Seccion>{t`Preguntas frecuentes`}</Seccion>
        {preguntas.length === 0 ? (
          <Texto variante="subtitulo" style={{ paddingHorizontal: spacing.lg }}>
            {t`No encontramos ese tema. Escríbenos y te ayudamos.`}
          </Texto>
        ) : (
          <GrupoFilas>
            {preguntas.map((p, i) => (
              <FilaPregunta
                key={p.pregunta}
                pregunta={p}
                separada={i > 0}
                abierta={abierta === p.pregunta}
                onPress={() => setAbierta(abierta === p.pregunta ? null : p.pregunta)}
              />
            ))}
          </GrupoFilas>
        )}

        <Seccion>{t`¿Necesitas más ayuda?`}</Seccion>
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: spacing.md }}>
          <Contacto icono="sobre" titulo={t`Escribir a soporte`} onPress={() => void escribirASoporte()} />
          <Contacto icono="alerta" titulo={t`Reportar un problema`} onPress={() => void reportarProblema()} />
        </View>
        <Texto variante="nota" style={{ textAlign: 'center', paddingTop: spacing.lg }}>
          {t`Leggal AI · versión`}{' '}{versionApp()}
        </Texto>
      </ScrollView>
    </View>
  );
}

function FilaPregunta({
  pregunta,
  abierta,
  separada,
  onPress,
}: {
  pregunta: Pregunta;
  abierta: boolean;
  separada: boolean;
  onPress: () => void;
}) {
  const reducido = useMovimientoReducido();
  return (
    <View style={separada && SEPARADOR_FILA}>
      <Presionable
        accessibilityState={{ expanded: abierta }}
        onPress={onPress}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, paddingVertical: 8 }}>
        <Animated.View
          style={[
            {
              width: 22,
              height: 22,
              borderRadius: 11,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.tonos.violeta.fondo,
            },
            { transform: [{ rotate: abierta ? '45deg' : '0deg' }] },
            !reducido && {
              transitionProperty: 'transform',
              transitionDuration: motion.estado,
              transitionTimingFunction: 'ease-out',
            },
          ]}>
          <Icono nombre="mas" tamano={12} color={colors.acento} />
        </Animated.View>
        <Texto variante="cuerpo" style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 14 }}>
          {pregunta.pregunta}
        </Texto>
      </Presionable>
      {abierta && (
        <Texto
          variante="nota"
          selectable
          style={{ paddingLeft: 46, paddingRight: 14, paddingBottom: 14, fontSize: 13, lineHeight: 19, color: colors.textoSecundario }}>
          {pregunta.respuesta}
        </Texto>
      )}
    </View>
  );
}

function Contacto({ icono, titulo, onPress }: { icono: NombreIcono; titulo: string; onPress: () => void }) {
  return (
    <Presionable
      onPress={onPress}
      style={{ flex: 1, gap: 8, padding: 14, borderRadius: 18, borderCurve: 'continuous', backgroundColor: colors.superficie }}>
      <View
        style={{
          width: 34,
          height: 34,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.tonos.violeta.fondo,
        }}>
        <Icono nombre={icono} tamano={17} color={colors.acento} />
      </View>
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
        {titulo}
      </Texto>
    </Presionable>
  );
}
