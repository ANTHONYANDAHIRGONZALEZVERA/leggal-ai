import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import Busqueda from '@/app/busqueda';
import Chat from '@/app/chat';
import HistorialChats from '@/app/historial-chats';
import { guardarPermisos } from '@/features/administracion/api';
import { PERMISOS_BASE } from '@/features/administracion/catalogo';
import { cerrarSesion, iniciarSesion } from '@/features/auth/api';
import { buscar } from '@/features/busqueda/api';
import { resaltar } from '@/features/busqueda/resaltar';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { MAXIMO_RECIENTES, usePreferencias } from '@/services/preferencias';
import { useSesion } from '@/services/sesion';

import { consultarConversaciones, crearConversacion, enviarMensaje } from '../api';
import type { ConversacionResumen } from '../contrato';
import { agruparHistorial, cuando, grupoDe } from '../historial';
import { AVISO_IA, AVISO_VOZ } from '../piezas';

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
    const { recordarBusqueda } = usePreferencias.getState();
    ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'DOS'].forEach(recordarBusqueda);
    expect(usePreferencias.getState().busquedasRecientes).toEqual(['DOS', 'seis', 'cinco', 'cuatro', 'tres']);
    expect(usePreferencias.getState().busquedasRecientes).toHaveLength(MAXIMO_RECIENTES);

    // Pueden tener nombres de clientes: no se quedan en el teléfono de otra persona.
    await cerrarSesion();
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

  test('con 1 letra no pide nada al servidor', async () => {
    const pedir = jest.spyOn(api, 'peticion');
    const user = userEvent.setup();
    await renderizar(<Busqueda />);

    await user.type(screen.getByLabelText('Buscar'), 'a');
    await new Promise((r) => setTimeout(r, 400));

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

describe('Asistente jurídico', () => {
  test('sin contexto ofrece ideas; una pregunta trae la respuesta con su aviso de revisión', async () => {
    const user = userEvent.setup();
    await renderizar(<Chat />);

    expect(await screen.findByText('Contexto: general')).toBeOnTheScreen();
    await user.press(await screen.findByText('¿Qué audiencias tengo esta semana?'));

    expect(await screen.findByText('Tus próximos 7 días')).toBeOnTheScreen();
    expect(screen.getByText('Audiencia preliminar')).toBeOnTheScreen();
    expect(screen.getByText(AVISO_IA)).toBeOnTheScreen();
    // Queda en el historial con la primera pregunta como título.
    const lista = await consultarConversaciones();
    expect(lista[0]).toMatchObject({ titulo: '¿Qué audiencias tengo esta semana?', tipo: 'texto' });
  });

  test('desde un documento: lo muestra arriba, envía la pregunta sola y cita sus páginas', async () => {
    conParametros({ documentoId: 'doc-7', pregunta: 'Resume el documento y extrae las fechas clave' });
    await renderizar(<Chat />);

    expect(await screen.findByText('Resumen generado')).toBeOnTheScreen();
    expect(screen.getByText('Contrato de arrendamiento.pdf')).toBeOnTheScreen();
    expect(screen.getByText('Contexto: Proceso 0138 · Terminación de arrendamiento')).toBeOnTheScreen();
    expect(screen.getByText('Cláusula 4 · pág. 3')).toBeOnTheScreen();
    expect(screen.getByText('USD 1.800')).toBeOnTheScreen();
    // Se envió una sola vez.
    expect(screen.getAllByText('Resume el documento y extrae las fechas clave')).toHaveLength(1);
  });

  test('las acciones: "Ver riesgos" pregunta y "Crear actividad" abre el formulario del caso', async () => {
    const user = userEvent.setup();
    conParametros({ documentoId: 'doc-7', pregunta: 'Resume el documento' });
    await renderizar(<Chat />);
    await screen.findByText('Resumen generado');

    await user.press(screen.getByRole('button', { name: 'Ver riesgos' }));
    expect(await screen.findByText('Riesgos a revisar')).toBeOnTheScreen();

    await user.press(screen.getAllByRole('button', { name: 'Crear actividad' })[0]);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/actividad/nueva', params: { casoId: 'cas-0138' } });
  });

  test('escribir y enviar; el micrófono avisa que la voz llega pronto', async () => {
    const user = userEvent.setup();
    await renderizar(<Chat />);
    await screen.findByText('¿En qué te ayudo?');

    await user.press(screen.getByRole('button', { name: 'Hablar' }));
    expect(await screen.findByText(AVISO_VOZ)).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Mensaje'), 'Redacta una notificación');
    await user.press(screen.getByRole('button', { name: 'Enviar' }));

    expect(await screen.findByText('Borrador')).toBeOnTheScreen();
    expect(screen.getByLabelText('Mensaje')).toHaveDisplayValue('');
  });

  test('si no se pudo enviar, lo escrito vuelve a la caja', async () => {
    const user = userEvent.setup();
    await renderizar(<Chat />);
    await screen.findByText('¿En qué te ayudo?');
    // Le quitan "editar" del asistente con el chat abierto.
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, asistente_ia: 'ver' });

    await user.type(screen.getByLabelText('Mensaje'), 'Hola');
    await user.press(screen.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(screen.getByLabelText('Mensaje')).toHaveDisplayValue('Hola'));
    expect(screen.queryByText('Hola')).not.toBeOnTheScreen();
  });

  test('servidor: solo ve sus conversaciones, valida el contexto y exige permiso', async () => {
    const mias = await consultarConversaciones();
    expect(mias.map((c) => c.id)).toEqual(['con-1', 'con-2', 'con-3', 'con-4', 'con-5']);
    // Una conversación vacía no aparece en el historial.
    const nueva = await crearConversacion({ casoId: null, documentoId: null });
    expect((await consultarConversaciones()).some((c) => c.id === nueva.id)).toBe(false);

    expect(await crearConversacion({ casoId: null, documentoId: 'doc-x' }).catch((e) => e)).toMatchObject({ estado: 400 });
    expect(await enviarMensaje('con-x', 'Hola').catch((e) => e)).toMatchObject({ estado: 404 });
    expect(await enviarMensaje(nueva.id, '   ').catch((e) => e)).toMatchObject({ estado: 400 });

    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, asistente_ia: 'ninguno' });
    expect(await consultarConversaciones().catch((e) => e)).toMatchObject({ estado: 403, codigo: 'SIN_PERMISO' });
  });
});

