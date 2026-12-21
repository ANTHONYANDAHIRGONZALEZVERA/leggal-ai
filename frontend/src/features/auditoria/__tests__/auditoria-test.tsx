import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, userEvent, waitFor } from '@testing-library/react-native';

import Auditoria from '@/app/auditoria';
import {
  aprobarTodas,
  cambiarMiembro,
  consultarMiembros,
  consultarSolicitudes,
  guardarPermisos,
  quitarMiembro,
  rechazarSolicitud,
} from '@/features/administracion/api';
import { PERMISOS_BASE } from '@/features/administracion/catalogo';
import { iniciarSesion } from '@/features/auth/api';
import { cambiarEspacio } from '@/features/espacios/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { ErrorApi } from '@/services/api/errores';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { crearClienteConsultas } from '@/services/consultas';
import { useSesion } from '@/services/sesion';

import { CLAVES_AUDITORIA, consultarAuditoria } from '../api';
import type { EventoAuditoria, PaginaAuditoria } from '../contrato';
import { agruparPorDia, crearNombres, datosDelCambio, describir, desdeDe, textoDispositivo, tituloDia } from '../reglas';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
}));

const evento = (extra: Partial<EventoAuditoria>): EventoAuditoria => ({
  id: 'e1',
  accion: 'membresia.suspender',
  entidad: 'membresia',
  entidadId: 'mie-x',
  actor: { id: 'u1', nombre: 'Ana Paz' },
  dispositivo: null,
  detalle: {},
  ip: null,
  creadoEn: '2026-12-14T15:00:00.000Z',
  ...extra,
});
/** Las rutas de la bitácora que se pidieron, sin el dominio. */
const pedidas = () =>
  jest
    .mocked(api.peticion)
    .mock.calls.map(([ruta]) => decodeURIComponent(ruta))
    .filter((ruta) => ruta.startsWith('/audit'));
/** Llegar al final de la lista: en Jest no hay alto real que deslizar. */
const alFinal = () => fireEvent(screen.getByTestId('registros'), 'endReached', { distanceFromEnd: 0 });
/** Cuántos registros hay cargados (la lista solo dibuja los que se ven). */
const cargados = (cache: QueryClient) =>
  cache
    .getQueriesData<InfiniteData<PaginaAuditoria>>({ queryKey: CLAVES_AUDITORIA.todas })
    .flatMap(([, datos]) => datos?.pages.flatMap((p) => p.eventos) ?? []).length;

beforeEach(async () => {
  jest.clearAllMocks();
  reiniciarMock();
  reiniciarAcceso();
  // La demo entra a ACCONS S.A.S. (Administradora).
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
  jest.spyOn(api, 'peticion');
});
afterEach(() => jest.restoreAllMocks());

