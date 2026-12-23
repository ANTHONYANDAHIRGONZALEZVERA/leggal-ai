import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import Splash from '@/app/(auth)/splash';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/anillo', () => ({ Anillo: () => null }));
jest.mock('@/components/ondas', () => ({ Ondas: () => null }));
jest.mock('@/components/logo', () => ({ Logo: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));

beforeEach(() => jest.clearAllMocks());

// Splash (F07): Comenzar lleva al login sin hacer esperar.
describe('Splash', () => {
  test('Comenzar lleva a "Bienvenido de nuevo" en menos de 1 s (la sesión ya se revisó antes)', async () => {
    jest.useFakeTimers();
    try {
      await render(<Splash />);

      await fireEvent.press(screen.getByRole('button', { name: 'Comenzar' }));
      await act(() => jest.advanceTimersByTime(500));
      expect(router.replace).not.toHaveBeenCalled(); // deja ver la barra llenarse

      await act(() => jest.advanceTimersByTime(500));
      expect(router.replace).toHaveBeenCalledWith('/iniciar-sesion');
    } finally {
      jest.useRealTimers();
    }
  });

  test('tocar Comenzar varias veces navega una sola vez', async () => {
    jest.useFakeTimers();
    try {
      await render(<Splash />);
      const boton = screen.getByRole('button', { name: 'Comenzar' });

      await fireEvent.press(boton);
      await fireEvent.press(boton);
      await act(() => jest.advanceTimersByTime(2000));

      expect(router.replace).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
