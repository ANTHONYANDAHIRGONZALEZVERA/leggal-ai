import { act, renderHook } from '@testing-library/react-native';

import { ESPERA_MAXIMA_TRANSICION_MS } from '../use-tras-transicion';

// jest.setup.ts lo reemplaza para el resto de pruebas; aquí se usa el real.
const { useTrasTransicion } = jest.requireActual<typeof import('../use-tras-transicion')>('../use-tras-transicion');

type Oyente = (evento: { data?: { closing?: boolean } }) => void;
const mockOyentes: Record<string, Oyente> = {};
const mockQuitar = jest.fn();
jest.mock('expo-router', () => ({
  useNavigation: () => ({
    addListener: (evento: string, oyente: Oyente) => {
      mockOyentes[evento] = oyente;
      return mockQuitar;
    },
  }),
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

// Las decoraciones pesadas se dibujan cuando la pantalla terminó de entrar.
describe('useTrasTransicion', () => {
  test('espera a que termine la transición de entrada', async () => {
    const { result } = await renderHook(() => useTrasTransicion());
    expect(result.current).toBe(false);

    await act(() => mockOyentes.transitionEnd({ data: { closing: false } }));

    expect(result.current).toBe(true);
  });

  test('el fin de la transición de salida no cuenta', async () => {
    const { result } = await renderHook(() => useTrasTransicion());

    await act(() => mockOyentes.transitionEnd({ data: { closing: true } }));

    expect(result.current).toBe(false);
  });

  test('sin aviso (primera pantalla, pestañas), igual se dibuja al poco tiempo', async () => {
    const { result } = await renderHook(() => useTrasTransicion());

    await act(() => jest.advanceTimersByTime(ESPERA_MAXIMA_TRANSICION_MS - 1));
    expect(result.current).toBe(false);
    await act(() => jest.advanceTimersByTime(1));

    expect(result.current).toBe(true);
  });

  test('al terminar deja de escuchar y apaga su reloj de respaldo', async () => {
    const apagar = jest.spyOn(globalThis, 'clearTimeout');
    const { result } = await renderHook(() => useTrasTransicion());

    await act(() => mockOyentes.transitionEnd({ data: { closing: false } }));

    expect(result.current).toBe(true);
    expect(mockQuitar).toHaveBeenCalled();
    expect(apagar).toHaveBeenCalled();
    apagar.mockRestore();
  });
});
