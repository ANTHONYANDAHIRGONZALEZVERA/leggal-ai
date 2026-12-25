import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';

import { BotonVolver } from '@/components/boton-volver';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { TituloDestacado } from '@/components/titulo-destacado';
import { colors, fontFamily, sizes, spacing, vivo } from '@/theme';
import { iniciales } from '@/utils/texto';

// Piezas que comparten las pantallas de administración (diseño EmpresaDatos,
// Miembros, MiembroDetalle, Solicitudes y Permisos).

/** Colores de cada rol, como en el diseño de Miembros. */
export const TONOS_ROL: Record<string, { fondo: string; texto: string; degradado: string }> = vivo({
  administrador: { get fondo() { return colors.tonos.violeta.fondo; }, get texto() { return colors.tonos.violeta.fuerte; }, degradado: 'linear-gradient(140deg, #4B2FE0, #7C5CFF)' },
  abogado: { get fondo() { return colors.tonos.turquesa.fondo; }, get texto() { return colors.exito; }, degradado: 'linear-gradient(140deg, #0B7A8B, #2BB3C4)' },
  asistente_legal: { get fondo() { return colors.tonos.ambar.fondo; }, get texto() { return colors.tonos.ambar.texto; }, degradado: 'linear-gradient(140deg, #A15C00, #D98A1E)' },
  contador: { get fondo() { return colors.tonos.rosa.fondo; }, get texto() { return colors.tonos.rosa.fuerte; }, degradado: 'linear-gradient(140deg, #B0287A, #D9579E)' },
  solo_lectura: { get fondo() { return colors.superficieSuave; }, get texto() { return colors.etiqueta; }, degradado: 'linear-gradient(140deg, #5E5A78, #8F8AAD)' },
});
export const tonoRol = (clave: string) => TONOS_ROL[clave] ?? TONOS_ROL.solo_lectura;

/** Volver + título ("Miembros y roles"), con una línea debajo si hace falta. */
export function EncabezadoAdmin({ texto, destacado, subtitulo, respaldo }: { texto: string; destacado: string; subtitulo?: string; respaldo: Href }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
      <BotonVolver respaldo={respaldo} />
      <View style={{ flex: 1 }}>
        <TituloDestacado variante="tituloBarra" texto={texto} destacado={destacado} />
        {subtitulo !== undefined && (
          <Texto variante="nota" accessibilityLiveRegion="polite">
            {subtitulo}
          </Texto>
        )}
      </View>
    </View>
  );
}

/** Píldora del rol ("Abogado/a") con su color. */
export function EtiquetaRol({ clave, nombre }: { clave: string; nombre: string }) {
  const tono = tonoRol(clave);
  return (
    <View style={{ paddingHorizontal: 10, height: 26, borderRadius: 13, justifyContent: 'center', backgroundColor: tono.fondo }}>
      <Texto variante="nota" numberOfLines={1} style={{ color: tono.texto, fontFamily: fontFamily.bold }}>
        {nombre}
      </Texto>
    </View>
  );
}

/** Círculo con las iniciales en el degradado del rol; el punto dice si está activo. */
export function AvatarMiembro({ nombre, clave, activo, tamano = 44 }: { nombre: string; clave: string; activo?: boolean; tamano?: number }) {
  return (
    <View
      style={{
        width: tamano,
        height: tamano,
        borderRadius: tamano / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundImage: tonoRol(clave).degradado,
      }}>
      <Texto variante="cuerpo" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold, fontSize: tamano * 0.32 }}>
        {iniciales(nombre)}
      </Texto>
      {activo !== undefined && (
        <View
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: 12,
            height: 12,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: colors.superficie,
            backgroundColor: activo ? colors.verdeAzulado : colors.tonos.rosa.color,
          }}
        />
      )}
    </View>
  );
}

/** Filtro de una sola opción: blanco con borde y, elegido, oscuro. */
export function ChipFiltro({ texto, elegido, onPress }: { texto: string; elegido: boolean; onPress: () => void }) {
  return (
    <Presionable
      accessibilityRole="button"
      accessibilityState={{ selected: elegido }}
      onPress={onPress}
      hitSlop={(sizes.tactilMinimo - 36) / 2}
      style={{
        height: 36,
        paddingHorizontal: 14,
        justifyContent: 'center',
        borderRadius: 18,
        borderWidth: 1.5,
        borderColor: elegido ? colors.inverso : colors.borde,
        backgroundColor: elegido ? colors.inverso : colors.superficie,
      }}>
      <Texto variante="chip" style={{ color: elegido ? colors.sobreOscuro : colors.etiqueta }}>
        {texto}
      </Texto>
    </Presionable>
  );
}

/**
 * Fila de filtros (ChipFiltro) que se desliza de lado. Una lista horizontal
 * en React Native viene con `flexShrink: 1`: si la lista de abajo ocupa todo
 * el alto, Android la encogía y los filtros salían cortados por abajo.
 */
export function FilaFiltros({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <ScrollView
      testID="fila-filtros"
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={[{ gap: 6, paddingHorizontal: spacing.md }, style]}>
      {children}
    </ScrollView>
  );
}

/** Título de sección en mayúsculas ("ADMINISTRACIÓN"). */
export function Seccion({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingHorizontal: spacing.lg, paddingTop: 18, paddingBottom: spacing.xs }, style]}>
      <Texto variante="seccion" accessibilityRole="header">
        {children}
      </Texto>
    </View>
  );
}

/** Tarjeta blanca con filas separadas por una línea, como en el diseño. */
export function GrupoFilas({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        marginHorizontal: spacing.md,
        borderRadius: 18,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundColor: colors.superficie,
        boxShadow: '0 12px 30px -24px rgba(60,40,140,0.6)',
      }}>
      {children}
    </View>
  );
}

export const SEPARADOR_FILA = vivo({ borderTopWidth: 1, get borderTopColor() { return colors.superficieSuave; } } as const);
