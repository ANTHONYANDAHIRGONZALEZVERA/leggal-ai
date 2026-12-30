import { t } from '@lingui/core/macro';
import { inicialesSemana } from '@/utils/calendario';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EstadoVacio } from '@/components/estado-vacio';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { CLAVES_AGENDA, consultarActividades } from '@/features/agenda/api';
import {
  claveDia,
  diasDeLaSemana,
  fechaLarga,
  lunesDe,
  mismoDia,
  moverSemanas,
  porDia,
  rangoDeLaSemana,
  semanaRelativa,
  vencidas,
} from '@/features/agenda/esquemas';
import { FilaActividad } from '@/features/agenda/piezas';
import { BotonFlotante } from '@/features/casos/piezas';
import { colors, fontFamily, gradients, motion, spacing } from '@/theme';

// "Tu agenda" (diseño Agenda): la semana de lunes a domingo, con un punto en
// los días que tienen algo; abajo, lo del día elegido. Arriba avisa los
// plazos y audiencias vencidos sin completar. Cambiar de semana o de día no
// pide nada al servidor: filtra en el teléfono.
// Las flechas mueven el día elegido una semana entera (jueves 17 → jueves 24),
// así al volver queda el mismo día y no salta al lunes.
export default function Agenda() {
  const { top } = useSafeAreaInsets();
  const reducido = useMovimientoReducido();
  const [dia, setDia] = useState(() => new Date());
  const [verVencidas, setVerVencidas] = useState(false);
  const lunes = lunesDe(dia);
  const puedeCrear = usePuedeEditar('actividades');
  const actividades = useQuery({ queryKey: CLAVES_AGENDA.lista, queryFn: consultarActividades });
  // Se agrupa una vez por cada respuesta del servidor, no en cada toque.
  const { dias, atrasadas } = useMemo(() => {
    const todas = actividades.data ?? [];
    return { dias: porDia(todas), atrasadas: vencidas(todas) };
  }, [actividades.data]);
  const pantalla = usePantallaDeEstado(actividades);
  if (pantalla) return pantalla;

  const hoy = new Date();
  const lista = verVencidas ? atrasadas : (dias.get(claveDia(dia)) ?? []);
  const titulo = verVencidas ? t`Vencidas sin completar` : mismoDia(dia, hoy) ? t`Hoy · ${fechaLarga(dia)}` : fechaLarga(dia);
  const enHoy = !verVencidas && mismoDia(dia, hoy);
  const moverSemana = (sentido: 1 | -1) => {
    setVerVencidas(false);
    setDia(moverSemanas(dia, sentido));
  };
  const irAHoy = () => {
    setVerVencidas(false);
    setDia(new Date());
  };

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.sm, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 6,
          paddingHorizontal: spacing.lg,
          paddingBottom: spacing.sm,
        }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Texto variante="nota" numberOfLines={1}>
            {`${semanaRelativa(lunes, hoy)} · ${rangoDeLaSemana(lunes, hoy)}`}
          </Texto>
          <TituloDestacado texto={t`Tu`} destacado={t`agenda`} variante="tituloBarra" />
        </View>
        {!enHoy && (
          <Presionable
            accessibilityLabel={t`Volver a hoy`}
            onPress={irAHoy}
            hitSlop={4}
            style={{
              height: 40,
              paddingHorizontal: 14,
              borderRadius: 14,
              justifyContent: 'center',
              backgroundColor: colors.superficie,
            }}>
            <Texto variante="enlace">{t`Hoy`}</Texto>
          </Presionable>
        )}
        <Flecha etiqueta={t`Semana anterior`} girada onPress={() => moverSemana(-1)} />
        <Flecha etiqueta={t`Semana siguiente`} onPress={() => moverSemana(1)} />
      </View>

      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 6, paddingHorizontal: spacing.md }}>
        {diasDeLaSemana(lunes).map((d, i) => {
          const elegido = !verVencidas && mismoDia(d, dia);
          const tiene = dias.has(claveDia(d));
          return (
            <Presionable
              key={d.toISOString()}
              accessibilityRole="tab"
              accessibilityState={{ selected: elegido }}
              accessibilityLabel={`${fechaLarga(d)}${tiene ? t`, con actividades` : ''}`}
              onPress={() => {
                setVerVencidas(false);
                setDia(d);
              }}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 4,
                paddingVertical: 10,
                borderRadius: 16,
                backgroundColor: colors.superficie,
              }}>
              {/* Lo elegido es una capa fija: solo cambia su opacidad (sin repintar el día). */}
              <Animated.View
                pointerEvents="none"
                style={[
                  {
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    bottom: 0,
                    left: 0,
                    borderRadius: 16,
                    backgroundColor: colors.inverso,
                    opacity: elegido ? 1 : 0,
                  },
                  !reducido && {
                    transitionProperty: 'opacity',
                    transitionDuration: motion.estado,
                    transitionTimingFunction: 'ease-out',
                  },
                ]}
              />
              <Texto variante="nota" style={{ fontSize: 11, color: elegido ? colors.splash.texto : colors.textoSecundario }}>
                {inicialesSemana()[i]}
              </Texto>
              <Texto
                variante="cuerpo"
                style={{
                  fontFamily: fontFamily.extrabold,
                  color: elegido ? colors.sobreOscuro : mismoDia(d, hoy) ? colors.acento : colors.texto,
                }}>
                {d.getDate()}
              </Texto>
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: tiene ? (elegido ? colors.splash.acento : colors.acento) : 'transparent',
                }}
              />
            </Presionable>
          );
        })}
      </View>

      {atrasadas.length > 0 && !verVencidas && (
        <Presionable
          accessibilityLabel={t`${textoVencidas(atrasadas.length)}. Ver`}
          onPress={() => setVerVencidas(true)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            marginHorizontal: spacing.md,
            marginTop: spacing.sm,
            padding: 12,
            borderRadius: 14,
            backgroundColor: colors.tonos.rosa.fondo,
          }}>
          <Icono nombre="alerta" tamano={16} color={colors.tonos.rosa.color} />
          <Texto variante="nota" style={{ flex: 1, color: colors.tonos.rosa.color, fontFamily: fontFamily.bold }}>
            {textoVencidas(atrasadas.length)}
          </Texto>
          <Texto variante="enlace" style={{ color: colors.tonos.rosa.color }}>
            {t`Ver`}
          </Texto>
        </Presionable>
      )}

      <FlatList
        data={actividades.data ? lista : []}
        keyExtractor={(a) => a.id}
        renderItem={({ item }) => <FilaActividad actividad={item} conFecha={verVencidas ? fechaLarga(item.fecha) : undefined} />}
        contentContainerStyle={{ flexGrow: 1, gap: 10, padding: spacing.md, paddingBottom: 100 }}
        ListHeaderComponent={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Texto variante="seccion" accessibilityRole="header" style={{ flex: 1, textTransform: 'none' }}>
              {titulo}
            </Texto>
            {verVencidas && (
              <Texto variante="enlace" accessibilityRole="button" onPress={() => setVerVencidas(false)}>
                {t`Volver al día`}
              </Texto>
            )}
          </View>
        }
        ListEmptyComponent={
          !actividades.data ? (
            <Texto variante="nota">{t`Cargando…`}</Texto>
          ) : verVencidas ? (
            <EstadoVacio
              tema="agenda"
              anchoIlustracion={190}
              texto={t`Todo`}
              destacado={t`al día`}
              descripcion={t`No quedan plazos ni audiencias vencidos.`}
            />
          ) : (
            <EstadoVacio
              tema="agenda"
              anchoIlustracion={190}
              texto={t`Día`}
              destacado={t`libre`}
              descripcion={(puedeCrear ? t`Nada agendado el ${fechaLarga(dia)}. Toca + para agendar.` : t`Nada agendado el ${fechaLarga(dia)}.`)}
            />
          )
        }
      />

      {puedeCrear && (
        <BotonFlotante
          etiqueta={t`Nueva actividad`}
          onPress={() => router.push({ pathname: '/actividad/nueva', params: { fecha: dia.toISOString() } })}
        />
      )}
    </View>
  );
}

const textoVencidas = (n: number) => (n === 1 ? t`1 plazo vencido sin completar` : t`${n} plazos vencidos sin completar`);

function Flecha({ etiqueta, girada, onPress }: { etiqueta: string; girada?: boolean; onPress: () => void }) {
  return (
    <Presionable
      accessibilityLabel={etiqueta}
      onPress={onPress}
      hitSlop={4}
      style={{
        width: 40,
        height: 40,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.superficie,
      }}>
      <View style={{ transform: [{ rotate: girada ? '180deg' : '0deg' }] }}>
        <Icono nombre="flecha" tamano={16} color={colors.texto} />
      </View>
    </Presionable>
  );
}
