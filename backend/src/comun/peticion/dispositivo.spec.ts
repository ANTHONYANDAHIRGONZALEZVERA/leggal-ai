import {
  DISPOSITIVO_DESCONOCIDO,
  detectarDispositivo,
  LARGO_MAXIMO_NAVEGADOR,
  LARGO_MAXIMO_USER_AGENT,
} from './dispositivo';

// Cabeceras reales de cada cliente (copiadas de las herramientas de
// desarrollo de cada navegador y de la app en Expo).
const UA = {
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  // Chrome congela el UA en Android: siempre "Android 10; K".
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  chromeIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  firefoxLinux:
    'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  samsungAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  chromebook:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  // fetch de React Native: okhttp en Android, CFNetwork en iOS.
  appAndroid: 'okhttp/4.12.0',
  appIos: 'LeggalAI/1 CFNetwork/1568.200.51 Darwin/24.1.0',
  expoGoIos: 'Exponent/2.32.11 CFNetwork/1568.200.51 Darwin/24.1.0',
};

const CH_CHROME =
  '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"';

describe('detectarDispositivo', () => {
  it('sin cabeceras: desconocido, sin fallar', () => {
    expect(detectarDispositivo({})).toEqual(DISPOSITIVO_DESCONOCIDO);
  });

  describe('Client Hints (navegadores Chromium)', () => {
    it('Chrome en Windows: plataforma, móvil y marca salen de las Client Hints', () => {
      expect(
        detectarDispositivo({
          'user-agent': UA.chromeWindows,
          'sec-ch-ua': CH_CHROME,
          'sec-ch-ua-platform': '"Windows"',
          'sec-ch-ua-mobile': '?0',
        }),
      ).toEqual({
        plataforma: 'windows',
        cliente: 'navegador',
        movil: false,
        navegador: 'Chrome 131',
        fuente: 'client-hints',
        userAgent: UA.chromeWindows,
      });
    });

    it('Chrome en Android: el UA congelado no importa, manda sec-ch-ua-mobile', () => {
      expect(
        detectarDispositivo({
          'user-agent': UA.chromeAndroid,
          'sec-ch-ua': CH_CHROME,
          'sec-ch-ua-platform': '"Android"',
          'sec-ch-ua-mobile': '?1',
        }),
      ).toMatchObject({
        plataforma: 'android',
        cliente: 'navegador',
        movil: true,
        navegador: 'Chrome 131',
        fuente: 'client-hints',
      });
    });

    it('Edge: la marca concreta gana a "Chromium" y se quita "Microsoft"', () => {
      expect(
        detectarDispositivo({
          'user-agent': UA.edgeWindows,
          'sec-ch-ua':
            '"Microsoft Edge";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
          'sec-ch-ua-platform': '"Windows"',
        }).navegador,
      ).toBe('Edge 131');
    });

    it('solo marcas de relleno y Chromium: queda Chromium', () => {
      expect(
        detectarDispositivo({
          'sec-ch-ua': '"Chromium";v="130", "Not?A_Brand";v="99"',
        }).navegador,
      ).toBe('Chromium 130');
    });

    it('plataforma desconocida en las Client Hints: completa con el User-Agent', () => {
      expect(
        detectarDispositivo({
          'user-agent': UA.chromebook,
          'sec-ch-ua-platform': '"Fuchsia"',
        }),
      ).toMatchObject({ plataforma: 'chromeos', fuente: 'user-agent' });
    });
  });

  describe('User-Agent', () => {
    it.each([
      ['Safari en iPhone', UA.safariIphone, 'ios', true, 'Safari 18'],
      ['Chrome en iPhone', UA.chromeIphone, 'ios', true, 'Chrome 131'],
      ['Safari en Mac', UA.safariMac, 'macos', false, 'Safari 18'],
      ['Firefox en Linux', UA.firefoxLinux, 'linux', false, 'Firefox 133'],
      [
        'Samsung Internet',
        UA.samsungAndroid,
        'android',
        true,
        'Samsung Internet 26',
      ],
      ['Edge sin Client Hints', UA.edgeWindows, 'windows', false, 'Edge 131'],
      ['Chromebook', UA.chromebook, 'chromeos', false, 'Chrome 131'],
    ])('%s', (_caso, userAgent, plataforma, movil, navegador) => {
      expect(detectarDispositivo({ 'user-agent': userAgent })).toEqual({
        plataforma,
        cliente: 'navegador',
        movil,
        navegador,
        fuente: 'user-agent',
        userAgent,
      });
    });

    it.each([
      ['app en Android (okhttp)', UA.appAndroid, 'android'],
      ['app en iOS (CFNetwork)', UA.appIos, 'ios'],
      ['Expo Go en iOS', UA.expoGoIos, 'ios'],
    ])(
      '%s: cliente app, móvil y sin navegador',
      (_caso, userAgent, plataforma) => {
        expect(detectarDispositivo({ 'user-agent': userAgent })).toMatchObject({
          plataforma,
          cliente: 'app',
          movil: true,
          navegador: null,
          fuente: 'user-agent',
        });
      },
    );

    it(`recorta el User-Agent a ${LARGO_MAXIMO_USER_AGENT} caracteres`, () => {
      const largo = `${UA.firefoxLinux} ${'x'.repeat(1000)}`;
      expect(
        detectarDispositivo({ 'user-agent': largo }).userAgent,
      ).toHaveLength(LARGO_MAXIMO_USER_AGENT);
    });

    it(`Sec-CH-UA con marca o versión enorme: el navegador no pasa de ${LARGO_MAXIMO_NAVEGADOR} caracteres`, () => {
      const enorme = 'x'.repeat(8000);
      const version = '9'.repeat(8000);
      for (const marcas of [
        `"${enorme}";v="131", "Not_A Brand";v="24"`,
        `"Google Chrome";v="${version}", "Chromium";v="${version}"`,
        `"${enorme}";v="${version}"`,
      ]) {
        const { navegador } = detectarDispositivo({
          'sec-ch-ua': marcas,
          'sec-ch-ua-platform': '"Windows"',
        });
        expect(navegador).not.toBeNull();
        expect(navegador!.length).toBeLessThanOrEqual(LARGO_MAXIMO_NAVEGADOR);
      }
      // Con versión enorme se conserva el nombre: sigue siendo útil.
      expect(
        detectarDispositivo({
          'sec-ch-ua': `"Google Chrome";v="${version}"`,
        }).navegador,
      ).toMatch(/^Chrome 9+$/);
    });

    it(`User-Agent enorme (16 KB) se recorta antes de evaluarlo: rápido y dentro del límite`, () => {
      // Hecho para que la expresión de Safari recorra la cadena una y otra vez.
      const malicioso = `Mozilla/5.0 ${'Version/1'.repeat(1800)}`;
      const inicio = performance.now();
      for (let i = 0; i < 20; i++) {
        const resultado = detectarDispositivo({ 'user-agent': malicioso });
        expect(resultado.userAgent).toHaveLength(LARGO_MAXIMO_USER_AGENT);
        expect(resultado.cliente).toBe('navegador');
      }
      // 20 llamadas sobre 256 caracteres: milisegundos. Sin el recorte, cada
      // una recorría los 16 KB.
      expect(performance.now() - inicio).toBeLessThan(200);
    });

    it('cabecera repetida: usa la primera', () => {
      expect(
        detectarDispositivo({
          'user-agent': [UA.safariMac, UA.firefoxLinux] as unknown as string,
        }).plataforma,
      ).toBe('macos');
    });
  });

  describe('X-Dispositivo (solo respaldo)', () => {
    it.each([
      ['android', 'android', 'app', true],
      [' iOS ', 'ios', 'app', true],
    ])(
      'sin User-Agent útil, "%s" da la plataforma',
      (valor, plataforma, cliente, movil) => {
        expect(
          detectarDispositivo({
            'user-agent': 'curl/8.9.1',
            'x-dispositivo': valor,
          }),
        ).toMatchObject({
          plataforma,
          cliente,
          movil,
          fuente: 'x-dispositivo',
        });
      },
    );

    it('"web" solo dice que es un navegador', () => {
      expect(detectarDispositivo({ 'x-dispositivo': 'web' })).toMatchObject({
        plataforma: 'desconocida',
        cliente: 'navegador',
        fuente: 'ninguna',
      });
    });

    it('no pisa lo que dicen las cabeceras nativas', () => {
      expect(
        detectarDispositivo({
          'user-agent': UA.chromeWindows,
          'x-dispositivo': 'android',
        }),
      ).toMatchObject({
        plataforma: 'windows',
        cliente: 'navegador',
        fuente: 'user-agent',
      });
    });

    it('un valor que no es de la app se ignora', () => {
      expect(detectarDispositivo({ 'x-dispositivo': 'android/1.0.0' })).toEqual(
        DISPOSITIVO_DESCONOCIDO,
      );
    });
  });
});
