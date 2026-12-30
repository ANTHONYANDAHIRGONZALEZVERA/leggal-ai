import { t } from '@lingui/core/macro';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

import { avisar } from '@/services/avisos';

/**
 * Correo de soporte. Provisional: lo confirma ACCONS junto con la política
 * (F20). Al cambiarlo, también en docs/pruebas/frontend.md.
 */
export const CORREO_SOPORTE = 'soporte@leggal.ai';

export const versionApp = () => Constants.expoConfig?.version ?? 'desconocida';

/** Abre la app de correo con el mensaje listo. Si no hay ninguna, dice a dónde escribir. */
async function escribir(asunto: string, cuerpo: string) {
  const url = `mailto:${CORREO_SOPORTE}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
  try {
    await Linking.openURL(url);
  } catch {
    avisar(t`No encontramos una app de correo. Escríbenos a ${CORREO_SOPORTE}`, 'error');
  }
}

export const escribirASoporte = () => escribir(t`Ayuda con Leggal AI`, '');

/**
 * "Reportar un problema": el correo ya lleva la versión, el sistema y, si
 * viene de "Algo salió mal", el código del error. No lleva datos personales.
 */
export function reportarProblema(codigo?: string) {
  const detalles = [
    t`Versión: ${versionApp()}`,
    t`Sistema: ${[Platform.OS, Platform.Version].filter(Boolean).join(' ')}`,
    codigo && t`Código: ${codigo}`,
  ]
    .filter(Boolean)
    .join('\n');
  return escribir(t`Reportar un problema`, t`Cuéntanos qué pasó:\n\n\n---\n${detalles}`);
}
