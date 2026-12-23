import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icono } from '@/components/icono';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { EncabezadoAdmin, Seccion } from '@/features/administracion/piezas';
import { CLAVE_CONSUMO, consultarConsumo } from '@/features/asistente/api';
import { conMiles, nombrePeriodo, repartoPorOperacion, textoPeticiones } from '@/features/asistente/consumo';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/administrar-empresa'));

/** Un color por operación, en el orden del contrato (consultar, analizar, redactar). */
const TONOS = [colors.tonos.violeta, colors.tonos.turquesa, colors.tonos.ambar];

// "Consumo de IA" (GET /ia/consumo, docs/api/ia.md): cuánto usó la empresa
// la IA en el mes en curso. Solo para quien tiene Administración (si no,
// el servidor responde SIN_PERMISO y se ve "No tienes permiso"). Solo
// números: el servidor nunca guarda el texto de las consultas.
export default function ConsumoIa() {
  const { top, bottom } = useSafeAreaInsets();
  // Cambia con cada uso de la IA; un minuto de caché evita pedirlo en cada visita.
  const consumo = useQuery({ queryKey: CLAVE_CONSUMO, queryFn: consultarConsumo, staleTime: 60_000 });
  const estado = usePantallaDeEstado(consumo, { onVolver: volver });
  if (estado) return estado;
  const datos = consumo.data;

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={{ paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin
          texto={t`Consumo`}
          destacado={t`de IA`}
          subtitulo={datos ? nombrePeriodo(datos.periodo.desde) : t`Cargando…`}
          respaldo="/administrar-empresa"
        />
        {datos && (
          <>
            <View
              accessible
              accessibilityLabel={t`${conMiles(datos.tokensTotales)} tokens en ${textoPeticiones(datos.peticiones)}`}
              style={{
                marginHorizontal: spacing.md,
                padding: spacing.md,
                gap: 4,
                borderRadius: 26,
                borderCurve: 'continuous',
                backgroundColor: colors.inverso,
              }}>
              <Texto variante="nota" style={{ color: colors.apagado }}>
                {t`Tokens usados este mes`}
              </Texto>
              <Texto
                variante="titulo"
                style={{ color: colors.sobreOscuro, fontSize: 34, lineHeight: 40, fontVariant: ['tabular-nums'] }}>
                {conMiles(datos.tokensTotales)}
              </Texto>
              <Texto variante="nota" style={{ color: colors.apagado }}>
                {datos.peticiones} {datos.peticiones === 1 ? t`petición` : 'peticiones'}{' '}{t`· entrada`}{' '}{conMiles(datos.tokensEntrada)}{' '}{t`· salida`}{' '}{conMiles(datos.tokensSalida)}
              </Texto>
            </View>

            <Seccion>{t`Por operación`}</Seccion>
            {datos.peticiones === 0 ? (
              <Texto variante="subtitulo" style={{ paddingHorizontal: spacing.lg }}>
                {t`Todavía no se usó la IA este mes.`}
              </Texto>
            ) : (
              <View
                style={{
                  marginHorizontal: spacing.md,
                  padding: 14,
                  gap: 16,
                  borderRadius: 20,
                  borderCurve: 'continuous',
                  backgroundColor: colors.superficie,
                }}>
                {repartoPorOperacion(datos).map((o, i) => (
                  <View
                    key={o.operacion}
                    accessible
                    accessibilityLabel={t`${o.nombre}: ${textoPeticiones(o.peticiones)}, ${conMiles(o.tokensTotales)} tokens, ${o.porcentaje} por ciento`}
                    style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                      <Texto variante="cuerpo" style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 14 }}>
                        {o.nombre}
                      </Texto>
                      <Texto variante="nota" style={{ fontVariant: ['tabular-nums'] }}>
                        {conMiles(o.tokensTotales)} · {o.porcentaje}%
                      </Texto>
                    </View>
                    {/* Barra quieta: el relleno es absoluto y sin hijos, así el ancho no mueve nada más. */}
                    <View style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.superficieSuave }}>
                      <View
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: `${o.porcentaje}%`,
                          borderRadius: 4,
                          backgroundColor: TONOS[i % TONOS.length].color,
                        }}
                      />
                    </View>
                    <Texto variante="nota">
                      {o.peticiones} {o.peticiones === 1 ? t`petición` : 'peticiones'}
                    </Texto>
                  </View>
                ))}
              </View>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginHorizontal: spacing.md, marginTop: spacing.md }}>
              <Icono nombre="candado" tamano={14} color={colors.etiqueta} />
              <Texto variante="nota" style={{ flex: 1 }}>
                {t`Cuenta desde el día 1 del mes, en hora de Ecuador. Solo se guardan números (tokens y tiempo), nunca el texto de las consultas ni de los documentos.`}
              </Texto>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
