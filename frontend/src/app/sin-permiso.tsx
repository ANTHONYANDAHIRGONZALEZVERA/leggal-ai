import { router } from 'expo-router';

import { SinPermiso } from '@/features/administracion/sin-permiso';

// "No tienes permiso" (F40): a dónde lleva una acción que el servidor rechazó
// con SIN_PERMISO (services/acceso.ts).
export default function RutaSinPermiso() {
  return <SinPermiso onVolver={() => (router.canGoBack() ? router.back() : router.replace('/inicio'))} />;
}
