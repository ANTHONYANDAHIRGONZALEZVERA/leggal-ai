import { TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, spacing, type } from '@/theme';

import { Icono } from './icono';

type Props = {
  valor: string;
  onCambiar: (texto: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
};

/** Buscador de las listas (Miembros, Casos, Clientes, Ayuda): lupa y texto, sin animaciones. */
export function CampoBusqueda({ valor, onCambiar, placeholder, accessibilityLabel, style }: Props) {
  return (
    <View
      style={[
        {
          marginHorizontal: spacing.md,
          height: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 14,
          borderRadius: 16,
          borderCurve: 'continuous',
          borderWidth: 1.5,
          borderColor: colors.borde,
          backgroundColor: colors.superficie,
        },
        style,
      ]}>
      <Icono nombre="lupa" tamano={18} color={colors.textoSecundario} />
      <TextInput
        accessibilityLabel={accessibilityLabel}
        placeholder={placeholder}
        placeholderTextColor={colors.textoSecundario}
        value={valor}
        onChangeText={onCambiar}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={[type.cuerpo, { flex: 1, height: '100%', padding: 0 }]}
      />
    </View>
  );
}
