// Preparación común de todas las pruebas del frontend.
import { setUpTests } from 'react-native-reanimated';
import { configure } from '@testing-library/react-native';

// Activa el español (services/idioma.ts lo hace al cargarse): las pruebas de
// una pantalla suelta no pasan por la raíz que activa el idioma.
import '@/services/idioma';

// findBy y waitFor esperan 1 s por defecto. Con la PC cargada (las 66 suites
// en paralelo) a veces no alcanzaba y fallaban pruebas sueltas que solas
// pasan (también le pasó a Joel en la #73). 5 s solo se usan si hace falta:
// una prueba que pasa no tarda más.
configure({ asyncUtilTimeout: 5000 });
// Y cada prueba puede durar hasta 20 s (antes 5 s): una con varias esperas
// no debe cortarse a la mitad por la misma lentitud.
jest.setTimeout(20_000);

// Reanimated corre sus animaciones en el hilo de UI del teléfono, que no existe
// en Jest. Su resolver (en package.json) carga la versión en JavaScript y esto
// agrega sus utilidades de prueba (por ejemplo, leer estilos animados).
setUpTests();

// Gesture Handler (además de su jestSetup, en package.json) pide al cargarse
// el hilo de UI de Worklets, que en Jest no existe y lanza un error al
// terminar la prueba. Se le da uno vacío; lo demás de Worklets queda igual.
jest.mock('react-native-worklets', () => ({
  ...jest.requireActual('react-native-worklets'),
  getUIRuntimeHolder: () => ({}),
}));

// Las decoraciones pesadas esperan a que termine la transición de pantalla
// (components/use-tras-transicion.ts). En Jest no hay transiciones: se dibujan
// enseguida. El hook se prueba aparte con su versión real.
jest.mock('@/components/use-tras-transicion', () => ({
  ...jest.requireActual('@/components/use-tras-transicion'),
  useTrasTransicion: () => true,
}));

// Red (NetInfo): en Jest no hay módulo nativo; por defecto hay conexión.
jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));

// Micrófono (expo-audio): en Jest no hay módulo nativo. Por defecto el permiso
// todavía se puede pedir; cada prueba cambia la respuesta si necesita otra.
jest.mock('expo-audio', () => {
  // Grabadora falsa: siempre la misma (como el hook real) y con lo que cada
  // prueba necesite cambiar (duración, medidor).
  type MockGrabadora = {
    uri: string | null;
    duracion: number;
    metering: number;
    prepareToRecordAsync: jest.Mock;
    record: jest.Mock;
    stop: jest.Mock;
    getStatus: jest.Mock;
  };
  const grabadora: MockGrabadora = {
    uri: null,
    duracion: 3000,
    metering: -20,
    prepareToRecordAsync: jest.fn(async () => undefined),
    record: jest.fn(() => {
      grabadora.uri = 'grabacion.m4a';
    }),
    stop: jest.fn(async () => undefined),
    getStatus: jest.fn(() => ({ durationMillis: grabadora.duracion, metering: grabadora.metering })),
  };
  return {
    RecordingPresets: { HIGH_QUALITY: {} },
    setAudioModeAsync: jest.fn(async () => undefined),
    useAudioRecorder: () => grabadora,
    __grabadora: grabadora,
    getRecordingPermissionsAsync: jest.fn(async () => ({
      granted: false,
      canAskAgain: true,
      status: 'undetermined',
      expires: 'never',
    })),
    requestRecordingPermissionsAsync: jest.fn(async () => ({
      granted: true,
      canAskAgain: true,
      status: 'granted',
      expires: 'never',
    })),
  };
});

// Lectura en voz alta: no suena; cada prueba termina la lectura con onDone.
jest.mock('expo-speech', () => ({
  speak: jest.fn(),
  stop: jest.fn(async () => undefined),
  getAvailableVoicesAsync: jest.fn(async () => []),
}));

// Las pruebas leen los textos en español (el original): el "celular" de Jest
// está en español. Una prueba puede cambiarlo para probar el inglés.
jest.mock('expo-localization', () => ({ getLocales: jest.fn(() => [{ languageCode: 'es', languageTag: 'es-EC' }]) }));

