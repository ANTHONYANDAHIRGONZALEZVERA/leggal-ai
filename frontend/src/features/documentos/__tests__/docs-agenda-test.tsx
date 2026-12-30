import { screen, userEvent, waitFor, within } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';

import Agenda from '@/app/(tabs)/agenda';
import Docs from '@/app/(tabs)/docs';
import DetalleActividad from '@/app/actividad/[id]';
import NuevaActividad from '@/app/actividad/nueva';
import DetalleDocumento from '@/app/documento/[id]';
import { guardarPermisos } from '@/features/administracion/api';
import { PERMISOS_BASE } from '@/features/administracion/catalogo';
import { consultarActividad, consultarActividades } from '@/features/agenda/api';
import {
  claveDia,
  delDia,
  fechaLarga,
  lunesDe,
  moverSemanas,
  porDia,
  rangoDeLaSemana,
  semanaRelativa,
  vencidas,
} from '@/features/agenda/esquemas';
import { iniciarSesion } from '@/features/auth/api';
import { consultarCaso, consultarCasos } from '@/features/casos/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO, USUARIO_PERSONAL } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

import { consultarDocumento, consultarDocumentos } from '../api';
import { filtrarDocumentos, problemaArchivo, textoTamano, tipoDeArchivo } from '../esquemas';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/ilustracion-vacia', () => ({ IlustracionVacia: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));

const DIA = 24 * 60 * 60 * 1000;
const conParametros = (p: Record<string, string>) => jest.mocked(useLocalSearchParams).mockReturnValue(p);
const elegirArchivo = (archivo: { name: string; size: number; mimeType?: string }) =>
  jest
    .mocked(DocumentPicker.getDocumentAsync)
    .mockResolvedValueOnce({ canceled: false, assets: [{ uri: `file:///cache/${archivo.name}`, lastModified: 0, ...archivo }] });

afterEach(() => {
  jest.restoreAllMocks();
  delete (globalThis as { __fechaElegida?: Date }).__fechaElegida;
});

