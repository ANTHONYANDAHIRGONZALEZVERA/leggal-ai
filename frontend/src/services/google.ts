import { t } from '@lingui/core/macro';
import { Platform } from 'react-native';

// "Continuar con Google" (F28): abre el selector de cuentas de Google del
// teléfono y devuelve el idToken, que la app solo reenvía al backend
// (POST /auth/google, B32). La app nunca decide quién es la persona.
//
// La librería (@react-native-google-signin/google-signin) es código nativo:
// funciona en una build de desarrollo o de la tienda, no en Expo Go ni en la
// web. Por eso se carga recién al tocar el botón: importarla arriba haría
// caer la app entera en Expo Go.

/** ID del cliente **web** de Google Cloud: el idToken sale emitido para él. */
const ID_CLIENTE_WEB = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '';

export type ResultadoGoogle =
  | { tipo: 'token'; idToken: string }
  /** La persona cerró el selector: no se muestra ningún error. */
  | { tipo: 'cancelado' }
  /** Google no se puede usar aquí; el mensaje explica qué hacer. */
  | { tipo: 'no_disponible'; mensaje: string };

// Getters: el texto se traduce al leerlo, con el idioma elegido en ese momento.
export const MENSAJES_GOOGLE = {
  get sinNativo() {
    return t`Entrar con Google necesita la app instalada (build de desarrollo). En Expo Go usa tu correo.`;
  },
  get web() {
    return t`Entrar con Google está disponible en la app del teléfono. Aquí usa tu correo.`;
  },
  get sinConfigurar() {
    return t`Entrar con Google no está configurado en esta versión. Usa tu correo.`;
  },
  get sinPlayServices() {
    return t`Este teléfono no tiene los servicios de Google Play actualizados.`;
  },
  get configuracion() {
    return t`Google rechazó la configuración de la app. Avísanos para revisarla.`;
  },
  get fallo() {
    return t`No se pudo abrir Google. Inténtalo de nuevo o usa tu correo.`;
  },
};

type Modulo = typeof import('@react-native-google-signin/google-signin');

let configurado = false;

function cargarModulo(): Modulo | null {
  try {
    // require y no import: ver el comentario de arriba (Expo Go).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-google-signin/google-signin') as Modulo;
  } catch {
    return null;
  }
}

/**
 * Abre el selector de cuentas de Google y devuelve el idToken. El ID se puede
 * pasar en las pruebas: Expo copia las EXPO_PUBLIC_ dentro del código al
 * compilar, así que no se pueden cambiar después.
 */
export async function pedirTokenGoogle(idClienteWeb = ID_CLIENTE_WEB): Promise<ResultadoGoogle> {
  if (Platform.OS === 'web') return { tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.web };
  if (!idClienteWeb) return { tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.sinConfigurar };
  const modulo = cargarModulo();
  if (!modulo) return { tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.sinNativo };
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = modulo;

  try {
    if (!configurado) {
      // Solo el idToken: no se piden permisos extra (Drive, contactos...).
      GoogleSignin.configure({ webClientId: idClienteWeb });
      configurado = true;
    }
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Sin esto Google entra directo con la última cuenta usada y la persona
    // no puede elegir otra.
    await GoogleSignin.signOut().catch(() => undefined);
    const respuesta = await GoogleSignin.signIn();
    if (!isSuccessResponse(respuesta)) return { tipo: 'cancelado' };
    const { idToken } = respuesta.data;
    if (!idToken) return { tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.configuracion };
    return { tipo: 'token', idToken };
  } catch (error) {
    if (isErrorWithCode(error)) {
      switch (error.code) {
        case statusCodes.SIGN_IN_CANCELLED:
        case statusCodes.IN_PROGRESS:
          return { tipo: 'cancelado' };
        case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
          return { tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.sinPlayServices };
        // DEVELOPER_ERROR de Android: falta la huella SHA-1 de esta build en
        // la credencial Android de Google Cloud, o el ID web no es del mismo
        // proyecto (docs/procesos/entorno.md).
        case '10':
        case 'DEVELOPER_ERROR':
          return { tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.configuracion };
      }
    }
    return { tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.fallo };
  }
}

/** Al cerrar sesión: que la próxima vez Google vuelva a preguntar la cuenta. */
export async function olvidarCuentaGoogle(): Promise<void> {
  if (Platform.OS === 'web' || !configurado) return;
  await cargarModulo()?.GoogleSignin.signOut().catch(() => undefined);
}
