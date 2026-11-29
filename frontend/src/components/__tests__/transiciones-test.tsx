import { render } from '@testing-library/react-native';
import { Stack } from 'expo-router/stack';

import LayoutAcceso from '@/app/(auth)/_layout';
import LayoutOnboarding from '@/app/(onboarding)/_layout';

jest.mock('expo-router/stack', () => {
  const Stack = Object.assign(jest.fn(() => null), { Screen: jest.fn(() => null) });
  return { Stack };
});

// La transición la hace el sistema; aquí se revisa que cada flujo pida la
// suave y no la de Android por defecto (que en muchos celulares es un salto).
function opcionesDelStack() {
  return jest.mocked(Stack).mock.calls.at(-1)?.[0] as { screenOptions?: { animation?: string } };
}

describe('Transiciones entre pantallas', () => {
  test('el onboarding avanza y vuelve deslizando de lado', async () => {
    await render(<LayoutOnboarding />);

    expect(opcionesDelStack().screenOptions?.animation).toBe('ios_from_right');
  });

  test('Crear cuenta y ¿Olvidaste tu contraseña? deslizan de lado', async () => {
    await render(<LayoutAcceso />);

    expect(opcionesDelStack().screenOptions?.animation).toBe('ios_from_right');
  });
});
