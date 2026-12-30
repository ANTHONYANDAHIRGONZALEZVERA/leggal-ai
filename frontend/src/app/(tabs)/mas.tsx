import { t } from '@lingui/core/macro';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvatarPersona } from '@/components/avatar-persona';
import { Icono } from '@/components/icono';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { cerrarSesion } from '@/features/auth/api';
import { inicialesEmpresa } from '@/features/espacios/espacios';
import { useEspacioActivo } from '@/features/inicio/espacio';
import { type OpcionMenu, SeccionMenu } from '@/features/mas/fila-menu';
import { useNoLeidas } from '@/features/notificaciones/use-avisos';
import { fotoDePerfil } from '@/services/api';
import { avisar } from '@/services/avisos';
import { useSesion } from '@/services/sesion';
import { colors, fontFamily, gradients, MARGEN_PANTALLA, spacing } from '@/theme';
import { iniciales } from '@/utils/texto';

const { violeta: VIOLETA, turquesa: TURQUESA, rosa: ROSA, azul: AZUL, ambar: AMBAR } = colors.tonos;

// "Más" (F38, diseño "Mi perfil"): perfil, espacio activo con Cambiar,
// secciones Trabajo, Empresa y Cuenta, y Cerrar sesión. La sección Empresa
// solo aparece trabajando en una empresa (en el espacio personal no aplica).
// Lo que aún no existe avisa "llega pronto".
export default function Mas() {
  const { top } = useSafeAreaInsets();
  const usuario = useSesion((s) => s.usuario);
  const { espacio, cargando } = useEspacioActivo();

  const nombre = usuario?.nombreVisible ?? usuario?.nombre ?? '';
  const enEmpresa = espacio?.tipo === 'empresa';
  const { data: noLeidas = 0 } = useNoLeidas(!!espacio);
  const opcion = (
    titulo: string,
    icono: OpcionMenu['icono'],
    tono: { color: string; fondo: string },
    extra?: Partial<OpcionMenu>,
  ): OpcionMenu => ({
    titulo,
    icono,
    color: tono.color,
    fondo: tono.fondo,
    onPress: () => avisar(t`${titulo}: llega pronto`),
    ...extra,
  });

  function confirmarCierre() {
    Alert.alert(t`¿Cerrar sesión?`, t`Tendrás que volver a ingresar tu correo y contraseña.`, [
      { text: t`Cancelar`, style: 'cancel' },
      { text: t`Cerrar sesión`, style: 'destructive', onPress: () => void cerrarSesion() },
    ]);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
      <StatusBar style="auto" />
      <ScrollView
        contentContainerStyle={{
          paddingTop: top + spacing.md,
          paddingHorizontal: MARGEN_PANTALLA,
          paddingBottom: spacing.xl,
          gap: 22,
        }}>
        {/* Perfil */}
        <View style={{ alignItems: 'center', gap: 6 }}>
          <AvatarPersona nombre={nombre} foto={fotoDePerfil(usuario?.fotoUrl)} tamano={76} />
          <Texto variante="titulo" accessibilityRole="header" style={{ fontSize: 24, textAlign: 'center' }}>
            {nombre}
          </Texto>
          {usuario?.nombreUsuario && <Texto variante="nota">@{usuario.nombreUsuario}</Texto>}
          {espacio && (
            <Texto variante="nota" style={{ color: colors.etiqueta }}>
              {enEmpresa ? `${espacio.rol} · ${espacio.nombre}` : t`Espacio personal`}
            </Texto>
          )}
          <Presionable
            onPress={() => router.push('/editar-perfil')}
            style={{
              marginTop: 6,
              height: 34,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              borderRadius: 17,
              backgroundColor: colors.superficie,
            }}>
            <Icono nombre="lapiz" tamano={14} color={colors.acento} />
            <Texto variante="nota" style={{ color: colors.acento, fontFamily: fontFamily.bold }}>
              {t`Editar perfil`}
            </Texto>
          </Presionable>
        </View>

        {/* Espacio activo */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            borderRadius: 20,
            borderCurve: 'continuous',
            backgroundColor: colors.superficie,
            boxShadow: '0 10px 26px -20px rgba(60,40,140,0.6)',
          }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundImage: gradients.botonMorado,
            }}>
            <Texto variante="cuerpo" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold }}>
              {espacio ? (enEmpresa ? inicialesEmpresa(espacio.nombre) : iniciales(nombre)) : ''}
            </Texto>
          </View>
          <View style={{ flex: 1 }}>
            <Texto variante="nota">{enEmpresa ? t`Empresa activa` : t`Espacio activo`}</Texto>
            <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.extrabold, fontSize: 16 }}>
              {cargando ? t`Cargando…` : (espacio?.nombre ?? t`Sin espacio`)}
            </Texto>
          </View>
          <Presionable
            accessibilityLabel={t`Cambiar de espacio`}
            onPress={() => router.push('/espacios')}
            style={{
              height: 36,
              paddingHorizontal: 16,
              borderRadius: 18,
              justifyContent: 'center',
              backgroundColor: colors.inverso,
            }}>
            <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold }}>
              {t`Cambiar`}
            </Texto>
          </Presionable>
        </View>

        <SeccionMenu
          titulo={t`Trabajo`}
          opciones={[
            opcion(t`Clientes`, 'personas', TURQUESA, { onPress: () => router.push('/clientes') }),
            opcion(t`Notificaciones`, 'campana', ROSA, {
              onPress: () => router.push('/notificaciones'),
              ...(noLeidas > 0 && { insignia: noLeidas > 99 ? '99+' : String(noLeidas) }),
            }),
          ]}
        />
        {enEmpresa && (
          <SeccionMenu
            titulo={t`Empresa`}
            opciones={[
              // Para cualquier rol: si no le alcanza, el servidor responde SIN_PERMISO
              // y la pantalla muestra "No tienes permiso" con lo que sí puede hacer (F40).
              opcion(t`Administrar empresa`, 'maletin', VIOLETA, {
                onPress: () => router.push('/administrar-empresa'),
                ...(espacio.rol === 'Administrador' && { insignia: t`Admin` }),
              }),
              opcion(t`Validación de la IA`, 'escudo', TURQUESA, { onPress: () => router.push('/revision') }),
              opcion(t`Consumo de IA`, 'grafico', ROSA, { onPress: () => router.push('/consumo-ia') }),
              opcion(t`Bitácora de auditoría`, 'reloj', AZUL, { onPress: () => router.push('/auditoria') }),
            ]}
          />
        )}
        <SeccionMenu
          titulo={t`Cuenta`}
          opciones={[
            opcion(t`Ajustes`, 'puntos', VIOLETA, { onPress: () => router.push('/ajustes') }),
            opcion(t`Seguridad`, 'candado', TURQUESA, { onPress: () => router.push('/seguridad') }),
            opcion(t`Privacidad`, 'escudo', ROSA, { onPress: () => router.push('/privacidad') }),
            opcion(t`Mis empresas`, 'carpeta', AMBAR, { onPress: () => router.push('/mis-empresas') }),
            opcion(t`Ayuda`, 'chispa', AZUL, { onPress: () => router.push('/ayuda') }),
            opcion(t`Términos`, 'documento', VIOLETA, { onPress: () => router.push('/terminos') }),
          ]}
        />

        <Presionable
          onPress={confirmarCierre}
          style={{
            height: 52,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1.5,
            borderColor: colors.error,
          }}>
          <Texto variante="cuerpo" style={{ color: colors.error, fontFamily: fontFamily.bold }}>
            {t`Cerrar sesión`}
          </Texto>
        </Presionable>
      </ScrollView>
    </View>
  );
}
