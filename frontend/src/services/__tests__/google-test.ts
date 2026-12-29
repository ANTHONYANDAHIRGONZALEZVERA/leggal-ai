import { Platform } from 'react-native';

// La librería de Google es nativa y no existe en Jest: se simula con las
// mismas funciones que usa el servicio.
const mockSignIn = jest.fn();
const mockSignOut = jest.fn(async () => null);
const mockHasPlayServices = jest.fn(async () => true);
const mockConfigure = jest.fn();

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: mockConfigure,
    hasPlayServices: mockHasPlayServices,
    signIn: mockSignIn,
    signOut: mockSignOut,
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
  isSuccessResponse: (r: { type: string }) => r.type === 'success',
  isErrorWithCode: (e: unknown) => typeof e === 'object' && e !== null && 'code' in e,
}));

const ID_WEB = '123456789012-abc.apps.googleusercontent.com';

/**
 * El servicio recién cargado (recuerda si ya configuró Google), con el ID web
 * de prueba.
 */
function servicio(idWeb = ID_WEB) {
  let modulo!: typeof import('../google');
  jest.isolateModules(() => {
    // Los mensajes se traducen al leerlos: el Lingui aislado necesita su idioma.
    require('../idioma');
    modulo = require('../google');
  });
  return { ...modulo, pedirTokenGoogle: () => modulo.pedirTokenGoogle(idWeb) };
}

const conCodigo = (code: string) => Object.assign(new Error(code), { code });

beforeEach(() => {
  jest.clearAllMocks();
  mockSignIn.mockReset();
  Platform.OS = 'android';
});

// F28: el selector de cuentas de Google y sus fallas, sin red ni teléfono.
describe('pedirTokenGoogle', () => {
  test('configura el ID web, deja elegir la cuenta y devuelve el idToken', async () => {
    mockSignIn.mockResolvedValue({ type: 'success', data: { idToken: 'id-token' } });
    const { pedirTokenGoogle } = servicio();

    await expect(pedirTokenGoogle()).resolves.toEqual({ tipo: 'token', idToken: 'id-token' });
    expect(mockConfigure).toHaveBeenCalledWith({ webClientId: ID_WEB });
    // mockSignOut antes de mockSignIn: si no, Google entra con la última cuenta sin preguntar.
    expect(mockSignOut.mock.invocationCallOrder[0]).toBeLessThan(mockSignIn.mock.invocationCallOrder[0]);
  });

  test('configura una sola vez aunque se toque el botón varias veces', async () => {
    mockSignIn.mockResolvedValue({ type: 'success', data: { idToken: 't' } });
    const { pedirTokenGoogle } = servicio();
    await pedirTokenGoogle();
    await pedirTokenGoogle();
    expect(mockConfigure).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['cerrar el selector', () => mockSignIn.mockResolvedValue({ type: 'cancelled', data: null })],
    ['cancelar (código)', () => mockSignIn.mockRejectedValue(conCodigo('SIGN_IN_CANCELLED'))],
    ['otro inicio en curso', () => mockSignIn.mockRejectedValue(conCodigo('IN_PROGRESS'))],
  ])('%s: cancelado, sin error que mostrar', async (_caso, preparar) => {
    preparar();
    await expect(servicio().pedirTokenGoogle()).resolves.toEqual({ tipo: 'cancelado' });
  });

  test.each([
    ['sin servicios de Google Play', 'PLAY_SERVICES_NOT_AVAILABLE', 'sinPlayServices'],
    ['DEVELOPER_ERROR (falta la SHA-1)', '10', 'configuracion'],
    ['cualquier otra falla', 'NETWORK_ERROR', 'fallo'],
  ] as const)('%s: mensaje para la persona', async (_caso, codigo, mensaje) => {
    mockSignIn.mockRejectedValue(conCodigo(codigo));
    const { pedirTokenGoogle, MENSAJES_GOOGLE } = servicio();
    await expect(pedirTokenGoogle()).resolves.toEqual({ tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE[mensaje] });
  });

  test('sin idToken en la respuesta (webClientId mal puesto): error de configuración', async () => {
    mockSignIn.mockResolvedValue({ type: 'success', data: { idToken: null } });
    const { pedirTokenGoogle, MENSAJES_GOOGLE } = servicio();
    await expect(pedirTokenGoogle()).resolves.toEqual({
      tipo: 'no_disponible',
      mensaje: MENSAJES_GOOGLE.configuracion,
    });
  });

  test('sin EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID no abre Google', async () => {
    const { pedirTokenGoogle, MENSAJES_GOOGLE } = servicio('');
    await expect(pedirTokenGoogle()).resolves.toEqual({
      tipo: 'no_disponible',
      mensaje: MENSAJES_GOOGLE.sinConfigurar,
    });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  test('en la web no abre Google (la librería gratuita no la soporta)', async () => {
    Platform.OS = 'web';
    const { pedirTokenGoogle, MENSAJES_GOOGLE } = servicio();
    await expect(pedirTokenGoogle()).resolves.toEqual({ tipo: 'no_disponible', mensaje: MENSAJES_GOOGLE.web });
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  test('en Expo Go (sin el módulo nativo) no se cae: avisa que hace falta la build', async () => {
    jest.resetModules();
    jest.doMock('@react-native-google-signin/google-signin', () => {
      throw new Error("TurboModuleRegistry.getEnforcing(...): 'RNGoogleSignin' could not be found");
    });
    require('../idioma');
    const modulo: typeof import('../google') = require('../google');
    await expect(modulo.pedirTokenGoogle(ID_WEB)).resolves.toEqual({
      tipo: 'no_disponible',
      mensaje: modulo.MENSAJES_GOOGLE.sinNativo,
    });
  });
});
