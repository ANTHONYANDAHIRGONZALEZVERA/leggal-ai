import { t } from '@lingui/core/macro';
import { useId, useState, type ReactNode, type Ref } from 'react';
import { TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { colors, fontFamily, radius, shadows, sizes, spacing, vivo } from '@/theme';

import { Icono } from './icono';
import { Presionable } from './presionable';
import { Texto } from './texto';

type Props = Omit<TextInputProps, 'style'> & {
  etiqueta: string;
  error?: string;
  /** Para pasar el foco al siguiente campo con la tecla "siguiente". */
  ref?: Ref<TextInputInstance>;
  /** Texto fijo antes de lo escrito, por ejemplo "@" en el nombre de usuario. */
  prefijo?: string;
  /** Indicador a la derecha dentro del campo (por ejemplo, un check de disponible). */
  derecha?: ReactNode;
};

// Estilo fijo: no cambia con el foco, así Android conserva el relleno.
const estiloEntrada = vivo({
  flex: 1,
  paddingHorizontal: spacing.md,
  fontFamily: fontFamily.medium,
  fontSize: 15,
  get color() { return colors.texto; },
} as const);

// Con varias líneas (notas, instrucciones) el campo crece con el texto: arranca
// con espacio para unas 4 líneas y se detiene en ~9; desde ahí se desplaza
// dentro. El texto empieza arriba, no centrado (en Android lo centra solo).
const ALTO_VARIAS_LINEAS = { minHeight: 120, maxHeight: 240 } as const;
const estiloVariasLineas = [
  estiloEntrada,
  { paddingTop: 14, paddingBottom: 14, textAlignVertical: 'top' },
] as const;

// Campo con etiqueta arriba, como en Login y Registro. Al enfocarlo el borde
// pasa a morado con un halo suave; con error, borde y mensaje en rojo.
export function CampoTexto({ etiqueta, error, onFocus, onBlur, ref, secureTextEntry, prefijo, derecha, multiline, ...props }: Props) {
  const [enfocado, setEnfocado] = useState(false);
  // Los campos de contraseña llevan el "ojito" para mostrar u ocultar lo escrito.
  const [visible, setVisible] = useState(false);
  const id = useId();

  const colorBorde = error ? colors.error : enfocado ? colors.acentoClaro : colors.borde;

  return (
    <View style={{ gap: 6 }}>
      <Texto variante="etiqueta" nativeID={id}>
        {etiqueta}
      </Texto>
      {/* El borde y el halo van en este contenedor y no en el TextInput: en
          Android, cambiar el fondo o el borde del TextInput al enfocarlo le
          borra el relleno interno y el texto salta a la izquierda. */}
      <View
        style={{
          ...(multiline ? ALTO_VARIAS_LINEAS : { height: sizes.campo }),
          borderRadius: radius.campo,
          borderCurve: 'continuous',
          borderWidth: 1.5,
          borderColor: colorBorde,
          backgroundColor: colors.superficie,
          boxShadow: enfocado && !error ? shadows.foco : undefined,
          flexDirection: 'row',
          alignItems: multiline ? 'stretch' : 'center',
        }}>
        {prefijo && (
          <Texto variante="cuerpo" style={{ marginLeft: spacing.md, fontFamily: fontFamily.bold, color: colors.textoSecundario }}>
            {prefijo}
          </Texto>
        )}
        <TextInput
          ref={ref}
          accessibilityLabelledBy={id}
          accessibilityLabel={etiqueta}
          placeholderTextColor={colors.textoSecundario}
          cursorColor={colors.acento}
          selectionColor={colors.acentoClaro}
          onFocus={(e) => {
            setEnfocado(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setEnfocado(false);
            onBlur?.(e);
          }}
          multiline={multiline}
          style={multiline ? estiloVariasLineas : prefijo ? [estiloEntrada, { paddingLeft: spacing.xs }] : estiloEntrada}
          secureTextEntry={secureTextEntry && !visible}
          {...props}
        />
        {secureTextEntry && (
          <Presionable
            accessibilityLabel={visible ? t`Ocultar contraseña` : t`Mostrar contraseña`}
            onPress={() => setVisible((v) => !v)}
            style={{ width: sizes.tactilMinimo, height: sizes.tactilMinimo, alignItems: 'center', justifyContent: 'center', marginRight: spacing.xxs }}>
            <Icono nombre={visible ? 'ojo' : 'ojoCerrado'} color={colors.textoSecundario} />
          </Presionable>
        )}
        {derecha && <View style={{ marginRight: spacing.sm }}>{derecha}</View>}
      </View>
      {error && (
        <Texto variante="nota" style={{ color: colors.error }} accessibilityLiveRegion="polite">
          {error}
        </Texto>
      )}
    </View>
  );
}
