import { useNetInfo } from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';
import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import Espacios from '@/app/espacios';
import { iniciarSesion } from '@/features/auth/api';
import { claveYo, espacioActivo } from '@/features/inicio/espacio';
import { useBorradorOnboarding } from '@/features/onboarding/borrador';
import { enviarOnboarding } from '@/features/onboarding/envio';
import { renderizar } from '@/pruebas/renderizar';
import { api } from '@/services/api';
import { RUTAS_AUTH } from '@/services/api/contrato';
import { ErrorApi } from '@/services/api/errores';
import { leerCarga } from '@/services/api/jwt';
import { reiniciarMock, USUARIO_DEMO, USUARIO_NUEVO } from '@/services/api/mock';
import type { RespuestaYoApi } from '@/services/api/contrato';
import { crearClienteConsultas } from '@/services/consultas';
import { useSesion } from '@/services/sesion';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => true) },
}));

beforeEach(() => {
  jest.clearAllMocks();
  reiniciarMock();
  useBorradorOnboarding.getState().vaciar();
});

async function entrar(cuenta: { correo: string; contrasena: string }) {
  useSesion.getState().iniciar(await iniciarSesion({ correo: cuenta.correo, contrasena: cuenta.contrasena }));
}

const opcion = (nombre: RegExp) => screen.findByRole('radio', { name: nombre });
const tidActual = () => leerCarga(useSesion.getState().tokens?.acceso ?? '')?.tid;

// "Elige tu espacio" (F38).
describe('Elige tu espacio', () => {
  test('en modo Empresa lista sus empresas y su espacio personal, con la que está en uso elegida', async () => {
    await entrar(USUARIO_DEMO);
    await renderizar(<Espacios />);

    expect(await opcion(/^ACCONS S\.A\.S\., Administrador/)).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Bufete Andrade & Asociados, Abogado\/a/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /^Espacio personal, Solo tú/ })).toBeOnTheScreen();
    // La solicitud pendiente no se puede elegir.
    expect(screen.queryByText('Notaría Primera de Quito')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Entrar a ACCONS S.A.S.' })).toBeOnTheScreen();
  });

  test('en modo Personal solo está su espacio personal y le explica cómo trabajar con un equipo', async () => {
    await entrar(USUARIO_NUEVO);
    const borrador = useBorradorOnboarding.getState();
    borrador.guardarPerfil({ nombre: 'Andrea Ruiz', usuario: 'andrea.r' });
    borrador.guardarArea({ rol: 'abogado', materias: [], matricula: null });
    borrador.guardarModo('personal');
    await enviarOnboarding({ usos: ['resumir_documentos'], canal: 'ambos', notificaciones: { plazos: false, resumenDiario: false } });
    await renderizar(<Espacios />);

    expect(await opcion(/^Espacio personal/)).toBeChecked();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.getByText(/Trabajas en modo personal/)).toBeOnTheScreen();
  });

  test('al entrar a otra empresa: token con su tid, nada de la anterior en caché y vuelve con la empresa nueva', async () => {
    await entrar(USUARIO_DEMO);
    const cache = crearClienteConsultas();
    cache.setQueryData(['casos'], ['un caso de ACCONS']);
    // Qué empresa tiene la caché justo cuando vuelve al Inicio.
    let empresaAlVolver: string | undefined;
    jest.mocked(router.back).mockImplementation(() => {
      empresaAlVolver = espacioActivo(cache.getQueryData<RespuestaYoApi>(claveYo)!)?.nombre;
    });
    const user = userEvent.setup();
    await renderizar(<Espacios />, cache);

    await user.press(await opcion(/^Bufete Andrade/));
    await user.press(screen.getByRole('button', { name: 'Entrar a Bufete Andrade & Asociados' }));

    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(tidActual()).toBe('emp-andrade');
    // Lo de la empresa anterior ya no está.
    expect(cache.getQueryData(['casos'])).toBeUndefined();
    // Al volver, /auth/me ya trae la empresa nueva: el Inicio no ve ni un instante la anterior.
    expect(empresaAlVolver).toBe('Bufete Andrade & Asociados');
  });

  test('si no puede entrar (por ejemplo SIN_ACCESO_EMPRESA) vuelve a pedir /auth/me y sigue en la que estaba', async () => {
    await entrar(USUARIO_DEMO);
    const cache = crearClienteConsultas();
    const invalidar = jest.spyOn(cache, 'invalidateQueries');
    // Lo suspendieron con la lista abierta: el servidor rechaza el cambio.
    const original = api.peticion.bind(api);
    jest.spyOn(api, 'peticion').mockImplementation((ruta, opciones) =>
      ruta === RUTAS_AUTH.cambiarEspacio
        ? Promise.reject(new ErrorApi('SIN_ACCESO_EMPRESA', 403))
        : original(ruta, opciones),
    );
    const user = userEvent.setup();
    await renderizar(<Espacios />, cache);

    await user.press(await opcion(/^Bufete Andrade/));
    await user.press(screen.getByRole('button', { name: 'Entrar a Bufete Andrade & Asociados' }));

    await waitFor(() => expect(invalidar).toHaveBeenCalledWith({ queryKey: claveYo }));
    expect(tidActual()).toBe('emp-accons');
    expect(router.back).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  test('también puede pasar a su espacio personal', async () => {
    await entrar(USUARIO_DEMO);
    const user = userEvent.setup();
    await renderizar(<Espacios />);

    await user.press(await opcion(/^Espacio personal/));
    await user.press(screen.getByRole('button', { name: 'Entrar a Espacio personal' }));

    // Vuelve después de guardar el token: sin esperarlo, ese aviso caía en la prueba siguiente.
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    expect(tidActual()).toBe('esp-demo');
  });

  test('si elige la que ya está en uso, vuelve sin pedir nada al servidor', async () => {
    await entrar(USUARIO_DEMO);
    const tokenAntes = useSesion.getState().tokens?.acceso;
    const user = userEvent.setup();
    await renderizar(<Espacios />);

    await user.press(await screen.findByRole('button', { name: 'Entrar a ACCONS S.A.S.' }));

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(useSesion.getState().tokens?.acceso).toBe(tokenAntes);
  });

  test('"Registrar nueva empresa" abre Crear empresa', async () => {
    await entrar(USUARIO_DEMO);
    const user = userEvent.setup();
    await renderizar(<Espacios />);

    await user.press(await screen.findByRole('button', { name: '+ Registrar nueva empresa' }));

    expect(router.push).toHaveBeenCalledWith({ pathname: '/unirme-empresa', params: { pestana: 'crear' } });
  });

  test('sin red y sin sus espacios cargados muestra "Sin conexión" y deja volver', async () => {
    const user = userEvent.setup();
    await entrar(USUARIO_DEMO);
    jest.mocked(useNetInfo).mockReturnValue({ isConnected: false, isInternetReachable: false } as ReturnType<typeof useNetInfo>);
    // Como en la app sin red: la consulta espera en vez de fallar.
    onlineManager.setOnline(false);
    try {
      await renderizar(<Espacios />);

      expect(screen.getByText('conexión')).toBeOnTheScreen();
      expect(screen.queryByText('Cargando tus espacios…')).not.toBeOnTheScreen();
      await user.press(screen.getByRole('button', { name: 'Volver' }));
      expect(router.back).toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(true);
      jest.mocked(useNetInfo).mockReturnValue({ isConnected: true, isInternetReachable: true } as ReturnType<typeof useNetInfo>);
    }
  });
});
