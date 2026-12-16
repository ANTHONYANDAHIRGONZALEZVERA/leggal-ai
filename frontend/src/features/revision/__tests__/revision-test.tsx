import { screen, userEvent, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import ConsumoIa from '@/app/consumo-ia';
import Redactar from '@/app/redactar';
import Revision from '@/app/revision';
import { guardarPermisos } from '@/features/administracion/api';
import { PERMISOS_BASE } from '@/features/administracion/catalogo';
import { consultarConsumo, consultarIa } from '@/features/asistente/api';
import { conMiles, nombrePeriodo, repartoPorOperacion } from '@/features/asistente/consumo';
import type { RespuestaConsumo } from '@/features/asistente/contrato';
import { useHistorialAsistente } from '@/features/asistente/historial-local';
import { iniciarSesion } from '@/features/auth/api';
import { revisarDocumento } from '@/features/documentos/api';
import { cambiarEspacio } from '@/features/espacios/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { ErrorApi } from '@/services/api/errores';
import { leerCarga } from '@/services/api/jwt';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { ADVERTENCIA_LEGAL, mesEnEcuador } from '@/services/api/mock-asistente';
import { useSesion } from '@/services/sesion';

import { consultarRevisiones, decidirRevision, enviarARevision } from '../api';
import { selloDe, textoFuente, textoPendientesRevision } from '../reglas';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));

/** Los cuerpos enviados a una ruta (y con qué método). */
const enviados = (ruta: string, metodo: string) =>
  jest
    .mocked(api.peticion)
    .mock.calls.filter(([r, o]) => r === ruta && o?.metodo === metodo)
    .map(([, o]) => o?.cuerpo as Record<string, unknown>);

/** La demo pasa a otra empresa (ahí es Abogado/a), como si la eligiera en "Elige tu espacio". */
const pasarA = async (empresaId: string) => useSesion.getState().iniciar(await cambiarEspacio(empresaId));

/** La tarjeta de la bandeja que contiene ese texto. */
const tarjeta = (texto: string | RegExp) => {
  let nodo = screen.getByText(texto).parent;
  while (nodo && !within(nodo).queryByText(/Proceso|Sin caso/)) nodo = nodo.parent;
  return within(nodo!);
};

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(api, 'peticion');
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  reiniciarMock();
  reiniciarAcceso();
  useHistorialAsistente.getState().olvidarTodo();
  // La demo entra a ACCONS S.A.S. (Administradora: puede aprobar la IA y ver el consumo).
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

