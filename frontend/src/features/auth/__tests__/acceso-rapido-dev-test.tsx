import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { consultarYo } from '@/features/auth/api';
import { reiniciarMock } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import { AccesoRapidoDev, mostrarAccesoRapido } from '../acceso-rapido-dev';

// Acceso rápido de desarrollo en el Login. En Jest __DEV__ es true y no hay
// EXPO_PUBLIC_API_URL (API simulada), como al desarrollar con Expo Go.
beforeEach(() => {
  reiniciarMock();
  useSesion.getState().cerrar();
});

describe('<AccesoRapidoDev />', () => {
  test('se muestra solo en desarrollo con la API simulada', async () => {
    expect(mostrarAccesoRapido).toBe(true);

    await render(<AccesoRapidoDev />);

    expect(screen.getByText('Solo desarrollo · entrar sin escribir')).toBeOnTheScreen();
  });

  test('"Demo · Empresa" entra con la cuenta demo, que ya hizo el onboarding', async () => {
    const user = userEvent.setup();
    await render(<AccesoRapidoDev />);

    await user.press(screen.getByLabelText('Entrar como Demo · Empresa'));

    await waitFor(() =>
      expect(useSesion.getState().usuario).toMatchObject({ correo: 'demo@leggal.ai', onboardingCompleto: true }),
    );
  });

  test('"Personal · Inicio" entra con una cuenta en modo Personal: onboarding hecho y solo su espacio personal', async () => {
    const user = userEvent.setup();
    await render(<AccesoRapidoDev />);

    await user.press(screen.getByLabelText('Entrar como Personal · Inicio'));

    await waitFor(() =>
      expect(useSesion.getState().usuario).toMatchObject({ correo: 'personal@leggal.ai', nombre: 'Luis Paredes', onboardingCompleto: true }),
    );
    const { empresas } = await consultarYo();
    expect(empresas).toEqual([expect.objectContaining({ tipo: 'personal', estadoMembresia: 'activa' })]);
  });

  test('"Cuenta nueva · Onboarding" entra con una cuenta que tiene el onboarding pendiente', async () => {
    const user = userEvent.setup();
    await render(<AccesoRapidoDev />);

    await user.press(screen.getByLabelText('Entrar como Cuenta nueva · Onboarding'));

    await waitFor(() =>
      expect(useSesion.getState().usuario).toMatchObject({
        correo: 'nuevo@leggal.ai',
        nombre: 'Andrea Ruiz',
        onboardingCompleto: false,
      }),
    );
  });
});
