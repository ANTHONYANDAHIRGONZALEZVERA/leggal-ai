import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import type { EmpresaApi } from '@/services/api/contrato';
import { colors, fontFamily } from '@/theme';

import { descripcionEspacio, inicialesEmpresa } from './espacios';

// Colores del diseño ("Elige tu espacio"): uno por empresa, en orden, y uno
// oscuro para el espacio personal.
const DEGRADADOS = [
  'linear-gradient(140deg, #4B2FE0, #7C5CFF)',
  'linear-gradient(140deg, #0B7A8B, #2BB3C4)',
  'linear-gradient(140deg, #A15C00, #D98A1E)',
  'linear-gradient(140deg, #B0287A, #E0559F)',
];
const DEGRADADO_PERSONAL = 'linear-gradient(140deg, #2A2550, #5E5A78)';

type Props = {
  espacio: EmpresaApi;
  /** Posición entre las empresas: elige el color. */
  indice: number;
  /** Iniciales de la persona, para su espacio personal. */
  inicialesPersona: string;
  /** Con selección (Elige tu espacio): se comporta como opción de radio. */
  seleccionado?: boolean;
  onPress?: () => void;
  /** Lo que va a la derecha (por ejemplo, el estado en Mis empresas). */
  derecha?: ReactNode;
};

/** Un espacio de trabajo: iniciales en color, nombre y rol. */
export function TarjetaEspacio({ espacio, indice, inicialesPersona, seleccionado, onPress, derecha }: Props) {
  const personal = espacio.tipo === 'personal';
  const contenido = (
    <>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 14,
          borderCurve: 'continuous',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundImage: personal ? DEGRADADO_PERSONAL : DEGRADADOS[indice % DEGRADADOS.length],
        }}>
        <Texto variante="cuerpo" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold, fontSize: 15 }}>
          {personal ? inicialesPersona : inicialesEmpresa(espacio.nombre)}
        </Texto>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.extrabold, fontSize: 16 }}>
          {espacio.nombre}
        </Texto>
        <Texto variante="nota" numberOfLines={1}>
          {descripcionEspacio(espacio)}
        </Texto>
      </View>
      {derecha}
      {seleccionado !== undefined && (
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            borderWidth: seleccionado ? 7 : 2,
            borderColor: seleccionado ? colors.acento : colors.bordeFuerte,
            backgroundColor: colors.superficie,
          }}
        />
      )}
    </>
  );
  const estilo = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    padding: 14,
    borderRadius: 20,
    borderCurve: 'continuous' as const,
    backgroundColor: colors.superficie,
    borderWidth: 1.5,
    borderColor: seleccionado ? colors.acento : 'transparent',
    boxShadow: seleccionado ? '0 0 0 4px rgba(91,61,245,0.12)' : '0 10px 26px -20px rgba(60,40,140,0.6)',
  };

  if (!onPress) {
    return <View style={estilo}>{contenido}</View>;
  }
  return (
    <Presionable
      accessibilityRole="radio"
      accessibilityState={{ checked: Boolean(seleccionado) }}
      accessibilityLabel={`${espacio.nombre}, ${descripcionEspacio(espacio)}`}
      onPress={onPress}
      style={estilo}>
      {contenido}
    </Presionable>
  );
}
