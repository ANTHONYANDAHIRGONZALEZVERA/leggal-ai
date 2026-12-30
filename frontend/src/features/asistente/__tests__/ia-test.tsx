import { screen, userEvent, waitFor } from '@testing-library/react-native';
import { getRecordingPermissionsAsync } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { Share } from 'react-native';

import Analizar from '@/app/analizar';
import Chat from '@/app/chat';
import HistorialChats from '@/app/historial-chats';
import Redactar from '@/app/redactar';
import { guardarPermisos } from '@/features/administracion/api';
import { PERMISOS_BASE } from '@/features/administracion/catalogo';
import { cerrarSesion, iniciarSesion } from '@/features/auth/api';
import { consultarCaso } from '@/features/casos/api';
import { consultarDocumento } from '@/features/documentos/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { leerCarga } from '@/services/api/jwt';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { ADVERTENCIA_LEGAL } from '@/services/api/mock-asistente';
import { useSesion } from '@/services/sesion';

import { analizarConIa, consultarIa, redactarConIa } from '../api';
import { armarContexto, contextoDeCaso } from '../contexto';
import { MAXIMOS_IA, type Conversacion, type ConversacionResumen, type Mensaje } from '../contrato';
import { esquemaAnalisis, esquemaRedaccion, fechaAgendable } from '../esquemas';
import { agruparHistorial, cuando, grupoDe } from '../historial';
import {
  CLAVE_HISTORIAL,
  historialParaEnviar,
  MAXIMO_CONVERSACIONES,
  MAXIMO_MENSAJES,
  tituloDe,
  useHistorialAsistente,
} from '../historial-local';
import { partirMarcadores } from '../piezas';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));

const archivos: Map<string, string> = jest.requireMock('expo-file-system').__archivos;
const conParametros = (p: Record<string, string>) => jest.mocked(useLocalSearchParams).mockReturnValue(p);
/** "usuario:empresa" de la sesión actual, como la usa el historial. */
const cuenta = () => {
  const { usuario, tokens } = useSesion.getState();
  return `${usuario!.id}:${leerCarga(tokens!.acceso)!.tid as string}`;
};
/** Los cuerpos enviados a una ruta de IA. */
const enviados = (ruta: string) =>
  jest
    .mocked(api.peticion)
    .mock.calls.filter(([r]) => r === ruta)
    .map(([, o]) => o?.cuerpo as Record<string, unknown>);

