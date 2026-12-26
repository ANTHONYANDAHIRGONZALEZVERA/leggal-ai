import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Boton } from '@/components/boton';
import { Icono } from '@/components/icono';
import { Texto } from '@/components/texto';
import { colors, fontFamily } from '@/theme';

import type { PermisoIaDocumentos } from './use-ia-con-documentos';

type Props = {
  permiso: PermisoIaDocumentos;
  /** Antes de abrir Privacidad: una hoja tiene que cerrarse, o quedaría encima. */
  alSalir?: () => void;
};

// Por qué la IA no lee los documentos y cómo cambiarlo. No se enciende desde
// aquí: el permiso se da en Privacidad, donde se explica qué implica.
export function AvisoIaDocumentos({ permiso, alSalir }: Props) {
  if (!permiso.bloqueado) return null;
  return (
    <View
      style={{
        gap: 10,
        padding: 16,
        borderRadius: 18,
        borderCurve: 'continuous',
        borderWidth: 1,
        borderColor: colors.borde,
        backgroundColor: colors.superficie,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icono nombre="escudo" tamano={18} color={colors.acento} />
        <Texto variante="cuerpo" style={{ flex: 1, fontFamily: fontFamily.bold }}>
          {permiso.fallo ? t`No pudimos comprobar tu permiso` : t`La IA no puede leer tus documentos`}
        </Texto>
      </View>
      <Texto variante="nota">
        {permiso.fallo
          ? t`Sin confirmar que lo autorizas, la IA no lee tus documentos.`
          : t`Apagaste "IA con mis documentos". Si quieres usarla con ellos, enciéndelo en Privacidad.`}
      </Texto>
      {permiso.fallo ? (
        <Boton titulo={t`Reintentar`} variante="blanco" cargando={permiso.comprobando} onPress={permiso.reintentar} />
      ) : (
        <Boton
          titulo={t`Ir a Privacidad`}
          variante="blanco"
          onPress={() => {
            alSalir?.();
            router.push('/privacidad');
          }}
        />
      )}
    </View>
  );
}
