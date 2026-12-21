import { ExecutionEnvironment } from 'expo-constants';

import { leerConfigApi, permiteSimulada } from '../config';

describe('leerConfigApi', () => {
  describe('en desarrollo', () => {
    it('sin URL usa la API simulada', () => {
      expect(leerConfigApi({}, true).usarMock).toBe(true);
    });

    it('con URL usa el backend real, salvo que pida la simulada', () => {
      const url = 'http://192.168.1.20:3000';
      expect(leerConfigApi({ EXPO_PUBLIC_API_URL: url }, true).usarMock).toBe(false);
      expect(leerConfigApi({ EXPO_PUBLIC_API_URL: url, EXPO_PUBLIC_API_MOCK: 'true' }, true).usarMock).toBe(true);
    });
  });

  describe('fuera de desarrollo (versión publicada)', () => {
    it('sin URL falla con un mensaje claro en vez de usar la simulada', () => {
      expect(() => leerConfigApi({}, false)).toThrow('Falta EXPO_PUBLIC_API_URL');
      expect(() => leerConfigApi({ EXPO_PUBLIC_API_URL: '   ' }, false)).toThrow('Falta EXPO_PUBLIC_API_URL');
    });

    it('no acepta la API simulada aunque haya URL', () => {
      expect(() => leerConfigApi({ EXPO_PUBLIC_API_URL: 'https://api.leggal.ai', EXPO_PUBLIC_API_MOCK: 'true' }, false)).toThrow(
        'EXPO_PUBLIC_API_MOCK=true',
      );
    });

    it('exige HTTPS', () => {
      expect(() => leerConfigApi({ EXPO_PUBLIC_API_URL: 'http://api.leggal.ai' }, false)).toThrow('https://');
    });

    it('con URL HTTPS usa el backend real', () => {
      const config = leerConfigApi({ EXPO_PUBLIC_API_URL: 'https://api.leggal.ai' }, false);
      expect(config).toMatchObject({ urlBase: 'https://api.leggal.ai', usarMock: false, verificarCorreo: false });
    });
  });
});

test('la API simulada solo se permite en desarrollo o dentro de Expo Go, nunca en un APK', () => {
  expect(permiteSimulada(true, ExecutionEnvironment.Bare)).toBe(true);
  expect(permiteSimulada(false, ExecutionEnvironment.StoreClient)).toBe(true);
  expect(permiteSimulada(false, ExecutionEnvironment.Standalone)).toBe(false);
  expect(permiteSimulada(false, ExecutionEnvironment.Bare)).toBe(false);
});
