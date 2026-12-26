import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import Mas from '@/app/(tabs)/mas';
import MisEmpresas from '@/app/mis-empresas';
import { iniciarSesion } from '@/features/auth/api';
import { cambiarEspacio } from '@/features/espacios/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => true) },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  reiniciarMock();
  useSesion.getState().iniciar(await iniciarSesion({ correo: USUARIO_DEMO.correo, contrasena: USUARIO_DEMO.contrasena }));
});

/** La demo pasa a otro espacio, como si lo hubiera elegido en "Elige tu espacio". */
async function pasarA(empresaId: string) {
  useSesion.getState().iniciar(await cambiarEspacio(empresaId));
}

// "Más" (F38).
describe('Más', () => {
  test('en una empresa: su perfil, la empresa activa y la sección Empresa (Admin si es Administrador)', async () => {
    await renderizar(<Mas />);

    expect(screen.getByRole('header', { name: 'Usuario Demo' })).toBeOnTheScreen();
    expect(screen.getByText('@usuario.demo')).toBeOnTheScreen();
    expect(await screen.findByText('Administrador · ACCONS S.A.S.')).toBeOnTheScreen();
    expect(screen.getByText('Empresa activa')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Empresa' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Administrar empresa, Admin' })).toBeOnTheScreen();
  });

  test('con otro rol no dice Admin', async () => {
    await pasarA('emp-andrade');
    await renderizar(<Mas />);

    expect(await screen.findByText('Abogado/a · Bufete Andrade & Asociados')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Administrar empresa' })).toBeOnTheScreen();
  });

  test('en el espacio personal no hay sección Empresa', async () => {
    await pasarA('esp-demo');
    await renderizar(<Mas />);

    // Debajo del nombre y en la tarjeta del espacio activo.
    expect(await screen.findAllByText('Espacio personal')).toHaveLength(2);
    expect(screen.getByText('Espacio activo')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Empresa' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Administrar empresa/ })).not.toBeOnTheScreen();
  });

  test('"Cambiar" abre Elige tu espacio y "Mis empresas" su pantalla', async () => {
    const user = userEvent.setup();
    await renderizar(<Mas />);

    await user.press(screen.getByRole('button', { name: 'Cambiar de espacio' }));
    await user.press(screen.getByRole('button', { name: 'Mis empresas' }));

    expect(router.push).toHaveBeenNthCalledWith(1, '/espacios');
    expect(router.push).toHaveBeenNthCalledWith(2, '/mis-empresas');
  });

  test('Validación de la IA abre la bandeja de revisión y Consumo de IA su panel', async () => {
    const user = userEvent.setup();
    await renderizar(<Mas />);

    await user.press(await screen.findByRole('button', { name: 'Validación de la IA' }));
    await user.press(screen.getByRole('button', { name: 'Consumo de IA' }));
    await user.press(screen.getByRole('button', { name: 'Bitácora de auditoría' }));

    expect(router.push).toHaveBeenNthCalledWith(1, '/revision');
    expect(router.push).toHaveBeenNthCalledWith(2, '/consumo-ia');
    expect(router.push).toHaveBeenNthCalledWith(3, '/auditoria');
  });

  test('Notificaciones abre la bandeja y dice cuántas hay sin leer', async () => {
    const user = userEvent.setup();
    await renderizar(<Mas />);

    expect(await screen.findByText('3')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: /^Notificaciones/ }));

    expect(router.push).toHaveBeenCalledWith('/notificaciones');
  });

  test('Editar perfil, Clientes y las opciones de Cuenta abren sus pantallas', async () => {
    const user = userEvent.setup();
    await renderizar(<Mas />);

    await user.press(screen.getByRole('button', { name: 'Editar perfil' }));
    expect(router.push).toHaveBeenCalledWith('/editar-perfil');
    const destinos = {
      Clientes: '/clientes',
      Ajustes: '/ajustes',
      Seguridad: '/seguridad',
      Privacidad: '/privacidad',
      Ayuda: '/ayuda',
      Términos: '/terminos',
    };
    for (const [nombre, ruta] of Object.entries(destinos)) {
      await user.press(screen.getByRole('button', { name: nombre }));
      expect(router.push).toHaveBeenLastCalledWith(ruta);
    }
  });

  test('Cerrar sesión pide confirmación: con Cancelar sigue dentro, con Cerrar sesión sale', async () => {
    const alerta = jest.spyOn(Alert, 'alert');
    const user = userEvent.setup();
    await renderizar(<Mas />);

    await user.press(screen.getByRole('button', { name: 'Cerrar sesión' }));
    const botones = alerta.mock.calls[0]?.[2] ?? [];
    botones.find((b) => b.text === 'Cancelar')?.onPress?.();
    expect(useSesion.getState().tokens).not.toBeNull();

    botones.find((b) => b.text === 'Cerrar sesión')?.onPress?.();
    await waitFor(() => expect(useSesion.getState().tokens).toBeNull());
    alerta.mockRestore();
  });
});

// "Mis empresas" (F38).
describe('Mis empresas', () => {
  test('todas sus empresas con su estado, y el espacio personal al final', async () => {
    await renderizar(<MisEmpresas />);

    expect(await screen.findByLabelText('ACCONS S.A.S., Administrador. En uso.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Bufete Andrade & Asociados, Abogado/a. Activa.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Notaría Primera de Quito, Asistente legal. Solicitud pendiente.')).toBeOnTheScreen();
    const etiquetas = screen.getAllByLabelText(/\.$/).map((e) => e.props.accessibilityLabel as string);
    expect(etiquetas.at(-1)).toBe('Espacio personal, espacio personal. Activa.');
  });

  test('"En uso" sigue al espacio elegido', async () => {
    await pasarA('emp-andrade');
    await renderizar(<MisEmpresas />);

    expect(await screen.findByLabelText('Bufete Andrade & Asociados, Abogado/a. En uso.')).toBeOnTheScreen();
    expect(screen.getByLabelText('ACCONS S.A.S., Administrador. Activa.')).toBeOnTheScreen();
  });

  test('"Unirme a otra empresa" y "Crear empresa" abren su pantalla, cada una en su pestaña', async () => {
    const user = userEvent.setup();
    await renderizar(<MisEmpresas />);

    await user.press(screen.getByRole('button', { name: 'Unirme a otra empresa' }));
    await user.press(screen.getByRole('button', { name: 'Crear empresa' }));

    expect(router.push).toHaveBeenNthCalledWith(1, '/unirme-empresa');
    expect(router.push).toHaveBeenNthCalledWith(2, { pathname: '/unirme-empresa', params: { pestana: 'crear' } });
  });
});