// Las decoraciones se pausan cuando su pantalla no está al frente
// (components/use-en-pausa.ts). En Jest se renderizan sin navegación: se toma
// como pantalla al frente. El hook se prueba aparte con su versión real.
jest.mock('@/components/use-en-pausa', () => ({
  useEnPausa: (pausada = false) => pausada,
}));

// El almacén cifrado del teléfono no existe en Jest: se reemplaza por uno en
// memoria con las mismas funciones. Las pruebas lo vacían con __vaciar().
jest.mock('expo-secure-store', () => {
  const datos = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (clave: string) => datos.get(clave) ?? null),
    setItemAsync: jest.fn(async (clave: string, valor: string) => {
      datos.set(clave, valor);
    }),
    deleteItemAsync: jest.fn(async (clave: string) => {
      datos.delete(clave);
    }),
    __vaciar: () => datos.clear(),
  };
});

// Los archivos de la app (historial del asistente) no existen en Jest: cada
// archivo es una entrada en memoria. Las pruebas los ven con __archivos.
jest.mock('expo-file-system', () => {
  const archivos = new Map<string, string>();
  class File {
    uri: string;
    constructor(...partes: (string | { uri: string })[]) {
      this.uri = partes.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return archivos.has(this.uri);
    }
    async text() {
      return archivos.get(this.uri) ?? '';
    }
    async base64() {
      return 'QXVkaW8gZGUgcHJ1ZWJh';
    }
    async write(contenido: string) {
      archivos.set(this.uri, contenido);
    }
    delete() {
      archivos.delete(this.uri);
    }
  }
  return { File, Paths: { document: { uri: 'documentos' } }, __archivos: archivos };
});

// @expo/ui dibuja vistas nativas (SwiftUI / Compose) que en Jest quedan como
// cajas vacías sin texto. Se reemplaza por equivalentes simples: la hoja
// muestra su contenido solo si está abierta y los botones se pueden tocar.
jest.mock('@expo/ui', () => {
  const { createElement } = require('react');
  const { Pressable, Text, View } = require('react-native');
  const Contenedor = ({ children }: { children?: unknown }) => createElement(View, null, children);
  return {
    // El tema que recibe la parte nativa queda a la vista de las pruebas.
    Host: ({ colorScheme, children }: { colorScheme?: string; children?: unknown }) =>
      createElement(View, { testID: colorScheme ? `host-${colorScheme}` : undefined }, children),
    Column: Contenedor,
    Row: Contenedor,
    Text: ({ children }: { children?: string }) => createElement(Text, null, children),
    BottomSheet: ({ isPresented, children }: { isPresented: boolean; children?: unknown }) =>
      isPresented ? createElement(View, { testID: 'hoja' }, children) : null,
    // El nombre del botón es siempre `label`, aunque dibuje otro contenido (la marca ✓).
    Button: ({ label, onPress, children }: { label: string; onPress?: () => void; children?: unknown }) =>
      createElement(
        Pressable,
        { accessibilityRole: 'button', accessibilityLabel: label, onPress },
        children ?? createElement(Text, null, label),
      ),
  };
});

// Selector de archivos (expo-document-picker): sin módulo nativo en Jest. Por
// defecto la persona cancela; cada prueba le da el archivo que necesita.
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));

// Selector de fecha nativo de @expo/ui: en Jest es un botón que elige la
// fecha que la prueba deje en `globalThis.__fechaElegida` (o la misma).
jest.mock('@expo/ui/community/datetime-picker', () => {
  const { createElement } = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    DateTimePicker: ({
      value,
      mode,
      onValueChange,
    }: {
      value: Date;
      mode: string;
      onValueChange: (e: unknown, d: Date) => void;
    }) =>
      createElement(
        Pressable,
        {
          accessibilityRole: 'button',
          onPress: () => onValueChange({}, (globalThis as { __fechaElegida?: Date }).__fechaElegida ?? value),
        },
        createElement(Text, null, `Confirmar ${mode === 'time' ? 'hora' : 'fecha'}`),
      ),
  };
});
