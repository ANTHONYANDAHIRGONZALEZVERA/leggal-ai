import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { colors, fontFamily } from '@/theme';

import type { DocumentoResumen, EstadoDocumento, TipoArchivo } from './contrato';
import { ESTADOS_DOCUMENTO, TONOS_ARCHIVO } from './esquemas';

/** Cuadro con "PDF", "DOCX" o "IMG" en su color (texto, sin Skia: va en listas). */
export function InsigniaArchivo({ tipo, tamano = 44 }: { tipo: TipoArchivo; tamano?: number }) {
  const t = TONOS_ARCHIVO[tipo];
  return (
    <View
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano * 0.3,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: t.fondo,
      }}>
      <Texto variante="nota" style={{ color: t.color, fontFamily: fontFamily.extrabold, fontSize: tamano * 0.24 }}>
        {t.etiqueta}
      </Texto>
    </View>
  );
}

export function EtiquetaEstadoDocumento({ estado }: { estado: EstadoDocumento }) {
  const e = ESTADOS_DOCUMENTO[estado];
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
        color: e.color,
        backgroundColor: e.fondo,
      }}>
      {e.titulo}
    </Texto>
  );
}

const etiqueta = (d: DocumentoResumen) =>
  [d.nombre, d.caso && t`Caso ${d.caso.numero}`, ESTADOS_DOCUMENTO[d.estado].titulo].filter(Boolean).join(', ');
const abrir = (d: DocumentoResumen) => router.push({ pathname: '/documento/[id]', params: { id: d.id } });

/** Fila de la lista de documentos (Docs, caso, actividad). */
export function FilaDocumento({ documento }: { documento: DocumentoResumen }) {
  return (
    <Presionable
      accessibilityLabel={etiqueta(documento)}
      onPress={() => abrir(documento)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 18,
        borderCurve: 'continuous',
        backgroundColor: colors.superficie,
      }}>
      <InsigniaArchivo tipo={documento.tipo} />
      <View style={{ flex: 1, gap: 3 }}>
        <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
          {documento.nombre}
        </Texto>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {documento.caso && (
            <Texto variante="nota" numberOfLines={1} style={{ flexShrink: 1 }}>{t`Proceso ${documento.caso.numero}`}</Texto>
          )}
          <EtiquetaEstadoDocumento estado={documento.estado} />
        </View>
      </View>
    </Presionable>
  );
}

/** Tarjeta de la vista en cuadrícula. */
export function TarjetaDocumento({ documento }: { documento: DocumentoResumen }) {
  return (
    <Presionable
      accessibilityLabel={etiqueta(documento)}
      onPress={() => abrir(documento)}
      style={{ flex: 1, gap: 10, padding: 14, borderRadius: 18, borderCurve: 'continuous', backgroundColor: colors.superficie }}>
      <InsigniaArchivo tipo={documento.tipo} tamano={40} />
      <Texto variante="cuerpo" numberOfLines={2} style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
        {documento.nombre}
      </Texto>
      {documento.caso && <Texto variante="nota">{t`Proceso ${documento.caso.numero}`}</Texto>}
      <EtiquetaEstadoDocumento estado={documento.estado} />
    </Presionable>
  );
}