beforeEach(async () => {
  jest.clearAllMocks();
  conParametros({});
  reiniciarMock();
  reiniciarAcceso();
  // La demo entra a ACCONS S.A.S. (Administradora).
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

describe('Tus documentos', () => {
  test('lista, filtra por estado, busca y cambia a cuadrícula', async () => {
    const user = userEvent.setup();
    await renderizar(<Docs />);

    expect(await screen.findByText('Demanda.pdf')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Pendientes' }));
    await waitFor(() => expect(screen.queryByText('Contrato de trabajo.pdf')).not.toBeOnTheScreen());
    expect(screen.getByText('Poder especial.pdf')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Todos' }));
    await user.type(screen.getByLabelText('Buscar documento'), 'contrato');
    await waitFor(() => expect(screen.queryByText('Demanda.pdf')).not.toBeOnTheScreen());
    expect(screen.getByText('Contrato de arrendamiento.pdf')).toBeOnTheScreen();

    await user.press(screen.getByRole('radio', { name: 'Cuadrícula' }));
    expect(screen.getByRole('radio', { name: 'Cuadrícula' })).toBeChecked();
    await user.press(screen.getByRole('button', { name: /^Contrato de trabajo\.pdf/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/documento/[id]', params: { id: 'doc-2' } });
  });

  test('sin documentos: la ilustración, "Aún no hay documentos" y cómo subir', async () => {
    useSesion.getState().cerrar();
    useSesion.getState().iniciar(await iniciarSesion(USUARIO_PERSONAL));
    await renderizar(<Docs />);

    expect(await screen.findByRole('header', { name: 'Aún no hay documentos' })).toBeOnTheScreen();
    expect(screen.getByText('Toca + para subir el primero.')).toBeOnTheScreen();
  });

  test('si la búsqueda no encuentra nada lo dice y "Quitar filtros" vuelve a mostrar todo', async () => {
    const user = userEvent.setup();
    await renderizar(<Docs />);
    await screen.findByText('Demanda.pdf');

    await user.press(screen.getByRole('button', { name: 'Pendientes' }));
    await user.type(screen.getByLabelText('Buscar documento'), 'zzz');
    expect(await screen.findByRole('header', { name: 'Ningún documento coincide' })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText('Demanda.pdf')).toBeOnTheScreen();
    expect(screen.getByText('Contrato de trabajo.pdf')).toBeOnTheScreen();
    expect(screen.getByLabelText('Buscar documento')).toHaveDisplayValue('');
  });

  test('subir: elige el archivo, pregunta a qué caso va y queda en el caso', async () => {
    const user = userEvent.setup();
    elegirArchivo({ name: 'Escrito de pruebas.pdf', size: 120_000, mimeType: 'application/pdf' });
    await renderizar(<Docs />);
    await screen.findByText('Demanda.pdf');

    await user.press(screen.getByRole('button', { name: 'Subir documento' }));
    await user.press(
      await within(await screen.findByTestId('hoja')).findByRole('button', { name: 'N.º 0142 · Despido intempestivo' }),
    );

    expect(await screen.findByText('"Escrito de pruebas.pdf" se subió')).toBeOnTheScreen();
    const subido = (await consultarDocumentos('cas-0142')).find((d) => d.nombre === 'Escrito de pruebas.pdf');
    expect(subido).toMatchObject({ tipo: 'pdf', estado: 'sin_analizar', caso: { numero: '0142' } });
    expect((await consultarCaso('cas-0142')).eventos[0].titulo).toBe('Se agregó "Escrito de pruebas.pdf"');
  });

  test('no sube lo que no es PDF, Word o foto, ni más de 20 MB', async () => {
    const user = userEvent.setup();
    elegirArchivo({ name: 'virus.exe', size: 1000 });
    elegirArchivo({ name: 'Expediente.pdf', size: 25 * 1024 * 1024 });
    await renderizar(<Docs />);
    await screen.findByText('Demanda.pdf');

    await user.press(screen.getByRole('button', { name: 'Subir documento' }));
    expect(await screen.findByText('Solo PDF, Word (DOCX) o fotos (JPG, PNG)')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Subir documento' }));
    expect(await screen.findByText('El archivo pasa de 20 MB')).toBeOnTheScreen();
    expect(screen.queryByTestId('hoja')).not.toBeOnTheScreen();
  });

  test('el servidor simulado tampoco acepta otros tipos ni registra un archivo que no se subió', async () => {
    const r = await api
      .peticion('/documents/upload-url', { metodo: 'POST', cuerpo: { nombre: 'a.exe', tamano: 10 } })
      .catch((e) => e);
    expect(r).toMatchObject({ codigo: 'VALIDACION', estado: 400 });
    const r2 = await api
      .peticion('/documents', { metodo: 'POST', cuerpo: { clave: 'arch-falsa', casoId: null } })
      .catch((e) => e);
    expect(r2).toMatchObject({ codigo: 'VALIDACION', campos: { archivo: expect.any(String) } });
  });
});

describe('Análisis de documento', () => {
  test('uno sin analizar se analiza con IA y queda pendiente de revisión', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'doc-4' });
    await renderizar(<DetalleDocumento />);

    expect(await screen.findByText('Aún no fue analizado')).toBeOnTheScreen();
    // El botón aparece cuando llegan los permisos de la persona.
    await user.press(await screen.findByRole('button', { name: 'Analizar con IA' }));
    expect(await screen.findByText('Pendiente de revisión')).toBeOnTheScreen();
    expect(screen.getByText('Partes')).toBeOnTheScreen();
    expect((await consultarDocumento('doc-4')).estado).toBe('pendiente');
  });

  test('corregir y "Aprobar y vincular" guarda lo corregido y lo deja analizado', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'doc-1' });
    await renderizar(<DetalleDocumento />);

    await user.press(await screen.findByRole('button', { name: 'Corregir' }));
    await user.clear(screen.getByLabelText('Cuantía'));
    await user.type(screen.getByLabelText('Cuantía'), 'USD 19.000');
    await user.press(screen.getByRole('button', { name: 'Aprobar y vincular' }));

    expect(await screen.findByText('Datos aprobados y vinculados al caso 0142')).toBeOnTheScreen();
    const doc = await consultarDocumento('doc-1');
    expect(doc).toMatchObject({ estado: 'analizado', revisadoPor: { nombre: 'Usuario Demo' } });
    expect(doc.datos.find((d) => d.clave === 'cuantia')?.valor).toBe('USD 19.000');
  });

  test('sin "Aprobar respuestas IA" no aparece aprobar y el servidor responde 403', async () => {
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, aprobar_ia: 'ninguno' });
    conParametros({ id: 'doc-1' });
    await renderizar(<DetalleDocumento />);

    expect(await screen.findByText('Pendiente de revisión')).toBeOnTheScreen();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Aprobar y vincular' })).not.toBeOnTheScreen());
    const r = await api
      .peticion('/documents/doc-1/review', { metodo: 'PATCH', cuerpo: { datos: [], casoId: null } })
      .catch((e) => e);
    expect(r).toMatchObject({ codigo: 'SIN_PERMISO', estado: 403 });
  });

  test('"Preguntar" abre el chat con el documento', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'doc-7' });
    await renderizar(<DetalleDocumento />);
    await user.press(await screen.findByRole('button', { name: 'Preguntar a la IA sobre este documento' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/chat', params: { documentoId: 'doc-7' } });
  });
});

