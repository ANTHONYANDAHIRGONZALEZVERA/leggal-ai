import { isRunningInExpoGo } from 'expo';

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
    /**
     * "Revisa tu correo" (B27) antes del onboarding. Con la API simulada siempre;
     * con el backend real solo si EXPO_PUBLIC_VERIFICAR_CORREO=true.
     */
    verificarCorreo: usarMock || entorno.EXPO_PUBLIC_VERIFICAR_CORREO === 'true',
    /** Tiempo máximo de espera de cada petición. */
    limiteMs: 15_000,
  } as const;
}

/**
 * Expo Go nunca es la app publicada. Ahí también vale la API simulada con
 * `npm run rapido` (JavaScript de producción), para medir la velocidad real
 * sin backend. Un APK o la tienda siguen exigiendo la dirección del backend.
 * Se pregunta al módulo nativo de Expo Go (`isRunningInExpoGo`): en el
 * emulador, `Constants.executionEnvironment` no lo reconocía fuera de
 * desarrollo y la app se cerraba al abrir.
 */
export const permiteSimulada = (desarrollo: boolean, enExpoGo: boolean) => desarrollo || enExpoGo;

// Cada variable se nombra completa: Expo solo copia en la app las que aparecen
// escritas así (process.env.EXPO_PUBLIC_…), no un process.env recorrido.
export const configApi = leerConfigApi(
  {
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_API_MOCK: process.env.EXPO_PUBLIC_API_MOCK,
    EXPO_PUBLIC_VERIFICAR_CORREO: process.env.EXPO_PUBLIC_VERIFICAR_CORREO,
  },
  permiteSimulada(__DEV__, isRunningInExpoGo()),
);
