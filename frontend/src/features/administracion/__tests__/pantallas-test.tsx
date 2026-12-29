import { act, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Share } from 'react-native';

import AdministrarEmpresa from '@/app/administrar-empresa';
import DetalleMiembro from '@/app/miembro/[id]';
import Miembros from '@/app/miembros';
import PermisosPorRol from '@/app/permisos';
import Solicitudes from '@/app/solicitudes';
import { iniciarSesion } from '@/features/auth/api';
import { solicitarAcceso } from '@/features/empresas/api';
import { cambiarEspacio } from '@/features/espacios/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO, USUARIO_NUEVO } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import { consultarRoles } from '../api';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: jest.fn() }));

const entrar = async (cuenta: { correo: string; contrasena: string }) => useSesion.getState().iniciar(await iniciarSesion(cuenta));

beforeEach(async () => {
  jest.clearAllMocks();
  reiniciarMock();
  reiniciarAcceso();
  // La demo entra a ACCONS S.A.S., donde es Administradora.
  await entrar(USUARIO_DEMO);
});

/** Toca un botón del último Alert (Cancelar, Suspender, Quitar…). */
async function responderAlerta(boton: string) {
  const botones = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2] ?? [];
  await act(async () => botones.find((b) => b.text === boton)?.onPress?.());
}

// "Administrar empresa" (F35).
describe('Administrar empresa', () => {
  test('muestra los datos, el código para invitar y la cuadrícula con sus contadores', async () => {
    const user = userEvent.setup();
    const compartir = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await renderizar(<AdministrarEmpresa />);

    expect(screen.getByRole('header', { name: 'Administrar empresa' })).toBeOnTheScreen();
    expect(await screen.findByLabelText('Razón social: ACCONS S.A.S.')).toBeOnTheScreen();
    expect(screen.getByLabelText('RUC: 1790012345001')).toBeOnTheScreen();
    expect(screen.getByText('ACC-7K2')).toBeOnTheScreen();
    expect(screen.getByText(/Entran como Abogado\/a/)).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Compartir el código' }));
    expect(compartir).toHaveBeenCalledWith({ message: 'Únete a ACCONS S.A.S. en Leggal AI con el código ACC-7K2.' });

    await user.press(screen.getByRole('button', { name: 'Miembros, 5 activos' }));
    expect(router.push).toHaveBeenCalledWith('/miembros');
    await user.press(screen.getByRole('button', { name: 'Solicitudes, 2 pendientes' }));
    expect(router.push).toHaveBeenCalledWith('/solicitudes');
    await user.press(screen.getByRole('button', { name: 'Permisos' }));
    expect(router.push).toHaveBeenCalledWith('/permisos');
    await user.press(screen.getByRole('button', { name: 'Validación IA' }));
    expect(router.push).toHaveBeenCalledWith('/revision');
    await user.press(screen.getByRole('button', { name: 'Auditoría' }));
    expect(screen.getByText('Auditoría: llega pronto')).toBeOnTheScreen();
  });

  // "No tienes permiso" (F40).
  test('con un rol sin Administración muestra "No tienes permiso" con su rol y lo que sí puede hacer', async () => {
    const user = userEvent.setup();
    useSesion.getState().iniciar(await cambiarEspacio('emp-andrade'));
    await renderizar(<AdministrarEmpresa />);

    expect(await screen.findByRole('header', { name: 'No tienes permiso' })).toBeOnTheScreen();
    expect(await screen.findByText('Este contenido está restringido para tu rol en Bufete Andrade & Asociados.')).toBeOnTheScreen();
    expect(await screen.findByText('Abogado/a')).toBeOnTheScreen();
    expect(screen.getByLabelText('Ver y editar casos')).toBeOnTheScreen();
    expect(screen.getByLabelText('Aprobar respuestas de la IA')).toBeOnTheScreen();
    expect(screen.getByLabelText('Sin acceso: Administración')).toBeOnTheScreen();

    // Como en el diseño: la flecha de arriba y "Volver" abajo.
    const volver = screen.getAllByRole('button', { name: 'Volver' });
    expect(volver).toHaveLength(2);
    await user.press(volver[1]);
    expect(router.back).toHaveBeenCalled();
  });
});

