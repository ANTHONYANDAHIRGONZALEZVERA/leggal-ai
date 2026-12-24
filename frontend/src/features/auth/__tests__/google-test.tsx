import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import IniciarSesion from '@/app/(auth)/iniciar-sesion';
import Registro from '@/app/(auth)/registro';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { pedirTokenGoogle, type ResultadoGoogle } from '@/services/google';
import { useSesion } from '@/services/sesion';

// Igual que en iniciar-sesion-test: lo decorativo (Skia) y la navegación no
// cambian el comportamiento y se reemplazan.
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/ondas', () => ({ Ondas: () => null }));
jest.mock('@/components/anillo', () => ({ Anillo: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => {
  const { Text } = require('react-native');
  return {
    Link: ({ children, ...props }: { children: React.ReactNode }) => <Text {...props}>{children}</Text>,
    router: { back: jest.fn(), canGoBack: () => false, replace: jest.fn(), push: jest.fn() },
  };
});

// El selector de Google es nativo: se prueba aparte (services/__tests__/google-test).
// Aquí se decide qué "devuelve Google" en cada caso.
jest.mock('@/services/google', () => ({
  ...jest.requireActual('@/services/google'),
  pedirTokenGoogle: jest.fn(),
}));
const pedirToken = jest.mocked(pedirTokenGoogle);

/** Un idToken con la forma de un JWT que la API simulada sabe leer. */
function idTokenDe(datos: { email: string; name?: string; email_verified?: boolean }) {
  const carga = btoa(JSON.stringify({ email_verified: true, ...datos }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `encabezado.${carga}.firma`;
}
const googleDevuelve = (resultado: ResultadoGoogle) => pedirToken.mockResolvedValue(resultado);

/** Responde el diálogo de los Términos con "Acepto" o "Cancelar". */
function responderTerminos(boton: 'Acepto' | 'Cancelar') {
  return jest.spyOn(Alert, 'alert').mockImplementation((_titulo, _mensaje, botones) => {
    botones?.find((b) => b.text === boton)?.onPress?.();
  });
}

beforeEach(() => {
  jest.restoreAllMocks();
  pedirToken.mockReset();
  reiniciarMock();
  useSesion.getState().cerrar();
});

async function tocarGoogle() {
  await userEvent.setup().press(screen.getByLabelText('Google'));
}

// F29: "Continuar con Google" en "Bienvenido de nuevo" y "Crea tu cuenta".
describe('Continuar con Google', () => {
  test('con una cuenta que ya existe entra directo, sin pedir los Términos', async () => {
    const dialogo = jest.spyOn(Alert, 'alert');
    googleDevuelve({ tipo: 'token', idToken: idTokenDe({ email: USUARIO_DEMO.correo }) });
    await renderizar(<IniciarSesion />);

    await tocarGoogle();

    await waitFor(() => expect(useSesion.getState().usuario).toMatchObject({ correo: USUARIO_DEMO.correo }));
    expect(dialogo).not.toHaveBeenCalled();
  });

  test('cuenta nueva: pide los Términos y, al aceptar, la crea verificada y va al onboarding', async () => {
    const dialogo = responderTerminos('Acepto');
    googleDevuelve({ tipo: 'token', idToken: idTokenDe({ email: 'ana.google@gmail.com', name: 'Ana Google' }) });
    await renderizar(<IniciarSesion />);

    await tocarGoogle();

    await waitFor(() =>
      expect(useSesion.getState().usuario).toMatchObject({
        correo: 'ana.google@gmail.com',
        nombre: 'Ana Google',
        correoVerificado: true,
        onboardingCompleto: false,
      }),
    );
    expect(dialogo).toHaveBeenCalledTimes(1);
    // Google se abrió una sola vez: se repite con el mismo token.
    expect(pedirToken).toHaveBeenCalledTimes(1);
  });

  test('cuenta nueva: si no acepta los Términos, no crea nada ni muestra error', async () => {
    responderTerminos('Cancelar');
    googleDevuelve({ tipo: 'token', idToken: idTokenDe({ email: 'luis.google@gmail.com' }) });
    await renderizar(<IniciarSesion />);

    await tocarGoogle();

    await waitFor(() => expect(screen.getByLabelText('Google')).toBeEnabled());
    expect(useSesion.getState().usuario).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('en "Crea tu cuenta" con la casilla marcada no vuelve a preguntar por los Términos', async () => {
    const dialogo = jest.spyOn(Alert, 'alert');
    googleDevuelve({ tipo: 'token', idToken: idTokenDe({ email: 'marta.google@gmail.com' }) });
    const user = userEvent.setup();
    await renderizar(<Registro />);

    await user.press(screen.getByRole('checkbox'));
    await tocarGoogle();

    await waitFor(() => expect(useSesion.getState().usuario).toMatchObject({ correo: 'marta.google@gmail.com' }));
    expect(dialogo).not.toHaveBeenCalled();
  });

  test('si la persona cierra el selector de Google no pasa nada', async () => {
    googleDevuelve({ tipo: 'cancelado' });
    await renderizar(<IniciarSesion />);

    await tocarGoogle();

    await waitFor(() => expect(pedirToken).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(useSesion.getState().usuario).toBeNull();
  });

  test('si Google no se puede usar aquí (Expo Go, web), muestra por qué', async () => {
    googleDevuelve({ tipo: 'no_disponible', mensaje: 'Entrar con Google necesita la app instalada.' });
    await renderizar(<IniciarSesion />);

    await tocarGoogle();

    expect(await screen.findByRole('alert')).toHaveTextContent('Entrar con Google necesita la app instalada.');
  });

  test('si el backend rechaza el token, muestra el mensaje del contrato', async () => {
    googleDevuelve({ tipo: 'token', idToken: idTokenDe({ email: 'x@gmail.com', email_verified: false }) });
    await renderizar(<IniciarSesion />);

    await tocarGoogle();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos confirmar tu cuenta de Google. Inténtalo de nuevo.',
    );
    expect(useSesion.getState().usuario).toBeNull();
  });
});
