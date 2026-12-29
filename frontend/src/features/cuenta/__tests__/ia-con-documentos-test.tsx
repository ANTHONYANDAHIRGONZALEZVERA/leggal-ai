import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import Chat from '@/app/chat';
import DetalleDocumento from '@/app/documento/[id]';
import { iniciarSesion } from '@/features/auth/api';
import { consultarDocumento } from '@/features/documentos/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { ErrorApi } from '@/services/api/errores';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { crearClienteConsultas } from '@/services/consultas';
import { useSesion } from '@/services/sesion';

import { guardarConsentimientos } from '../api';
import { CLAVES_CUENTA, RUTAS_CUENTA } from '../contrato';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));

const BLOQUEO = 'La IA no puede leer tus documentos';
const conParametros = (p: Record<string, string>) => jest.mocked(useLocalSearchParams).mockReturnValue(p);
const consultasIa = () => jest.mocked(api.peticion).mock.calls.filter(([ruta]) => ruta === '/ia/consultar');

beforeEach(async () => {
  jest.clearAllMocks();
  conParametros({});
  reiniciarMock();
  reiniciarAcceso();
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
  jest.spyOn(api, 'peticion');
});
afterEach(() => jest.restoreAllMocks());

// "IA con mis documentos" (Privacidad y datos): apagado, ningún documento llega a la IA.
describe('IA con mis documentos apagado', () => {
  test('documento: sin "Analizar" ni "Preguntar"; explica por qué y lleva a Privacidad', async () => {
    const user = userEvent.setup();
    await guardarConsentimientos({ iaConDocumentos: false });
    conParametros({ id: 'doc-4' });
    await renderizar(<DetalleDocumento />);

    expect(await screen.findByText(BLOQUEO)).toBeOnTheScreen();
    expect(screen.getByText('Aún no fue analizado')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Analizar con IA' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Preguntar a la IA sobre este documento' })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Ir a Privacidad' }));
    expect(router.push).toHaveBeenCalledWith('/privacidad');
  });

  test('documento ya analizado: lo extraído se sigue viendo', async () => {
    await guardarConsentimientos({ iaConDocumentos: false });
    conParametros({ id: 'doc-1' });
    await renderizar(<DetalleDocumento />);

    expect(await screen.findByText(BLOQUEO)).toBeOnTheScreen();
    expect(screen.getByText('Datos extraídos')).toBeOnTheScreen();
  });

  test('hoja "Analizar un documento": no deja subir, sí pegar el texto; Privacidad cierra la hoja', async () => {
    const user = userEvent.setup();
    await guardarConsentimientos({ iaConDocumentos: false });
    await renderizar(<Chat />);
    await user.press(await screen.findByText('Analizar un documento'));

    expect(await screen.findByText(BLOQUEO)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Subir un archivo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Pegar o escribir el texto' })).toBeEnabled();
    await user.press(screen.getByRole('button', { name: 'Ir a Privacidad' }));
    expect(router.push).toHaveBeenCalledWith('/privacidad');
    expect(screen.queryByRole('button', { name: 'Subir un archivo' })).not.toBeOnTheScreen();
  });

  test('chat sobre un documento: no envía nada, ni la pregunta que trae; al encenderlo, sí', async () => {
    await guardarConsentimientos({ iaConDocumentos: false });
    conParametros({ documentoId: 'doc-7', pregunta: '¿Qué riesgos ves?' });
    const cache = crearClienteConsultas();
    await renderizar(<Chat />, cache);

    expect(await screen.findByText(BLOQUEO)).toBeOnTheScreen();
    expect(await screen.findByText('Contrato de arrendamiento.pdf')).toBeOnTheScreen();
    expect(consultasIa()).toHaveLength(0);

    await guardarConsentimientos({ iaConDocumentos: true });
    await cache.invalidateQueries({ queryKey: CLAVES_CUENTA.consentimientos });
    await waitFor(() => expect(consultasIa()).toHaveLength(1));
    expect(screen.queryByText(BLOQUEO)).not.toBeOnTheScreen();
  });

  test('si se apaga con el chat del documento abierto, no se puede seguir preguntando', async () => {
    const user = userEvent.setup();
    conParametros({ documentoId: 'doc-7', pregunta: '¿Qué riesgos ves?' });
    const cache = crearClienteConsultas();
    await renderizar(<Chat />, cache);
    expect(await screen.findByText('Resúmelo en puntos')).toBeOnTheScreen();

    await guardarConsentimientos({ iaConDocumentos: false });
    await cache.invalidateQueries({ queryKey: CLAVES_CUENTA.consentimientos });
    expect(await screen.findByText(BLOQUEO)).toBeOnTheScreen();
    expect(screen.queryByText('Resúmelo en puntos')).not.toBeOnTheScreen();
    await user.type(screen.getByLabelText('Mensaje'), 'Otra pregunta');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    expect(consultasIa()).toHaveLength(1);
  });

  test('el chat general sigue funcionando: no usa documentos', async () => {
    const user = userEvent.setup();
    await guardarConsentimientos({ iaConDocumentos: false });
    await renderizar(<Chat />);

    await user.type(await screen.findByLabelText('Mensaje'), 'Hola');
    await user.press(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(consultasIa()).toHaveLength(1));
    expect(screen.queryByText(BLOQUEO)).not.toBeOnTheScreen();
  });
});

describe('cuando la app no tiene la respuesta', () => {
  test('si no se pudo comprobar, se trata como un no y deja reintentar', async () => {
    const user = userEvent.setup();
    let falla = true;
    jest.mocked(api.peticion).mockRestore();
    const real = api.peticion.bind(api);
    jest
      .spyOn(api, 'peticion')
      .mockImplementation((ruta, opciones) =>
        ruta === RUTAS_CUENTA.consentimientos && falla ? Promise.reject(new ErrorApi('NO_EXISTE', 404)) : real(ruta, opciones),
      );
    conParametros({ id: 'doc-4' });
    await renderizar(<DetalleDocumento />);

    expect(await screen.findByText('No pudimos comprobar tu permiso')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Analizar con IA' })).not.toBeOnTheScreen();
    falla = false;
    await user.press(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', { name: 'Analizar con IA' })).toBeOnTheScreen();
  });

  test('si lo apagó en otro teléfono, el servidor lo rechaza (403) y la pantalla lo explica', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'doc-4' });
    await renderizar(<DetalleDocumento />);
    const analizar = await screen.findByRole('button', { name: 'Analizar con IA' });
    await guardarConsentimientos({ iaConDocumentos: false });

    await user.press(analizar);
    expect(await screen.findByText(BLOQUEO)).toBeOnTheScreen();
    expect(await screen.findByText(/^Apagaste "IA con mis documentos"\. Enciéndelo/)).toBeOnTheScreen();
    expect((await consultarDocumento('doc-4')).estado).toBe('sin_analizar');
  });
});
