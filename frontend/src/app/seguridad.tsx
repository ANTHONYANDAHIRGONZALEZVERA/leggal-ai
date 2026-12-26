import { t } from '@lingui/core/macro';
import { useMutation } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { Boton } from '@/components/boton';
import { FilaPronto } from '@/components/filas';
import { Icono } from '@/components/icono';
import { Texto } from '@/components/texto';
import { EncabezadoAdmin, GrupoFilas } from '@/features/administracion/piezas';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { cerrarOtrasSesiones } from '@/features/perfil/api';
import { colors, fontFamily, gradients, spacing } from '@/theme';

// "Seguridad" (F41, diseño Seguridad): cerrar la sesión en todos los demás
// teléfonos (por ejemplo, si perdió uno). La verificación en dos pasos y
// cambiar la contraseña con la sesión abierta llegan después: aún no tienen
// ruta en el backend.
export default function Seguridad() {
  const { top, bottom } = useSafeAreaInsets();
  const cerrar = useMutation({ mutationFn: cerrarOtrasSesiones, onError: avisarFallo });

  function confirmar() {
    Alert.alert(
      t`¿Cerrar sesión en tus otros dispositivos?`,
      t`Tendrán que volver a ingresar su correo y contraseña. Este teléfono sigue con la sesión abierta.`,
      [
        { text: t`Cancelar`, style: 'cancel' },
        { text: t`Cerrar sesiones`, style: 'destructive', onPress: () => cerrar.mutate() },
      ],
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto={t`Tu`} destacado={t`seguridad`} respaldo="/mas" />

        <Aparecer style={{ alignItems: 'center', gap: 14, paddingTop: spacing.md, paddingHorizontal: 28 }}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              width: 96,
              height: 96,
              borderRadius: 32,
              borderCurve: 'continuous',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundImage: gradients.botonMorado,
              boxShadow: '0 18px 36px -16px rgba(75,47,224,0.6)',
            }}>
            <Icono nombre="escudo" tamano={44} color={colors.sobreOscuro} />
          </View>
          <Texto variante="subtitulo" style={{ textAlign: 'center' }}>
            {t`Protege el acceso a tus casos y documentos.`}
          </Texto>
        </Aparecer>

        <Aparecer retraso={80} style={{ paddingTop: spacing.lg }}>
          <GrupoFilas>
            <FilaPronto icono="candado" titulo={t`Verificación en dos pasos`} detalle={t`Un código extra al iniciar sesión`} />
            <FilaPronto icono="lapiz" titulo={t`Cambiar contraseña`} separada />
          </GrupoFilas>
        </Aparecer>

        <View style={{ flex: 1, minHeight: spacing.xl }} />
        <View style={{ gap: 12, paddingHorizontal: spacing.md }}>
          {cerrar.isSuccess && (
            <Aparecer>
              <View
                accessibilityLiveRegion="polite"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  padding: 12,
                  borderRadius: 14,
                  backgroundColor: colors.tonos.turquesa.fondo,
                }}>
                <Icono nombre="check" tamano={14} color={colors.exito} />
                <Texto variante="nota" style={{ flex: 1, color: colors.exito, fontFamily: fontFamily.bold }}>
                  {t`Se cerró la sesión en tus otros dispositivos`}
                </Texto>
              </View>
            </Aparecer>
          )}
          <Boton titulo={t`Cerrar sesión en otros dispositivos`} variante="blanco" cargando={cerrar.isPending} onPress={confirmar} />
        </View>
      </ScrollView>
    </View>
  );
}
