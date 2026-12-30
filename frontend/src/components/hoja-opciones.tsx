import { BottomSheet, Button, Column, Host, Row, Text } from '@expo/ui';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { colors, temaActual } from '@/theme';

/** Lo que tarda la hoja en bajar al cerrarse: hasta entonces sigue su Host. */
const CIERRE_MS = 500;

/** `elegida`: la opción que ya está puesta (el orden actual, el caso del formulario…). */
export type Opcion = { titulo: string; onPress: () => void; elegida?: boolean };

type Props = {
  visible: boolean;
  opciones: Opcion[];
  onCerrar: () => void;
  /** Qué se está eligiendo ("Ordenar casos"), para que la hoja no sea una lista suelta. */
  titulo?: string;
};

// Hoja nativa que sube desde abajo con una lista de acciones: SwiftUI en iOS y
// Material 3 en Android (@expo/ui). La usan la foto de perfil (Tomar foto,
// Elegir de la galería, Quitar foto) y los selectores (orden, caso, cargo…).
export function HojaOpciones({ visible, opciones, onCerrar, titulo }: Props) {
  const montada = useMontadaAlCerrar(visible);
  // Si alguna está elegida, todas dejan el mismo hueco para la marca: así los
  // textos quedan alineados y no saltan al cambiar de opción.
  const conMarca = opciones.some((o) => o.elegida);
  if (!montada) return null;
  return (
    // La hoja es nativa y sigue el tema del celular, no el de la app: su Host
    // le dice cuál usar (con el celular en claro y la app en oscuro, salía clara).
    // Ocupa toda la pantalla, por eso solo existe mientras la hoja está abierta.
    <Host colorScheme={temaActual() === 'oscuro' ? 'dark' : 'light'} style={StyleSheet.absoluteFill}>
      <BottomSheet isPresented={visible} onDismiss={onCerrar} contentPadding={{ bottom: 24 }}>
        <Column>
          {titulo && (
            <Text
              textStyle={{ fontSize: 13, fontWeight: '700', color: colors.textoSecundario, letterSpacing: 0.4 }}
              style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
              {titulo.toUpperCase()}
            </Text>
          )}
          {opciones.map(({ titulo: texto, onPress, elegida }) =>
            conMarca ? (
              <Button key={texto} label={texto} variant="text" onPress={onPress}>
                <Row spacing={8} alignment="center">
                  <Text style={{ width: 18 }} textStyle={{ fontWeight: '700', color: colors.acento }}>
                    {elegida ? '✓' : ''}
                  </Text>
                  <Text textStyle={{ fontWeight: elegida ? '700' : 'normal', color: elegida ? colors.acento : undefined }}>
                    {texto}
                  </Text>
                </Row>
              </Button>
            ) : (
              <Button key={texto} label={texto} variant="text" onPress={onPress} />
            ),
          )}
        </Column>
      </BottomSheet>
    </Host>
  );
}

/** true mientras la hoja se ve y durante su animación de cierre. */
function useMontadaAlCerrar(visible: boolean) {
  const [cerrando, setCerrando] = useState(false);
  const [antes, setAntes] = useState(visible);
  // Al pasar de visible a oculta, sigue montada lo que dura el cierre.
  if (antes !== visible) {
    setAntes(visible);
    setCerrando(!visible);
  }
  useEffect(() => {
    if (!cerrando) return;
    const reloj = setTimeout(() => setCerrando(false), CIERRE_MS);
    return () => clearTimeout(reloj);
  }, [cerrando]);
  return visible || cerrando;
}
