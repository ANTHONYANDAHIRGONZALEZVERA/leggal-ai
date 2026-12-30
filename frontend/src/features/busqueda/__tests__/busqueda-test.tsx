import { act, screen, userEvent } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import Busqueda from '@/app/busqueda';
import { iniciarSesion } from '@/features/auth/api';
import { guardarPermisos } from '@/features/administracion/api';
import { PERMISOS_BASE } from '@/features/administracion/catalogo';
import { buscar } from '@/features/busqueda/api';
import { resaltar } from '@/features/busqueda/resaltar';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { MAXIMO_RECIENTES, usePreferencias } from '@/services/preferencias';
import { useSesion } from '@/services/sesion';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));

const conParametros = (p: Record<string, string>) => jest.mocked(useLocalSearchParams).mockReturnValue(p);

beforeEach(async () => {
  jest.clearAllMocks();
  conParametros({});
  reiniciarMock();
  reiniciarAcceso();
  usePreferencias.getState().olvidarBusquedas();
  // La demo entra a ACCONS S.A.S. (Administradora).
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

describe('Buscar', () => {
  test('busca en todo a la vez, resalta lo hallado y abre el resultado', async () => {
    const user = userEvent.setup();
    await renderizar(<Busqueda />);

    await user.type(screen.getByLabelText('Buscar'), 'contrato');
    expect(await screen.findByRole('header', { name: 'Documentos' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Actividades' })).toBeOnTheScreen();
    // "Contrato" va resaltado dentro del título.
    expect(screen.getByText('Contrato de trabajo.pdf')).toBeOnTheScreen();
    expect(screen.getAllByText('Contrato').length).toBeGreaterThan(0);

    await user.press(screen.getByRole('button', { name: /^Revisar contrato,/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/actividad/[id]', params: { id: 'act-1' } });
    // Lo que abrió queda en Recientes de este teléfono.
    expect(usePreferencias.getState().busquedasRecientes).toEqual(['contrato']);
  });

  test('el chip deja un solo grupo', async () => {
    const user = userEvent.setup();
    await renderizar(<Busqueda />);

    await user.type(screen.getByLabelText('Buscar'), 'contrato');
    await screen.findByRole('header', { name: 'Documentos' });
    await user.press(screen.getByRole('button', { name: 'Actividades' }));

    expect(screen.queryByRole('header', { name: 'Documentos' })).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Revisar contrato,/ })).toBeOnTheScreen();
  });

  test('sin texto muestra las recientes y tocar una la busca otra vez', async () => {
    const user = userEvent.setup();
    usePreferencias.getState().recordarBusqueda('salinas');
    await renderizar(<Busqueda />);

    expect(screen.getByRole('header', { name: 'Recientes' })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'salinas' }));
    expect(screen.getByLabelText('Buscar')).toHaveDisplayValue('salinas');
    expect(await screen.findByRole('header', { name: 'Casos' })).toBeOnTheScreen();
  });

  test('recientes: sin repetir, lo último primero y como mucho 5; se borran al cerrar sesión', async () => {
    await renderizar(<Busqueda />);
    const { recordarBusqueda } = usePreferencias.getState();
    ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'DOS'].forEach(recordarBusqueda);
    expect(usePreferencias.getState().busquedasRecientes).toEqual(['DOS', 'seis', 'cinco', 'cuatro', 'tres']);
    expect(usePreferencias.getState().busquedasRecientes).toHaveLength(MAXIMO_RECIENTES);

    // Pueden tener nombres de clientes: no se quedan en el teléfono de otra
    // persona, tampoco si la sesión se vence o la revocan (sin tocar "Cerrar sesión").
    await act(() => useSesion.getState().cerrar());
    expect(usePreferencias.getState().busquedasRecientes).toEqual([]);
  });

  test('"Preguntar a la IA" lleva la búsqueda al chat', async () => {
    const user = userEvent.setup();
    await renderizar(<Busqueda />);

    await user.type(screen.getByLabelText('Buscar'), 'plazos');
    await user.press(await screen.findByRole('button', { name: 'Preguntar a la IA sobre plazos' }));

    expect(router.push).toHaveBeenCalledWith({ pathname: '/chat', params: { pregunta: 'plazos' } });
  });

  test('sin coincidencias lo dice', async () => {
    const user = userEvent.setup();
    await renderizar(<Busqueda />);

    await user.type(screen.getByLabelText('Buscar'), 'zzzz');

    expect(await screen.findByText('Sin resultados para “zzzz”.')).toBeOnTheScreen();
  });

  test('con 1 letra no pide nada al servidor y dice cuántas faltan', async () => {
    const pedir = jest.spyOn(api, 'peticion');
    const user = userEvent.setup();
    await renderizar(<Busqueda />);
    // Recién abierta no queda en blanco: explica qué se puede buscar.
    expect(screen.getByText(/^Busca por número de proceso/)).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Buscar'), 'a');
    await new Promise((r) => setTimeout(r, 400));
    expect(screen.getByText('Escribe al menos 2 letras para buscar.')).toBeOnTheScreen();

    expect(pedir).not.toHaveBeenCalledWith(expect.stringContaining('/search'), expect.anything());
    pedir.mockRestore();
  });

  test('espera a que deje de escribir: una sola petición por palabra', async () => {
    const pedir = jest.spyOn(api, 'peticion');
    const user = userEvent.setup();
    await renderizar(<Busqueda />);

    await user.type(screen.getByLabelText('Buscar'), 'contrato');
    await screen.findByRole('header', { name: 'Documentos' });

    const busquedas = pedir.mock.calls.filter(([ruta]) => String(ruta).startsWith('/search'));
    expect(busquedas).toHaveLength(1);
    pedir.mockRestore();
  });

  test('servidor: menos de 2 letras es 400 y solo busca en lo que su rol puede ver', async () => {
    const r = await buscar('a').catch((e) => e);
    expect(r).toMatchObject({ estado: 400, codigo: 'VALIDACION' });

    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, documentos: 'ninguno' });
    const sinDocs = await buscar('contrato');
    expect(sinDocs.documentos).toEqual([]);
    expect(sinDocs.actividades.length).toBeGreaterThan(0);
  });
});

describe('Reglas', () => {
  test('resaltar: sin importar tildes ni mayúsculas', () => {
    expect(resaltar('Cláusula de terminación', 'clausula')).toEqual({
      antes: '',
      hallado: 'Cláusula',
      despues: ' de terminación',
    });
    expect(resaltar('Revisar contrato', 'CONTRATO')).toEqual({ antes: 'Revisar ', hallado: 'contrato', despues: '' });
    expect(resaltar('Demanda.pdf', 'poder')).toEqual({ antes: 'Demanda.pdf', hallado: '', despues: '' });
  });
});