describe('Bitácora de auditoría', () => {
  test('muestra quién hizo qué, a quién (con su nombre) y desde dónde', async () => {
    await renderizar(<Auditoria />);

    expect(
      await screen.findByRole('button', { name: /^Usuario Demo suspendió a Jorge Salazar, \d\d:\d\d · Chrome 131 en Windows$/ }),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Usuario Demo cambió el rol de Daniela Torres/ })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^María Fernanda López cambió permisos de Contador\/a/ })).toBeOnTheScreen();
  });

  test('el detalle dice qué cambió, y desde ahí se ve todo lo de esa persona', async () => {
    const user = userEvent.setup();
    await renderizar(<Auditoria />);

    await user.press(await screen.findByRole('button', { name: /cambió permisos de Contador\/a/ }));
    expect(await screen.findByLabelText('Clientes: Ninguno → Ver')).toBeOnTheScreen();
    expect(screen.getByLabelText('Documentos: Editar → Ver')).toBeOnTheScreen();
    expect(screen.getByLabelText('Dirección IP: 190.152.10.4')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Ver todo lo de María Fernanda López' }));
    await waitFor(() => expect(pedidas().at(-1)).toContain('usuarioId=usr-mflopez'));
    expect(await screen.findByRole('button', { name: /cambió permisos/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /suspendió/ })).not.toBeOnTheScreen();
    expect(screen.queryByText('Detalle del registro')).not.toBeOnTheScreen();
  });

  test('los filtros de tipo, fecha y persona se combinan y los aplica el servidor', async () => {
    const user = userEvent.setup();
    await renderizar(<Auditoria />);
    await screen.findByRole('button', { name: /suspendió/ });

    await user.press(screen.getByRole('button', { name: 'Miembros' }));
    await waitFor(() => expect(pedidas().at(-1)).toContain('accion=membresia&'));
    await user.press(screen.getByRole('button', { name: 'Fecha: Cualquier fecha. Cambiar' }));
    await user.press(await screen.findByRole('button', { name: 'Últimos 7 días' }));
    await waitFor(() => expect(pedidas().at(-1)).toContain(`accion=membresia&desde=${desdeDe(7)}`));
    // Las dos de esta semana; la aprobación de hace 8 días queda fuera.
    expect(await screen.findByRole('button', { name: /cambió el rol/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /aprobó/ })).not.toBeOnTheScreen();

    // Ofrece a todas las que ya se vieron, aunque el filtro actual no las traiga.
    await user.press(screen.getByRole('button', { name: 'Persona: Todas. Cambiar' }));
    await user.press(await screen.findByRole('button', { name: 'María Fernanda López' }));
    expect(await screen.findByText('No hay registros con esos filtros.')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Persona: María Fernanda López. Cambiar' }));
    await user.press(await screen.findByRole('button', { name: 'Todas las personas' }));
    expect(await screen.findByRole('button', { name: /suspendió/ })).toBeOnTheScreen();
  });

  test('al llegar al final pide la página siguiente una sola vez y para cuando no hay más', async () => {
    const cache = crearClienteConsultas();
    await renderizar(<Auditoria />, cache);
    await screen.findByRole('button', { name: /suspendió/ });
    expect(pedidas()).toHaveLength(1);

    // Dos avisos seguidos, sin tiempo de redibujar: pasa en celulares lentos.
    await act(async () => {
      const { onEndReached } = screen.getByTestId('registros').props;
      onEndReached({ distanceFromEnd: 0 });
      onEndReached({ distanceFromEnd: 0 });
    });
    await waitFor(() => expect(cargados(cache)).toBe(35));
    expect(pedidas()).toHaveLength(2);
    expect(pedidas()[1]).toContain('cursor=');
    await alFinal();
    expect(pedidas()).toHaveLength(2);
  });

  test('si falla la página siguiente, lo cargado sigue ahí y deja reintentar', async () => {
    const user = userEvent.setup();
    await renderizar(<Auditoria />);
    await screen.findByRole('button', { name: /suspendió/ });

    jest.mocked(api.peticion).mockRejectedValueOnce(new ErrorApi('VALIDACION', 400));
    await alFinal();
    expect(await screen.findByText('No se pudieron cargar los registros anteriores.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /suspendió/ })).toBeOnTheScreen();
    // No insiste sola: gastaría datos y batería.
    await alFinal();
    expect(pedidas()).toHaveLength(2);

    await user.press(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.queryByText('No se pudieron cargar los registros anteriores.')).not.toBeOnTheScreen());
    expect(pedidas()).toHaveLength(3);
  });

  test('deslizar para actualizar pide solo la primera página y trae lo nuevo', async () => {
    const cache = crearClienteConsultas();
    await renderizar(<Auditoria />, cache);
    await screen.findByRole('button', { name: /suspendió/ });
    await alFinal();
    await waitFor(() => expect(pedidas()).toHaveLength(2));
    await waitFor(() => expect(cargados(cache)).toBe(35));

    await cambiarMiembro('mie-5', { estado: 'activa' });
    await act(async () => screen.getByTestId('registros').props.refreshControl.props.onRefresh());

    expect(await screen.findByRole('button', { name: /^Usuario Demo reactivó a Jorge Salazar/ })).toBeOnTheScreen();
    expect(pedidas()).toHaveLength(3);
    expect(pedidas()[2]).not.toContain('cursor=');
  });

  test('sin permiso para ver miembros la bitácora igual se lee, sin mostrar ids', async () => {
    jest.mocked(api.peticion).mockRestore();
    const deVerdad = api.peticion.bind(api);
    jest
      .spyOn(api, 'peticion')
      .mockImplementation((ruta, opciones) =>
        ruta === '/members' || ruta === '/roles' ? Promise.reject(new ErrorApi('SIN_PERMISO', 403)) : deVerdad(ruta, opciones),
      );
    await renderizar(<Auditoria />);

    expect(await screen.findByRole('button', { name: /^Usuario Demo cambió el rol de un miembro/ })).toBeOnTheScreen();
    expect(screen.queryByText(/mie-|usr-/)).not.toBeOnTheScreen();
  });

  test('sin Auditoría en "ver" muestra "No tienes permiso"', async () => {
    await guardarPermisos('administrador', { ...PERMISOS_BASE.administrador, auditoria: 'ninguno' });
    await renderizar(<Auditoria />);

    expect(await screen.findByRole('header', { name: 'No tienes permiso' })).toBeOnTheScreen();
  });
});

describe('servidor simulado (docs/api/auditoria.md)', () => {
  test('otra empresa no ve la bitácora de ACCONS', async () => {
    useSesion.getState().iniciar(await cambiarEspacio('emp-andrade'));
    await expect(consultarAuditoria({})).rejects.toMatchObject({ codigo: 'SIN_PERMISO', estado: 403 });
    useSesion.getState().iniciar(await cambiarEspacio('esp-demo'));
    await expect(consultarAuditoria({})).rejects.toMatchObject({ codigo: 'ESPACIO_PERSONAL', estado: 403 });

    // Una empresa propia, donde sí es Administradora: solo ve lo suyo.
    const nueva = await api.peticion<{ tokenAcceso: string }>('/tenants', {
      metodo: 'POST',
      cuerpo: { tipo: 'empresa', razonSocial: 'Estudio Nuevo', ruc: '1799999999001', tamanoEquipo: '1-5' },
    });
    useSesion.getState().iniciar(nueva as never);
    expect((await consultarAuditoria({})).eventos).toEqual([]);
  });

  test('cada cambio de administración deja su fila; lo que no cambia nada, no', async () => {
    const antes = (await consultarAuditoria({ desde: desdeDe(1) })).eventos.length;
    const [solicitud] = await consultarSolicitudes();
    await rechazarSolicitud(solicitud.id);
    await aprobarTodas();
    await cambiarMiembro('mie-2', { rolClave: 'contador' });
    await cambiarMiembro('mie-2', { rolClave: 'contador' });
    await quitarMiembro('mie-6');
    await guardarPermisos('contador', { ...PERMISOS_BASE.contador, clientes: 'editar' });

    const { eventos } = await consultarAuditoria({ desde: desdeDe(1) });
    expect(eventos.slice(0, eventos.length - antes).map((e) => e.accion)).toEqual([
      'rol.cambiar_permisos',
      'membresia.quitar',
      'membresia.cambiar_rol',
      'membresia.aprobar',
      'membresia.rechazar',
    ]);
    expect(eventos[0].detalle).toEqual({ cambios: { clientes: { antes: 'ver', despues: 'editar' } } });
    expect(eventos[3].detalle).toMatchObject({ enLote: true });
    expect((await consultarMiembros()).some((m) => m.id === eventos[3].entidadId)).toBe(true);
  });

  test('rechaza un cursor alterado y un filtro desconocido (400)', async () => {
    await expect(consultarAuditoria({}, 'otro')).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { cursor: expect.any(String) } });
    await expect(api.peticion('/audit?tenantId=emp-otra')).rejects.toMatchObject({ campos: { tenantId: expect.any(String) } });
  });
});

