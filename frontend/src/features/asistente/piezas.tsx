import { View } from 'react-native';

import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { colors, fontFamily, gradients } from '@/theme';

import type { AccionSugerida, Mensaje } from './contrato';

/** Voz (micrófono de Inicio y del chat): llega con su tarea. */
export const AVISO_VOZ = 'Las consultas por voz llegan pronto';

export const AVISO_IA = 'Respuesta de apoyo generada por IA. Requiere revisión del abogado responsable.';

export const TITULOS_ACCION: Record<AccionSugerida, string> = {
  crear_actividad: 'Crear actividad',
  ver_riesgos: 'Ver riesgos',
  redactar_notificacion: 'Redactar notificación',
  comparar: 'Comparar',
};

/** Lo que se le pide a la IA al tocar cada acción (crear actividad abre el formulario). */
export const PREGUNTA_ACCION: Record<Exclude<AccionSugerida, 'crear_actividad'>, string> = {
  ver_riesgos: '¿Qué riesgos ves?',
  redactar_notificacion: 'Redacta una notificación',
  comparar: 'Compáralo con otro documento',
};

/** Una burbuja del chat. Sin animación por mensaje (la lista puede ser larga). */
export function Burbuja({ mensaje, onAccion }: { mensaje: Mensaje; onAccion: (a: AccionSugerida) => void }) {
  if (mensaje.rol === 'persona') {
    return (
      <View
        style={{
          alignSelf: 'flex-end',
          maxWidth: '85%',
          padding: 12,
          borderRadius: 18,
          borderBottomRightRadius: 6,
          backgroundColor: colors.texto,
        }}>
        <Texto variante="cuerpo" selectable style={{ color: colors.sobreOscuro, fontSize: 14 }}>
          {mensaje.texto}
        </Texto>
      </View>
    );
  }
  const r = mensaje.respuesta;
  return (
    <View
      style={{
        alignSelf: 'stretch',
        gap: 10,
        padding: 14,
        borderRadius: 18,
        borderBottomLeftRadius: 6,
        backgroundColor: colors.superficie,
      }}>
      {r?.titulo && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              width: 24,
              height: 24,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundImage: gradients.botonMorado,
            }}>
            <Icono nombre="chispa" tamano={12} color={colors.sobreOscuro} />
          </View>
          <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
            {r.titulo}
          </Texto>
        </View>
      )}
      <Texto variante="cuerpo" selectable style={{ fontSize: 14, lineHeight: 20 }}>
        {mensaje.texto}
      </Texto>
      {!!r?.datos.length && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {r.datos.map((d) => (
            <View
              key={`${d.titulo}-${d.valor}`}
              style={{ flexGrow: 1, flexBasis: '45%', gap: 2, padding: 10, borderRadius: 12, backgroundColor: '#F4F1FA' }}>
              <Texto variante="nota" style={{ fontSize: 11 }}>
                {d.titulo}
              </Texto>
              <Texto variante="cuerpo" selectable style={{ fontFamily: fontFamily.bold, fontSize: 13 }}>
                {d.valor}
              </Texto>
            </View>
          ))}
        </View>
      )}
      {!!r?.citas.length && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {r.citas.map((c) => (
            <Texto
              key={c}
              variante="nota"
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: 999,
                overflow: 'hidden',
                backgroundColor: '#EFEBFF',
                color: '#3B23C4',
                fontFamily: fontFamily.bold,
                fontSize: 11,
              }}>
              {c}
            </Texto>
          ))}
        </View>
      )}
      <Texto variante="nota" style={{ fontSize: 11 }}>
        {AVISO_IA}
      </Texto>
      {!!r?.acciones.length && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {r.acciones.map((a) => (
            <Presionable
              key={a}
              onPress={() => onAccion(a)}
              style={{
                height: 34,
                paddingHorizontal: 12,
                justifyContent: 'center',
                borderRadius: 17,
                borderWidth: 1.5,
                borderColor: colors.borde,
              }}>
              <Texto variante="chip">{TITULOS_ACCION[a]}</Texto>
            </Presionable>
          ))}
        </View>
      )}
    </View>
  );
}
