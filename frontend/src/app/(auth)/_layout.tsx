import { Stack } from 'expo-router/stack';

// Transiciones: las del sistema para ir y volver entre pantallas (Registro,
// Recuperar contraseña). Al login se llega con fundido: desde el Splash pasa
// de oscuro a claro y deslizar ahí se ve brusco.
export default function Layout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="iniciar-sesion" options={{ animation: 'fade' }} />
    </Stack>
  );
}
