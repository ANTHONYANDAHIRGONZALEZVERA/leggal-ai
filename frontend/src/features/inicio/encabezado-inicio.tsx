import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';

import { AvatarPersona } from '@/components/avatar-persona';
import { BotonCircular } from '@/components/boton-circular';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { useNoLeidas } from '@/features/notificaciones/use-avisos';
import type { EmpresaApi } from '@/services/api/contrato';
import { colors, fontFamily, gradients, sizes, vivo } from '@/theme';
import { conPunto } from '@/utils/texto';

type Props = {
  espacio: EmpresaApi | null;
  cargando: boolean;
  /** Iniciales del avatar ("AR"). */
  /** Nombre de la persona (sus iniciales, si no tiene foto). */
  nombre: string;
  /** Foto de perfil, o null para las iniciales. */
  foto: string | null;
  /** Para lo que aún no existe: muestra "Próximamente". */
};

const vidrio = vivo({
  get backgroundColor() { return colors.superficieVidrio; },
  borderWidth: 1,
  get borderColor() { return colors.superficie; },
  boxShadow: '0 6px 18px -10px rgba(60,40,140,0.35)',
} as const);

/**
 * Por debajo de este ancho (un celular de 320) el chip del espacio no cabe con
 * dos líneas: "Leggal AI" se partía en "Leg / gal / AI". Ahí queda el logo y
 * solo el nombre del espacio, en una línea.
 */
export const ANCHO_ANGOSTO = 360;

// Encabezado del Inicio (F12): a la izquierda el espacio activo, que abre
// "Elige tu espacio" (F38); a la derecha buscar, notificaciones y el avatar,
// que lleva a "Más" (perfil y cuenta).
export function EncabezadoInicio({ espacio, cargando, nombre, foto }: Props) {
  // Sin espacio elegido el servidor no sabe de qué empresa contar.
  const { data: noLeidas = 0 } = useNoLeidas(!!espacio);
  const nombreEspacio = espacio?.nombre ?? t`Sin espacio`;
  const angosto = useWindowDimensions().width < ANCHO_ANGOSTO;
  const separacion = angosto ? 6 : 8;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: separacion, paddingHorizontal: angosto ? 16 : 20 }}>
      <Presionable
        accessibilityLabel={
          cargando ? t`Leggal AI, cargando tu espacio` : t`Leggal AI, espacio ${conPunto(nombreEspacio)} Cambiar de espacio`
        }
        onPress={() => router.push('/espacios')}
        style={{
          ...vidrio,
          flexShrink: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: separacion,
          height: sizes.tactilMinimo,
          paddingLeft: 6,
          paddingRight: angosto ? 10 : 14,
          borderRadius: 999,
        }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 16,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundImage: gradients.logo,
          }}>
          <Icono nombre="balanza" tamano={18} color={colors.superficie} />
        </View>
        <View style={{ flexShrink: 1 }}>
          {!angosto && (
            <Texto variante="cuerpo" numberOfLines={1} style={{ fontSize: 14, fontFamily: fontFamily.extrabold, lineHeight: 16 }}>
              {t`Leggal AI`}
            </Texto>
          )}
          {cargando ? (
            <View
              accessibilityElementsHidden
              style={{ width: 86, height: 10, marginTop: 3, borderRadius: 5, backgroundColor: colors.borde }}
            />
          ) : (
            <Texto
              variante={angosto ? 'cuerpo' : 'nota'}
              numberOfLines={1}
              style={angosto ? { fontSize: 13, fontFamily: fontFamily.bold, lineHeight: 16 } : { fontSize: 11, lineHeight: 14 }}>
              {nombreEspacio}
            </Texto>
          )}
        </View>
        <Icono nombre="abajo" tamano={14} color={colors.textoSecundario} />
      </Presionable>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: separacion }}>
        <BotonCircular icono="lupa" accessibilityLabel={t`Buscar`} onPress={() => router.push('/busqueda')} />
        <BotonCircular
          icono="campana"
          accessibilityLabel={noLeidas ? (noLeidas === 1 ? t`Notificaciones, 1 sin leer` : t`Notificaciones, ${noLeidas} sin leer`) : t`Notificaciones`}
          cantidad={noLeidas}
          onPress={() => router.push('/notificaciones')}
        />
        <Presionable
          accessibilityLabel={t`Mi perfil y cuenta`}
          onPress={() => router.navigate('/mas')}
          style={{
            width: sizes.tactilMinimo,
            height: sizes.tactilMinimo,
            borderRadius: sizes.tactilMinimo / 2,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            borderColor: colors.superficie,
            backgroundImage: 'linear-gradient(140deg, #2A2550, #4B2FE0)',
            boxShadow: '0 6px 18px -8px rgba(60,40,140,0.6)',
          }}>
          {/* El botón ya dice "Mi perfil y cuenta": el avatar no se lee aparte. */}
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <AvatarPersona nombre={nombre} foto={foto} tamano={sizes.tactilMinimo - 4} fondo="linear-gradient(140deg, #2A2550, #4B2FE0)" />
          </View>
        </Presionable>
      </View>
    </View>
  );
}
