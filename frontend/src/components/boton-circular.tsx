import { View } from 'react-native';

import { colors, fontFamily, sizes } from '@/theme';

import { Icono, type NombreIcono } from './icono';
import { Presionable } from './presionable';
import { Texto } from './texto';

type Props = {
  icono: NombreIcono;
  accessibilityLabel: string;
  onPress: () => void;
  /** Globito con un número arriba a la derecha (avisos sin leer). 0 o nada: no se ve. */
  cantidad?: number;
};

// Círculo blanco translúcido de 44 con un ícono (lupa y campana del Inicio).
export function BotonCircular({ icono, accessibilityLabel, onPress, cantidad = 0 }: Props) {
  return (
    <Presionable
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{
        width: sizes.tactilMinimo,
        height: sizes.tactilMinimo,
        borderRadius: sizes.tactilMinimo / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.superficieVidrio,
        borderWidth: 1,
        borderColor: colors.superficie,
      }}>
      <Icono nombre={icono} tamano={20} />
      {cantidad > 0 && (
        <View
          testID="cantidad"
          style={{
            position: 'absolute',
            top: -2,
            right: -4,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 5,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.acentoFondo,
            borderWidth: 2,
            borderColor: colors.fondo,
          }}>
          <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold, fontSize: 11, lineHeight: 13 }}>
            {cantidad > 99 ? '99+' : cantidad}
          </Texto>
        </View>
      )}
    </Presionable>
  );
}
