import { t } from '@lingui/core/macro';
import { Image } from 'expo-image';
import { ActivityIndicator, View } from 'react-native';

import { colors, fontFamily, gradients, sizes } from '@/theme';
import { iniciales } from '@/utils/texto';

import { Icono } from './icono';
import { Presionable } from './presionable';
import { Texto } from './texto';

type Props = {
  nombre: string;
  /** URL o archivo de la foto (`fotoDePerfil(usuario.fotoUrl)`); sin foto, las iniciales. */
  foto: string | null;
  tamano: number;
  /** Fondo de las iniciales (por defecto, el degradado morado). */
  fondo?: string;
  /** Mientras se sube o se quita la foto. */
  cargando?: boolean;
  /** Si se pasa, aparece el botón de cámara para cambiar la foto. */
  onCambiar?: () => void;
};

// Avatar de la persona (Más, Inicio y "Editar perfil"): su foto o sus
// iniciales sobre el degradado. Sin animaciones: se ve en pantallas que se
// abren muchas veces y en celulares lentos.
export function AvatarPersona({ nombre, foto, tamano, fondo, cargando = false, onCambiar }: Props) {
  const redondo = { width: tamano, height: tamano, borderRadius: tamano / 2 };
  return (
    <View style={{ width: tamano, height: tamano }}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={foto ? t`Tu foto de perfil` : t`Avatar con las iniciales ${iniciales(nombre).split('').join(' ')}`}
        style={[redondo, { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundImage: fondo ?? gradients.botonMorado }]}>
        {foto ? (
          // Una URL de foto nunca cambia de contenido (la nueva trae otra): se guarda en disco.
          <Image source={{ uri: foto }} contentFit="cover" cachePolicy="disk" transition={150} style={[redondo, { backgroundColor: colors.borde }]} />
        ) : (
          <Texto variante="titulo" style={{ color: colors.sobreOscuro, fontSize: Math.round(tamano / 3), lineHeight: Math.round(tamano / 2.4), fontFamily: fontFamily.extrabold }}>
            {iniciales(nombre)}
          </Texto>
        )}
        {cargando && (
          <View style={[redondo, { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.velo }]}>
            <ActivityIndicator color={colors.sobreOscuro} accessibilityLabel={t`Guardando la foto`} />
          </View>
        )}
      </View>

      {onCambiar && (
        <Presionable
          accessibilityRole="button"
          accessibilityLabel={foto ? t`Cambiar foto` : t`Subir foto`}
          disabled={cargando}
          onPress={onCambiar}
          style={{
            position: 'absolute',
            right: -6,
            bottom: -6,
            width: sizes.tactilMinimo,
            height: sizes.tactilMinimo,
            borderRadius: sizes.tactilMinimo / 2,
            borderWidth: 3,
            borderColor: colors.fondo,
            backgroundColor: colors.inverso,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Icono nombre="camara" tamano={18} color={colors.sobreOscuro} />
        </Presionable>
      )}
    </View>
  );
}
