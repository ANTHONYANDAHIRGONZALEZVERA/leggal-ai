import { fireEvent, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import Notificaciones from '@/app/notificaciones';
import { iniciarSesion } from '@/features/auth/api';
import { cambiarEspacio } from '@/features/espacios/api';
import { EncabezadoInicio } from '@/features/inicio/encabezado-inicio';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { avisar } from '@/services/api/mock-notificaciones';
import { crearClienteConsultas } from '@/services/consultas';
import { useSesion } from '@/services/sesion';

import { consultarAvisos, consultarNoLeidas, marcarLeida, marcarTodasLeidas } from '../api';
import type { Aviso } from '../contrato';
import { cuandoAviso, destinoAviso, estiloAviso } from '../reglas';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/ilustracion-vacia', () => ({ IlustracionVacia: () => null }));
jest.mock('@/components/avatar-persona', () => ({ AvatarPersona: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
}));

/** Las rutas de notificaciones que se pidieron, sin el dominio. */
const pedidas = () =>
  jest
    .mocked(api.peticion)
    .mock.calls.map(([ruta, opciones]) => `${opciones?.metodo ?? 'GET'} ${decodeURIComponent(ruta)}`)
    .filter((r) => r.includes('/notifications'));
const sinLeer = () => screen.queryAllByTestId('sin-leer').length;

beforeEach(async () => {
  jest.clearAllMocks();
  reiniciarMock();
  reiniciarAcceso();
  // La demo entra a ACCONS S.A.S.
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
  jest.spyOn(api, 'peticion');
});
afterEach(() => jest.restoreAllMocks());

describe('Bandeja de notificaciones', () => {
  test('muestra los avisos por día, con los sin leer marcados', async () => {
    await renderizar(<Notificaciones />);

    expect(await screen.findByRole('button', { name: /^Sin leer\. Plazo próximo a vencer\. Contestar la demanda/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Te asignaron una actividad\. Audiencia preliminar/ })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Hoy' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Ayer' })).toBeOnTheScreen();
    expect(sinLeer()).toBe(3);
    // El título se lee entero, no partido en dos.
    expect(screen.getByRole('header', { name: 'Tus notificaciones' })).toBeOnTheScreen();
    expect(screen.getByText('3 sin leer')).toBeOnTheScreen();
  });

  test('tocar un aviso sin leer lo marca (también en el servidor) y lleva a su actividad', async () => {
    const cache = crearClienteConsultas();
    await renderizar(<Notificaciones />, cache);

    await userEvent.press(await screen.findByRole('button', { name: /^Sin leer\. Plazo próximo a vencer/ }));

    expect(router.push).toHaveBeenCalledWith({ pathname: '/actividad/[id]', params: { id: 'act-3' } });
    expect(screen.getByRole('button', { name: /^Plazo próximo a vencer/ })).toBeOnTheScreen();
    expect(sinLeer()).toBe(2);
    expect(screen.getByText('2 sin leer')).toBeOnTheScreen();
    expect(cache.getQueryData(['avisos', 'no-leidas'])).toEqual({ noLeidas: 2 });
    await waitFor(async () => expect((await consultarNoLeidas()).noLeidas).toBe(2));
  });

  test('volver a tocar uno ya leído no gasta otra petición', async () => {
    await renderizar(<Notificaciones />);
    await userEvent.press(await screen.findByRole('button', { name: /^Te asignaron una actividad\. Audiencia preliminar/ }));

    expect(router.push).toHaveBeenCalledWith({ pathname: '/actividad/[id]', params: { id: 'act-2' } });
    expect(pedidas().filter((r) => r.startsWith('POST'))).toEqual([]);
  });

  test('si el servidor no lo guarda, el aviso vuelve a quedar sin leer', async () => {
    await renderizar(<Notificaciones />);
    const aviso = await screen.findByRole('button', { name: /^Sin leer\. La IA terminó el análisis/ });
    jest.mocked(api.peticion).mockImplementationOnce(() => Promise.reject(new Error('sin red')));

    await userEvent.press(aviso);

    expect(router.push).toHaveBeenCalledWith('/revision');
    expect(await screen.findByRole('button', { name: /^Sin leer\. La IA terminó el análisis/ })).toBeOnTheScreen();
    expect(sinLeer()).toBe(3);
  });

  test('"Plazos" pide solo plazos y audiencias al servidor', async () => {
    await renderizar(<Notificaciones />);
    await screen.findByRole('button', { name: /La IA terminó el análisis/ });

    await userEvent.press(screen.getByRole('tab', { name: 'Plazos' }));

    expect(await screen.findByRole('button', { name: /Audiencia en 3 días/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /La IA terminó el análisis/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Nueva solicitud de acceso/ })).toBeNull();
    expect(pedidas()).toContain('GET /notifications?tipos=plazo,audiencia&limite=30');
  });

  test('"Equipo" muestra solicitudes y asignaciones', async () => {
    await renderizar(<Notificaciones />);
    await userEvent.press(await screen.findByRole('tab', { name: 'Equipo' }));

    expect(await screen.findByRole('button', { name: /Nueva solicitud de acceso/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Plazo próximo a vencer/ })).toBeNull();
  });

  test('"Marcar todo como leído" deja todo leído y el botón apagado', async () => {
    await renderizar(<Notificaciones />);
    await screen.findAllByRole('button', { name: /^Sin leer\./ });

    await userEvent.press(screen.getByRole('button', { name: 'Marcar todo como leído' }));

    expect(sinLeer()).toBe(0);
    expect(screen.getByText('Todo leído')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Marcar todo como leído' })).toBeDisabled();
    await waitFor(async () => expect((await consultarNoLeidas()).noLeidas).toBe(0));
  });

  test('carga los avisos anteriores al llegar al final, de a 30', async () => {
    await renderizar(<Notificaciones />);
    await screen.findByRole('button', { name: /Plazo próximo a vencer/ });

    fireEvent(screen.getByTestId('avisos'), 'endReached', { distanceFromEnd: 0 });

    await waitFor(() => expect(pedidas().filter((r) => r.includes('cursor=')).length).toBe(1));
  });

  test('sin avisos muestra "Todo al día"', async () => {
    useSesion.getState().iniciar(await cambiarEspacio('emp-andrade'));
    await renderizar(<Notificaciones />);

    expect(await screen.findByText('Aquí te avisamos de plazos, audiencias y novedades de tu equipo.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Marcar todo como leído' })).toBeDisabled();
  });
});