describe('Tus conversaciones', () => {
  test('agrupa por día, filtra, busca y retoma una conversación', async () => {
    const user = userEvent.setup();
    await renderizar(<HistorialChats />);

    expect(await screen.findByRole('header', { name: 'Hoy' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Esta semana' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Antes' })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Por voz' }));
    await waitFor(() => expect(screen.queryByText('Resumen del contrato de arrendamiento')).not.toBeOnTheScreen());
    expect(screen.getByText('¿Qué audiencias tengo esta semana?')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Todos' }));
    await user.type(screen.getByLabelText('Buscar en el historial'), 'clausulas');
    await waitFor(() => expect(screen.queryByText('Partes del proceso laboral')).not.toBeOnTheScreen());

    await user.press(screen.getByRole('button', { name: /^Riesgos en cláusulas de terminación,/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/chat', params: { id: 'con-3' } });

    await user.press(screen.getByRole('button', { name: 'Nuevo chat' }));
    expect(router.push).toHaveBeenCalledWith('/chat');
  });

  test('con un filtro sin resultados lo dice', async () => {
    const user = userEvent.setup();
    await renderizar(<HistorialChats />);
    await screen.findByRole('header', { name: 'Hoy' });

    await user.type(screen.getByLabelText('Buscar en el historial'), 'xyz');

    expect(await screen.findByText('Ninguna conversación coincide.')).toBeOnTheScreen();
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

  test('cuándo y en qué grupo va cada conversación', () => {
    const ahora = new Date(2026, 11, 2, 15, 0); // miércoles 2 dic
    expect(grupoDe(new Date(2026, 11, 2, 9, 5).toISOString(), ahora)).toBe('Hoy');
    expect(cuando(new Date(2026, 11, 2, 9, 5).toISOString(), ahora)).toBe('09:05');
    expect(grupoDe(new Date(2026, 10, 30, 23, 0).toISOString(), ahora)).toBe('Esta semana');
    expect(cuando(new Date(2026, 10, 30, 23, 0).toISOString(), ahora)).toBe('Lun');
    expect(grupoDe(new Date(2026, 10, 25).toISOString(), ahora)).toBe('Antes');
    expect(cuando(new Date(2026, 10, 25).toISOString(), ahora)).toBe('25/11');
  });

  test('agruparHistorial: lo más nuevo primero y sin grupos vacíos', () => {
    const ahora = new Date(2026, 11, 2, 15, 0);
    const c = (id: string, fecha: Date, tipo: ConversacionResumen['tipo'] = 'texto'): ConversacionResumen => ({
      id,
      titulo: id,
      ultimo: '',
      tipo,
      caso: null,
      actualizadaEn: fecha.toISOString(),
    });
    const lista = [c('a', new Date(2026, 11, 2, 8)), c('b', new Date(2026, 11, 2, 12), 'voz'), c('c', new Date(2026, 10, 1))];

    expect(agruparHistorial(lista, '', null, ahora)).toEqual([
      { title: 'Hoy', data: [lista[1], lista[0]] },
      { title: 'Antes', data: [lista[2]] },
    ]);
    expect(agruparHistorial(lista, '', 'voz', ahora)).toEqual([{ title: 'Hoy', data: [lista[1]] }]);
  });
});
