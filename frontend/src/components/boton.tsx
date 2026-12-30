import { ActivityIndicator, type StyleProp, type ViewStyle } from 'react-native';

import { colors, gradients, radius, shadows, sizes, spacing, type, vivo } from '@/theme';

import { Icono, type NombreIcono } from './icono';
import { Presionable } from './presionable';
import { Texto } from './texto';

// Cada variante es un botón concreto del diseño. Si una pantalla necesita
// cambiar colores, falta una variante aquí; no se sobreescribe desde fuera.
const variantes = vivo({
  // "Iniciar sesión", "Crear cuenta": botón principal azul marino.
  oscuro: {
    contenedor: { height: sizes.boton, borderRadius: radius.boton, get backgroundColor() { return colors.inverso; } },
    get texto() { return colors.sobreOscuro; },
    tipo: 'boton',
  },
  // "Continuar" del onboarding y acciones de IA: degradado morado.
  morado: {
    contenedor: { height: sizes.boton, borderRadius: radius.boton, get backgroundImage() { return gradients.botonMorado; } },
    get texto() { return colors.sobreOscuro; },
    tipo: 'boton',
  },
  // Acceso con Google: blanco con borde lavanda y el logo a color.
  google: {
    contenedor: {
      height: sizes.campo,
      borderRadius: radius.campo,
      get backgroundColor() { return colors.superficie; },
      borderWidth: 1.5,
      get borderColor() { return colors.borde; },
    },
    get texto() { return colors.texto; },
    tipo: 'botonPequeno',
  },
  // "Comenzar" del Splash: cápsula translúcida sobre fondo oscuro.
  vidrio: {
    contenedor: {
      height: sizes.botonPequeno,
      paddingHorizontal: spacing.lg,
      borderRadius: radius.completo,
      get backgroundColor() { return colors.splash.vidrio; },
      borderWidth: 1,
      get borderColor() { return colors.splash.bordeVidrio; },
      boxShadow: shadows.flotante,
    },
    get texto() { return colors.sobreOscuro; },
    tipo: 'botonPequeno',
  },
  // "Ahora no" de la pantalla de permiso: solo texto, sin fondo.
  texto: {
    contenedor: { height: sizes.botonPequeno, borderRadius: radius.boton },
    get texto() { return colors.texto; },
    tipo: 'botonPequeno',
  },
  // "Reportar problema" e "Ir al inicio" de los estados: blanco, secundario.
  blanco: {
    contenedor: { height: 50, borderRadius: 16, get backgroundColor() { return colors.superficie; } },
    get texto() { return colors.texto; },
    tipo: 'botonPequeno',
  },
  // Secundario sobre una tarjeta blanca ("Centrar aquí" del mapa): la variante
  // blanco ahí no se distinguía del fondo. Mismo alto que oscuro y morado.
  borde: {
    contenedor: {
      height: sizes.boton,
      borderRadius: radius.boton,
      get backgroundColor() { return colors.superficie; },
      borderWidth: 1.5,
      get borderColor() { return colors.borde; },
    },
    get texto() { return colors.texto; },
    tipo: 'boton',
  },
  // "Cancelar solicitud": solo texto, en rojo (acción que deshace algo).
  textoPeligro: {
    contenedor: { height: sizes.botonPequeno, borderRadius: radius.boton },
    get texto() { return colors.error; },
    tipo: 'botonPequeno',
  },
  // "Eliminar mi cuenta" (Privacidad, zona de riesgo): blanco con borde rosa.
  bordePeligro: {
    contenedor: { height: 50, borderRadius: 16, get backgroundColor() { return colors.superficie; }, borderWidth: 1.5, get borderColor() { return colors.tonos.rosa.borde; } },
    get texto() { return colors.tonos.rosa.fuerte; },
    tipo: 'botonPequeno',
  },
  // "Eliminar definitivamente": rosa oscuro, la acción que no se puede deshacer.
  peligro: {
    contenedor: { height: sizes.boton, borderRadius: radius.boton, get backgroundColor() { return colors.tonos.rosa.fuerte; } },
    get texto() { return colors.sobreOscuro; },
    tipo: 'boton',
  },
} as const satisfies Record<string, { contenedor: ViewStyle; texto: string; tipo: keyof typeof type }>);

type Props = {
  titulo: string;
  variante?: keyof typeof variantes;
  icono?: NombreIcono;
  /** El ícono va antes del texto ("Reintentar"); por defecto, después. */
  iconoAlInicio?: boolean;
  cargando?: boolean;
  deshabilitado?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function Boton({ titulo, variante = 'oscuro', icono, iconoAlInicio, cargando, deshabilitado, onPress, style }: Props) {
  const v = variantes[variante];
  // El de Google siempre lleva su logo a la izquierda; el resto, ícono opcional a la derecha.
  const iconoIzquierda = variante === 'google' ? 'google' : undefined;

  return (
    <Presionable
      onPress={onPress}
      disabled={deshabilitado || cargando}
      accessibilityLabel={titulo}
      accessibilityState={{ disabled: deshabilitado, busy: cargando }}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.xs,
          borderCurve: 'continuous',
        },
        v.contenedor,
        style,
      ]}>
      {cargando ? (
        <ActivityIndicator color={v.texto} />
      ) : (
        <>
          {iconoIzquierda && <Icono nombre={iconoIzquierda} />}
          {icono && iconoAlInicio && <Icono nombre={icono} tamano={18} color={v.texto} />}
          <Texto variante={v.tipo} style={{ color: v.texto }}>
            {titulo}
          </Texto>
          {icono && !iconoAlInicio && <Icono nombre={icono} tamano={18} color={v.texto} />}
        </>
      )}
    </Presionable>
  );
}
