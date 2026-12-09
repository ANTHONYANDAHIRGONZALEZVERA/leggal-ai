import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { getExpoPushTokenAsync, setNotificationHandler } from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from '@/services/api';

import { crearCanalAvisos } from './permiso';

// Avisos push (backend: POST y DELETE /users/me/push-tokens). El permiso se pide en
// el onboarding (permiso.ts); aquí se prepara la app para mostrarlos y se le
// entrega al backend el token de este teléfono.

/** POST registra el token de este teléfono; DELETE lo da de baja (logout ya lo hace). */
export const RUTA_TOKENS_PUSH = '/users/me/push-tokens';

/**
 * Si este teléfono puede recibir push. No en la web (el backend solo acepta
 * android e ios) ni en Expo Go: desde el SDK 53, en Android pedir el token ahí
 * lanza un error, y en iOS el token sería del proyecto de Expo Go. Para probar
 * los push hace falta la build de desarrollo (npm run android).
 */
export function pushDisponible(): boolean {
  return (Platform.OS === 'android' || Platform.OS === 'ios') && !isRunningInExpoGo();
}

let configurado = false;

/**
 * Se llama una vez al abrir la app. Funciona también en Expo Go (los avisos
 * locales siguen disponibles):
 * - Con la app abierta, el aviso se muestra arriba y en la lista; sin esto el
 *   sistema lo descarta en silencio.
 * - Crea el canal de Android de antemano: si el permiso ya estaba dado (o es
 *   Android 12 o menos, donde no se pide) nunca se pasa por pedirlo.
 * Nunca lanza: un fallo aquí no puede impedir que la app abra.
 */
export function configurarNotificaciones(): void {
  if (configurado || Platform.OS === 'web') return;
  configurado = true;
  try {
    setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Sin el módulo nativo: la app sigue sin avisos con la app abierta.
  }
  crearCanalAvisos().catch(() => {
    // Se vuelve a intentar al pedir el permiso.
  });
}

/** El projectId de EAS (app.json → extra.eas): Expo lo necesita para dar el token. */
function idProyectoEas(): string | undefined {
  const deConfig = (Constants.expoConfig?.extra?.eas as { projectId?: unknown } | undefined)?.projectId;
  const id = typeof deConfig === 'string' ? deConfig : Constants.easConfig?.projectId;
  return id || undefined;
}

/**
 * Pide a Expo el token push de este teléfono y lo registra en el backend para
 * la sesión actual. Solo tiene sentido con el permiso ya concedido. El backend
 * lo trata como idempotente, así que repetirlo al abrir la app no duplica nada.
 * Devuelve false si aquí no hay push (Expo Go, web o sin projectId). Lanza si
 * Expo o el backend fallan (sin red, emulador sin Google Play).
 */
export async function registrarTokenPush(): Promise<boolean> {
  const projectId = idProyectoEas();
  if (!pushDisponible() || !projectId) return false;
  const { data: token } = await getExpoPushTokenAsync({ projectId });
  await api.peticion<void>(RUTA_TOKENS_PUSH, { metodo: 'POST', cuerpo: { token, plataforma: Platform.OS } });
  return true;
}
