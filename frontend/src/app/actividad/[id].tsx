import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Boton } from '@/components/boton';
import { BotonCircular } from '@/components/boton-circular';
import { BotonVolver } from '@/components/boton-volver';
import { Casilla } from '@/components/casilla';
import { Icono } from '@/components/icono';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { usePuedeEditar } from '@/features/administracion/use-puede';
import { CLAVES_AGENDA, consultarActividad } from '@/features/agenda/api';
import type { Actividad } from '@/features/agenda/contrato';
import { fechaLarga, hora, textoRecordatorios } from '@/features/agenda/esquemas';
import { EtiquetaTipo } from '@/features/agenda/piezas';
import { useCambioRapido } from '@/features/agenda/use-agenda';
import { Iniciales } from '@/features/casos/piezas';
import { FilaDocumento } from '@/features/documentos/piezas';
import { colors, fontFamily, gradients, spacing } from '@/theme';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/agenda'));

// "Detalle de actividad" (diseño ActividadDetalle): cuándo, dónde, de qué
// caso, quién la lleva, los pasos de preparación (se marcan al tocarlos),
// documentos y notas. "Marcar como completada" la saca de los vencidos.
export default function DetalleActividad() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const consulta = useQuery({ queryKey: CLAVES_AGENDA.una(id), queryFn: () => consultarActividad(id) });
  const estado = usePantallaDeEstado(consulta, { onVolver: volver });
  if (estado) return estado;
  return consulta.data ? <Contenido actividad={consulta.data} /> : <View style={{ flex: 1, backgroundColor: colors.fondo }} />;
}

function Contenido({ actividad }: { actividad: Actividad }) {
  const { top, bottom } = useSafeAreaInsets();
  const puedeEditar = usePuedeEditar('actividades');
  const cambiar = useCambioRapido(actividad.id);
  const caso = actividad.caso;

  return (
    <View style={{ flex: 1, paddingTop: top + spacing.xs, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
        <BotonVolver respaldo="/agenda" />
        <View style={{ flex: 1 }} />
        {puedeEditar && (
          <BotonCircular
            icono="lapiz"
            accessibilityLabel={t`Editar actividad`}
            onPress={() => router.push({ pathname: '/actividad/editar/[id]', params: { id: actividad.id } })}
          />
        )}
      </View>

      <ScrollView contentContainerStyle={{ gap: 14, paddingHorizontal: spacing.md, paddingBottom: spacing.xl }}>
        <View style={{ gap: 10, padding: 18, borderRadius: 24, borderCurve: 'continuous', backgroundColor: colors.superficie }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <EtiquetaTipo tipo={actividad.tipo} />
            {actividad.completada && (
              <Texto
                variante="nota"
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 999,
                  overflow: 'hidden',
                  fontSize: 11,
                  fontFamily: fontFamily.bold,
                  color: colors.exito,
                  backgroundColor: colors.tonos.turquesa.fondo,
                }}>
                {t`Completada`}
              </Texto>
            )}
          </View>
          <Texto variante="titulo" accessibilityRole="header" style={{ fontSize: 24 }}>
            {actividad.titulo}
          </Texto>
          <Dato icono="calendario" texto={`${fechaLarga(actividad.fecha)} · ${hora(actividad.fecha)}`} />
          {actividad.lugar && <Dato icono="ubicacion" texto={actividad.lugar} />}
          {caso && (
            <Texto
              variante="enlace"
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/caso/[id]', params: { id: caso.id } })}>{t`Caso: Proceso ${caso.numero} · ${caso.titulo}`}</Texto>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Iniciales nombre={actividad.responsable.nombre} />
            <Texto variante="nota">{t`Responsable: ${actividad.responsable.nombre}`}</Texto>
          </View>
        </View>

        {actividad.preparacion.length > 0 && (
          <View style={{ gap: 12, padding: 16, borderRadius: 18, backgroundColor: colors.superficie }}>
            <Texto variante="etiqueta" accessibilityRole="header">
              {t`Preparación`}
            </Texto>
            {actividad.preparacion.map((p) => (
              <Casilla
                key={p.id}
                marcada={p.hecho}
                accessibilityLabel={p.texto}
                onCambiar={(hecho) => (puedeEditar ? cambiar.mutate({ preparacion: [{ ...p, hecho }] }) : undefined)}>
                <Texto
                  variante="cuerpo"
                  style={{
                    fontSize: 14,
                    textDecorationLine: p.hecho ? 'line-through' : 'none',
                    color: p.hecho ? colors.textoSecundario : colors.texto,
                  }}>
                  {p.texto}
                </Texto>
              </Casilla>
            ))}
          </View>
        )}

        {actividad.documentos.length > 0 && (
          <View style={{ gap: 8 }}>
            <Texto variante="etiqueta">{t`Documentos`}</Texto>
            {actividad.documentos.map((d) => (
              <FilaDocumento key={d.id} documento={d} />
            ))}
          </View>
        )}

        {actividad.notas && (
          <View style={{ gap: 6, padding: 16, borderRadius: 18, backgroundColor: colors.superficie }}>
            <Texto variante="etiqueta">{t`Notas`}</Texto>
            <Texto variante="subtitulo" selectable>
              {actividad.notas}
            </Texto>
          </View>
        )}

        <Dato icono="campana" texto={textoRecordatorios(actividad.recordatorios)} />
      </ScrollView>

      {puedeEditar && (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: bottom + spacing.sm }}>
          <Boton
            titulo={actividad.completada ? t`Completada · deshacer` : t`Marcar como completada`}
            variante={actividad.completada ? 'blanco' : 'oscuro'}
            icono="check"
            iconoAlInicio
            onPress={() => cambiar.mutate({ completada: !actividad.completada })}
          />
        </View>
      )}
    </View>
  );
}

function Dato({ icono, texto }: { icono: 'calendario' | 'ubicacion' | 'campana'; texto: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icono nombre={icono} tamano={15} color={colors.textoSecundario} />
      <Texto variante="nota" style={{ flex: 1 }}>
        {texto}
      </Texto>
    </View>
  );
}
