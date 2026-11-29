import { Stack } from 'expo-router/stack';

// Los pasos 1/5 a 5/5 avanzan y vuelven deslizando de lado (nativo, sin costo
// de JavaScript). La transición por defecto de Android cambia según la versión
// y en muchos celulares es un salto desde abajo.
export default function Layout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'ios_from_right' }} />;
}
