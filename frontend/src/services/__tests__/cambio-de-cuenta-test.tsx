import { screen } from '@testing-library/react-native';

import Casos from '@/app/(tabs)/casos';
import Docs from '@/app/(tabs)/docs';
import { cerrarSesion, iniciarSesion } from '@/features/auth/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { reiniciarMock, USUARIO_DEMO, USUARIO_PERSONAL } from '@/services/api/mock';
import { crearClienteConsultas, vaciarAlCambiarDeCuenta } from '@/services/consultas';
import { useSesion } from '@/services/sesion';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/ilustracion-vacia', () => ({ IlustracionVacia: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
  useIsFocused: () => true,
}));

const entrar = async (cuenta: { correo: string; contrasena: string }) =>
  useSesion.getState().iniciar(await iniciarSesion(cuenta));

let dejarDeEscuchar: () => void = () => {};

beforeEach(() => {
  reiniciarMock();
  reiniciarAcceso();
  useSesion.getState().cerrar();
});
afterEach(() => dejarDeEscuchar());

// Un mismo teléfono, una cuenta después de otra: lo de la primera no puede
// quedar a la vista de la segunda (ni por la caché de 5 minutos).
describe('Cambio de cuenta', () => {
  test('Demo con datos → cerrar sesión → Personal ve Casos y Docs vacíos', async () => {
    const cliente = crearClienteConsultas();
    dejarDeEscuchar = vaciarAlCambiarDeCuenta(cliente);

    await entrar(USUARIO_DEMO);
    const demo = await renderizar(<Casos />, cliente);
    expect(await screen.findByText('Despido intempestivo')).toBeOnTheScreen();
    demo.unmount();

    await cerrarSesion();
    await entrar(USUARIO_PERSONAL);

    const personal = await renderizar(<Casos />, cliente);
    expect(await screen.findByRole('header', { name: 'Aún no tienes casos' })).toBeOnTheScreen();
    expect(screen.queryByText('Despido intempestivo')).not.toBeOnTheScreen();
    personal.unmount();

    await renderizar(<Docs />, cliente);
    expect(await screen.findByRole('header', { name: 'Aún no hay documentos' })).toBeOnTheScreen();
  });

  test('vacía al cerrar sesión y al entrar con otra cuenta, pero no al renovar el token', async () => {
    const cliente = crearClienteConsultas();
    dejarDeEscuchar = vaciarAlCambiarDeCuenta(cliente);
    const hayDatos = () => cliente.getQueryData(['casos', 'lista']) !== undefined;

    await entrar(USUARIO_DEMO);
    cliente.setQueryData(['casos', 'lista'], ['algo']);
    // Renovar: la misma persona con tokens nuevos.
    await entrar(USUARIO_DEMO);
    expect(hayDatos()).toBe(true);

    // Otra cuenta sin cerrar antes (por ejemplo, el acceso rápido).
    await entrar(USUARIO_PERSONAL);
    expect(hayDatos()).toBe(false);

    cliente.setQueryData(['casos', 'lista'], ['algo']);
    useSesion.getState().cerrar();
    expect(hayDatos()).toBe(false);
  });
});