describe('Tu agenda', () => {
  test('muestra lo de hoy, avisa los vencidos y los deja ver', async () => {
    const user = userEvent.setup();
    await renderizar(<Agenda />);

    expect(await screen.findByText('Revisar contrato')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: '1 plazo vencido sin completar. Ver' }));
    expect(screen.getByText('Vencidas sin completar')).toBeOnTheScreen();
    expect(screen.getByText('Presentar escrito de pruebas')).toBeOnTheScreen();
    expect(screen.queryByText('Revisar contrato')).not.toBeOnTheScreen();
  });

  test('un día sin nada muestra "Día libre" y cómo agendar', async () => {
    const user = userEvent.setup();
    await renderizar(<Agenda />);
    await screen.findByText('Revisar contrato');

    // Dos semanas más adelante no hay nada agendado.
    await user.press(screen.getByRole('button', { name: 'Semana siguiente' }));
    await user.press(screen.getByRole('button', { name: 'Semana siguiente' }));

    expect(screen.getByRole('header', { name: 'Día libre' })).toBeOnTheScreen();
    // Las flechas conservan el día de la semana: hoy + 14 días, no el lunes.
    const dentroDeDos = new Date(Date.now() + 14 * DIA);
    expect(screen.getByText(`Nada agendado el ${fechaLarga(dentroDeDos)}. Toca + para agendar.`)).toBeOnTheScreen();
    expect(screen.getByText(new RegExp(`^En 2 semanas · `))).toBeOnTheScreen();
  });

  test('ir y volver de semana deja el mismo día, y "Hoy" regresa a hoy', async () => {
    const user = userEvent.setup();
    await renderizar(<Agenda />);
    await screen.findByText('Revisar contrato');
    expect(screen.getByText(/^Esta semana · /)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Volver a hoy' })).not.toBeOnTheScreen();

    // Se elige otro día de esta semana, se va a la siguiente y se vuelve.
    const lunes = lunesDe(new Date());
    const otro = new Date(lunes);
    otro.setDate(lunes.getDate() + (new Date().getDay() === 4 ? 2 : 3)); // un día que no es hoy
    await user.press(screen.getByRole('tab', { name: new RegExp(`^${fechaLarga(otro)}`) }));
    await user.press(screen.getByRole('button', { name: 'Semana siguiente' }));
    expect(screen.getByText(/^Próxima semana · /)).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: new RegExp(`^${fechaLarga(moverSemanas(otro, 1))}`), selected: true })).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByRole('tab', { name: new RegExp(`^${fechaLarga(otro)}`), selected: true })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Semana anterior' }));
    expect(screen.getByText(/^Semana pasada · /)).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Volver a hoy' }));
    expect(screen.getByText(/^Esta semana · /)).toBeOnTheScreen();
    expect(screen.getByText('Revisar contrato')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Volver a hoy' })).not.toBeOnTheScreen();
  });

  test('elegir otro día muestra lo de ese día por hora (aunque esté en la semana siguiente)', async () => {
    const user = userEvent.setup();
    await renderizar(<Agenda />);
    await screen.findByText('Revisar contrato');

    const objetivo = new Date(Date.now() + 2 * DIA);
    if (lunesDe(objetivo).getTime() !== lunesDe(new Date()).getTime())
      await user.press(screen.getByRole('button', { name: 'Semana siguiente' }));
    await user.press(screen.getByRole('tab', { name: `${fechaLarga(objetivo)}, con actividades` }));

    const filas = screen.getAllByRole('button', { name: /^(Audiencia|Plazo|Reunión|Tarea),/ });
    expect(filas.map((f) => f.props.accessibilityLabel.split(', ')[1])).toEqual([
      'Audiencia preliminar',
      'Contestar la demanda',
      'Reunión con cliente',
    ]);
    expect(router.push).not.toHaveBeenCalled();
    await user.press(filas[0]);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/actividad/[id]', params: { id: 'act-2' } });
  });
});

