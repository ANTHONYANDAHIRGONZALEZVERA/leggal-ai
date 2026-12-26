import { use, useEffect } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useAvisos, type TipoAviso } from '@/services/avisos';
import { colors, fontFamily, vivo } from '@/theme';

import { Icono, type NombreIcono } from './icono';
import { Texto } from './texto';

/** Cuánto se ve un aviso antes de irse solo. */
export const DURACION_AVISO_MS = 2200;
/** Un error se lee con más calma. */
export const DURACION_AVISO_ERROR_MS = 3500;
/** Por encima de la barra de pestañas. */
const SOBRE_PESTANAS = 88;

const marca: Record<Exclude<TipoAviso, 'info'>, { icono: NombreIcono; fondo: string }> = vivo({
  exito: { icono: 'check', get fondo() { return colors.verdeAzulado; } },
  error: { icono: 'cerrar', get fondo() { return colors.error; } },
});

// Anfitrión de los avisos breves (services/avisos.ts), montado una sola vez en
// app/_layout.tsx por encima de todas las pantallas. Aparece subiendo un poco
// y se desvanece; con "reducir movimiento" Reanimated deja solo el
// desvanecido. El lector de pantalla lo lee.
export function AvisosAnfitrion() {
  const aviso = useAvisos((s) => s.actual);
  const quitar = useAvisos((s) => s.quitar);
  // Sin proveedor de áreas seguras (algunas pruebas) se toma 0.
  const bottom = use(SafeAreaInsetsContext)?.bottom ?? 0;

  useEffect(() => {
    if (!aviso) return;
    AccessibilityInfo.announceForAccessibility(aviso.mensaje);
    const reloj = setTimeout(quitar, aviso.tipo === 'error' ? DURACION_AVISO_ERROR_MS : DURACION_AVISO_MS);
    return () => clearTimeout(reloj);
  }, [aviso, quitar]);

  if (!aviso) return null;
  const conMarca = aviso.tipo === 'info' ? null : marca[aviso.tipo];

  return (
    <Animated.View
      key={aviso.id}
      entering={FadeInDown.duration(200)}
      exiting={FadeOut.duration(150)}
      pointerEvents="none"
      style={{ position: 'absolute', left: 24, right: 24, bottom: bottom + SOBRE_PESTANAS, alignItems: 'center' }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingVertical: 10,
          paddingLeft: conMarca ? 10 : 16,
          paddingRight: 16,
          borderRadius: 999,
          backgroundColor: colors.inverso,
        }}>
        {conMarca && (
          <View
            testID={`aviso-${aviso.tipo}`}
            style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: conMarca.fondo }}>
            <Icono nombre={conMarca.icono} tamano={12} color={colors.sobreOscuro} />
          </View>
        )}
        <Texto
          variante="nota"
          style={{ flexShrink: 1, color: colors.sobreOscuro, fontFamily: fontFamily.semibold, fontSize: 13, textAlign: 'center' }}>
          {aviso.mensaje}
        </Texto>
      </View>
    </Animated.View>
  );
}
