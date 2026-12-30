import { View } from 'react-native';

import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { colors, fontFamily } from '@/theme';

export type OpcionMenu = {
  titulo: string;
  icono: NombreIcono;
  /** Color del ícono y de su fondo. */
  color: string;
  fondo: string;
  /** Etiqueta a la derecha ("Admin"). */
  insignia?: string;
  onPress: () => void;
};

/** Una fila de las secciones de "Más": ícono, título, etiqueta opcional y flecha. */
function FilaMenu({ titulo, icono, color, fondo, insignia, onPress }: OpcionMenu) {
  return (
    <Presionable
      accessibilityLabel={insignia ? `${titulo}, ${insignia}` : titulo}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14 }}>
      <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: fondo }}>
        <Icono nombre={icono} tamano={17} color={color} />
      </View>
      <Texto variante="cuerpo" style={{ flex: 1, fontFamily: fontFamily.bold, fontSize: 15 }}>
        {titulo}
      </Texto>
      {insignia && (
        <View style={{ paddingHorizontal: 10, height: 24, borderRadius: 12, justifyContent: 'center', backgroundColor: colors.inverso }}>
          <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold, fontSize: 12 }}>
            {insignia}
          </Texto>
        </View>
      )}
      <Icono nombre="flecha" tamano={16} color={colors.textoSecundario} />
    </Presionable>
  );
}

/** Una sección con título ("Cuenta") y sus filas en una tarjeta. */
export function SeccionMenu({ titulo, opciones }: { titulo: string; opciones: OpcionMenu[] }) {
  return (
    <View style={{ gap: 8 }}>
      <Texto variante="nota" accessibilityRole="header" style={{ fontFamily: fontFamily.bold, color: colors.etiqueta, paddingLeft: 4 }}>
        {titulo}
      </Texto>
      <View
        style={{
          paddingVertical: 4,
          borderRadius: 20,
          borderCurve: 'continuous',
          backgroundColor: colors.superficie,
          boxShadow: '0 10px 26px -20px rgba(60,40,140,0.6)',
        }}>
        {opciones.map((opcion) => (
          <FilaMenu key={opcion.titulo} {...opcion} />
        ))}
      </View>
    </View>
  );
}
