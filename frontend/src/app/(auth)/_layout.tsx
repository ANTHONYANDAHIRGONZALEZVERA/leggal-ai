import { Stack } from 'expo-router/stack';

// Transiciones (nativas: las hace el sistema, sin cargar JavaScript, así van
// fluidas en celulares de gama baja):
// - Ir y volver entre pantallas (Crear cuenta, ¿Olvidaste tu contraseña?):
//   deslizamiento lateral con profundidad. La animación por defecto de
//   Android cambia según la versión y en muchos celulares es un salto brusco.
// - Al login se llega con fundido: desde el Splash pasa de oscuro a claro.
export default function Layout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right' }}>
      <Stack.Screen name="iniciar-sesion" options={{ animation: 'fade' }} />
    </Stack>
  );
}
