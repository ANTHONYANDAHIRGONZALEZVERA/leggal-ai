import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from '@/services/api';

import { CANAL_AVISOS } from '../permiso';

// Avisos push: manejador, canal de Android y registro del token en el backend.
// El sistema, Expo Go y la API se reemplazan por dobles.
jest.mock('expo', () => ({ isRunningInExpoGo: jest.fn(() => false) }));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'proyecto-eas' } } }, easConfig: null },
}));
jest.mock('expo-notifications', () => ({
  getExpoPushTokenAsync: jest.fn(async () => ({ type: 'expo', data: 'ExponentPushToken[abc123]' })),
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  AndroidImportance: { HIGH: 5 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
}));
jest.mock('@/services/api', () => ({ api: { peticion: jest.fn(async () => undefined) } }));

const sistema = jest.mocked(Notifications);
const peticion = jest.mocked(api.peticion);
const enExpoGo = jest.mocked(isRunningInExpoGo);
const constantes = Constants as unknown as { expoConfig: { extra: { eas: { projectId?: string } } } };

/** Cada prueba con el módulo recién cargado (configurarNotificaciones se hace una sola vez). */
function cargar() {
  let modulo!: typeof import('../push');
  jest.isolateModules(() => {
    modulo = require('../push');
  });
  return modulo;
}

beforeEach(() => {
  jest.clearAllMocks();
  enExpoGo.mockReturnValue(false);
  constantes.expoConfig.extra.eas.projectId = 'proyecto-eas';
  jest.replaceProperty(Platform, 'OS', 'android');
});

describe('pushDisponible', () => {
  test.each([
    ['android', false, true],
    ['ios', false, true],
    ['android', true, false],
    ['ios', true, false],
    ['web', false, false],
  ] as const)('%s, Expo Go=%s → %s', (os, expoGo, esperado) => {
    jest.replaceProperty(Platform, 'OS', os);
    enExpoGo.mockReturnValue(expoGo);
    expect(cargar().pushDisponible()).toBe(esperado);
  });
});

describe('configurarNotificaciones', () => {
  test('muestra los avisos con la app abierta y crea el canal de Android, sin pedir permiso', async () => {
    cargar().configurarNotificaciones();

    const { handleNotification } = sistema.setNotificationHandler.mock.calls[0][0]!;
    await expect(handleNotification({} as never)).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
    expect(sistema.setNotificationChannelAsync).toHaveBeenCalledWith(CANAL_AVISOS, expect.objectContaining({ name: 'Avisos' }));
  });

  test('también en Expo Go (los avisos locales funcionan ahí)', () => {
    enExpoGo.mockReturnValue(true);
    cargar().configurarNotificaciones();
    expect(sistema.setNotificationHandler).toHaveBeenCalledTimes(1);
  });

  test('una sola vez, aunque se llame de nuevo', () => {
    const { configurarNotificaciones } = cargar();
    configurarNotificaciones();
    configurarNotificaciones();
    expect(sistema.setNotificationHandler).toHaveBeenCalledTimes(1);
  });

  test('en iOS no crea canales; en la web no hace nada', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    cargar().configurarNotificaciones();
    expect(sistema.setNotificationChannelAsync).not.toHaveBeenCalled();

    jest.replaceProperty(Platform, 'OS', 'web');
    cargar().configurarNotificaciones();
    expect(sistema.setNotificationHandler).toHaveBeenCalledTimes(1);
  });

  test('si el sistema falla, no lanza (la app tiene que abrir igual)', async () => {
    sistema.setNotificationHandler.mockImplementationOnce(() => {
      throw new Error('sin módulo nativo');
    });
    sistema.setNotificationChannelAsync.mockRejectedValueOnce(new Error('falla'));
    expect(() => cargar().configurarNotificaciones()).not.toThrow();
    await Promise.resolve();
  });
});

describe('registrarTokenPush', () => {
  test('pide el token con el projectId de EAS y lo registra con la plataforma', async () => {
    const { registrarTokenPush, RUTA_TOKENS_PUSH } = cargar();

    await expect(registrarTokenPush()).resolves.toBe(true);

    expect(sistema.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'proyecto-eas' });
    expect(peticion).toHaveBeenCalledWith(RUTA_TOKENS_PUSH, {
      metodo: 'POST',
      cuerpo: { token: 'ExponentPushToken[abc123]', plataforma: 'android' },
    });
  });

  test('en Expo Go no pide el token (en Android lanzaría) ni llama al backend', async () => {
    enExpoGo.mockReturnValue(true);
    await expect(cargar().registrarTokenPush()).resolves.toBe(false);
    expect(sistema.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(peticion).not.toHaveBeenCalled();
  });

  test('sin projectId de EAS no lo intenta', async () => {
    constantes.expoConfig.extra.eas.projectId = undefined;
    await expect(cargar().registrarTokenPush()).resolves.toBe(false);
    expect(sistema.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  test('si Expo no da el token (sin red, emulador sin Google Play), lanza y no llama al backend', async () => {
    sistema.getExpoPushTokenAsync.mockRejectedValueOnce(new Error('SERVICE_NOT_AVAILABLE'));
    await expect(cargar().registrarTokenPush()).rejects.toThrow('SERVICE_NOT_AVAILABLE');
    expect(peticion).not.toHaveBeenCalled();
  });
});
