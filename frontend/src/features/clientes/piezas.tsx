import { View } from 'react-native';

import { Texto } from '@/components/texto';
import { colors, fontFamily } from '@/theme';
import { iniciales } from '@/utils/texto';

/** Cuadro con iniciales en degradado (44, esquinas de 14), como en el diseño. */
export function CuadroIniciales({ nombre, tamano = 44 }: { nombre: string; tamano?: number }) {
  return (
    <View
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano * 0.32,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: 'linear-gradient(140deg, #5B3DF5, #0E8FA3)',
      }}>
      <Texto variante="cuerpo" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold, fontSize: tamano * 0.36 }}>
        {iniciales(nombre)}
      </Texto>
    </View>
  );
}