describe('Detalle y nueva actividad', () => {
  test('marcar un paso y completarla; el caso pasa a su siguiente plazo', async () => {
    const user = userEvent.setup();
    conParametros({ id: 'act-2' });
    await renderizar(<DetalleActividad />);

    expect(await screen.findByText('Llevar copia certificada del contrato.')).toBeOnTheScreen();
    expect(screen.getByText('Recordatorio: 1 día, 3 días antes')).toBeOnTheScreen();
    await user.press(screen.getByRole('checkbox', { name: 'Preparar pruebas documentales' }));
    expect(screen.getByRole('checkbox', { name: 'Preparar pruebas documentales' })).toBeChecked();
    await user.press(screen.getByRole('button', { name: 'Marcar como completada' }));
    expect(await screen.findByRole('button', { name: 'Completada · deshacer' })).toBeOnTheScreen();

    const guardada = await consultarActividad('act-2');
    expect(guardada.completada).toBe(true);
    expect(guardada.preparacion.find((p) => p.id === 'p2')?.hecho).toBe(true);
    const caso = (await consultarCasos()).find((c) => c.id === 'cas-0142');
    expect(caso?.proximoPlazo?.titulo).toBe('Contestar la demanda');
  });

  test('nueva: revisa el título y guarda con caso, fecha y recordatorios', async () => {
    const user = userEvent.setup();
    const manana = new Date(Date.now() + DIA);
    manana.setHours(8, 0, 0, 0);
    conParametros({ fecha: new Date().toISOString() });
    await renderizar(<NuevaActividad />);

    await user.press(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Ingresa el título')).toBeOnTheScreen();

    await user.press(screen.getByRole('radio', { name: 'Plazo' }));
    await user.type(screen.getByLabelText('Título'), 'Presentar alegatos');
    await user.press(screen.getByRole('button', { name: 'Elegir caso' }));
    await user.press(
      await within(screen.getByTestId('hoja')).findByRole('button', { name: 'N.º 0131 · Reclamo administrativo' }),
    );
    (globalThis as { __fechaElegida?: Date }).__fechaElegida = manana;
    await user.press(screen.getByRole('button', { name: /^Fecha: / }));
    await user.press(screen.getByRole('button', { name: 'Confirmar fecha' }));
    await user.press(screen.getByRole('checkbox', { name: '1 semana antes' }));
    await user.press(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Actividad creada')).toBeOnTheScreen();
    const nueva = (await consultarActividades()).find((a) => a.titulo === 'Presentar alegatos');
    expect(nueva).toMatchObject({ tipo: 'plazo', caso: { numero: '0131' }, fecha: manana.toISOString() });
    expect((await consultarActividad(nueva!.id)).recordatorios).toEqual(['1d', '1s']);
    // Es lo más próximo del caso 0131.
    expect((await consultarCasos()).find((c) => c.id === 'cas-0131')?.proximoPlazo?.titulo).toBe('Presentar alegatos');
  });

  test('el servidor simulado aplica las mismas reglas (400 VALIDACION)', async () => {
    const r = await api
      .peticion('/activities', {
        metodo: 'POST',
        cuerpo: { tipo: 'fiesta', titulo: 'X', fecha: 'mañana', responsableId: 'usr-nadie' },
      })
      .catch((e) => e);
    expect(r).toMatchObject({
      codigo: 'VALIDACION',
      campos: { tipo: expect.any(String), titulo: expect.any(String), fecha: expect.any(String) },
    });
  });
});

describe('Reglas de Documentos y Agenda', () => {
  test('tipos, tamaño y filtro de documentos', () => {
    expect(tipoDeArchivo('Escrito.DOCX')).toBe('docx');
    expect(tipoDeArchivo('foto.jpeg')).toBe('imagen');
    expect(problemaArchivo('a.pdf', 0)).toBe('El archivo está vacío');
    expect(textoTamano(845_000)).toBe('825 KB');
    expect(textoTamano(2_100_000)).toBe('2,0 MB');
    const base = { tipo: 'pdf', tamano: 1, paginas: 1, estado: 'analizado', subidoPor: { id: 'u', nombre: 'U' } } as const;
    const docs = [
      { ...base, id: 'a', nombre: 'Acción.pdf', caso: { id: 'c', numero: '0007', titulo: 'Desalojo' }, subidoEn: '2026-01-01' },
      { ...base, id: 'b', nombre: 'Otro.pdf', caso: null, subidoEn: '2026-02-01', estado: 'pendiente' as const },
    ];
    expect(filtrarDocumentos(docs, 'accion', null).map((d) => d.id)).toEqual(['a']);
    expect(filtrarDocumentos(docs, '0007', null).map((d) => d.id)).toEqual(['a']);
    expect(filtrarDocumentos(docs, '', null).map((d) => d.id)).toEqual(['b', 'a']);
  });

  test('semana de lunes a domingo, mes y vencidos', () => {
    expect(lunesDe(new Date(2026, 11, 3)).getDate()).toBe(30); // miércoles 3 dic → lunes 30 nov
    expect(lunesDe(new Date(2026, 11, 6)).getDate()).toBe(30); // domingo
    const hoy = new Date(2026, 11, 23);
    expect(rangoDeLaSemana(new Date(2026, 11, 21), hoy)).toBe('21 – 27 dic');
    expect(rangoDeLaSemana(new Date(2026, 10, 30), hoy)).toBe('30 nov – 6 dic');
    // La semana que cruza a enero ya no dice solo "diciembre".
    expect(rangoDeLaSemana(new Date(2026, 11, 28), hoy)).toBe('28 dic – 3 ene 2027');
    expect(semanaRelativa(new Date(2026, 11, 21), hoy)).toBe('Esta semana');
    expect(semanaRelativa(new Date(2026, 11, 28), hoy)).toBe('Próxima semana');
    expect(semanaRelativa(new Date(2026, 11, 14), hoy)).toBe('Semana pasada');
    expect(semanaRelativa(new Date(2027, 0, 11), hoy)).toBe('En 3 semanas');
    expect(semanaRelativa(new Date(2026, 10, 30), hoy)).toBe('Hace 3 semanas');
    expect(moverSemanas(new Date(2026, 11, 17), 1).getDate()).toBe(24);
    expect(moverSemanas(new Date(2026, 11, 31), 1)).toEqual(new Date(2027, 0, 7));
    const a = (id: string, tipo: 'plazo' | 'tarea', fecha: Date, completada = false) => ({
      id,
      tipo,
      titulo: id,
      fecha: fecha.toISOString(),
      lugar: null,
      caso: null,
      responsable: { id: 'u', nombre: 'U' },
      completada,
    });
    const ahora = new Date(2026, 11, 3, 12);
    const lista = [
      a('tarde', 'plazo', new Date(2026, 11, 3, 18)),
      a('temprano', 'tarea', new Date(2026, 11, 3, 8)),
      a('vencido', 'plazo', new Date(2026, 11, 1)),
      a('hecho', 'plazo', new Date(2026, 11, 1), true),
    ];
    expect(delDia(lista, ahora).map((x) => x.id)).toEqual(['temprano', 'tarde']);
    expect(vencidas(lista, ahora).map((x) => x.id)).toEqual(['vencido']);

    // Agrupar una sola vez: cada día con lo suyo y por hora.
    const dias = porDia(lista);
    expect(dias.get(claveDia(ahora))?.map((x) => x.id)).toEqual(['temprano', 'tarde']);
    expect(dias.get(claveDia(new Date(2026, 11, 1)))?.map((x) => x.id)).toEqual(['vencido', 'hecho']);
    expect(dias.has(claveDia(new Date(2026, 11, 2)))).toBe(false);
    // La clave es del día local: las 23:59 y las 00:00 del mismo día coinciden.
    expect(claveDia(new Date(2026, 11, 3, 0, 0))).toBe(claveDia(new Date(2026, 11, 3, 23, 59)));
  });
});
