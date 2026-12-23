import { act, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import EditarPerfil from '@/app/editar-perfil';
import Seguridad from '@/app/seguridad';
import { iniciarSesion } from '@/features/auth/api';
import { renderizar } from '@/pruebas/renderizar';
import { api } from '@/services/api';
import { reiniciarMock, transporteSimulado, USUARIO_DEMO } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import { consultarPerfil } from '../api';
import { esquemaEditarPerfil, problemaTelefono } from '../esquemas';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  reiniciarMock();
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

async function responderAlerta(boton: string) {
  const botones = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
  await act(async () => botones.find((b) => b.text === boton)?.onPress?.());
}

/** Otro teléfono con la misma cuenta: su token de acceso. */
async function otroTelefono() {
  const r = await transporteSimulado('https://api/auth/login', { method: 'POST', headers: {}, body: JSON.stringify(USUARIO_DEMO) });
  return JSON.parse(await r.text()).tokenAcceso as string;
}
const estadoCon = async (token: string) => (await transporteSimulado('https://api/auth/me', { method: 'GET', headers: { Authorization: `Bearer ${token}` } })).status;

// "Seguridad" (F41).
describe('Seguridad', () => {
  test('"Cerrar sesión en otros dispositivos" pregunta, cierra las demás y esta sigue abierta', async () => {
    const user = userEvent.setup();
    jest.spyOn(Alert, 'alert');
    const otro = await otroTelefono();
    await renderizar(<Seguridad />);

    await user.press(screen.getByRole('button', { name: 'Cerrar sesión en otros dispositivos' }));
    expect(Alert.alert).toHaveBeenCalledWith('¿Cerrar sesión en tus otros dispositivos?', expect.any(String), expect.any(Array));
    await responderAlerta('Cerrar sesiones');

    expect(await screen.findByText('Se cerró la sesión en tus otros dispositivos')).toBeOnTheScreen();
    expect(await estadoCon(otro)).toBe(401);
    // Este teléfono sigue dentro.
    await expect(api.peticion('/auth/me')).resolves.toBeTruthy();
  });

  test('lo que aún no existe avisa que llega pronto', async () => {
    const user = userEvent.setup();
    await renderizar(<Seguridad />);

    await user.press(screen.getByRole('button', { name: 'Verificación en dos pasos, llega pronto' }));
    expect(screen.getByText('Verificación en dos pasos: llega pronto')).toBeOnTheScreen();
  });
});

// "Editar perfil".
describe('Editar perfil', () => {
  test('arranca con lo guardado y guarda los cambios: nombre, @usuario, teléfono y materias', async () => {
    const user = userEvent.setup();
    await renderizar(<EditarPerfil />);

    expect(await screen.findByDisplayValue('Usuario Demo')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('usuario.demo')).toBeOnTheScreen();
    expect(screen.getByLabelText('Correo: demo@leggal.ai, verificado')).toBeOnTheScreen();
    expect(screen.getByRole('checkbox', { name: 'Laboral' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();

    await user.clear(screen.getByDisplayValue('Usuario Demo'));
    await user.type(screen.getByLabelText('Nombre visible'), 'Ana Demo');
    await user.clear(screen.getByDisplayValue('usuario.demo'));
    await user.type(screen.getByLabelText('Usuario'), 'ana.demo');
    expect(await screen.findByText('Disponible')).toBeOnTheScreen();
    await user.type(screen.getByLabelText('Teléfono (opcional)'), '+593 99 123 4567');
    await user.press(screen.getByRole('checkbox', { name: 'Penal' }));
    await user.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Perfil guardado')).toBeOnTheScreen();
    expect(router.back).toHaveBeenCalled();
    expect(useSesion.getState().usuario).toMatchObject({ nombreVisible: 'Ana Demo', nombreUsuario: 'ana.demo' });
    expect((await consultarPerfil()).perfil).toEqual({
      telefono: '+593 99 123 4567',
      perfilProfesional: { rol: 'abogado', materias: ['laboral', 'civil', 'penal'], matricula: null },
    });
  });

  test('un @usuario tomado no se guarda; la matrícula solo aparece para Abogado/a', async () => {
    const user = userEvent.setup();
    await renderizar(<EditarPerfil />);

    await user.clear(await screen.findByDisplayValue('usuario.demo'));
    await user.type(screen.getByLabelText('Usuario'), 'andrea.ruiz');
    expect(await screen.findByText('Ya está en uso. Prueba otro.')).toBeOnTheScreen();

    expect(screen.getByLabelText('Matrícula profesional (opcional)')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Cargo: Abogado/a. Cambiar' }));
    await user.press(within(screen.getByTestId('hoja')).getByRole('button', { name: 'Contador/a' }));
    expect(screen.queryByLabelText('Matrícula profesional (opcional)')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(screen.getAllByText('Ya está en uso. Prueba otro.').length).toBeGreaterThan(0));
    expect(router.back).not.toHaveBeenCalled();
    expect(useSesion.getState().usuario?.nombreUsuario).toBe('usuario.demo');
  });
});

describe('Reglas de Editar perfil', () => {
  const base = { nombre: 'Ana Demo', usuario: 'ana.demo', telefono: '', rol: 'abogado' as const, materias: ['civil' as const, 'laboral' as const], matricula: '' };

  test('teléfono opcional, con números, espacios o guiones, de 7 a 15 dígitos', () => {
    expect(problemaTelefono('')).toBeNull();
    expect(problemaTelefono('+593 99-123-4567')).toBeNull();
    expect(problemaTelefono('099abc')).toMatch(/solo números/);
    expect(problemaTelefono('12345')).toMatch(/7 y 15/);
  });

  test('materias en el orden de la lista, matrícula solo si es Abogado/a y en mayúsculas', () => {
    expect(esquemaEditarPerfil.parse({ ...base, matricula: '17-2015-abc1' })).toEqual({
      nombreVisible: 'Ana Demo',
      nombreUsuario: 'ana.demo',
      telefono: null,
      perfilProfesional: { rol: 'abogado', materias: ['laboral', 'civil'], matricula: '17-2015-ABC1' },
    });
    expect(esquemaEditarPerfil.parse({ ...base, rol: 'contador', matricula: 'xx' }).perfilProfesional.matricula).toBeNull();
  });

  test('el servidor simulado aplica las mismas reglas (400 VALIDACION con el campo)', async () => {
    const r = await api.peticion('/users/me/perfil', {
      metodo: 'PATCH',
      cuerpo: { nombreVisible: 'A', nombreUsuario: 'usuario.demo', telefono: '12', perfilProfesional: { rol: 'abogado', materias: [], matricula: null } },
    }).catch((e) => e);
    expect(r).toMatchObject({ codigo: 'VALIDACION', campos: { nombreVisible: expect.any(String), telefono: expect.any(String) } });
  });
});
