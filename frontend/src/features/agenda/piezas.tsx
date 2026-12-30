import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { colors, fontFamily } from '@/theme';
import { iniciales } from '@/utils/texto';

import type { ActividadResumen, TipoActividad } from './contrato';
import { hora, TONOS_ACTIVIDAD, tituloTipo } from './esquemas';

export function EtiquetaTipo({ tipo }: { tipo: TipoActividad }) {
  const t = TONOS_ACTIVIDAD[tipo];
  return (
    <Texto
      variante="nota"
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
        overflow: 'hidden',
        fontSize: 11,
        fontFamily: fontFamily.bold,
        color: t.color,
        backgroundColor: t.fondo,
      }}>
      {tituloTipo(tipo)}
    </Texto>
  );
}

/** Fila de la agenda: hora a la izquierda y la tarjeta con el color de su tipo. Sin animaciones por fila. */
export function FilaActividad({ actividad, conFecha }: { actividad: ActividadResumen; conFecha?: string }) {
  const tono = TONOS_ACTIVIDAD[actividad.tipo];
  const detalle = [actividad.caso && t`Proceso ${actividad.caso.numero}`, actividad.lugar, iniciales(actividad.responsable.nombre)]
    .filter(Boolean)
    .join(' · ');
  return (
    <Presionable
      accessibilityLabel={[
        tituloTipo(actividad.tipo),
        actividad.titulo,
        conFecha,
        hora(actividad.fecha),
        detalle,
        actividad.completada && 'completada',
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push({ pathname: '/actividad/[id]', params: { id: actividad.id } })}
      style={{ flexDirection: 'row', gap: 12 }}>
      <Texto variante="nota" style={{ width: 44, paddingTop: 14, fontFamily: fontFamily.bold, color: colors.etiqueta }}>
        {hora(actividad.fecha)}
      </Texto>
      <View
        style={{
          flex: 1,
          gap: 4,
          padding: 12,
          borderRadius: 16,
          borderCurve: 'continuous',
          borderLeftWidth: 4,
          borderLeftColor: tono.color,
          backgroundColor: colors.superficie,
          opacity: actividad.completada ? 0.6 : 1,
        }}>
        <EtiquetaTipo tipo={actividad.tipo} />
        <Texto
          variante="cuerpo"
          numberOfLines={2}
          style={{
            fontFamily: fontFamily.bold,
            fontSize: 14,
            textDecorationLine: actividad.completada ? 'line-through' : 'none',
          }}>
          {actividad.titulo}
        </Texto>
        {!!detalle && (
          <Texto variante="nota" numberOfLines={1}>
            {conFecha ? `${conFecha} · ${detalle}` : detalle}
          </Texto>
        )}
      </View>
    </Presionable>
  );
}