describe('Validación de la IA (bandeja de revisión)', () => {
  test('pendientes: escritos y documentos analizados, lo que más espera primero, con su contador', async () => {
    await renderizar(<Revision />);

    expect(await screen.findByText('3 pendientes de revisión')).toBeOnTheScreen();
    expect(screen.getByText('La IA asiste; la decisión final es del profesional responsable.')).toBeOnTheScreen();
    const textos = screen.getAllByText(/Poder especial para|Demanda laboral|SEÑOR JUEZ/).map((n) => n.props.children);
    expect(textos).toEqual([
      'Poder especial para la reforma de estatutos.',
      expect.stringMatching(/^Demanda laboral/),
      expect.stringMatching(/^SEÑOR JUEZ DE LA UNIDAD JUDICIAL DE TRABAJO/),
    ]);
    expect(screen.getAllByText('Extracción de datos')).toHaveLength(2);
    expect(screen.getByText('Borrador de escrito')).toBeOnTheScreen();
    expect(screen.getByText('Contestación a la demanda · 3 datos por completar · Carlos Andrade')).toBeOnTheScreen();
    // Los documentos sin analizar (Acta de finiquito, Informe pericial) no están: la IA aún no produjo nada.
    expect(screen.queryByText(/Acta de finiquito|Informe pericial/)).not.toBeOnTheScreen();
  });

  test('aprobar un escrito lo pasa a Aprobadas con el sello de quién lo aprobó', async () => {
    const user = userEvent.setup();
    await renderizar(<Revision />);

    await user.press(await screen.findByRole('button', { name: 'Aprobar Contestación a la demanda' }));

    expect(enviados('/ai-reviews/rev-1', 'PATCH')).toEqual([{ decision: 'aprobar' }]);
    expect(await screen.findByText('2 pendientes de revisión')).toBeOnTheScreen();
    expect(screen.queryByText('Borrador de escrito')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('tab', { name: 'Aprobadas' }));
    await waitFor(() => expect(tarjeta(/^SEÑOR JUEZ DE LA UNIDAD JUDICIAL DE TRABAJO/).getByText('Aprobado por Usuario Demo')).toBeOnTheScreen());
  });

  test('corregir abre el texto completo; solo se guarda si cambió y queda en Corregidas', async () => {
    const user = userEvent.setup();
    await renderizar(<Revision />);

    await user.press(await screen.findByRole('button', { name: 'Corregir Contestación a la demanda' }));
    const campo = await screen.findByLabelText('Texto corregido');
    expect(campo.props.value).toMatch(/\[N\.º DE PROCESO\]/);
    expect(screen.getByRole('button', { name: 'Guardar corrección' })).toBeDisabled();

    await user.clear(campo);
    await user.type(campo, 'Escrito corregido por el abogado.');
    await user.press(screen.getByRole('button', { name: 'Guardar corrección' }));

    expect(enviados('/ai-reviews/rev-1', 'PATCH')).toEqual([{ decision: 'corregir', texto: 'Escrito corregido por el abogado.' }]);
    await user.press(await screen.findByRole('tab', { name: 'Corregidas' }));
    await waitFor(() => expect(tarjeta('Escrito corregido por el abogado.').getByText('Corregido por Usuario Demo')).toBeOnTheScreen());
  });

  test('rechazar pide el motivo; Corregidas muestra también las rechazadas con su motivo', async () => {
    const user = userEvent.setup();
    await renderizar(<Revision />);

    await user.press(await screen.findByRole('button', { name: 'Rechazar Contestación a la demanda' }));
    expect(await screen.findByRole('button', { name: 'Rechazar' })).toBeDisabled();
    await user.type(screen.getByLabelText('¿Por qué lo rechazas?'), '  Cita una norma derogada  ');
    await user.press(screen.getByRole('button', { name: 'Rechazar' }));

    expect(enviados('/ai-reviews/rev-1', 'PATCH')).toEqual([{ decision: 'rechazar', motivo: 'Cita una norma derogada' }]);
    await user.press(await screen.findByRole('tab', { name: 'Corregidas' }));
    expect(await screen.findByText('Motivo: Cita una norma derogada')).toBeOnTheScreen();
    // La del diseño que ya venía rechazada.
    expect(screen.getByText('Motivo: La causa ya tiene audiencia fijada; no hace falta.')).toBeOnTheScreen();
    expect(screen.getAllByText(/^Rechazado por /)).toHaveLength(2);
  });

  test('los datos de un documento se revisan en su pantalla', async () => {
    const user = userEvent.setup();
    await renderizar(<Revision />);

    await user.press(await screen.findByRole('button', { name: 'Revisar los datos de Demanda.pdf' }));

    expect(router.push).toHaveBeenCalledWith({ pathname: '/documento/[id]', params: { id: 'doc-1' } });
    expect(enviados('/ai-reviews/doc:doc-1', 'PATCH')).toHaveLength(0);
  });

  test('aprobar los datos de un documento lo saca de pendientes (aprobada o corregida si se cambió algo)', async () => {
    await revisarDocumento('doc-1', { datos: [{ clave: 'cuantia', valor: 'USD 18.400' }], casoId: 'cas-0142' });
    await revisarDocumento('doc-5', { datos: [{ clave: 'apoderado', valor: 'Carlos Andrade' }], casoId: 'cas-0119' });

    expect((await consultarRevisiones('pendientes')).revisiones.map((r) => r.id)).toEqual(['rev-1']);
    expect((await consultarRevisiones('aprobadas')).revisiones.map((r) => r.id)).toContain('doc:doc-1');
    const corregidas = (await consultarRevisiones('corregidas')).revisiones;
    expect(corregidas.find((r) => r.id === 'doc:doc-5')).toMatchObject({ estado: 'corregida', revisadoPor: { nombre: 'Usuario Demo' } });
  });

  test('con Aprobar IA solo en ver: ve la bandeja pero no puede decidir', async () => {
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, aprobar_ia: 'ver' });
    await renderizar(<Revision />);

    expect(await screen.findByText('3 pendientes de revisión')).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByText('Tu rol puede ver esta bandeja, pero no aprobar.')).toBeOnTheScreen());
    expect(screen.queryByRole('button', { name: /^Aprobar / })).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Ver Demanda.pdf' })).toBeOnTheScreen();
  });

  test('sin Aprobar IA muestra "No tienes permiso"', async () => {
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, aprobar_ia: 'ninguno' });
    await renderizar(<Revision />);

    expect(await screen.findByRole('header', { name: 'No tienes permiso' })).toBeOnTheScreen();
  });

  test('otra empresa no ve los escritos ni los documentos de ACCONS', async () => {
    await pasarA('emp-andrade');
    await renderizar(<Revision />);

    expect(await screen.findByText('Nada pendiente de revisión')).toBeOnTheScreen();
    expect(screen.getByText('No hay elementos en esta vista.')).toBeOnTheScreen();
    await expect(decidirRevision('rev-1', { decision: 'aprobar' })).rejects.toMatchObject({ estado: 404 });
  });

  test('el servidor exige motivo y texto, no deja decidir dos veces ni un documento desde aquí', async () => {
    const motivo = decidirRevision('rev-1', { decision: 'rechazar', motivo: ' ' });
    await expect(motivo).rejects.toMatchObject({ estado: 400, campos: { motivo: 'Cuenta por qué lo rechazas' } });
    await expect(decidirRevision('doc:doc-1', { decision: 'aprobar' })).rejects.toMatchObject({
      estado: 409,
      codigo: 'REVISAR_EN_DOCUMENTO',
    });
    await decidirRevision('rev-1', { decision: 'aprobar' });
    const otraVez = decidirRevision('rev-1', { decision: 'aprobar' });
    await expect(otraVez).rejects.toBeInstanceOf(ErrorApi);
    await expect(otraVez).rejects.toMatchObject({ estado: 409, codigo: 'YA_REVISADA' });
    // La empresa sale del token, nunca del cuerpo.
    const conEmpresa = enviarARevision({ tipoEscrito: 'Demanda', texto: 'x', notasRevision: [], tenantId: 'emp-otra' } as never);
    await expect(conEmpresa).rejects.toMatchObject({ estado: 400, campos: { tenantId: 'Campo no permitido' } });
  });
});