describe('Cada bandeja es de una persona en una empresa', () => {
  const nuevo = { tipo: 'plazo', titulo: 'Solo para Andrade', cuerpo: 'Un plazo', enlace: null } as const;

  test('otra empresa no ve ni cuenta los avisos de ACCONS', async () => {
    useSesion.getState().iniciar(await cambiarEspacio('emp-andrade'));

    expect((await consultarAvisos({})).avisos).toEqual([]);
    expect((await consultarNoLeidas()).noLeidas).toBe(0);
  });

  test('un aviso de otra empresa no aparece en ACCONS y no se puede marcar desde ahí', async () => {
    const ajeno = avisar('emp-andrade', 'usr-demo', nuevo);

    const pagina = await consultarAvisos({});
    expect(pagina.avisos.some((a) => a.id === ajeno.id)).toBe(false);
    await expect(marcarLeida(ajeno.id)).rejects.toMatchObject({ estado: 404 });
  });

  test('en la misma empresa, otra persona no ve mis avisos ni yo los suyos', async () => {
    const deOtro = avisar('emp-accons', 'usr-mflopez', nuevo);

    expect((await consultarAvisos({})).avisos.some((a) => a.id === deOtro.id)).toBe(false);
    await expect(marcarLeida(deOtro.id)).rejects.toMatchObject({ estado: 404 });
  });

  test('"Marcar todo como leído" solo toca la empresa del token', async () => {
    avisar('emp-andrade', 'usr-demo', nuevo);

    await marcarTodasLeidas();
    useSesion.getState().iniciar(await cambiarEspacio('emp-andrade'));

    expect((await consultarNoLeidas()).noLeidas).toBe(1);
  });

  test('la empresa sale de la sesión: un parámetro de empresa se rechaza', async () => {
    await expect(api.peticion('/notifications?tenantId=emp-andrade')).rejects.toMatchObject({ campos: { tenantId: expect.any(String) } });
  });
});

