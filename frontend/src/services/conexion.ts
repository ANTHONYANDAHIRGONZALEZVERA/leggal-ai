import NetInfo, { useNetInfo, type NetInfoState } from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';

import { ErrorApi } from './api/errores';

// Conexión a internet (F26), con NetInfo.

/**
 * true solo si NetInfo sabe que no hay red. Mientras no lo sabe (`null`, al
 * abrir la app) se da por conectada: mejor intentar que mostrar "Sin conexión"
 * de más.
 */
export function estaSinConexion({ isConnected, isInternetReachable }: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>) {
  return isConnected === false || isInternetReachable === false;
}

/** Estado de la red al día, para mostrar "Sin conexión". */
export function useSinConexion() {
  return estaSinConexion(useNetInfo());
}

/** El error vino de no tener red o de que el servidor no respondió a tiempo. */
export function esErrorDeRed(error: unknown) {
  return error instanceof ErrorApi && (error.codigo === 'SIN_CONEXION' || error.codigo === 'TIEMPO_AGOTADO');
}

let conectada = false;

/**
 * TanStack Query sabe cuándo no hay red: las consultas esperan en vez de
 * fallar una y otra vez (gastando batería en un celular sin señal) y se
 * reanudan solas cuando vuelve la conexión. Se llama una vez al abrir la app.
 */
export function conectarConsultasALaRed() {
  if (conectada) return;
  conectada = true;
  onlineManager.setEventListener((cambiar) => NetInfo.addEventListener((estado) => cambiar(!estaSinConexion(estado))));
}
