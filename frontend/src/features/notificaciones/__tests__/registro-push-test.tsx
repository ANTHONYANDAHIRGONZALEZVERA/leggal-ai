import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { useSesion } from '@/services/sesion';

import * as permiso from '../permiso';
import * as push from '../push';
import { clavePermisoNotificaciones } from '../use-permiso-notificaciones';
import { useRegistroPush } from '../use-registro-push';

// Cuándo se registra el token push: con sesión y permiso, nunca pidiendo el permiso.
jest.mock('../permiso', () => ({
  consultarPermisoNotificaciones: jest.fn(),
  pedirPermisoNotificaciones: jest.fn(),
}));
jest.mock('../push', () => ({ registrarTokenPush: jest.fn(async () => true) }));

const sistema = jest.mocked(permiso);
const registrar = jest.mocked(push.registrarTokenPush);

const USUARIO = {
  id: 'u1',
  nombre: 'Ana Pérez',
  nombreVisible: null,
  nombreUsuario: null,
  correo: 'ana@ejemplo.com',
  correoVerificado: true,
  onboardingCompleto: true,
  creadoEn: '2026-12-01T00:00:00Z',
};
const entrar = (id = 'u1') =>
  act(async () => useSesion.getState().iniciar({ tokenAcceso: 'a', tokenRefresco: 'r', venceEn: 900, usuario: { ...USUARIO, id } }));

async function montar() {
  const clienteConsultas = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const envoltorio = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={clienteConsultas}>{children}</QueryClientProvider>
  );
  await renderHook(() => useRegistroPush(), { wrapper: envoltorio });
  return clienteConsultas;
}

beforeEach(async () => {
  jest.clearAllMocks();
  await act(async () => useSesion.getState().cerrar());
});

describe('registro del token push', () => {
  test('con sesión y permiso concedido, lo registra una vez', async () => {
    sistema.consultarPermisoNotificaciones.mockResolvedValue('concedido');
    await entrar();
    await montar();

    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
    expect(sistema.pedirPermisoNotificaciones).not.toHaveBeenCalled();
  });

  test.each(['preguntar', 'bloqueado'] as const)('con el permiso %s no registra ni pide el permiso', async (estado) => {
    sistema.consultarPermisoNotificaciones.mockResolvedValue(estado);
    await entrar();
    const clienteConsultas = await montar();

    await waitFor(() => expect(clienteConsultas.getQueryData(clavePermisoNotificaciones)).toBe(estado));
    expect(registrar).not.toHaveBeenCalled();
    expect(sistema.pedirPermisoNotificaciones).not.toHaveBeenCalled();
  });

  test('sin sesión no registra, y al entrar sí', async () => {
    sistema.consultarPermisoNotificaciones.mockResolvedValue('concedido');
    const clienteConsultas = await montar();
    await waitFor(() => expect(clienteConsultas.getQueryData(clavePermisoNotificaciones)).toBe('concedido'));
    expect(registrar).not.toHaveBeenCalled();

    await entrar();
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
  });

  test('cada sesión nueva lo registra de nuevo (el logout dio de baja el anterior)', async () => {
    sistema.consultarPermisoNotificaciones.mockResolvedValue('concedido');
    await entrar();
    await montar();
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));

    await act(async () => useSesion.getState().cerrar());
    await entrar('u2');
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(2));
  });

  test('cuando el permiso pasa a concedido (en el onboarding), lo registra en el momento', async () => {
    sistema.consultarPermisoNotificaciones.mockResolvedValue('preguntar');
    await entrar();
    const clienteConsultas = await montar();
    await waitFor(() => expect(clienteConsultas.getQueryData(clavePermisoNotificaciones)).toBe('preguntar'));

    await act(async () => clienteConsultas.setQueryData(clavePermisoNotificaciones, 'concedido'));
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
  });

  test('al volver de Ajustes con el permiso activado, lo registra', async () => {
    let cambio: ((estado: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_tipo, oyente) => {
      cambio = oyente;
      return { remove: jest.fn() };
    });
    sistema.consultarPermisoNotificaciones.mockResolvedValue('bloqueado');
    await entrar();
    await montar();
    await waitFor(() => expect(sistema.consultarPermisoNotificaciones).toHaveBeenCalled());

    sistema.consultarPermisoNotificaciones.mockResolvedValue('concedido');
    await act(async () => cambio?.('active'));
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
  });

  test('si el registro falla (sin red), no rompe nada', async () => {
    registrar.mockRejectedValueOnce(new Error('sin red'));
    sistema.consultarPermisoNotificaciones.mockResolvedValue('concedido');
    await entrar();
    await montar();
    await waitFor(() => expect(registrar).toHaveBeenCalledTimes(1));
  });
});