describe('La campana del Inicio', () => {
  const espacio = { id: 'emp-accons', nombre: 'ACCONS S.A.S.' } as Parameters<typeof EncabezadoInicio>[0]['espacio'];

  test('muestra cuántos avisos hay sin leer y abre la bandeja', async () => {
    await renderizar(<EncabezadoInicio espacio={espacio} cargando={false} nombre="Usuario Demo" foto={null} />);

    const campana = await screen.findByRole('button', { name: 'Notificaciones, 3 sin leer' });
    expect(within(campana).getByText('3')).toBeOnTheScreen();
    await userEvent.press(campana);
    expect(router.push).toHaveBeenCalledWith('/notificaciones');
  });

  test('sin avisos sin leer no hay globito', async () => {
    useSesion.getState().iniciar(await cambiarEspacio('emp-andrade'));
    await renderizar(<EncabezadoInicio espacio={espacio} cargando={false} nombre="Usuario Demo" foto={null} />);

    await waitFor(() => expect(pedidas()).toContain('GET /notifications/unread-count'));
    expect(screen.getByRole('button', { name: 'Notificaciones' })).toBeOnTheScreen();
    expect(screen.queryByTestId('cantidad')).toBeNull();
  });
});

describe('Reglas de los avisos', () => {
  const aviso = (extra: Partial<Aviso>): Aviso => ({
    id: 'a1',
    tipo: 'plazo',
    titulo: 'T',
    cuerpo: 'C',
    enlace: null,
    leida: false,
    creadoEn: '2026-12-25T10:00:00.000Z',
    ...extra,
  });

  test('cada enlace lleva a su pantalla; uno incompleto o desconocido, a ninguna', () => {
    expect(destinoAviso({ tipo: 'documento', id: 'doc-1' })).toEqual({ pathname: '/documento/[id]', params: { id: 'doc-1' } });
    expect(destinoAviso({ tipo: 'caso', id: 'cas-1' })).toEqual({ pathname: '/caso/[id]', params: { id: 'cas-1' } });
    expect(destinoAviso({ tipo: 'cliente', id: 'cli-1' })).toEqual({ pathname: '/cliente/[id]', params: { id: 'cli-1' } });
    expect(destinoAviso({ tipo: 'solicitudes', id: null })).toBe('/solicitudes');
    expect(destinoAviso({ tipo: 'actividad', id: null })).toBeNull();
    expect(destinoAviso({ tipo: 'otra' as 'caso', id: 'x' })).toBeNull();
    expect(destinoAviso(null)).toBeNull();
  });

  test('un tipo que la app no conoce igual se muestra, con la campana', () => {
    expect(estiloAviso('plazo').icono).toBe('reloj');
    expect(estiloAviso('algo_nuevo').icono).toBe('campana');
  });

  test('hoy dice hace cuánto; otro día, la hora (el día ya va en la sección)', () => {
    const ahora = new Date(2026, 11, 25, 12, 0);
    expect(cuandoAviso(aviso({ creadoEn: new Date(2026, 11, 25, 11, 50).toISOString() }), ahora)).toBe('Hace 10 min');
    expect(cuandoAviso(aviso({ creadoEn: new Date(2026, 11, 24, 9, 5).toISOString() }), ahora)).toBe('09:05');
  });
});
