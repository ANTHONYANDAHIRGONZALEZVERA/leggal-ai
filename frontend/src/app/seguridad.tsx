import { useMutation } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { Boton } from '@/components/boton';
import { Icono, type NombreIcono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { EncabezadoAdmin, GrupoFilas, SEPARADOR_FILA } from '@/features/administracion/piezas';
import { avisarFallo } from '@/features/administracion/use-acciones';
import { cerrarOtrasSesiones } from '@/features/perfil/api';
import { avisar } from '@/services/avisos';
import { colors, fontFamily, gradients, spacing } from '@/theme';

// "Seguridad" (F41, diseño Seguridad): cerrar la sesión en todos los demás
// teléfonos (por ejemplo, si perdió uno). La verificación en dos pasos y
// cambiar la contraseña con la sesión abierta llegan después: aún no tienen
// ruta en el backend.
export default function Seguridad() {
  const { top, bottom } = useSafeAreaInsets();
  const cerrar = useMutation({ mutationFn: cerrarOtrasSesiones, onError: avisarFallo });

  function confirmar() {
    Alert.alert('¿Cerrar sesión en tus otros dispositivos?', 'Tendrán que volver a ingresar su correo y contraseña. Este teléfono sigue con la sesión abierta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesiones', style: 'destructive', onPress: () => cerrar.mutate() },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <EncabezadoAdmin texto="Tu" destacado="seguridad" respaldo="/mas" />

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
            Protege el acceso a tus casos y documentos.
          </Texto>
        </Aparecer>

        <Aparecer retraso={80} style={{ paddingTop: spacing.lg }}>
          <GrupoFilas>
            <FilaPronto icono="candado" titulo="Verificación en dos pasos" detalle="Un código extra al iniciar sesión" />
            <FilaPronto icono="lapiz" titulo="Cambiar contraseña" separada />
          </GrupoFilas>
        </Aparecer>

        <View style={{ flex: 1, minHeight: spacing.xl }} />
        <View style={{ gap: 12, paddingHorizontal: spacing.md }}>
          {cerrar.isSuccess && (
            <Aparecer>
              <View
                accessibilityLiveRegion="polite"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, backgroundColor: '#DDF4F6' }}>
                <Icono nombre="check" tamano={14} color={colors.exito} />
                <Texto variante="nota" style={{ flex: 1, color: colors.exito, fontFamily: fontFamily.bold }}>
                  Se cerró la sesión en tus otros dispositivos
                </Texto>
              </View>
            </Aparecer>
          )}
          <Boton titulo="Cerrar sesión en otros dispositivos" variante="blanco" cargando={cerrar.isPending} onPress={confirmar} />
        </View>
      </ScrollView>
    </View>
  );
}

/** Opción que aún no existe: se ve, pero avisa que llega pronto. */
function FilaPronto({ icono, titulo, detalle, separada }: { icono: NombreIcono; titulo: string; detalle?: string; separada?: boolean }) {
  return (
    <Presionable
      accessibilityLabel={`${titulo}, llega pronto`}
      onPress={() => avisar(`${titulo}: llega pronto`)}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10 }, separada && SEPARADOR_FILA]}>
      <View style={{ width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ECE7FF' }}>
        <Icono nombre={icono} tamano={17} color={colors.acento} />
      </View>
      <View style={{ flex: 1 }}>
        <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
          {titulo}
        </Texto>
        {detalle && <Texto variante="nota">{detalle}</Texto>}
      </View>
      <Texto variante="nota" style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', backgroundColor: '#EEEAF6', fontFamily: fontFamily.bold }}>
        Pronto
      </Texto>
    </Presionable>
  );
}
