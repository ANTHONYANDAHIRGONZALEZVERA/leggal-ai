import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { consultarYo, iniciarSesion } from '@/features/auth/api';
import { consultarUsuario } from '@/features/onboarding/api';
import { crearEmpresa } from '@/features/empresas/api';
import { useBorradorOnboarding } from '@/features/onboarding/borrador';
import { enviarOnboarding } from '@/features/onboarding/envio';
import { reiniciarMock, USUARIO_DEMO, USUARIO_NUEVO } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import { AccesoRapidoDev, debeMostrarAccesoRapido, mostrarAccesoRapido } from '../acceso-rapido-dev';

// Acceso rápido de desarrollo en el Login. En Jest __DEV__ es true y no hay
// EXPO_PUBLIC_API_URL (API simulada), como al desarrollar con Expo Go.
beforeEach(() => {
  reiniciarMock();
  useSesion.getState().cerrar();
});

describe('<AccesoRapidoDev />', () => {
  test('se muestra solo en desarrollo con la API simulada', async () => {
    expect(mostrarAccesoRapido).toBe(true);

    await render(<AccesoRapidoDev />);

    expect(screen.getByText('Solo desarrollo · entrar sin escribir')).toBeOnTheScreen();
  });

  test('fuera de desarrollo aparece solo en el APK de demostración, nunca en producción', () => {
    // APK "preview" de eas.json: modo demo con la API simulada.
    expect(debeMostrarAccesoRapido(false, { usarMock: true, modoDemo: true })).toBe(true);
    // Producción: backend real y sin modo demo.
    expect(debeMostrarAccesoRapido(false, { usarMock: false, modoDemo: false })).toBe(false);
    // En desarrollo con el backend real tampoco: las cuentas de prueba solo existen en la simulada.
    expect(debeMostrarAccesoRapido(true, { usarMock: false, modoDemo: false })).toBe(false);
  });

  test('"Demo · Empresa" entra con la cuenta demo, que ya hizo el onboarding', async () => {
    const user = userEvent.setup();
    await render(<AccesoRapidoDev />);

    await user.press(screen.getByLabelText('Entrar como Demo · Empresa'));

    await waitFor(() =>
      expect(useSesion.getState().usuario).toMatchObject({ correo: 'demo@leggal.ai', onboardingCompleto: true }),
    );
  });

  test('"Personal · Inicio" entra con una cuenta en modo Personal: onboarding hecho y solo su espacio personal', async () => {
    const user = userEvent.setup();
    await render(<AccesoRapidoDev />);

    await user.press(screen.getByLabelText('Entrar como Personal · Inicio'));

    await waitFor(() =>
      expect(useSesion.getState().usuario).toMatchObject({ correo: 'personal@leggal.ai', nombre: 'Luis Paredes', onboardingCompleto: true }),
    );
    const { empresas } = await consultarYo();
    expect(empresas).toEqual([expect.objectContaining({ tipo: 'personal', estadoMembresia: 'activa' })]);
  });

  test('"Cuenta nueva · Onboarding" entra con una cuenta que tiene el onboarding pendiente', async () => {
    const user = userEvent.setup();
    await render(<AccesoRapidoDev />);

    await user.press(screen.getByLabelText('Entrar como Cuenta nueva · Onboarding'));

    await waitFor(() =>
      expect(useSesion.getState().usuario).toMatchObject({
        correo: 'nuevo@leggal.ai',
        nombre: 'Andrea Ruiz',
        onboardingCompleto: false,
      }),
    );
  });

  test('"Cuenta nueva · Onboarding" empieza de cero aunque ya haya terminado el onboarding', async () => {
    // Termina el onboarding: crea su empresa y toma @andrea.r.
    useSesion.getState().iniciar(await iniciarSesion({ correo: USUARIO_NUEVO.correo, contrasena: USUARIO_NUEVO.contrasena }));
    const borrador = useBorradorOnboarding.getState();
    borrador.guardarPerfil({ nombre: 'Andrea Ruiz', usuario: 'andrea.r' });
    borrador.guardarArea({ rol: 'abogado', materias: [], matricula: null });
    borrador.guardarModo('colaborativo');
    const creada = await crearEmpresa({ razonSocial: 'Estudio Ruiz', ruc: '1790099999001', tamanoEquipo: '1-5' });
    useSesion.getState().iniciar(creada);
    borrador.guardarEmpresa(creada.empresa);
    await enviarOnboarding({ usos: ['resumir_documentos'], canal: 'ambos', notificaciones: { plazos: false, resumenDiario: false } });
    useSesion.getState().cerrar();

    const user = userEvent.setup();
    await render(<AccesoRapidoDev />);
    await user.press(screen.getByLabelText('Entrar como Cuenta nueva · Onboarding'));

    await waitFor(() => expect(useSesion.getState().usuario).toMatchObject({ correo: 'nuevo@leggal.ai', onboardingCompleto: false }));
    // Sin la empresa de antes, y su @usuario y su RUC quedan libres otra vez.
    expect((await consultarYo()).empresas).toEqual([]);
    expect(await consultarUsuario('andrea.r')).toMatchObject({ disponible: true });
    const otraVez = await crearEmpresa({ razonSocial: 'Estudio Ruiz', ruc: '1790099999001', tamanoEquipo: '1-5' });
    expect(otraVez.empresa.nombre).toBe('Estudio Ruiz');
    // Las demás cuentas no se tocan.
    expect((await iniciarSesion({ correo: USUARIO_DEMO.correo, contrasena: USUARIO_DEMO.contrasena })).usuario.onboardingCompleto).toBe(true);
  });
});
