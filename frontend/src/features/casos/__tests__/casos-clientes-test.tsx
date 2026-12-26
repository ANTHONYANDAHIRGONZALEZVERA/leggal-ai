import { screen, userEvent, waitFor, within } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking } from 'react-native';

import Casos from '@/app/(tabs)/casos';
import DetalleCaso from '@/app/caso/[id]';
import EditarCaso from '@/app/caso/editar/[id]';
import NuevoCaso from '@/app/caso/nuevo';
import FichaCliente from '@/app/cliente/[id]';
import NuevoCliente from '@/app/cliente/nuevo';
import Clientes from '@/app/clientes';
import { guardarPermisos } from '@/features/administracion/api';
import { PERMISOS_BASE } from '@/features/administracion/catalogo';
import { iniciarSesion } from '@/features/auth/api';
import { consultarClientes } from '@/features/clientes/api';
import { consultarDocumentos } from '@/features/documentos/api';
import { agruparPorLetra, esquemaCliente, numeroWhatsApp, problemaIdentificacion } from '@/features/clientes/esquemas';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO, USUARIO_PERSONAL } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import { consultarCaso, consultarCasos } from '../api';
import { filtrarCasos, textoPlazo } from '../esquemas';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/ilustracion-vacia', () => ({ IlustracionVacia: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
  useIsFocused: () => true,
}));

const entrar = async (cuenta: { correo: string; contrasena: string }) =>
  useSesion.getState().iniciar(await iniciarSesion(cuenta));
const conParametros = (p: Record<string, string>) => jest.mocked(useLocalSearchParams).mockReturnValue(p);
const elegirArchivos = (...archivos: { name: string; size: number }[]) =>
  jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValueOnce({
    canceled: false,
    assets: archivos.map((a) => ({ uri: `file:///cache/${a.name}`, lastModified: 0, ...a })),
  });

afterEach(() => jest.restoreAllMocks());

beforeEach(async () => {
  jest.clearAllMocks();
  conParametros({});
  reiniciarMock();
  reiniciarAcceso();
  // La demo entra a ACCONS S.A.S. (Administradora): tiene los casos del diseño.
  await entrar(USUARIO_DEMO);
});

