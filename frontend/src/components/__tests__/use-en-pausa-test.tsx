import { renderHook } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';
import type { ReactNode } from 'react';

import { PausaDeFondo } from '../pausa-de-fondo';
import { useEnPausa } from '../use-en-pausa';

// jest.setup lo reemplaza para las pantallas; aquí se prueba el real.
jest.unmock('@/components/use-en-pausa');
jest.mock('expo-router', () => ({ useIsFocused: jest.fn(() => true) }));

// En un Stack las pantallas de atrás siguen montadas (onboarding 1/5 a 4/5
// bajo el 5/5): sus decoraciones no deben seguir animándose sin verse.
describe('useEnPausa', () => {
  test.each([
    { enfocada: true, pedida: false, esperado: false, caso: 'al frente y sin pedirlo: se anima' },
    { enfocada: false, pedida: false, esperado: true, caso: 'detrás de otra pantalla: quieta' },
    { enfocada: true, pedida: true, esperado: true, caso: 'quien la usa la pausa: quieta' },
  ])('$caso', async ({ enfocada, pedida, esperado }) => {
    jest.mocked(useIsFocused).mockReturnValue(enfocada);

    const { result } = await renderHook(() => useEnPausa(pedida));

    expect(result.current).toBe(esperado);
  });

  // Un Modal es otra ventana: para la navegación Inicio sigue al frente, pero
  // sus esferas no se ven y el teléfono pintaba las dos ventanas a la vez.
  test('al frente pero tapada por un modal: quieta', async () => {
    jest.mocked(useIsFocused).mockReturnValue(true);
    const tapada = ({ children }: { children: ReactNode }) => <PausaDeFondo value>{children}</PausaDeFondo>;

    const { result } = await renderHook(() => useEnPausa(), { wrapper: tapada });

    expect(result.current).toBe(true);
  });
});
