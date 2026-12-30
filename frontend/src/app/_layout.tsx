import { i18n } from '@lingui/core';
import { I18nProvider } from '@lingui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { NavigationBar } from 'expo-navigation-bar';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AvisosAnfitrion } from '@/components/aviso-flotante';
import { CapaCambioApariencia } from '@/components/capa-cambio-apariencia';
import { conectarConsultasALaRed } from '@/services/conexion';
import { crearClienteConsultas, vaciarAlCambiarDeCuenta } from '@/services/consultas';
import { marcarAppAbierta } from '@/services/entrada';
import { useIdioma } from '@/services/idioma';
import { useAcceso, useSesionLeida } from '@/services/sesion';
import { useSesionAlDia } from '@/services/sesion-al-abrir';
import { avisarTemaAlSistema, useModoTema, usePreferenciasLeidas } from '@/services/tema';
import { aplicarTema, colors, fuentes } from '@/theme';

// La pantalla de carga nativa se mantiene hasta tener las fuentes y la sesión
// guardada y confirmada con el servidor: así no se ve un instante la fuente
// del sistema, ni el Login a quien ya había entrado, ni el Inicio a quien
// tiene la sesión cerrada desde otro lado.
SplashScreen.preventAutoHideAsync();
// Las consultas saben cuándo no hay red (F26).
conectarConsultasALaRed();

export default function RootLayout() {
  const [fuentesCargadas, errorFuentes] = useFonts(fuentes);
  const sesionLeida = useSesionLeida();
  const sesionAlDia = useSesionAlDia(sesionLeida);
  // El tema guardado hace falta antes de dibujar: si no, se vería un instante el claro.
  const preferenciasLeidas = usePreferenciasLeidas();
  const modo = useModoTema();
  const idioma = useIdioma();
  // Un solo cliente de consultas durante toda la vida de la app.
  const [clienteConsultas] = useState(crearClienteConsultas);
  // Lo de una cuenta no queda a la vista de la siguiente en este teléfono.
  useEffect(() => vaciarAlCambiarDeCuenta(clienteConsultas), [clienteConsultas]);
  // Si una fuente falla se sigue con la del sistema en vez de bloquear la app.
  const listo = (fuentesCargadas || errorFuentes !== null) && sesionAlDia && preferenciasLeidas;

  useEffect(() => {
    if (preferenciasLeidas) avisarTemaAlSistema();
  }, [preferenciasLeidas]);

  useEffect(() => {
    if (listo) SplashScreen.hide();
  }, [listo]);

  if (!listo) return null;
  // Los colores se cambian antes de dibujar (theme/colors.ts); el idioma ya
  // quedó activo al cambiar la preferencia (services/idioma.ts), no aquí: al
  // dibujar, Lingui avisaría a su proveedor en medio del dibujo. La clave con
  // los dos vuelve a montar las pantallas para que lean los nuevos; la
  // navegación queda donde estaba.
  aplicarTema(modo);
  const clave = `${modo}-${idioma}`;

  // GestureHandlerRootView: sin él los gestos (arrastrar las sugerencias del
  // Inicio) no se reconocen.
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Barra de botones de Android (atrás, inicio): íconos claros en el tema oscuro.
          En Expo Go no se ve el cambio porque Expo Go vuelve a poner su estilo;
          en la app instalada (APK) sí aplica. */}
      <NavigationBar style={modo === 'oscuro' ? 'light' : 'dark'} />
      <I18nProvider i18n={i18n}>
        <QueryClientProvider client={clienteConsultas}>
          <Navegacion key={clave} />
          {/* Avisos breves de toda la app (services/avisos.ts), encima de todo. */}
          <AvisosAnfitrion key={`avisos-${clave}`} />
          {/* "Aplicando…" al cambiar el tema o el idioma: sin clave, sigue a la vista mientras todo se rearma. */}
          <CapaCambioApariencia />
        </QueryClientProvider>
      </I18nProvider>
    </GestureHandlerRootView>
  );
}

// Cada grupo de pantallas solo existe para quien puede verlo. Cuando cambia
// la sesión (entra, termina el onboarding o sale), Expo Router saca a la
// persona de las pantallas que dejó de poder ver y la lleva a "/", que la
// manda a su lugar (app/index.tsx). Por eso Login y Registro no navegan.
function Navegacion() {
  const acceso = useAcceso();
  // Quien ya estuvo dentro y sale va a "Bienvenido de nuevo", no al Splash
  // (services/entrada.ts).
  useEffect(() => {
    if (acceso !== 'invitado') marcarAppAbierta();
  }, [acceso]);

  return (
    // Entre grupos (entrar a la app, cerrar sesión, pasar al onboarding) se
    // cambia de "mundo": fundido. Las pantallas que se abren encima (Elige tu
    // espacio, Mis empresas) entran deslizando de lado.
    <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: colors.fondo } }}>
      <Stack.Screen name="index" />
      {/* Términos y privacidad: se leen con o sin sesión (Registro, Más, Privacidad). */}
      <Stack.Screen name="terminos" options={{ animation: 'ios_from_right' }} />
      <Stack.Protected guard={acceso === 'invitado'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={acceso === 'verificar'}>
        <Stack.Screen name="(verificacion)" />
      </Stack.Protected>
      <Stack.Protected guard={acceso === 'onboarding'}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={acceso === 'app'}>
        <Stack.Screen name="(tabs)" />
        {/* Tour (F32): una vez, al terminar el onboarding. Sin gesto de volver: no hay a dónde. */}
        <Stack.Screen name="tour" options={{ gestureEnabled: false }} />
        <Stack.Screen name="espacios" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="mis-empresas" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="unirme-empresa" options={{ animation: 'ios_from_right' }} />
        {/* Administración de la empresa (F35-F37, F39) y "No tienes permiso" (F40). */}
        <Stack.Screen name="administrar-empresa" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="miembros" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="miembro/[id]" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="solicitudes" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="permisos" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="sin-permiso" options={{ animation: 'fade' }} />
        {/* Cuenta: Seguridad (F41), Editar perfil, Ajustes, Privacidad y Ayuda. */}
        <Stack.Screen name="seguridad" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="editar-perfil" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="ajustes" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="privacidad" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="ayuda" options={{ animation: 'ios_from_right' }} />
        {/* Trabajo: Clientes y el detalle y formulario de Casos (la lista es una pestaña). */}
        <Stack.Screen name="clientes" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="cliente/[id]" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="cliente/nuevo" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="cliente/editar/[id]" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="caso/[id]" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="caso/nuevo" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="caso/editar/[id]" options={{ animation: 'ios_from_right' }} />
        {/* Documentos, Agenda, Búsqueda y Asistente (las listas de Docs y Agenda son pestañas). */}
        <Stack.Screen name="documento/[id]" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="actividad/[id]" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="actividad/nueva" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="actividad/editar/[id]" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="busqueda" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="chat" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="historial-chats" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="redactar" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="analizar" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="revision" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="consumo-ia" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="auditoria" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="grafo" options={{ animation: 'ios_from_right' }} />
        <Stack.Screen name="notificaciones" options={{ animation: 'ios_from_right' }} />
        {/* Voz se abre como otro "modo" del asistente: fundido, no deslizamiento. */}
        <Stack.Screen name="voz" options={{ animation: 'fade' }} />
      </Stack.Protected>
    </Stack>
  );
}