describe('Tus casos', () => {
  test('lista los casos de la empresa; busca por número y filtra por estado', async () => {
    const user = userEvent.setup();
    await renderizar(<Casos />);

    expect(await screen.findByText('Despido intempestivo')).toBeOnTheScreen();
    expect(screen.getByText('4 casos · Más recientes')).toBeOnTheScreen();
    // El próximo plazo sale de la agenda del caso (también los vencidos).
    expect(screen.getByText('Audiencia preliminar · En 2 días')).toBeOnTheScreen();
    expect(screen.getByText('Presentar escrito de pruebas · Venció ayer')).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Buscar caso'), 'N.º 0138');
    await waitFor(() => expect(screen.queryByText('Despido intempestivo')).not.toBeOnTheScreen());
    expect(screen.getByText('Terminación de arrendamiento')).toBeOnTheScreen();

    await user.clear(screen.getByLabelText('Buscar caso'));
    await user.press(screen.getByRole('button', { name: 'Cerrados' }));
    expect(await screen.findByText('Reforma de estatutos')).toBeOnTheScreen();
    expect(screen.getByText('1 caso · Más recientes')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: /Caso 0119/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/caso/[id]', params: { id: 'cas-0119' } });
  });

  test('ordenar por plazo pone primero el vencido y luego el que vence antes', async () => {
    const user = userEvent.setup();
    await renderizar(<Casos />);
    await screen.findByText('Despido intempestivo');

    await user.press(screen.getByRole('button', { name: 'Ordenar: Más recientes' }));
    await user.press(within(screen.getByTestId('hoja')).getByRole('button', { name: 'Plazo más cercano' }));
    const tarjetas = screen.getAllByRole('button', { name: /^Caso \d+/ });
    expect(tarjetas.map((t) => t.props.accessibilityLabel.slice(0, 9))).toEqual([
      'Caso 0138',
      'Caso 0142',
      'Caso 0131',
      'Caso 0119',
    ]);

    // Al volver a abrir la hoja, dice qué ordena y marca el orden puesto.
    await user.press(screen.getByRole('button', { name: 'Ordenar: Plazo más cercano' }));
    const hoja = within(screen.getByTestId('hoja'));
    expect(hoja.getByText('ORDENAR CASOS')).toBeOnTheScreen();
    expect(within(hoja.getByRole('button', { name: 'Plazo más cercano' })).getByText('✓')).toBeOnTheScreen();
    expect(within(hoja.getByRole('button', { name: 'Más recientes' })).queryByText('✓')).not.toBeOnTheScreen();
  });

  test('"Nuevo caso" abre el formulario; quien solo puede ver no lo tiene y el servidor tampoco lo deja', async () => {
    const user = userEvent.setup();
    const { unmount } = await renderizar(<Casos />);
    await user.press(await screen.findByRole('button', { name: 'Nuevo caso' }));
    expect(router.push).toHaveBeenCalledWith('/caso/nuevo');
    unmount();

    // El Administrador baja su propio rol a "Ver" casos.
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, casos: 'ver' });
    await renderizar(<Casos />);
    expect(await screen.findByText('Despido intempestivo')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Nuevo caso' })).not.toBeOnTheScreen());
    const r = await api.peticion('/cases', { metodo: 'POST', cuerpo: {} }).catch((e) => e);
    expect(r).toMatchObject({ codigo: 'SIN_PERMISO', estado: 403 });
  });

  test('cada empresa ve solo sus casos: el espacio personal arranca vacío', async () => {
    useSesion.getState().cerrar();
    await entrar(USUARIO_PERSONAL);
    const user = userEvent.setup();
    await renderizar(<Casos />);
    expect(await screen.findByRole('header', { name: 'Aún no tienes casos' })).toBeOnTheScreen();
    expect(await consultarCasos()).toEqual([]);

    // Para crear está el botón +: el estado vacío solo lo indica.
    expect(screen.getByText('Toca + para crear tu primer caso.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Crear primer caso' })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Nuevo caso' }));
    expect(router.push).toHaveBeenCalledWith('/caso/nuevo');
  });

  test('si los filtros dejan la lista vacía dice por qué y "Quitar filtros" la vuelve a mostrar', async () => {
    const user = userEvent.setup();
    await renderizar(<Casos />);
    await screen.findByText('Despido intempestivo');

    await user.press(screen.getByRole('button', { name: 'Cerrados' }));
    await user.type(screen.getByLabelText('Buscar caso'), 'zzz');

    expect(await screen.findByRole('header', { name: 'Ningún caso coincide' })).toBeOnTheScreen();
    expect(screen.getByText('No hay casos cerrados con “zzz”.')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText('Despido intempestivo')).toBeOnTheScreen();
    expect(screen.getByLabelText('Buscar caso')).toHaveDisplayValue('');
  });
});

