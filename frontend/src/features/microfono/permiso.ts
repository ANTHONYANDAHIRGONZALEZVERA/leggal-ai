import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';

// Permiso de micrófono (Inicio): se pide solo la primera vez que la persona
// toca el micrófono, no antes. Pedirlo funciona en Expo Go.

/** Estado del permiso: ya dado, se puede pedir, o solo desde Ajustes. */
export type PermisoMicrofono = 'concedido' | 'preguntar' | 'bloqueado';

type Respuesta = Awaited<ReturnType<typeof getRecordingPermissionsAsync>>;

function aPermiso({ granted, canAskAgain }: Respuesta): PermisoMicrofono {
  if (granted) return 'concedido';
  return canAskAgain ? 'preguntar' : 'bloqueado';
}

/** Consulta el permiso sin mostrar nada. */
export async function consultarPermisoMicrofono(): Promise<PermisoMicrofono> {
  return aPermiso(await getRecordingPermissionsAsync());
}

/** Muestra el aviso del sistema para el micrófono (si todavía se puede pedir). */
export async function pedirPermisoMicrofono(): Promise<PermisoMicrofono> {
  return aPermiso(await requestRecordingPermissionsAsync());
}
