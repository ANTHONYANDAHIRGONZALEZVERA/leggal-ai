import { t } from '@lingui/core/macro';
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { fechaLarga, hora } from '@/features/agenda/esquemas';
import { colors, fontFamily } from '@/theme';

import { Icono } from './icono';
import { Presionable } from './presionable';
import { Texto } from './texto';

type Props = { valor: Date; onCambiar: (fecha: Date) => void; error?: string };

// Fecha y hora con el selector nativo (@expo/ui): en Android abre el diálogo
// de Material 3 al tocar y se cierra solo; en iOS aparece debajo. Cambiar la
// fecha conserva la hora y al revés.
export function SelectorFechaHora({ valor, onCambiar, error }: Props) {
  const [modo, setModo] = useState<'date' | 'time' | null>(null);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Campo titulo={t`Fecha`} valor={fechaLarga(valor)} onPress={() => setModo('date')} error={!!error} />
        <Campo titulo={t`Hora`} valor={hora(valor)} onPress={() => setModo('time')} error={!!error} angosto />
      </View>
      {error && (
        <Texto variante="nota" style={{ color: colors.error }}>
          {error}
        </Texto>
      )}
      {modo && (
        <DateTimePicker
          value={valor}
          mode={modo}
          is24Hour
          display={Platform.OS === 'ios' ? (modo === 'date' ? 'inline' : 'spinner') : 'default'}
          positiveButton={{ label: t`Listo` }}
          negativeButton={{ label: t`Cancelar` }}
          onValueChange={(_e, fecha) => {
            if (Platform.OS !== 'ios') setModo(null);
            onCambiar(fecha);
          }}
          onDismiss={() => setModo(null)}
        />
      )}
      {modo && Platform.OS === 'ios' && (
        <Texto variante="enlace" accessibilityRole="button" onPress={() => setModo(null)} style={{ alignSelf: 'flex-end' }}>
          {t`Listo`}
        </Texto>
      )}
    </View>
  );
}

function Campo({
  titulo,
  valor,
  onPress,
  error,
  angosto,
}: {
  titulo: string;
  valor: string;
  onPress: () => void;
  error: boolean;
  angosto?: boolean;
}) {
  return (
    <Presionable
      accessibilityLabel={t`${titulo}: ${valor}. Cambiar`}
      onPress={onPress}
      style={{
        flex: angosto ? 0.6 : 1,
        gap: 2,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: error ? colors.error : colors.borde,
        backgroundColor: colors.superficie,
      }}>
      <Texto variante="nota" style={{ fontSize: 11 }}>
        {titulo}
      </Texto>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icono nombre={angosto ? 'reloj' : 'calendario'} tamano={14} color={colors.acento} />
        <Texto variante="cuerpo" numberOfLines={1} style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 14 }}>
          {valor}
        </Texto>
      </View>
    </Presionable>
  );
}
