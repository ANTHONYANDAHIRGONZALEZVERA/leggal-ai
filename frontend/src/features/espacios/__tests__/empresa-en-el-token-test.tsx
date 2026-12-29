import { waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { iniciarSesion } from '@/features/auth/api';
import { solicitarAcceso } from '@/features/empresas/api';
import { renderizar } from '@/pruebas/renderizar';
import { api } from '@/services/api';
import { leerCarga } from '@/services/api/jwt';
import { reiniciarMock, USUARIO_DEMO, USUARIO_NUEVO } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import { useEmpresaEnElToken } from '../use-empresa-en-el-token';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const entrar = async (cuenta: { correo: string; contrasena: string }) => useSesion.getState().iniciar(await iniciarSesion(cuenta));
const tid = () => leerCarga(useSesion.getState().tokens!.acceso)?.tid;

function Prueba() {
  useEmpresaEnElToken();
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  reiniciarMock();
});

// El token siempre trae una empresa (revisión de Joel en la #34).
describe('Empresa en el token', () => {
  test('con una sola empresa activa y el token sin empresa, entra a esa sola', async () => {
    // La cuenta nueva pide entrar a ACCONS y la demo la aprueba.
    await entrar(USUARIO_NUEVO);
    const solicitud = await solicitarAcceso('ACC-7K2');
    await entrar(USUARIO_DEMO);
    await api.peticion(`/join-requests/${solicitud.id}/approve`, { metodo: 'POST', cuerpo: {} });
    // Vuelve a entrar: nunca trabajó en una empresa, el login no trae ninguna.
    await entrar(USUARIO_NUEVO);
    expect(tid()).toBeNull();

    await renderizar(<Prueba />);

    await waitFor(() => expect(tid()).toBe('emp-accons'));
    expect(router.push).not.toHaveBeenCalled();
  });

  test('sin ninguna empresa activa, crea su espacio personal y entra', async () => {
    await entrar(USUARIO_NUEVO);
    await solicitarAcceso('ACC-7K2'); // sigue en espera: no cuenta

    await renderizar(<Prueba />);

    await waitFor(() => expect(tid()).toMatch(/^esp-/));
  });

  test('con empresa en el token no hace nada', async () => {
    await entrar(USUARIO_DEMO);
    const antes = useSesion.getState().tokens;

    await renderizar(<Prueba />);
    await new Promise((r) => setTimeout(r, 50));

    expect(useSesion.getState().tokens).toBe(antes);
    expect(router.push).not.toHaveBeenCalled();
  });
});