const mensaje = (rol: Mensaje['rol'], texto: string, n: number): Mensaje => ({
  id: `m-${n}`,
  rol,
  texto,
  creadoEn: new Date(2026, 11, 14, 10, n).toISOString(),
  advertencia: rol === 'asistente' ? ADVERTENCIA_LEGAL : null,
});
const conversacion = (id: string, extra: Partial<Conversacion> = {}): Conversacion => ({
  id,
  titulo: id,
  tipo: 'texto',
  caso: null,
  documento: null,
  actualizadaEn: new Date().toISOString(),
  mensajes: [],
  redaccion: null,
  ...extra,
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(api, 'peticion');
  conParametros({});
  reiniciarMock();
  reiniciarAcceso();
  useHistorialAsistente.getState().olvidarTodo();
  // La demo entra a ACCONS S.A.S. (Administradora).
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

describe('Asistente jurídico (/ia/consultar)', () => {
  test('sin contexto ofrece ideas; la respuesta trae la advertencia legal y queda en el historial del teléfono', async () => {
    const user = userEvent.setup();
    await renderizar(<Chat />);

    expect(await screen.findByText('Contexto: general')).toBeOnTheScreen();
    await user.press(screen.getByText('¿Qué puedes hacer?'));

    expect(await screen.findByText(ADVERTENCIA_LEGAL)).toBeOnTheScreen();
    // Sin caso la frase empieza el mensaje: con mayúscula.
    expect(screen.getByText(/^Puedo responder consultas legales/)).toBeOnTheScreen();
    expect(enviados('/ia/consultar')).toEqual([{ consulta: '¿Qué puedes hacer?' }]);
    // Guardada con la primera pregunta como título, también en el archivo.
    const [guardada] = useHistorialAsistente.getState().porCuenta[cuenta()];
    expect(guardada).toMatchObject({ titulo: '¿Qué puedes hacer?', tipo: 'texto' });
    expect(guardada.mensajes.map((m) => m.rol)).toEqual(['persona', 'asistente']);
    await waitFor(() => expect(archivos.get(`documentos/${CLAVE_HISTORIAL}.json`)).toContain('¿Qué puedes hacer?'));
  });

  test('sin texto solo está el micrófono; al escribir aparece enviar junto a él', async () => {
    const user = userEvent.setup();
    conParametros({});
    await renderizar(<Chat />);

    expect(await screen.findByRole('button', { name: 'Hablar' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Enviar' })).not.toBeOnTheScreen();
    await user.type(screen.getByLabelText('Mensaje'), 'Hola');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Hablar' })).toBeOnTheScreen();
    // Solo espacios no cuenta como mensaje.
    await user.clear(screen.getByLabelText('Mensaje'));
    await user.type(screen.getByLabelText('Mensaje'), '   ');
    expect(screen.queryByRole('button', { name: 'Enviar' })).not.toBeOnTheScreen();
  });

  test('desde un caso: manda sus datos como contexto y, desde la segunda pregunta, el historial', async () => {
    const user = userEvent.setup();
    conParametros({ casoId: 'cas-0138' });
    await renderizar(<Chat />);
    expect(await screen.findByText('Contexto: Proceso 0138 · Terminación de arrendamiento')).toBeOnTheScreen();

    await user.type(screen.getByLabelText('Mensaje'), '¿Qué plazos tengo?');
    await user.press(screen.getByRole('button', { name: 'Enviar' }));
    await screen.findByText(ADVERTENCIA_LEGAL);
    await user.type(screen.getByLabelText('Mensaje'), 'Resúmelo');
    await user.press(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(screen.getAllByText(ADVERTENCIA_LEGAL)).toHaveLength(2));

    const [primera, segunda] = enviados('/ia/consultar');
    expect(primera.contexto).toContain('Caso N.º 0138: Terminación de arrendamiento');
    expect(primera.historial).toBeUndefined();
    expect(segunda.historial).toEqual([
      { rol: 'usuario', contenido: '¿Qué plazos tengo?' },
      { rol: 'asistente', contenido: expect.any(String) },
    ]);
    expect(useHistorialAsistente.getState().porCuenta[cuenta()][0].caso).toMatchObject({ id: 'cas-0138', numero: '0138' });
  });

  test('desde un documento: lo muestra arriba, manda sus datos y envía ?pregunta una sola vez', async () => {
    conParametros({ documentoId: 'doc-7', pregunta: '¿Qué riesgos ves?' });
    await renderizar(<Chat />);

    expect(await screen.findByText(ADVERTENCIA_LEGAL)).toBeOnTheScreen();
    expect(screen.getByText('Contrato de arrendamiento.pdf')).toBeOnTheScreen();
    expect(screen.getAllByText('¿Qué riesgos ves?')).toHaveLength(1);
    const [cuerpo] = enviados('/ia/consultar');
    expect(cuerpo.contexto).toContain('Documento: Contrato de arrendamiento.pdf');
    expect(useHistorialAsistente.getState().porCuenta[cuenta()][0].tipo).toBe('documento');
  });

  test('retoma una conversación guardada y sigue con su historial', async () => {
    const user = userEvent.setup();
    useHistorialAsistente
      .getState()
      .guardar(
        cuenta(),
        conversacion('chat-1', { mensajes: [mensaje('persona', 'Hola', 1), mensaje('asistente', 'Hola, ¿en qué te ayudo?', 2)] }),
      );
    conParametros({ id: 'chat-1' });
    await renderizar(<Chat />);

    expect(await screen.findByText('Hola, ¿en qué te ayudo?')).toBeOnTheScreen();
    await user.type(screen.getByLabelText('Mensaje'), 'Otra pregunta');
    await user.press(screen.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(enviados('/ia/consultar')).toHaveLength(1));
    expect(enviados('/ia/consultar')[0].historial).toHaveLength(2);
    await waitFor(() => expect(useHistorialAsistente.getState().porCuenta[cuenta()][0].mensajes).toHaveLength(4));
  });

  test('si no se pudo enviar, lo escrito vuelve a la caja y no se guarda nada', async () => {
    const user = userEvent.setup();
    await renderizar(<Chat />);
    await screen.findByText('Prueba con');
    // Le quitan "editar" del asistente con el chat abierto.
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, asistente_ia: 'ver' });

    await user.type(screen.getByLabelText('Mensaje'), 'Hola');
    await user.press(screen.getByRole('button', { name: 'Enviar' }));

    await waitFor(() => expect(screen.getByLabelText('Mensaje')).toHaveDisplayValue('Hola'));
    expect(screen.queryByText('Hola')).not.toBeOnTheScreen();
    expect(useHistorialAsistente.getState().porCuenta[cuenta()]).toBeUndefined();
  });

  test('el micrófono abre la voz (con permiso); las herramientas abren Redactar (con el caso) y Analizar', async () => {
    const user = userEvent.setup();
    jest
      .mocked(getRecordingPermissionsAsync)
      .mockResolvedValueOnce({ granted: true, canAskAgain: true, status: 'granted' as never, expires: 'never' });
    conParametros({ casoId: 'cas-0138' });
    await renderizar(<Chat />);
    await screen.findByText('Contexto: Proceso 0138 · Terminación de arrendamiento');

    await user.press(screen.getByRole('button', { name: 'Hablar' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/voz'));
    await user.press(screen.getByText('Redactar un escrito'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/redactar', params: { casoId: 'cas-0138' } });
    // Analizar abre una hoja encima del chat; "Pegar el texto" lleva a la pantalla.
    await user.press(screen.getByText('Analizar un documento'));
    await user.press(await screen.findByRole('button', { name: 'Pegar o escribir el texto' }));
    expect(router.push).toHaveBeenCalledWith('/analizar');
    expect(screen.queryByRole('button', { name: 'Pegar o escribir el texto' })).not.toBeOnTheScreen();
    // El clip de la barra abre la misma hoja.
    await user.press(screen.getByRole('button', { name: 'Analizar un documento' }));
    expect(await screen.findByRole('button', { name: 'Subir un archivo' })).toBeOnTheScreen();
  });
});

describe('Tus conversaciones (en el teléfono)', () => {
  test('agrupa por día, filtra redacciones, busca y abre cada una donde corresponde', async () => {
    const user = userEvent.setup();
    const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();
    const { guardar } = useHistorialAsistente.getState();
    guardar(cuenta(), conversacion('chat-viejo', { titulo: 'Partes del proceso laboral', actualizadaEn: hace(12) }));
    guardar(cuenta(), conversacion('chat-semana', { titulo: 'Riesgos en cláusulas', actualizadaEn: hace(3) }));
    guardar(
      cuenta(),
      conversacion('red-1', {
        titulo: 'Demanda de alimentos',
        tipo: 'redaccion',
        actualizadaEn: hace(0),
        redaccion: {
          pedido: { tipoEscrito: 'Demanda de alimentos', instrucciones: 'x' },
          borrador: 'SEÑOR JUEZ',
          notasRevision: [],
          advertencia: 'a',
        },
      }),
    );
    await renderizar(<HistorialChats />);

    expect(await screen.findByRole('header', { name: 'Hoy' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Esta semana' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Antes' })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Redacciones' }));
    await waitFor(() => expect(screen.queryByText('Riesgos en cláusulas')).not.toBeOnTheScreen());
    await user.press(screen.getByRole('button', { name: /^Demanda de alimentos,/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/redactar', params: { id: 'red-1' } });

    await user.press(screen.getByRole('button', { name: 'Todos' }));
    await user.type(screen.getByLabelText('Buscar en el historial'), 'clausulas');
    await waitFor(() => expect(screen.queryByText('Partes del proceso laboral')).not.toBeOnTheScreen());
    await user.press(screen.getByRole('button', { name: /^Riesgos en cláusulas,/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/chat', params: { id: 'chat-semana' } });
  });

  test('vacío lo dice; cada empresa ve las suyas y cerrar sesión las borra del teléfono', async () => {
    useHistorialAsistente.getState().guardar('usr-demo:emp-otra', conversacion('ajena', { titulo: 'De otra empresa' }));
    await renderizar(<HistorialChats />);
    expect(await screen.findByText('Aún no tienes conversaciones.')).toBeOnTheScreen();
    expect(screen.queryByText('De otra empresa')).not.toBeOnTheScreen();

    await cerrarSesion();
    expect(useHistorialAsistente.getState().porCuenta).toEqual({});
    await waitFor(() => expect(archivos.get(`documentos/${CLAVE_HISTORIAL}.json`)).not.toContain('De otra empresa'));
  });
});

describe('Redactar escrito (/ia/redactar)', () => {
  test('pide tipo e instrucciones antes de gastar una petición; el borrador resalta lo que falta completar', async () => {
    const user = userEvent.setup();
    await renderizar(<Redactar />);

    await user.press(screen.getByRole('button', { name: 'Generar borrador' }));
    expect(await screen.findByText('Elige o escribe el tipo de escrito')).toBeOnTheScreen();
    expect(screen.getByText('Cuéntale a la IA qué necesitas')).toBeOnTheScreen();
    expect(enviados('/ia/redactar')).toHaveLength(0);

    await user.press(screen.getByRole('button', { name: 'Demanda de alimentos' }));
    await user.type(screen.getByLabelText('Qué necesitas'), 'Para un niño de 5 años.');
    // Jurisdicción y partes van dentro de "Más datos", cerrado si no hay nada.
    expect(screen.getByText('Ecuador · sin datos de las partes')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Agregar dato' })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Más datos (opcional)' }));
    await user.press(screen.getByRole('button', { name: 'Agregar dato' }));
    await user.type(screen.getByLabelText('Dato 1'), 'actora');
    await user.type(screen.getByLabelText('Valor del dato 1'), 'María Pérez');
    await user.press(screen.getByRole('button', { name: 'Agregar dato' }));
    await user.press(screen.getByRole('button', { name: 'Generar borrador' }));

    expect(await screen.findByLabelText('Por completar: CIUDAD')).toBeOnTheScreen();
    expect(screen.getByText('Completar [CIUDAD]')).toBeOnTheScreen();
    expect(screen.getByText(new RegExp('Borrador generado por IA — requiere revisión'))).toBeOnTheScreen();
    // La fila vacía no viaja; la jurisdicción va con su valor por defecto.
    expect(enviados('/ia/redactar')).toEqual([
      {
        tipoEscrito: 'Demanda de alimentos',
        jurisdiccion: 'Ecuador',
        instrucciones: 'Para un niño de 5 años.',
        datosPartes: { actora: 'María Pérez' },
      },
    ]);
    expect(useHistorialAsistente.getState().porCuenta[cuenta()][0]).toMatchObject({
      tipo: 'redaccion',
      titulo: 'Demanda de alimentos',
    });
  });

  test('"Otro" deja escribir el tipo de escrito; elegir una plantilla lo vuelve a esconder', async () => {
    const user = userEvent.setup();
    await renderizar(<Redactar />);

    expect(screen.queryByLabelText('¿Cuál?')).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Otro' }));
    await user.type(screen.getByLabelText('¿Cuál?'), 'Solicitud de medidas cautelares');
    await user.type(screen.getByLabelText('Qué necesitas'), 'Embargo preventivo de una cuenta.');
    await user.press(screen.getByRole('button', { name: 'Generar borrador' }));
    await screen.findByText('Completar [CIUDAD]');
    expect(enviados('/ia/redactar')[0]).toMatchObject({ tipoEscrito: 'Solicitud de medidas cautelares' });

    // De vuelta al formulario sigue en "Otro" con lo escrito.
    await user.press(screen.getByLabelText(/^Plantilla: Solicitud de medidas cautelares/));
    expect(screen.getByLabelText('¿Cuál?')).toHaveDisplayValue('Solicitud de medidas cautelares');
    await user.press(screen.getByRole('button', { name: 'Notificación' }));
    expect(screen.queryByLabelText('¿Cuál?')).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Notificación' })).toBeSelected();
  });

  test('desde un caso llena las partes; se edita, se ajusta, se exporta y se retoma desde el historial', async () => {
    const user = userEvent.setup();
    const compartir = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const caso = await consultarCaso('cas-0138');
    conParametros({ casoId: 'cas-0138' });
    await renderizar(<Redactar />);

    expect(await screen.findByText('Proceso 0138')).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByLabelText('Valor del dato 1')).toHaveDisplayValue(caso.cliente!.nombre));
    expect(screen.getByLabelText('Dato 2')).toHaveDisplayValue('abogado');

    await user.press(screen.getByRole('button', { name: 'Notificación' }));
    await user.type(screen.getByLabelText('Qué necesitas'), 'Aviso de terminación');
    await user.press(screen.getByRole('button', { name: 'Generar borrador' }));
    await screen.findByText('Completar [CIUDAD]');

    await user.press(screen.getByText('Más formal'));
    await waitFor(() => expect(enviados('/ia/redactar')).toHaveLength(2));
    expect(enviados('/ia/redactar')[1].instrucciones).toBe('Aviso de terminación\n\nUsa un tono más formal.');
    await screen.findByText('Completar [CIUDAD]');

    await user.press(screen.getByText('Editar'));
    await user.clear(screen.getByLabelText('Borrador'));
    await user.paste(screen.getByLabelText('Borrador'), 'Texto corregido a mano');
    await user.press(screen.getByText('Listo'));
    expect(await screen.findByText('Texto corregido a mano')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Exportar' }));
    expect(compartir).toHaveBeenCalledWith({ title: 'Notificación', message: 'Texto corregido a mano' });

    // Desde el historial vuelve con lo editado y su caso.
    const [guardada] = useHistorialAsistente.getState().porCuenta[cuenta()];
    expect(guardada.caso).toMatchObject({ id: 'cas-0138' });
    conParametros({ id: guardada.id });
    await renderizar(<Redactar />);
    expect(await screen.findByText('Texto corregido a mano')).toBeOnTheScreen();
    expect(enviados('/ia/redactar')).toHaveLength(2);
  });
});

describe('Análisis de documento (/ia/analizar-documento)', () => {
  test('subir un archivo: lo sube sin caso, lo analiza y abre el documento para revisarlo', async () => {
    const user = userEvent.setup();
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///cache/Contrato.pdf', name: 'Contrato.pdf', size: 120_000, lastModified: 0 }],
    });
    await renderizar(<Chat />);
    await user.press(await screen.findByText('Analizar un documento'));

    // Habilitado cuando llegan los permisos de la persona.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Subir un archivo' })).toBeEnabled());
    await user.press(screen.getByRole('button', { name: 'Subir un archivo' }));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({ pathname: '/documento/[id]', params: { id: expect.any(String) } }),
    );
    const { id } = (jest.mocked(router.push).mock.calls[0]![0] as unknown as { params: { id: string } }).params;
    // Ya analizado: queda pendiente de revisión, sin caso hasta aprobarlo.
    expect(await consultarDocumento(id)).toMatchObject({ nombre: 'Contrato.pdf', estado: 'pendiente', caso: null });
  });

  test('sin permiso para subir documentos, solo se puede pegar el texto', async () => {
    const user = userEvent.setup();
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, documentos: 'ver' });
    await renderizar(<Chat />);
    await user.press(await screen.findByText('Analizar un documento'));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Subir un archivo' })).toBeDisabled());
    expect(screen.getByText(/Tu rol no puede subir documentos/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Pegar o escribir el texto' })).toBeEnabled();
  });

  test('pide el texto; muestra resumen, partes, fechas para agendar, riesgos por nivel y la advertencia', async () => {
    const user = userEvent.setup();
    await renderizar(<Analizar />);

    await user.press(await screen.findByRole('button', { name: 'Analizar con IA' }));
    expect(await screen.findByText('Pega el texto del documento')).toBeOnTheScreen();
    expect(enviados('/ia/analizar-documento')).toHaveLength(0);

    await user.type(screen.getByLabelText('Título (opcional)'), 'Arriendo');
    // Se pega, como hará la persona con el texto de un documento.
    await user.paste(
      screen.getByLabelText('Texto del documento'),
      'Arrendadora: María Pérez. Inicio 2027-01-01. Si termina antes, paga una multa.',
    );
    await user.press(screen.getByRole('button', { name: 'Analizar con IA' }));

    expect(await screen.findByRole('header', { name: 'Resumen' })).toBeOnTheScreen();
    expect(screen.getByText('María Pérez')).toBeOnTheScreen();
    expect(screen.getByLabelText('Riesgo alto')).toBeOnTheScreen();
    expect(screen.getByText(ADVERTENCIA_LEGAL)).toBeOnTheScreen();
    expect(enviados('/ia/analizar-documento')[0]).toMatchObject({ titulo: 'Arriendo', tipoDocumento: 'contrato' });

    await user.press(screen.getByRole('button', { name: /^Agendar Primera fecha del documento/ }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/actividad/nueva',
      params: { fecha: '2027-01-01T09:00:00', titulo: 'Primera fecha del documento' },
    });

    await user.press(screen.getByRole('button', { name: 'Analizar otro' }));
    expect(await screen.findByLabelText('Texto del documento')).toBeOnTheScreen();
  });
});

describe('Servidor simulado (contrato de docs/api/ia.md)', () => {
  test('valida como el backend: vacíos, largos, campos de más (tenantId) e historial mal formado → 400', async () => {
    const e400 = (p: Promise<unknown>) =>
      p.then(
        () => null,
        (e) => e,
      );
    expect(await e400(consultarIa({ consulta: '   ' }))).toMatchObject({ estado: 400, campos: { consulta: expect.any(String) } });
    expect(await e400(consultarIa({ consulta: 'x'.repeat(MAXIMOS_IA.consulta + 1) }))).toMatchObject({ estado: 400 });
    expect(await e400(consultarIa({ consulta: 'Hola', tenantId: 'emp-otra' } as never))).toMatchObject({
      estado: 400,
      campos: { tenantId: 'Campo no permitido' },
    });
    expect(await e400(consultarIa({ consulta: 'Hola', historial: [{ rol: 'sistema', contenido: 'x' }] } as never))).toMatchObject(
      { estado: 400, campos: { historial: expect.any(String) } },
    );
    const muchos = Object.fromEntries(Array.from({ length: MAXIMOS_IA.datosPartes + 1 }, (_, i) => [`d${i}`, 'v']));
    expect(await e400(redactarConIa({ tipoEscrito: 'x', instrucciones: 'y', datosPartes: muchos }))).toMatchObject({
      estado: 400,
    });
    expect(await e400(analizarConIa({ contenido: 'x'.repeat(MAXIMOS_IA.documento + 1) }))).toMatchObject({ estado: 400 });
  });

  test('determinista, nunca repite lo recibido, siempre con advertencia; sin "editar" en asistente_ia → 403', async () => {
    const secreto = 'Mi cliente Juan Secreto debe 5000 USD';
    const una = await consultarIa({ consulta: secreto });
    expect(await consultarIa({ consulta: secreto })).toEqual(una);
    expect(una.respuesta).not.toContain('Juan Secreto');
    expect(una.advertenciaLegal).toBe(ADVERTENCIA_LEGAL);

    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, asistente_ia: 'ver' });
    expect(await consultarIa({ consulta: 'Hola' }).catch((e) => e)).toMatchObject({ estado: 403, codigo: 'SIN_PERMISO' });
    expect(await redactarConIa({ tipoEscrito: 'x', instrucciones: 'y' }).catch((e) => e)).toMatchObject({ estado: 403 });
    expect(await analizarConIa({ contenido: 'x' }).catch((e) => e)).toMatchObject({ estado: 403 });
  });

  test('las peticiones de IA esperan más que las demás (75 s)', async () => {
    await consultarIa({ consulta: 'Hola' });
    expect(jest.mocked(api.peticion)).toHaveBeenCalledWith('/ia/consultar', expect.objectContaining({ limiteMs: 75_000 }));
  });
});

describe('Reglas del asistente', () => {
  test('contexto: sin caso ni documento no se manda; con caso, sus datos; nunca pasa del tope', async () => {
    expect(armarContexto(null, null)).toBeUndefined();
    const caso = await consultarCaso('cas-0138');
    const texto = contextoDeCaso(caso);
    expect(texto).toContain('Caso N.º 0138: Terminación de arrendamiento');
    expect(texto).toContain(`Responsable: ${caso.responsable.nombre}`);
    expect(armarContexto({ ...caso, descripcion: 'x'.repeat(30_000) })!.length).toBe(MAXIMOS_IA.contexto);
  });

  test('historial que viaja: los últimos 20, con los roles del contrato y recortados al tope', () => {
    const mensajes = Array.from({ length: 25 }, (_, i) => mensaje(i % 2 ? 'asistente' : 'persona', `m${i}`, i));
    mensajes[24] = mensaje('persona', 'y'.repeat(5000), 24);
    const enviado = historialParaEnviar(conversacion('c', { mensajes }));
    expect(enviado).toHaveLength(MAXIMOS_IA.mensajesHistorial);
    expect(enviado[0]).toEqual({ rol: 'asistente', contenido: 'm5' });
    expect(enviado[19].contenido).toHaveLength(MAXIMOS_IA.mensajeHistorial);
  });

  test('el teléfono guarda como mucho 50 conversaciones de 100 mensajes; lo más nuevo primero', () => {
    const { guardar } = useHistorialAsistente.getState();
    for (let i = 0; i < MAXIMO_CONVERSACIONES + 5; i++) guardar('u:e', conversacion(`c${i}`));
    guardar('u:e', conversacion('larga', { mensajes: Array.from({ length: 150 }, (_, i) => mensaje('persona', `m${i}`, i)) }));
    const lista = useHistorialAsistente.getState().porCuenta['u:e'];
    expect(lista).toHaveLength(MAXIMO_CONVERSACIONES);
    expect(lista[0].id).toBe('larga');
    expect(lista[0].mensajes).toHaveLength(MAXIMO_MENSAJES);
    expect(lista[0].mensajes[0].texto).toBe('m50');
    expect(lista.some((c) => c.id === 'c0')).toBe(false);
  });

  test('título, marcadores, fechas agendables y formularios', () => {
    expect(tituloDe('  Hola   mundo ')).toBe('Hola mundo');
    expect(tituloDe('a'.repeat(80))).toHaveLength(58);
    expect(partirMarcadores('Señor [JUEZ] de [CIUDAD].')).toEqual(['Señor ', '[JUEZ]', ' de ', '[CIUDAD]', '.']);
    expect(fechaAgendable('2027-01-01')).toBe(true);
    expect(fechaAgendable('el próximo lunes')).toBe(false);
    expect(
      esquemaRedaccion.parse({
        tipoEscrito: ' Notificación ',
        jurisdiccion: '',
        instrucciones: 'x',
        partes: [{ clave: 'actor', valor: '' }],
      }),
    ).toEqual({ tipoEscrito: 'Notificación', instrucciones: 'x' });
    expect(esquemaAnalisis.parse({ titulo: '', tipoDocumento: '', contenido: ' texto ' })).toEqual({ contenido: 'texto' });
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

  test('agruparHistorial: filtra por tipo y texto sin tildes, lo más nuevo primero y sin grupos vacíos', () => {
    const ahora = new Date(2026, 11, 2, 15, 0);
    const c = (id: string, fecha: Date, tipo: ConversacionResumen['tipo'] = 'texto'): ConversacionResumen => ({
      id,
      titulo: id,
      ultimo: id === 'b' ? 'Cláusula penal' : '',
      tipo,
      caso: null,
      documento: null,
      actualizadaEn: fecha.toISOString(),
    });
    const lista = [
      c('a', new Date(2026, 11, 2, 9)),
      c('b', new Date(2026, 11, 2, 11), 'redaccion'),
      c('d', new Date(2026, 10, 1)),
    ];
    expect(agruparHistorial(lista, '', null, ahora).map((g) => [g.title, g.data.map((x) => x.id)])).toEqual([
      ['Hoy', ['b', 'a']],
      ['Antes', ['d']],
    ]);
    expect(agruparHistorial(lista, 'clausula', null, ahora)[0].data.map((x) => x.id)).toEqual(['b']);
    expect(agruparHistorial(lista, '', 'redaccion', ahora)).toHaveLength(1);
  });
});