describe('Detalle del caso', () => {
  test('cabecera, resumen y trazabilidad; "Ver grafo" abre el mapa del caso', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'cas-0142' });
    await renderizar(<DetalleCaso />);

    expect(await screen.findByText('Proceso laboral · N.º 0142')).toBeOnTheScreen();
    expect(screen.getByText('Pedro Salinas')).toBeOnTheScreen();
    expect(screen.getByText('17371-2026-00412')).toBeOnTheScreen();

    await user.press(screen.getByRole('tab', { name: 'Trazabilidad' }));
    expect(screen.getByText('Audiencia preliminar fijada')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Ver grafo' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/grafo', params: { tipo: 'caso', id: 'cas-0142' } });
    await user.press(screen.getByRole('button', { name: 'Preguntar a la IA' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/chat', params: { casoId: 'cas-0142' } });

    await user.press(screen.getByRole('button', { name: 'Editar caso' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/caso/editar/[id]', params: { id: 'cas-0142' } });
    await user.press(screen.getByRole('link', { name: 'Pedro Salinas' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/cliente/[id]', params: { id: 'cli-1' } });
  });

  test('un caso que no existe muestra "Algo salió mal" con su código', async () => {
    conParametros({ id: 'cas-nada' });
    await renderizar(<DetalleCaso />);
    expect(await screen.findByText('Código: NO_ENCONTRADO')).toBeOnTheScreen();
  });
});

describe('Nuevo y editar caso', () => {
  test('revisa lo obligatorio y crea el caso con el siguiente número', async () => {
    const user = userEvent.setup();
    await renderizar(<NuevoCaso />);

    await user.press(screen.getByRole('button', { name: 'Guardar caso' }));
    expect(await screen.findByText('Ingresa el título del caso')).toBeOnTheScreen();
    expect(screen.getByText('Elige la materia')).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Título'), 'Pensión alimenticia');
    await user.press(screen.getByRole('checkbox', { name: 'Familia' }));
    await user.press(screen.getByRole('button', { name: 'Seleccionar cliente' }));
    await user.press(within(screen.getByTestId('hoja')).getByRole('button', { name: 'Lucía Cevallos' }));
    // La demo queda como responsable por defecto; se elige a otra persona.
    await user.press(await screen.findByRole('radio', { name: 'Carlos Andrade' }));
    await user.press(screen.getByRole('button', { name: 'Guardar caso' }));

    expect(await screen.findByText('Caso N.º 0143 creado')).toBeOnTheScreen();
    // Se lee el id sin forzar el tipo: sin las rutas tipadas (en el CI no se
    // generan) el destino es un Href genérico.
    const destino: unknown = jest.mocked(router.replace).mock.calls[0]?.[0];
    expect(destino).toMatchObject({ params: { id: expect.any(String) } });
    const caso = await consultarCaso((destino as { params: { id: string } }).params.id);
    expect(caso).toMatchObject({
      numero: '0143',
      titulo: 'Pensión alimenticia',
      materia: 'familia',
      estado: 'en_tramite',
      cliente: { nombre: 'Lucía Cevallos' },
      responsable: { nombre: 'Carlos Andrade' },
    });
    expect((await consultarClientes()).find((c) => c.nombre === 'Lucía Cevallos')?.totalCasos).toBe(1);
  });

  test('desde la ficha del cliente llega con el cliente elegido', async () => {
    conParametros({ clienteId: 'cli-2' });
    await renderizar(<NuevoCaso />);
    expect(await screen.findByRole('button', { name: 'Cliente: Inmobiliaria Los Andes Cía. Ltda.. Cambiar' })).toBeOnTheScreen();
  });

  test('adjunta documentos al crear: esperan en el teléfono, se pueden quitar y se suben al caso al guardar', async () => {
    const user = userEvent.setup();
    const subidas = jest.spyOn(api, 'peticion');
    elegirArchivos({ name: 'Demanda firmada.pdf', size: 300_000 }, { name: 'virus.exe', size: 10 }, { name: 'Cédula.jpg', size: 90_000 });
    elegirArchivos({ name: 'Demanda firmada.pdf', size: 300_000 }, { name: 'Poder.docx', size: 40_000 });
    await renderizar(<NuevoCaso />);

    await user.press(await screen.findByRole('button', { name: 'Adjuntar documentos' }));
    // Lo que no se acepta se descarta con su motivo; el resto queda en la lista.
    expect(await screen.findByText('"virus.exe": Solo PDF, Word (DOCX) o fotos (JPG, PNG)')).toBeOnTheScreen();
    expect(screen.getByText('Demanda firmada.pdf')).toBeOnTheScreen();
    expect(screen.getByText('293 KB')).toBeOnTheScreen();
    expect(screen.getByText('Se suben al guardar el caso')).toBeOnTheScreen();
    // Elegir otra vez el mismo archivo no lo duplica.
    await user.press(await screen.findByRole('button', { name: 'Adjuntar documentos' }));
    expect(await screen.findByText('Poder.docx')).toBeOnTheScreen();
    expect(screen.getAllByText('Demanda firmada.pdf')).toHaveLength(1);
    await user.press(screen.getByRole('button', { name: 'Quitar Cédula.jpg' }));
    expect(screen.queryByText('Cédula.jpg')).not.toBeOnTheScreen();
    // Nada se sube antes de guardar: un caso que no se guarda no deja archivos sueltos.
    expect(subidas.mock.calls.some(([ruta]) => ruta === '/documents/upload-url')).toBe(false);

    await user.type(screen.getByLabelText('Título'), 'Despido con adjuntos');
    await user.press(screen.getByRole('checkbox', { name: 'Laboral' }));
    await user.press(screen.getByRole('button', { name: 'Guardar caso' }));

    expect(await screen.findByText('Caso N.º 0143 creado')).toBeOnTheScreen();
    const destino = jest.mocked(router.replace).mock.calls[0]?.[0] as unknown as { params: { id: string } };
    const documentos = await consultarDocumentos(destino.params.id);
    expect(documentos.map((d) => d.nombre).sort()).toEqual(['Demanda firmada.pdf', 'Poder.docx']);
    expect(documentos.every((d) => d.caso?.numero === '0143')).toBe(true);
  });

  test('al editar, adjuntar solo un documento habilita guardar y no reescribe el caso', async () => {
    const user = userEvent.setup();
    const peticiones = jest.spyOn(api, 'peticion');
    elegirArchivos({ name: 'Contestación.pdf', size: 120_000 });
    conParametros({ id: 'cas-0138' });
    await renderizar(<EditarCaso />);

    expect(await screen.findByDisplayValue('Terminación de arrendamiento')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    await user.press(await screen.findByRole('button', { name: 'Adjuntar documentos' }));
    await screen.findByText('Contestación.pdf');
    await user.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Caso guardado')).toBeOnTheScreen();
    expect(router.back).toHaveBeenCalled();
    expect(peticiones.mock.calls.some(([, opciones]) => opciones?.metodo === 'PATCH')).toBe(false);
    expect((await consultarDocumentos('cas-0138')).some((d) => d.nombre === 'Contestación.pdf')).toBe(true);
    expect((await consultarCaso('cas-0138')).eventos[0].titulo).toBe('Se agregó "Contestación.pdf"');
  });

  test('si un documento no se sube, el caso igual queda guardado y dice cuántos faltan', async () => {
    const user = userEvent.setup();
    elegirArchivos({ name: 'Uno.pdf', size: 1000 }, { name: 'Dos.pdf', size: 1000 });
    const real = api.peticion.bind(api);
    let primera = true;
    jest.spyOn(api, 'peticion').mockImplementation((ruta, opciones) => {
      if (ruta === '/documents/upload-url' && primera) {
        primera = false;
        return Promise.reject(new Error('sin red'));
      }
      return real(ruta, opciones);
    });
    conParametros({ id: 'cas-0138' });
    await renderizar(<EditarCaso />);
    await screen.findByDisplayValue('Terminación de arrendamiento');
    await user.press(await screen.findByRole('button', { name: 'Adjuntar documentos' }));
    await screen.findByText('Dos.pdf');
    await user.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('El caso se guardó, pero 1 documento no se subió. Súbelo desde el caso.')).toBeOnTheScreen();
    const nombres = (await consultarDocumentos('cas-0138')).map((d) => d.nombre);
    expect(nombres).toContain('Dos.pdf');
    expect(nombres).not.toContain('Uno.pdf');
  });

  test('quien no puede editar documentos no ve "Adjuntar documentos"', async () => {
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, documentos: 'ver' });
    await renderizar(<NuevoCaso />);
    expect(await screen.findByLabelText('Título')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Adjuntar documentos' })).not.toBeOnTheScreen());
  });

  test('editar el estado lo guarda y queda en la trazabilidad', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'cas-0138' });
    await renderizar(<EditarCaso />);

    expect(await screen.findByDisplayValue('Terminación de arrendamiento')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled();
    await user.press(screen.getByRole('radio', { name: 'Cerrado' }));
    await user.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Caso guardado')).toBeOnTheScreen();
    expect(router.back).toHaveBeenCalled();
    const caso = await consultarCaso('cas-0138');
    expect(caso.estado).toBe('cerrado');
    expect(caso.eventos[0].titulo).toBe('Estado: Pendiente → Cerrado');
  });

  test('el servidor simulado aplica las mismas reglas (400 VALIDACION con los campos)', async () => {
    const r = await api
      .peticion('/cases', {
        metodo: 'POST',
        cuerpo: { titulo: 'X', materia: 'astral', estado: 'en_tramite', clienteId: 'cli-999', responsableId: 'usr-demo' },
      })
      .catch((e) => e);
    expect(r).toMatchObject({ codigo: 'VALIDACION', campos: { titulo: expect.any(String), materia: expect.any(String) } });
    const r2 = await api
      .peticion('/cases', {
        metodo: 'POST',
        cuerpo: {
          titulo: 'Caso válido',
          materia: 'civil',
          estado: 'en_tramite',
          clienteId: 'cli-999',
          responsableId: 'usr-nadie',
        },
      })
      .catch((e) => e);
    expect(r2).toMatchObject({ campos: { clienteId: 'Ese cliente no existe', responsableId: 'Elige a alguien del equipo' } });
  });
});

describe('Tus clientes', () => {
  test('personas y empresas por separado, agrupadas por letra; busca por RUC', async () => {
    const user = userEvent.setup();
    await renderizar(<Clientes />);

    expect(await screen.findByText('Pedro Salinas')).toBeOnTheScreen();
    expect(screen.getByText('Cédula 1712345675')).toBeOnTheScreen();
    expect(screen.queryByText('Comercial Andina S.A.')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('tab', { name: 'Empresas' }));
    expect(screen.getByText('Comercial Andina S.A.')).toBeOnTheScreen();
    await user.type(screen.getByLabelText('Buscar cliente'), '0991234567001');
    await waitFor(() => expect(screen.queryByText('Comercial Andina S.A.')).not.toBeOnTheScreen());
    expect(screen.getByText('Textiles del Pacífico S.A.')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Nuevo cliente' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/cliente/nuevo', params: { tipo: 'empresa' } });
  });

  test('ficha: datos, acciones rápidas con las apps del teléfono y sus casos', async () => {
    const user = userEvent.setup();
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    conParametros({ id: 'cli-1' });
    await renderizar(<FichaCliente />);

    expect(await screen.findByText('Persona natural · Cliente desde 2025')).toBeOnTheScreen();
    expect(screen.getByText('Despido intempestivo')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'WhatsApp' }));
    expect(abrir).toHaveBeenLastCalledWith('https://wa.me/593994567812');
    await user.press(screen.getByRole('button', { name: 'Llamar' }));
    expect(abrir).toHaveBeenLastCalledWith('tel:+593994567812');

    await user.press(screen.getByRole('tab', { name: 'Contactos' }));
    expect(screen.getByText('Av. Amazonas N24-12, Quito')).toBeOnTheScreen();

    await user.press(screen.getByRole('tab', { name: 'Casos' }));
    await user.press(screen.getByRole('button', { name: 'Nuevo caso para este cliente' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/caso/nuevo', params: { clienteId: 'cli-1' } });
    await user.press(screen.getByRole('button', { name: 'Ver mapa del cliente' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/grafo', params: { tipo: 'cliente', id: 'cli-1' } });
  });

  test('sin el dato, la acción rápida avisa qué falta', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'cli-6' });
    await renderizar(<FichaCliente />);
    await user.press(await screen.findByRole('button', { name: 'Correo: falta correo' }));
    expect(await screen.findByText('Este cliente no tiene correo')).toBeOnTheScreen();
  });

  test('nuevo cliente: revisa la cédula, avisa si ya existe y lo crea', async () => {
    const user = userEvent.setup();
    await renderizar(<NuevoCliente />);

    await user.type(screen.getByLabelText('Nombres y apellidos'), 'Rosa Benítez');
    await user.type(screen.getByLabelText('Cédula (10 dígitos)'), '1712345670');
    await user.press(screen.getByRole('button', { name: 'Guardar cliente' }));
    expect(await screen.findByText('Revisa la cédula: el último dígito no coincide')).toBeOnTheScreen();

    // La de Pedro Salinas: ya es cliente.
    await user.clear(screen.getByLabelText('Cédula (10 dígitos)'));
    await user.type(screen.getByLabelText('Cédula (10 dígitos)'), '1712345675');
    await user.press(screen.getByRole('button', { name: 'Guardar cliente' }));
    expect(await screen.findByText('Ya existe: Pedro Salinas')).toBeOnTheScreen();

    await user.clear(screen.getByLabelText('Cédula (10 dígitos)'));
    await user.type(screen.getByLabelText('Cédula (10 dígitos)'), '1709988776');
    await user.press(screen.getByRole('button', { name: 'Guardar cliente' }));
    expect(await screen.findByText('Rosa Benítez se agregó a tus clientes')).toBeOnTheScreen();
    expect((await consultarClientes()).some((c) => c.nombre === 'Rosa Benítez' && c.identificacion === '1709988776')).toBe(true);
  });

  test('empresa: pide RUC de 13 dígitos y muestra "Contacto principal"', async () => {
    const user = userEvent.setup();
    await renderizar(<NuevoCliente />);
    expect(screen.queryByLabelText('Contacto principal (opcional)')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('tab', { name: 'Empresa' }));
    expect(screen.getByLabelText('Contacto principal (opcional)')).toBeOnTheScreen();
    await user.type(screen.getByLabelText('Razón social'), 'Ferretería Kennedy');
    await user.type(screen.getByLabelText('RUC (13 dígitos)'), '179123');
    await user.press(screen.getByRole('button', { name: 'Guardar cliente' }));
    expect(await screen.findByText('El RUC tiene 13 dígitos')).toBeOnTheScreen();
  });
});

describe('Reglas de Casos y Clientes', () => {
  test('plazos en palabras', () => {
    const hoy = new Date(2026, 11, 1, 10);
    expect(textoPlazo(new Date(2026, 11, 1, 23).toISOString(), hoy)).toBe('Hoy');
    expect(textoPlazo(new Date(2026, 11, 2, 1).toISOString(), hoy)).toBe('Mañana');
    expect(textoPlazo(new Date(2026, 11, 4).toISOString(), hoy)).toBe('En 3 días');
    expect(textoPlazo(new Date(2026, 10, 30).toISOString(), hoy)).toBe('Venció ayer');
    expect(textoPlazo(new Date(2026, 10, 27).toISOString(), hoy)).toBe('Venció hace 4 días');
  });

  test('buscar casos sin importar tildes ni "N.º"', () => {
    const base = {
      materia: 'civil',
      estado: 'en_tramite',
      responsable: { id: 'r', nombre: 'R' },
      proximoPlazo: null,
      actualizadoEn: '',
    } as const;
    const casos = [
      { ...base, id: 'a', numero: '0007', titulo: 'Desalojo', cliente: { id: 'c', nombre: 'José Peña' } },
      { ...base, id: 'b', numero: '0010', titulo: 'Cobro', cliente: null },
    ];
    expect(filtrarCasos(casos, 'jose pena', null).map((c) => c.id)).toEqual(['a']);
    expect(filtrarCasos(casos, 'N.º 0010', null).map((c) => c.id)).toEqual(['b']);
    expect(filtrarCasos(casos, '', null, 'numero').map((c) => c.id)).toEqual(['b', 'a']);
  });

  test('cédula y RUC según el tipo; correo y teléfono opcionales; contacto solo en empresa', () => {
    expect(problemaIdentificacion('persona', '171234567')).toBe('La cédula tiene 10 dígitos');
    expect(problemaIdentificacion('persona', '1712345675')).toBeNull();
    expect(problemaIdentificacion('empresa', '1791234567001')).toBeNull();
    const base = {
      tipo: 'persona' as const,
      nombre: 'Ana Ruiz',
      identificacion: '1712345675',
      contactoPrincipal: 'Nadie',
      correo: '',
      telefono: '',
      direccion: '',
      notas: '',
    };
    expect(esquemaCliente.parse(base)).toMatchObject({ contactoPrincipal: null, correo: null, telefono: null });
    expect(esquemaCliente.safeParse({ ...base, correo: 'no-es-correo' }).success).toBe(false);
  });

  test('WhatsApp con el código de Ecuador y letras agrupadas sin tilde', () => {
    expect(numeroWhatsApp('099 123 4567')).toBe('593991234567');
    expect(numeroWhatsApp('+593 99 123 4567')).toBe('593991234567');
    const c = (id: string, nombre: string) => ({ id, nombre, tipo: 'persona' as const, identificacion: '', totalCasos: 0 });
    expect(
      agruparPorLetra([c('1', 'Óscar'), c('2', 'Ana'), c('3', 'Olga')]).map((g) => [g.title, g.data.map((x) => x.nombre)]),
    ).toEqual([
      ['A', ['Ana']],
      ['O', ['Olga', 'Óscar']],
    ]);
  });
});
