// Configuración de la conexión con el backend. Las variables EXPO_PUBLIC_ se
// copian dentro de la app al compilar: nunca deben llevar secretos.

type Entorno = Record<string, string | undefined>;

/**
 * Lee la configuración y la valida. Separada del módulo para poder probarla
 * con otro entorno y fuera de desarrollo.
 *
 * En desarrollo, sin URL se usa la API simulada: así la app funciona recién
 * clonada, sin backend ni archivo .env. En una versión publicada eso sería un
 * error silencioso (la app "funciona" con datos inventados y hasta deja entrar
 * con la cuenta de prueba), así que ahí falla al arrancar con un mensaje claro.
 */
export function leerConfigApi(entorno: Entorno, desarrollo: boolean) {
  const urlBase = (entorno.EXPO_PUBLIC_API_URL ?? '').trim();
  const pideMock = entorno.EXPO_PUBLIC_API_MOCK === 'true';
  const modoDemo = entorno.EXPO_PUBLIC_MODO_DEMO === 'true';

  // Modo demostración: un APK de prueba (perfil "preview" de eas.json) que
  // funciona solo con la API simulada, para presentar sin backend. Nunca lleva
  // URL: así una versión de producción, que siempre la tiene, no puede quedar
  // en modo demo por error.
  if (modoDemo) {
    if (urlBase !== '') {
      throw new Error('EXPO_PUBLIC_MODO_DEMO=true no se combina con EXPO_PUBLIC_API_URL: el modo demo no usa backend.');
    }
    return { urlBase: '', usarMock: true, modoDemo: true, verificarCorreo: true, limiteMs: 15_000 } as const;
  }

  if (!desarrollo) {
    if (pideMock) {
      throw new Error('EXPO_PUBLIC_API_MOCK=true no se permite fuera de desarrollo: la app usaría datos simulados.');
    }
    if (urlBase === '') {
      throw new Error('Falta EXPO_PUBLIC_API_URL: una versión publicada necesita la dirección del backend.');
    }
    // Los tokens viajan en cada petición: fuera de desarrollo, solo HTTPS.
    if (!urlBase.startsWith('https://')) {
      throw new Error('EXPO_PUBLIC_API_URL debe empezar con https:// fuera de desarrollo.');
    }
  }

  const usarMock = pideMock || urlBase === '';
  return {
    urlBase,
    usarMock,
    modoDemo: false,
    /**
     * "Revisa tu correo" (B27) antes del onboarding. Con la API simulada siempre;
     * con el backend real solo si EXPO_PUBLIC_VERIFICAR_CORREO=true.
     */
    verificarCorreo: usarMock || entorno.EXPO_PUBLIC_VERIFICAR_CORREO === 'true',
    /** Tiempo máximo de espera de cada petición. */
    limiteMs: 15_000,
  } as const;
}

// Cada variable se nombra completa: Expo solo copia en la app las que aparecen
// escritas así (process.env.EXPO_PUBLIC_…), no un process.env recorrido.
export const configApi = leerConfigApi(
  {
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_API_MOCK: process.env.EXPO_PUBLIC_API_MOCK,
    EXPO_PUBLIC_VERIFICAR_CORREO: process.env.EXPO_PUBLIC_VERIFICAR_CORREO,
    EXPO_PUBLIC_MODO_DEMO: process.env.EXPO_PUBLIC_MODO_DEMO,
  },
  __DEV__,
);
