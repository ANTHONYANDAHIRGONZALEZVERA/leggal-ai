import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import UnirmeEmpresa from '@/app/unirme-empresa';
import { iniciarSesion } from '@/features/auth/api';
import * as permiso from '@/features/notificaciones/permiso';
import { useBorradorOnboarding } from '@/features/onboarding/borrador';
import { renderizar } from '@/pruebas/renderizar';
import { api } from '@/services/api';
import { leerCarga } from '@/services/api/jwt';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { CODIGOS_DE_PRUEBA } from '@/services/api/mock-empresas';
import { crearClienteConsultas } from '@/services/consultas';
import { useSesion } from '@/services/sesion';

import { consultarMisSolicitudes } from '../api';

jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock('@/features/notificaciones/permiso', () => ({
  consultarPermisoNotificaciones: jest.fn(),
  pedirPermisoNotificaciones: jest.fn(),
}));

const tid = () => leerCarga(useSesion.getState().tokens!.acceso)?.tid;
const campoCodigo = () => screen.getByLabelText('Código de invitación');

// "Unirme a otra empresa" y "Crear empresa" para quien ya usa la app (la demo,
// Administradora en ACCONS S.A.S.): las pestañas del 4/5 sin el onboarding.
beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(permiso.consultarPermisoNotificaciones).mockResolvedValue('preguntar');
  reiniciarMock();
  useBorradorOnboarding.getState().vaciar();
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

describe('Otra empresa, desde la app', () => {
  test('con un código que pide aprobación envía la solicitud, vuelve y sigue en su empresa', async () => {
    const antes = tid();
    const user = userEvent.setup();
    await renderizar(<UnirmeEmpresa />);

    await user.type(campoCodigo(), CODIGOS_DE_PRUEBA.estudio);
    await user.press(await screen.findByRole('button', { name: 'Solicitar acceso' }));

    expect(await screen.findByText(/^Enviamos tu solicitud a .+\. Te avisaremos cuando la aprueben\.$/)).toBeOnTheScreen();
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(tid()).toBe(antes);
    expect((await consultarMisSolicitudes()).map((s) => s.estado)).toContain('en_espera');
    // Sin las pantallas del onboarding: ni el aviso de notificaciones ni "Solicitud enviada".
    expect(router.push).not.toHaveBeenCalled();
    expect(permiso.consultarPermisoNotificaciones).not.toHaveBeenCalled();
    expect(useBorradorOnboarding.getState().solicitud).toBeNull();
  });

  test('con un código sin aprobación entra a esa empresa y vuelve al Inicio', async () => {
    const peticion = jest.spyOn(api, 'peticion');
    const user = userEvent.setup();
    const cache = crearClienteConsultas();
    // Algo guardado de ACCONS: al entrar a la otra empresa no puede quedar.
    cache.setQueryData(['casos', 'lista'], ['de ACCONS']);
    await renderizar(<UnirmeEmpresa />, cache);

    await user.type(campoCodigo(), CODIGOS_DE_PRUEBA.directo);
    await user.press(await screen.findByRole('button', { name: 'Solicitar acceso' }));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/inicio'));
    expect(tid()).toBe('emp-andina');
    expect(cache.getQueryData(['casos', 'lista'])).toBeUndefined();
    expect(await screen.findByText(/^Ya estás en /)).toBeOnTheScreen();
    // Vaciar la caché no repite la consulta del código: cada una gasta uno de los 5 intentos por hora.
    expect(peticion.mock.calls.filter(([ruta]) => ruta === '/invitations/preview')).toHaveLength(1);
    peticion.mockRestore();
  });

  test('"Crear empresa" la crea, entra como Administradora y vuelve al Inicio', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ pestana: 'crear' });
    const user = userEvent.setup();
    await renderizar(<UnirmeEmpresa />);

    // Abre en la pestaña pedida por el botón.
    expect(screen.getByRole('tab', { name: 'Crear empresa' })).toBeSelected();
    await user.type(screen.getByLabelText('Razón social'), 'Estudio Paz');
    await user.type(screen.getByLabelText('RUC'), '1790077777001');
    await user.press(screen.getByRole('radio', { name: '1–5 personas' }));
    await user.press(screen.getByRole('button', { name: 'Crear empresa' }));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/inicio'));
    expect(tid()).not.toBe('emp-accons');
    expect(await screen.findByText('Ya estás en Estudio Paz')).toBeOnTheScreen();
    // El borrador es del onboarding: no se toca.
    expect(useBorradorOnboarding.getState().empresa).toBeNull();
  });

  test('una empresa creada en el onboarding no impide crear otra', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ pestana: 'crear' });
    useBorradorOnboarding.getState().guardarEmpresa({ id: 'emp-x', nombre: 'Vieja S.A.', verificada: false, tipo: 'empresa' } as never);
    await renderizar(<UnirmeEmpresa />);

    expect(screen.getByLabelText('Razón social')).toBeOnTheScreen();
    expect(screen.queryByText(/Ya creaste/)).toBeNull();
  });
});