describe('Redactar → Enviar a revisión', () => {
  test('envía el borrador con sus notas y el caso; aparece en la bandeja y no se envía dos veces', async () => {
    const user = userEvent.setup();
    const { usuario, tokens } = useSesion.getState();
    const cuenta = `${usuario!.id}:${leerCarga(tokens!.acceso)!.tid as string}`;
    useHistorialAsistente.getState().guardar(cuenta, {
      id: 'red-1',
      titulo: 'Demanda de alimentos',
      tipo: 'redaccion',
      caso: { id: 'cas-0142', numero: '0142', titulo: 'Despido intempestivo' },
      documento: null,
      actualizadaEn: new Date().toISOString(),
      mensajes: [],
      redaccion: {
        pedido: { tipoEscrito: 'Demanda de alimentos', instrucciones: 'Para un niño de 5 años' },
        borrador: 'SEÑOR JUEZ: [NOMBRE DEL JUEZ]',
        notasRevision: ['Completar [NOMBRE DEL JUEZ]'],
        advertencia: ADVERTENCIA_LEGAL,
      },
    });
    jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'red-1' });
    await renderizar(<Redactar />);

    await user.press(await screen.findByRole('button', { name: 'Enviar a revisión' }));

    expect(enviados('/ai-reviews', 'POST')).toEqual([
      {
        tipoEscrito: 'Demanda de alimentos',
        texto: 'SEÑOR JUEZ: [NOMBRE DEL JUEZ]',
        notasRevision: ['Completar [NOMBRE DEL JUEZ]'],
        casoId: 'cas-0142',
      },
    ]);
    expect(await screen.findByRole('button', { name: 'Enviado a revisión' })).toBeDisabled();
    const pendientes = await consultarRevisiones('pendientes');
    expect(pendientes.revisiones.at(-1)).toMatchObject({
      tipo: 'escrito',
      titulo: 'Demanda de alimentos',
      estado: 'pendiente',
      caso: { numero: '0142' },
      enviadoPor: { nombre: 'Usuario Demo' },
    });
  });
});