// "Miembros y roles" y detalle de miembro (F36).
describe('Miembros y roles', () => {
  test('busca por nombre o @usuario y filtra por rol', async () => {
    const user = userEvent.setup();
    await renderizar(<Miembros />);

    expect(await screen.findByText('6 miembros')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Usuario Demo (tú), Administrador, activo' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Jorge Salazar, Contador/a, suspendido' })).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Buscar miembro'), 'lopez');
    expect(await screen.findByText('1 miembro')).toBeOnTheScreen();
    expect(screen.getByText('María Fernanda López')).toBeOnTheScreen();

    await user.clear(screen.getByLabelText('Buscar miembro'));
    await user.press(screen.getByRole('button', { name: 'Abogados' }));
    expect(await screen.findByText('2 miembros')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Abogados' })).toBeSelected();

    await user.press(screen.getByRole('button', { name: /Carlos Andrade/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/miembro/[id]', params: { id: 'mie-3' } });
  });

  test('en el detalle cambia el rol, suspende (preguntando antes) y devuelve el acceso', async () => {
    const user = userEvent.setup();
    jest.spyOn(Alert, 'alert');
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'mie-4' });
    await renderizar(<DetalleMiembro />);

    expect(await screen.findByRole('header', { name: 'Daniela Torres' })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Asistente legal' })).toBeChecked();

    await user.press(screen.getByRole('radio', { name: 'Contador/a' }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Contador/a' })).toBeChecked());
    expect(screen.getByRole('radio', { name: 'Asistente legal' })).not.toBeChecked();
    // Mientras el rol se guarda ya se ve marcado, pero el interruptor está
    // desactivado: hay que esperar a que termine (en el CI, más lento, se tocaba antes).
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Suspender acceso' })).toBeEnabled());

    await user.press(screen.getByRole('switch', { name: 'Suspender acceso' }));
    expect(Alert.alert).toHaveBeenCalledWith('¿Suspender a Daniela Torres?', expect.any(String), expect.any(Array));
    await responderAlerta('Suspender');
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Suspender acceso' })).toBeChecked());
    expect(screen.getByText('Suspendido')).toBeOnTheScreen();

    // Devolver el acceso no pregunta. Antes, igual que con el rol, se espera a
    // que termine de guardarse la suspensión (mientras, el interruptor está desactivado).
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Suspender acceso' })).toBeEnabled());
    await user.press(screen.getByRole('switch', { name: 'Suspender acceso' }));
    await waitFor(() => expect(screen.getByText('Activo')).toBeOnTheScreen());
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });

  test('quitar de la empresa pregunta, avisa y vuelve a la lista', async () => {
    const user = userEvent.setup();
    jest.spyOn(Alert, 'alert');
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'mie-6' });
    await renderizar(<DetalleMiembro />);

    await user.press(await screen.findByRole('button', { name: 'Quitar de la empresa' }));
    await responderAlerta('Quitar');

    expect(await screen.findByText('Paula Méndez ya no es parte de la empresa')).toBeOnTheScreen();
    expect(router.back).toHaveBeenCalled();
  });

  test('la última Administradora no puede dejar de serlo: lo explica y su rol no cambia', async () => {
    const user = userEvent.setup();
    jest.spyOn(Alert, 'alert');
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'mie-demo' });
    await renderizar(<DetalleMiembro />);

    expect(await screen.findByRole('header', { name: 'Usuario Demo (tú)' })).toBeOnTheScreen();
    // A sí misma no se suspende ni se quita.
    expect(screen.queryByRole('switch', { name: 'Suspender acceso' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Quitar de la empresa' })).not.toBeOnTheScreen();

    await user.press(screen.getByRole('radio', { name: 'Abogado/a' }));
    expect(Alert.alert).toHaveBeenCalledWith('¿Dejar de ser Administrador?', expect.any(String), expect.any(Array));
    await responderAlerta('Cambiar mi rol');

    expect(await screen.findByText(/La empresa necesita al menos un Administrador activo/)).toBeOnTheScreen();
    // Vuelve a su rol cuando termina el intento fallido (mientras, se ve lo elegido).
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Administrador' })).toBeChecked());
  });
});

// "Solicitudes de acceso" (F37).
describe('Solicitudes de acceso', () => {
  test('aprueba con otro rol, rechaza, y cada tarjeta queda con su sello', async () => {
    const user = userEvent.setup();
    await renderizar(<Solicitudes />);

    expect(await screen.findByText('2 pendientes')).toBeOnTheScreen();
    expect(screen.getByText('Dominio @accons.ec')).toBeOnTheScreen();
    expect(screen.getByText('Código ACC-7K2')).toBeOnTheScreen();

    // Sofía Herrera pidió como Abogado/a; entra como Contador/a.
    await user.press(screen.getByRole('button', { name: 'Rol: Abogado/a. Cambiar el rol' }));
    await user.press(within(screen.getByTestId('hoja')).getByRole('button', { name: 'Contador/a' }));
    expect(screen.getByRole('button', { name: 'Rol: Contador/a. Cambiar el rol' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Aprobar a Sofía Herrera' }));

    expect(await screen.findByText('Aprobado · ya tiene acceso')).toBeOnTheScreen();
    expect(screen.getByText('1 pendiente')).toBeOnTheScreen();
    expect((await api.peticion<{ miembros: { nombre: string; rol: { nombre: string } }[] }>('/members')).miembros).toContainEqual(
      expect.objectContaining({ nombre: 'Sofía Herrera', rol: expect.objectContaining({ nombre: 'Contador/a' }) }),
    );

    await user.press(screen.getByRole('button', { name: 'Rechazar a Andrés Villacís' }));
    expect(await screen.findByText('Rechazado')).toBeOnTheScreen();
    expect(screen.getByText('Todo al día')).toBeOnTheScreen();
  });

  test('"Aprobar todas" pregunta y aprueba también la de una persona real', async () => {
    const user = userEvent.setup();
    jest.spyOn(Alert, 'alert');
    // La cuenta nueva pide entrar a ACCONS con el código.
    await entrar(USUARIO_NUEVO);
    await solicitarAcceso('ACC-7K2');
    await entrar(USUARIO_DEMO);
    await renderizar(<Solicitudes />);

    expect(await screen.findByText('3 pendientes')).toBeOnTheScreen();
    expect(screen.getByText('Andrea Ruiz')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Aprobar todas' }));
    expect(Alert.alert).toHaveBeenCalledWith('¿Aprobar las 3 solicitudes?', expect.any(String), expect.any(Array));
    await responderAlerta('Aprobar todas');

    expect(await screen.findByText('Aprobaste 3 solicitudes')).toBeOnTheScreen();
    expect(screen.getAllByText('Aprobado · ya tiene acceso')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Aprobar todas' })).not.toBeOnTheScreen();
  });
});

// "Permisos por rol" (F39).
describe('Permisos por rol', () => {
  test('bloquea lo que no se puede dar: Aprobar IA fuera de Abogado/Administrador, Administración del Administrador y Editar en Auditoría', async () => {
    const user = userEvent.setup();
    await renderizar(<PermisosPorRol />);

    expect(await screen.findByRole('radio', { name: 'Casos: Editar' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Aprobar respuestas IA: Editar' })).toBeEnabled();
    expect(screen.getByRole('radio', { name: 'Auditoría: Editar, bloqueado' })).toBeDisabled();

    await user.press(screen.getByRole('button', { name: 'Asistente legal' }));
    expect(screen.getByRole('radio', { name: 'Aprobar respuestas IA: Editar, bloqueado' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Aprobar respuestas IA: Ninguno' })).toBeChecked();

    await user.press(screen.getByRole('button', { name: 'Administrador' }));
    expect(screen.getByRole('radio', { name: 'Administración: Ninguno, bloqueado' })).toBeDisabled();
    expect(screen.getByText('Solo abogados y administradores pueden aprobar contenido generado por IA.')).toBeOnTheScreen();
  });

  test('guarda los cambios de varios roles juntos y avisa', async () => {
    const user = userEvent.setup();
    await renderizar(<PermisosPorRol />);

    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    await user.press(await screen.findByRole('radio', { name: 'Administración: Ver' }));
    await user.press(screen.getByRole('button', { name: 'Contador/a' }));
    await user.press(screen.getByRole('radio', { name: 'Documentos: Editar' }));

    await user.press(screen.getByRole('button', { name: 'Guardar cambios (2 roles)' }));

    expect(await screen.findByText('Permisos guardados')).toBeOnTheScreen();
    const roles = await consultarRoles();
    expect(roles.find((r) => r.clave === 'abogado')?.permisos.administracion).toBe('ver');
    expect(roles.find((r) => r.clave === 'contador')?.permisos.documentos).toBe('editar');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
  });
});
