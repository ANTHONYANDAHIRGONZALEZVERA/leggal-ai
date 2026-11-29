import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AvisoFlotante } from '@/components/aviso-flotante';
import { ContenidoPestana } from '@/components/contenido-pestana';
import { Presionable } from '@/components/presionable';
import { Texto } from '@/components/texto';
import { cerrarSesion } from '@/features/auth/api';
import { inicialesEmpresa } from '@/features/espacios/espacios';
import { useEspacioActivo } from '@/features/inicio/espacio';
import { type OpcionMenu, SeccionMenu } from '@/features/mas/fila-menu';
import { useSesion } from '@/services/sesion';
import { colors, fontFamily, gradients, MARGEN_PANTALLA, spacing } from '@/theme';
import { iniciales } from '@/utils/texto';

const VIOLETA = { color: '#4B2FE0', fondo: '#ECE7FF' };
const TURQUESA = { color: '#0B7A8B', fondo: '#DDF4F6' };
const ROSA = { color: '#B0287A', fondo: '#FCE7F3' };
const AZUL = { color: '#2B55C9', fondo: '#E4ECFF' };
const AMBAR = { color: '#A15C00', fondo: '#FFF1DC' };

// "Más" (F38, diseño "Mi perfil"): perfil, espacio activo con Cambiar,
// secciones Trabajo, Empresa y Cuenta, y Cerrar sesión. La sección Empresa
// solo aparece trabajando en una empresa (en el espacio personal no aplica).
// Lo que aún no existe avisa "llega pronto".
export default function Mas() {
  const { top } = useSafeAreaInsets();
  const usuario = useSesion((s) => s.usuario);
  const { espacio, cargando } = useEspacioActivo();
  const [aviso, setAviso] = useState<string | null>(null);
  const quitarAviso = useCallback(() => setAviso(null), []);

  const nombre = usuario?.nombreVisible ?? usuario?.nombre ?? '';
  const enEmpresa = espacio?.tipo === 'empresa';
  const opcion = (
    titulo: string,
    icono: OpcionMenu['icono'],
    tono: { color: string; fondo: string },
    extra?: Partial<OpcionMenu>,
  ): OpcionMenu => ({ titulo, icono, ...tono, onPress: () => setAviso(`${titulo}: llega pronto`), ...extra });

  function confirmarCierre() {
    Alert.alert('¿Cerrar sesión?', 'Tendrás que volver a ingresar tu correo y contraseña.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: () => void cerrarSesion() },
    ]);
  }

  return (
    <ContenidoPestana>
      <View style={{ flex: 1, backgroundColor: colors.fondo, backgroundImage: gradients.fondoClaro }}>
        <StatusBar style="dark" />
        <ScrollView
          contentContainerStyle={{ paddingTop: top + spacing.md, paddingHorizontal: MARGEN_PANTALLA, paddingBottom: spacing.xl, gap: 22 }}>
          {/* Perfil */}
          <View style={{ alignItems: 'center', gap: 6 }}>
            <View
              style={{ width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundImage: gradients.botonMorado }}>
              <Texto variante="titulo" style={{ color: colors.sobreOscuro, fontSize: 26 }}>
                {iniciales(nombre)}
              </Texto>
            </View>
            <Texto variante="titulo" accessibilityRole="header" style={{ fontSize: 24, textAlign: 'center' }}>
              {nombre}
            </Texto>
            {usuario?.nombreUsuario && <Texto variante="nota">@{usuario.nombreUsuario}</Texto>}
            {espacio && (
              <Texto variante="nota" style={{ color: colors.etiqueta }}>
                {enEmpresa ? `${espacio.rol} · ${espacio.nombre}` : 'Espacio personal'}
              </Texto>
            )}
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
              style={{ width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundImage: gradients.botonMorado }}>
              <Texto variante="cuerpo" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.extrabold }}>
                {espacio ? (enEmpresa ? inicialesEmpresa(espacio.nombre) : iniciales(nombre)) : ''}
              </Texto>
            </View>
            <View style={{ flex: 1 }}>
              <Texto variante="nota">{enEmpresa ? 'Empresa activa' : 'Espacio activo'}</Texto>
              <Texto variante="cuerpo" numberOfLines={1} style={{ fontFamily: fontFamily.extrabold, fontSize: 16 }}>
                {cargando ? 'Cargando…' : (espacio?.nombre ?? 'Sin espacio')}
              </Texto>
            </View>
            <Presionable
              accessibilityLabel="Cambiar de espacio"
              onPress={() => router.push('/espacios')}
              style={{ height: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center', backgroundColor: colors.texto }}>
              <Texto variante="nota" style={{ color: colors.sobreOscuro, fontFamily: fontFamily.bold }}>
                Cambiar
              </Texto>
            </Presionable>
          </View>

          <SeccionMenu
            titulo="Trabajo"
            opciones={[
              opcion('Clientes', 'personas', TURQUESA),
              opcion('Historial de chats', 'chispa', VIOLETA),
              opcion('Notificaciones', 'campana', ROSA),
            ]}
          />
          {enEmpresa && (
            <SeccionMenu
              titulo="Empresa"
              opciones={[
                opcion('Administrar empresa', 'maletin', VIOLETA, espacio.rol === 'Administrador' ? { insignia: 'Admin' } : undefined),
                opcion('Validación de la IA', 'escudo', TURQUESA),
                opcion('Bitácora de auditoría', 'reloj', AZUL),
              ]}
            />
          )}
          <SeccionMenu
            titulo="Cuenta"
            opciones={[
              opcion('Ajustes', 'puntos', VIOLETA),
              opcion('Seguridad', 'candado', TURQUESA),
              opcion('Privacidad', 'escudo', ROSA),
              opcion('Mis empresas', 'carpeta', AMBAR, { onPress: () => router.push('/mis-empresas') }),
              opcion('Ayuda', 'chispa', AZUL),
              opcion('Términos', 'documento', VIOLETA),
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
              Cerrar sesión
            </Texto>
          </Presionable>
        </ScrollView>
        <AvisoFlotante mensaje={aviso} onTerminar={quitarAviso} />
      </View>
    </ContenidoPestana>
  );
}