describe('Consumo de IA (/ia/consumo)', () => {
  test('totales del mes y reparto por operación; cada consulta suma', async () => {
    const antes = await consultarConsumo();
    await consultarIa({ consulta: '¿Cuál es el plazo para apelar?' });
    const despues = await consultarConsumo();

    expect(despues.peticiones).toBe(antes.peticiones + 1);
    expect(despues.porOperacion.map((o) => o.operacion)).toEqual(['consultar', 'analizar_documento', 'redactar']);
    expect(despues.tokensTotales).toBe(despues.tokensEntrada + despues.tokensSalida);

    await renderizar(<ConsumoIa />);
    expect(await screen.findByText(conMiles(despues.tokensTotales))).toBeOnTheScreen();
    expect(screen.getByText(nombrePeriodo(despues.periodo.desde))).toBeOnTheScreen();
    for (const o of repartoPorOperacion(despues))
      expect(screen.getByLabelText(new RegExp(`^${o.nombre}: ${o.peticiones} petici(ón|ones), .* ${o.porcentaje} por ciento$`))).toBeOnTheScreen();
  });

  test('sin Administración muestra "No tienes permiso"', async () => {
    await pasarA('emp-andrade');
    await renderizar(<ConsumoIa />);

    expect(await screen.findByRole('header', { name: 'No tienes permiso' })).toBeOnTheScreen();
  });

  test('lo que se usa en otra empresa no cuenta en ACCONS', async () => {
    const antes = (await consultarConsumo()).peticiones;
    await pasarA('emp-andrade');
    await consultarIa({ consulta: 'Hola' });
    await pasarA('emp-accons');

    expect((await consultarConsumo()).peticiones).toBe(antes);
  });

  test('mes en hora de Ecuador, nombre del mes y miles con punto', () => {
    // 31 de diciembre a las 22:00 en Ecuador (ya es 1 de enero en UTC).
    expect(mesEnEcuador(Date.parse('2027-01-01T03:00:00Z'))).toEqual({
      desde: '2026-12-01T00:00:00-05:00',
      hasta: '2027-01-01T00:00:00-05:00',
      zonaHoraria: 'America/Guayaquil',
    });
    expect(nombrePeriodo('2026-12-01T00:00:00-05:00')).toBe('Diciembre 2026');
    expect(conMiles(1_234_567)).toBe('1.234.567');
    expect(conMiles(999)).toBe('999');
    const vacio: RespuestaConsumo = {
      periodo: mesEnEcuador(),
      peticiones: 0,
      tokensEntrada: 0,
      tokensSalida: 0,
      tokensTotales: 0,
      porOperacion: (['consultar', 'analizar_documento', 'redactar'] as const).map((operacion) => ({
        operacion,
        peticiones: 0,
        tokensEntrada: 0,
        tokensSalida: 0,
        tokensTotales: 0,
      })),
    };
    expect(repartoPorOperacion(vacio).map((o) => o.porcentaje)).toEqual([0, 0, 0]);
  });

  test('con el mes en cero lo dice en vez de barras vacías', async () => {
    // Solo para este render: la API simulada siempre trae consumos de ejemplo.
    jest.mocked(api.peticion).mockResolvedValueOnce({
      periodo: mesEnEcuador(),
      peticiones: 0,
      tokensEntrada: 0,
      tokensSalida: 0,
      tokensTotales: 0,
      porOperacion: [],
    } satisfies RespuestaConsumo);
    await renderizar(<ConsumoIa />);

    expect(await screen.findByText('Todavía no se usó la IA este mes.')).toBeOnTheScreen();
  });
});

describe('Reglas de la bandeja', () => {
  test('contador, sellos y de dónde salió cada cosa', () => {
    expect(textoPendientesRevision(0)).toBe('Nada pendiente de revisión');
    expect(textoPendientesRevision(1)).toBe('1 pendiente de revisión');
    const base = {
      id: 'r',
      tipo: 'escrito' as const,
      titulo: 'Demanda',
      texto: '',
      notas: ['a'],
      caso: null,
      documentoId: null,
      enviadoPor: { id: 'u', nombre: 'Ana' },
      enviadoEn: '',
      revisadoPor: { id: 'u2', nombre: 'Luis' },
      revisadoEn: '',
      motivo: null,
    };
    expect(selloDe({ ...base, estado: 'pendiente' })).toBeNull();
    expect(selloDe({ ...base, estado: 'aprobada' })?.texto).toBe('Aprobado por Luis');
    expect(selloDe({ ...base, estado: 'rechazada' })?.texto).toBe('Rechazado por Luis');
    expect(textoFuente({ ...base, estado: 'pendiente' })).toBe('Demanda · 1 dato por completar');
    expect(textoFuente({ ...base, tipo: 'documento', titulo: 'Contrato.pdf', estado: 'pendiente' })).toBe('Contrato.pdf');
  });
});