describe('reglas', () => {
  const sinNombres = crearNombres([]);

  test('reconoce por el código que usó a quien ya no está en la empresa', () => {
    const canje = evento({ accion: 'invitacion.canjear', actor: { id: 'u9', nombre: 'Luis Vera' } });
    const nombres = crearNombres([canje]);
    expect(describir(evento({ accion: 'membresia.quitar' }), nombres)).toMatchObject({ verbo: 'quitó', objeto: 'a Luis Vera' });
    expect(describir(evento({ entidadId: 'otra', detalle: { usuarioId: 'u9' } }), nombres).objeto).toBe('a Luis Vera');
  });

  test('una acción nueva del servidor se lee igual', () => {
    expect(describir(evento({ accion: 'caso.cambiar_estado' }), sinNombres)).toMatchObject({
      verbo: 'registró',
      objeto: 'caso cambiar estado',
    });
  });

  test('el detalle nunca enseña un id y compara antes y después', () => {
    expect(datosDelCambio(evento({ detalle: { rolId: '7a8b-uuid' } }), sinNombres)).toEqual([]);
    const cambio = evento({
      accion: 'empresa.actualizar',
      detalle: { antes: { ruc: null }, despues: { ruc: '1790012345001' } },
    });
    expect(datosDelCambio(cambio, sinNombres)).toEqual([{ titulo: 'RUC', valor: 'Sin registrar → 1790012345001' }]);
  });

  test('días por calendario del teléfono, con el año si es otro', () => {
    const ahora = new Date(2026, 11, 21, 0, 30);
    const iso = (...f: [number, number, number, number]) => new Date(...f).toISOString();
    expect(tituloDia(iso(2026, 11, 20, 23), ahora)).toBe('Ayer');
    expect(tituloDia(iso(2026, 11, 14, 9), ahora)).toBe('Lunes 14 de diciembre');
    expect(tituloDia(iso(2025, 11, 31, 9), ahora)).toBe('Miércoles 31 de diciembre de 2025');
    expect(desdeDe(1, ahora)).toBe(iso(2026, 11, 21, 0));
    expect(desdeDe(7, ahora)).toBe(iso(2026, 11, 15, 0));
    const lista = [evento({ id: 'a', creadoEn: iso(2026, 11, 21, 0) }), evento({ id: 'b', creadoEn: iso(2026, 11, 20, 23) })];
    expect(agruparPorDia(lista, ahora).map((d) => [d.title, d.data.length])).toEqual([
      ['Hoy', 1],
      ['Ayer', 1],
    ]);
  });

  test('dispositivo en palabras', () => {
    const con = (dispositivo: EventoAuditoria['dispositivo']) => textoDispositivo(evento({ dispositivo }));
    expect(con({ plataforma: 'ios', cliente: 'app', navegador: null })).toBe('App en iPhone');
    expect(con({ plataforma: 'macos', cliente: 'navegador', navegador: 'Safari 18' })).toBe('Safari 18 en Mac');
    expect(con({ plataforma: 'desconocida', cliente: 'desconocido', navegador: null })).toBe('Dispositivo desconocido');
    expect(con(null)).toBe('Dispositivo desconocido');
  });
});
