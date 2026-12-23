import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { BackHandler } from 'react-native';

import RecuperarContrasena from '@/app/(auth)/recuperar-contrasena';
import { iniciarSesion } from '@/features/auth/api';
import { useCuentaRegresiva } from '@/features/auth/use-cuenta-regresiva';
import { renderizar } from '@/pruebas/renderizar';
import { api } from '@/services/api';
import { ErrorApi } from '@/services/api/errores';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { CODIGO_DE_PRUEBA } from '@/services/api/mock-codigos';

jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/ondas', () => ({ Ondas: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  // La pantalla está al frente: escucha el "atrás" del teléfono.
  useFocusEffect: (efecto: () => void | (() => void)) => require('react').useEffect(efecto, [efecto]),
}));
// La cuenta regresiva real se prueba aparte; aquí se puede adelantar.
jest.mock('@/features/auth/use-cuenta-regresiva', () => {
  const real = jest.requireActual('@/features/auth/use-cuenta-regresiva');
  return { ...real, useCuentaRegresiva: jest.fn(real.useCuentaRegresiva) };
});
const cuentaReal = jest.requireActual('@/features/auth/use-cuenta-regresiva').useCuentaRegresiva;
/** Como si ya hubieran pasado los 45 s: se puede reenviar. */
const yaSePuedeReenviar = () => jest.mocked(useCuentaRegresiva).mockReturnValue({ restante: 0, reiniciar: jest.fn() });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useCuentaRegresiva).mockImplementation(cuentaReal);
  reiniciarMock();
});
afterEach(() => jest.restoreAllMocks());

const NUEVA = 'NuevaClave2026!';
const INCORRECTO = 'El código no es correcto. Revísalo e inténtalo de nuevo.';
const correo = () => screen.getByLabelText('Correo electrónico');
const codigo = () => screen.getByLabelText('Código de verificación');
const nueva = () => screen.getByLabelText('Contraseña nueva');

async function pedirCodigo(user: ReturnType<typeof userEvent.setup>, escrito: string = USUARIO_DEMO.correo) {
  await user.type(correo(), escrito);
  await user.press(screen.getByRole('button', { name: 'Enviar código' }));
  await screen.findByLabelText('Código de verificación');
}

// "¿Olvidaste tu contraseña?" (F24, B28).
describe('¿Olvidaste tu contraseña?', () => {
  test('pide un correo válido antes de enviar el código', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);

    await user.type(correo(), 'no-es-correo');
    await user.press(screen.getByRole('button', { name: 'Enviar código' }));

    expect(await screen.findByText('Ingresa un correo válido')).toBeOnTheScreen();
  });

  test('con el correo pasa al código y dice a qué correo, sin confirmar si tiene cuenta', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);

    await pedirCodigo(user, '  Nadie@Empresa.com ');

    expect(screen.getByText('nadie@empresa.com')).toBeOnTheScreen();
    expect(screen.getByText(/Si hay una cuenta con/)).toBeOnTheScreen();
    // Corre con el reloj real: con la PC cargada ya puede ir en 0:44.
    expect(screen.getByText(/^Reenviar código en 0:4[0-5]$/)).toBeOnTheScreen();
  });

  test('con el código y la contraseña nueva la cambia: se puede entrar con la nueva y no con la vieja', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);

    await user.type(codigo(), CODIGO_DE_PRUEBA);
    await user.type(nueva(), NUEVA);
    await user.press(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(await screen.findByText(/cerramos tu sesión en los demás dispositivos/)).toBeOnTheScreen();
    await expect(iniciarSesion({ correo: USUARIO_DEMO.correo, contrasena: NUEVA })).resolves.toBeTruthy();
    await expect(iniciarSesion({ correo: USUARIO_DEMO.correo, contrasena: USUARIO_DEMO.contrasena })).rejects.toThrow();
  });

  test('un código incorrecto se avisa debajo de las cajas', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);

    await user.type(codigo(), '000000');
    await user.type(nueva(), NUEVA);
    await user.press(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(await screen.findByText('El código no es correcto. Revísalo e inténtalo de nuevo.')).toBeOnTheScreen();
    expect(screen.queryByText(/cerramos tu sesión/)).not.toBeOnTheScreen();
  });

  test('pide los 6 dígitos y una contraseña de al menos 8 caracteres', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);

    await user.type(codigo(), '123');
    await user.type(nueva(), 'corta');
    await user.press(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    expect(await screen.findByText('Escribe los 6 dígitos del código')).toBeOnTheScreen();
    expect(screen.getByText('Mínimo 8 caracteres')).toBeOnTheScreen();
  });

  test('"Usar otro correo" y la flecha vuelven al paso del correo', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);

    await user.press(screen.getByRole('button', { name: 'Usar otro correo' }));

    expect(correo()).toBeOnTheScreen();
    expect(router.back).not.toHaveBeenCalled();
  });

  test('en el paso del código, el "atrás" del teléfono vuelve al paso del correo con lo escrito', async () => {
    const escuchar = jest.spyOn(BackHandler, 'addEventListener');
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);
    const atras = escuchar.mock.calls.findLast(([evento]) => evento === 'hardwareBackPress')?.[1] as (() => boolean) | undefined;

    expect(atras?.()).toBe(true);
    expect(await screen.findByRole('button', { name: 'Enviar código' })).toBeOnTheScreen();
    expect(correo()).toHaveDisplayValue(USUARIO_DEMO.correo);
    expect(router.back).not.toHaveBeenCalled();
  });

  test('si falla "Reenviar código" lo dice en el paso del código', async () => {
    yaSePuedeReenviar();
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);

    jest.spyOn(api, 'peticion').mockRejectedValueOnce(new ErrorApi('ERROR_SERVIDOR', 500));
    await user.press(screen.getByRole('button', { name: 'Reenviar código' }));

    expect(await screen.findByText('El servidor tuvo un problema. Inténtalo en unos minutos.')).toBeOnTheScreen();
  });

  test('al reenviar se borran los dígitos y el error del código anterior', async () => {
    yaSePuedeReenviar();
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);
    await user.type(codigo(), '000000');
    await user.type(nueva(), NUEVA);
    await user.press(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(await screen.findByText(INCORRECTO)).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Reenviar código' }));

    await waitFor(() => expect(screen.queryByText(INCORRECTO)).not.toBeOnTheScreen());
    expect(codigo()).toHaveDisplayValue('');
  });

  test('en el primer paso la flecha vuelve al inicio de sesión', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);

    await user.press(screen.getByRole('button', { name: 'Volver' }));

    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('al terminar, "Iniciar sesión" lleva al inicio de sesión', async () => {
    const user = userEvent.setup();
    await renderizar(<RecuperarContrasena />);
    await pedirCodigo(user);
    await user.type(codigo(), CODIGO_DE_PRUEBA);
    await user.type(nueva(), NUEVA);
    await user.press(screen.getByRole('button', { name: 'Cambiar contraseña' }));

    await user.press(await screen.findByRole('button', { name: 'Iniciar sesión' }));

    expect(router.replace).toHaveBeenCalledWith('/iniciar-sesion');
  });
});
