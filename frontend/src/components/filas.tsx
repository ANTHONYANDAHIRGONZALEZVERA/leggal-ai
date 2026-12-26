import { t } from '@lingui/core/macro';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { SEPARADOR_FILA } from '@/features/administracion/piezas';
import { avisar } from '@/services/avisos';
import { colors, fontFamily } from '@/theme';

import { Icono, type NombreIcono } from './icono';
import { Interruptor } from './interruptor';
import { Presionable } from './presionable';
import { Texto } from './texto';

// Filas de las tarjetas blancas de Ajustes, Privacidad y Seguridad (van dentro
// de GrupoFilas). `separada` dibuja la línea de arriba, como en el diseño.

const FILA = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 12,
  minHeight: 60,
  paddingHorizontal: 14,
  paddingVertical: 10,
} as const;

function Textos({ titulo, detalle }: { titulo: string; detalle?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
        {titulo}
      </Texto>
      {detalle && <Texto variante="nota">{detalle}</Texto>}
    </View>
  );
}

/** Título, detalle y un interruptor. El interruptor se nombra con el título. */
export function FilaInterruptor({
  titulo,
  detalle,
  activo,
  onCambiar,
  separada,
  deshabilitado,
}: {
  titulo: string;
  detalle?: string;
  activo: boolean;
  onCambiar: (activo: boolean) => void;
  separada?: boolean;
  deshabilitado?: boolean;
}) {
  return (
    <View style={[FILA, separada && SEPARADOR_FILA]}>
      <Textos titulo={titulo} detalle={detalle} />
      <Interruptor activo={activo} onCambiar={onCambiar} accessibilityLabel={titulo} deshabilitado={deshabilitado} />
    </View>
  );
}

/** Fila con un valor a la derecha (o lo que se le pase) que se puede tocar. */
export function FilaValor({
  titulo,
  detalle,
  valor,
  onPress,
  separada,
  derecha,
  accessibilityLabel,
}: {
  titulo: string;
  detalle?: string;
  valor?: string;
  onPress: () => void;
  separada?: boolean;
  derecha?: ReactNode;
  accessibilityLabel?: string;
}) {
  return (
    <Presionable
      accessibilityLabel={accessibilityLabel ?? (valor ? `${titulo}: ${valor}` : titulo)}
      onPress={onPress}
      style={[FILA, separada && SEPARADOR_FILA]}>
      <Textos titulo={titulo} detalle={detalle} />
      {derecha ??
        (valor && (
          <Texto variante="nota" style={{ fontFamily: fontFamily.bold, color: colors.acento }}>
            {valor}
          </Texto>
        ))}
    </Presionable>
  );
}

/** Opción que aún no existe: se ve, pero avisa que llega pronto. */
export function FilaPronto({
  icono,
  titulo,
  detalle,
  separada,
}: {
  icono: NombreIcono;
  titulo: string;
  detalle?: string;
  separada?: boolean;
}) {
  return (
    <Presionable
      accessibilityLabel={t`${titulo}, llega pronto`}
      onPress={() => avisar(t`${titulo}: llega pronto`)}
      style={[FILA, separada && SEPARADOR_FILA]}>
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
      <Textos titulo={titulo} detalle={detalle} />
      <EtiquetaPronto />
    </Presionable>
  );
}

export function EtiquetaPronto() {
  return (
    <Texto
      variante="nota"
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        overflow: 'hidden',
        backgroundColor: colors.superficieSuave,
        fontFamily: fontFamily.bold,
      }}>
      {t`Pronto`}
    </Texto>
  );
}
