import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Alert, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Aparecer } from '@/components/aparecer';
import { BotonVolver } from '@/components/boton-volver';
import { Interruptor } from '@/components/interruptor';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { usePantallaDeEstado } from '@/components/use-pantalla-de-estado';
import { CLAVES, consultarMiembros } from '@/features/administracion/api';
import { ROLES } from '@/features/administracion/catalogo';
import type { Miembro } from '@/features/administracion/contrato';
import { AvatarMiembro, GrupoFilas, Seccion, SEPARADOR_FILA } from '@/features/administracion/piezas';
import { useCambiarMiembro, useQuitarMiembro } from '@/features/administracion/use-acciones';
import { colors, fontFamily, gradients, motion, spacing } from '@/theme';
import { useMovimientoReducido } from '@/components/use-movimiento-reducido';

const volver = () => (router.canGoBack() ? router.back() : router.replace('/miembros'));

// Detalle de miembro (F36, diseño MiembroDetalle): su rol en la empresa,
// suspender el acceso y quitarlo de la empresa. Los datos salen de la lista
// de "Miembros" (ya cargada): no hace falta otra petición. "Casos asignados"
// y "Actividad reciente" llegan con Casos y la Bitácora.
export default function DetalleMiembro() {
  const { top, bottom } = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const miembros = useQuery({ queryKey: CLAVES.miembros, queryFn: consultarMiembros });
  const cambiar = useCambiarMiembro();
  const quitar = useQuitarMiembro({ alQuitar: volver });
  const estado = usePantallaDeEstado(miembros, { onVolver: volver });
  if (estado) return estado;

  const miembro = miembros.data?.find((m) => m.id === id);
  if (!miembro) {
    return (
      <View
        style={{
          flex: 1,
          paddingTop: top + spacing.xs,
          paddingHorizontal: spacing.md,
          gap: spacing.lg,
          backgroundColor: colors.fondo,
        }}>
        <BotonVolver respaldo="/miembros" />
        <Texto variante="subtitulo">{miembros.data ? t`Esta persona ya no es parte de la empresa.` : t`Cargando…`}</Texto>
      </View>
    );
  }

  const { nombre, nombreUsuario, correo, rol, esYo } = miembro;
  // Mientras se guarda, se ve lo que eligió (el servidor confirma o se avisa el error).
  const pendiente = cambiar.isPending ? cambiar.variables.cambio : {};
  const rolElegido = pendiente.rolClave ?? rol.clave;
  const suspendido = (pendiente.estado ?? miembro.estado) === 'suspendida';

  function elegirRol(clave: string) {
    if (clave === rolElegido || cambiar.isPending) return;
    const guardar = () => cambiar.mutate({ id: miembro!.id, cambio: { rolClave: clave } });
    if (esYo && rol.clave === 'administrador') {
      Alert.alert(
        t`¿Dejar de ser Administrador?`,
        t`Ya no podrás entrar a Administrar empresa. Otro Administrador tendrá que devolverte el rol.`,
        [
          { text: t`Cancelar`, style: 'cancel' },
          { text: t`Cambiar mi rol`, style: 'destructive', onPress: guardar },
        ],
      );
    } else guardar();
  }

  function suspender(si: boolean) {
    const guardar = () => cambiar.mutate({ id: miembro!.id, cambio: { estado: si ? 'suspendida' : 'activa' } });
    if (!si) return guardar();
    Alert.alert(
      t`¿Suspender a ${nombre}?`,
      t`No podrá entrar a la empresa hasta que le devuelvas el acceso. Su historial se conserva.`,
      [
        { text: t`Cancelar`, style: 'cancel' },
        { text: t`Suspender`, style: 'destructive', onPress: guardar },
      ],
    );
  }

  function confirmarQuitar() {
    Alert.alert(
      t`¿Quitar a ${nombre} de la empresa?`,
      t`Pierde el acceso a todo lo de la empresa. Para volver necesitará un código nuevo.`,
      [
        { text: t`Cancelar`, style: 'cancel' },
        { text: t`Quitar`, style: 'destructive', onPress: () => quitar.mutate(miembro as Miembro) },
      ],
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: top + spacing.xs, paddingBottom: bottom + spacing.xl }}>
        <View style={{ paddingHorizontal: spacing.md }}>
          <BotonVolver respaldo="/miembros" />
        </View>

        <Aparecer style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 22, paddingTop: 10 }}>
          <AvatarMiembro nombre={nombre} clave={rolElegido} tamano={76} />
          <View style={{ flex: 1, gap: 3 }}>
            <Texto variante="titulo" accessibilityRole="header" style={{ fontSize: 20, lineHeight: 26 }}>
              {nombre}
              {esYo ? t` (tú)` : ''}
            </Texto>
            <Texto variante="nota" selectable>
              {[nombreUsuario && `@${nombreUsuario}`, correo].filter(Boolean).join(' · ')}
            </Texto>
            <Texto
              variante="nota"
              accessibilityLiveRegion="polite"
              style={{
                alignSelf: 'flex-start',
                paddingVertical: 3,
                paddingHorizontal: 10,
                borderRadius: 999,
                overflow: 'hidden',
                fontFamily: fontFamily.bold,
                backgroundColor: suspendido ? colors.tonos.rosa.fondo : colors.tonos.turquesa.fondo,
                color: suspendido ? colors.tonos.rosa.fuerte : colors.exito,
              }}>
              {suspendido ? t`Suspendido` : t`Activo`}
            </Texto>
          </View>
        </Aparecer>

        <Aparecer retraso={80}>
          <Seccion>{t`Rol en la empresa`}</Seccion>
          <GrupoFilas>
            <View accessibilityRole="radiogroup" accessibilityLabel={t`Rol en la empresa`}>
              {ROLES.map((r, i) => (
                <OpcionRol
                  key={r.clave}
                  nombre={r.nombre}
                  elegido={rolElegido === r.clave}
                  primera={i === 0}
                  onPress={() => elegirRol(r.clave)}
                />
              ))}
            </View>
          </GrupoFilas>
        </Aparecer>

        <View style={{ flex: 1, minHeight: spacing.xl }} />
        {!esYo && (
          <Aparecer retraso={160} style={{ gap: 10, paddingHorizontal: spacing.md }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 14,
                borderRadius: 16,
                backgroundColor: colors.superficie,
              }}>
              <View style={{ flex: 1 }}>
                <Texto variante="cuerpo" style={{ fontFamily: fontFamily.bold, fontSize: 14 }}>
                  {t`Suspender acceso`}
                </Texto>
                <Texto variante="nota">{t`Conserva su historial en la bitácora`}</Texto>
              </View>
              <Interruptor
                activo={suspendido}
                onCambiar={suspender}
                accessibilityLabel={t`Suspender acceso`}
                deshabilitado={cambiar.isPending}
              />
            </View>
            <Presionable
              onPress={confirmarQuitar}
              disabled={quitar.isPending}
              style={{
                height: 52,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1.5,
                borderColor: colors.tonos.rosa.borde,
              }}>
              <Texto variante="boton" style={{ color: colors.tonos.rosa.fuerte, fontSize: 14 }}>
                {quitar.isPending ? t`Quitando…` : t`Quitar de la empresa`}
              </Texto>
            </Presionable>
          </Aparecer>
        )}
      </ScrollView>
    </View>
  );
}

/** Una fila del rol con su círculo de selección. El círculo cambia solo de color (barato). */
function OpcionRol({
  nombre,
  elegido,
  primera,
  onPress,
}: {
  nombre: string;
  elegido: boolean;
  primera: boolean;
  onPress: () => void;
}) {
  const reducido = useMovimientoReducido();
  return (
    <Presionable
      accessibilityRole="radio"
      accessibilityState={{ checked: elegido }}
      accessibilityLabel={nombre}
      onPress={onPress}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14 },
        !primera && SEPARADOR_FILA,
      ]}>
      <Animated.View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          borderWidth: elegido ? 6 : 2,
          borderColor: elegido ? colors.acento : colors.borde,
          ...(!reducido && { transitionProperty: 'borderColor', transitionDuration: motion.estado }),
        }}
      />
      <Texto variante="cuerpo" style={{ fontFamily: fontFamily.semibold, fontSize: 14 }}>
        {nombre}
      </Texto>
    </Presionable>
  );
}
