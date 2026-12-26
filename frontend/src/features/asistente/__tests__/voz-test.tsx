import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';
import { AppState, type AppStateStatus, Platform, View } from 'react-native';

import Voz from '@/app/voz';
import { iniciarSesion } from '@/features/auth/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api, ErrorApi } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { ADVERTENCIA_LEGAL, TRANSCRIPCION_SIMULADA } from '@/services/api/mock-asistente';
import { useSesion } from '@/services/sesion';

import { transcribirConIa } from '../api';
import { MAXIMOS_IA } from '../contrato';
import { useHistorialAsistente } from '../historial-local';
import {
  elegirVoz,
  generoDeVoz,
  movimientoEsfera,
  nivelDesdeDb,
  olvidarVoces,
  opcionesDeHabla,
  opcionesDeVoz,
  partirPregunta,
  prepararVoz,
  textoParaLeer,
} from '../voz';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/ondas', () => ({ Ondas: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => true) },
}));

/** AppState ya viene simulado por React Native: se guarda cómo responde para devolverlo. */
const escuchaOriginal = jest.mocked(AppState.addEventListener).getMockImplementation()!;

/** La petición de verdad (contra la API simulada), antes de espiarla. */
const peticionReal = api.peticion.bind(api);

type Grabadora = {
  uri: string | null;
  duracion: number;
  stop: jest.Mock;
  record: jest.Mock;
  prepareToRecordAsync: jest.Mock;
};
const grabadora: Grabadora = jest.requireMock('expo-audio').__grabadora;

/** Los cuerpos enviados a una ruta. */
const enviados = (ruta: string) =>
  jest
    .mocked(api.peticion)
    .mock.calls.filter(([r]) => r === ruta)
    .map(([, o]) => o?.cuerpo as Record<string, unknown>);

/** Termina la lectura en voz alta como lo haría el teléfono (sola o detenida). */
const terminarDeLeer = (como: 'onDone' | 'onStopped' = 'onDone') =>
  act(async () => {
    const opciones = jest.mocked(Speech.speak).mock.calls.at(-1)?.[1];
    opciones?.[como]?.();
  });

// Solo se restauran los espías de esta prueba: restoreAllMocks también
// borraría la grabadora falsa de jest.setup.ts.
afterEach(() => {
  jest.mocked(api.peticion).mockRestore();
  jest.mocked(AppState.addEventListener).mockImplementation(escuchaOriginal);
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(api, 'peticion');
  grabadora.uri = null;
  grabadora.duracion = 3000;
  reiniciarMock();
  reiniciarAcceso();
  useHistorialAsistente.getState().olvidarTodo();
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

describe('Consulta por voz', () => {
  test('lee la respuesta con la voz y la velocidad elegidas en Ajustes', async () => {
    await peticionReal('/users/me/ajustes', { metodo: 'PATCH', cuerpo: { asistente: { voz: 'masculina', velocidad: 4 } } });
    const user = userEvent.setup();
    await renderizar(<Voz />);

    await user.press(await screen.findByRole('button', { name: 'Terminar de hablar' }));
    await screen.findByText('Respondiendo');
    expect(Speech.speak).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ language: 'es-ES', rate: 1.4, pitch: 0.75 }),
    );
  });

  test('escucha al abrir; al terminar transcribe, pregunta, muestra y lee la respuesta, y la guarda como voz', async () => {
    const user = userEvent.setup();
    await renderizar(<Voz />);

    expect(await screen.findByText('Escuchando')).toBeOnTheScreen();
    // El espacio llega con su propia consulta, a veces después de "Escuchando" (en CI falló con getBy).
    expect(await screen.findByText('Espacio: ACCONS S.A.S.')).toBeOnTheScreen();
    expect(grabadora.record).toHaveBeenCalledTimes(1);

    await user.press(screen.getByRole('button', { name: 'Terminar de hablar' }));

    expect(await screen.findByText(ADVERTENCIA_LEGAL)).toBeOnTheScreen();
    expect(screen.getByText(TRANSCRIPCION_SIMULADA)).toBeOnTheScreen();
    expect(screen.getByText('Respondiendo')).toBeOnTheScreen();
    expect(enviados('/ia/transcribir')).toEqual([{ audio: expect.any(String), formato: 'm4a', duracionMs: 3000 }]);
    expect(enviados('/ia/consultar')).toEqual([{ consulta: TRANSCRIPCION_SIMULADA }]);
    expect(Speech.speak).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ language: 'es-ES' }));

    const [guardada] = Object.values(useHistorialAsistente.getState().porCuenta)[0];
    expect(guardada).toMatchObject({ tipo: 'voz', titulo: TRANSCRIPCION_SIMULADA });
    expect(guardada.mensajes.map((m) => m.rol)).toEqual(['persona', 'asistente']);

    await terminarDeLeer();
    expect(await screen.findByText('Listo')).toBeOnTheScreen();
    // Se puede volver a preguntar sin salir.
    await user.press(screen.getByRole('button', { name: 'Preguntar otra vez' }));
    expect(await screen.findByText('Escuchando')).toBeOnTheScreen();
    expect(grabadora.record).toHaveBeenCalledTimes(2);
  });

  test('una grabación de menos de medio segundo no gasta una petición', async () => {
    const user = userEvent.setup();
    grabadora.duracion = 200;
    await renderizar(<Voz />);

    await user.press(await screen.findByRole('button', { name: 'Terminar de hablar' }));

    expect(await screen.findByText('No te escuché bien. Acerca el teléfono y vuelve a intentarlo.')).toBeOnTheScreen();
    expect(enviados('/ia/transcribir')).toEqual([]);
    expect(screen.getByText('Listo')).toBeOnTheScreen();
  });

  test('detener calla la respuesta; cancelar suelta el micrófono y sale; el teclado lleva al chat', async () => {
    const user = userEvent.setup();
    await renderizar(<Voz />);
    await user.press(await screen.findByRole('button', { name: 'Terminar de hablar' }));
    await screen.findByText('Respondiendo');

    await user.press(screen.getByRole('button', { name: 'Detener la respuesta' }));
    expect(Speech.stop).toHaveBeenCalled();
    await terminarDeLeer('onStopped');
    expect(await screen.findByText('Listo')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Escribir' }));
    expect(router.replace).toHaveBeenCalledWith('/chat');

    await user.press(screen.getByRole('button', { name: 'Preguntar otra vez' }));
    await screen.findByText('Escuchando');
    await user.press(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(grabadora.stop).toHaveBeenCalled());
    expect(router.back).toHaveBeenCalled();
    expect(enviados('/ia/transcribir')).toHaveLength(1);
  });
});

describe('Voz: lo que no debe pasar', () => {
  test('si sale mientras piensa, la respuesta que llega después no se lee', async () => {
    const user = userEvent.setup();
    let soltar: () => void = () => undefined;
    let respondida = false;
    jest.spyOn(api, 'peticion').mockImplementation(async (ruta, opciones) => {
      // La consulta tarda hasta que la prueba la suelta.
      if (ruta !== '/ia/consultar') return peticionReal(ruta, opciones);
      await new Promise<void>((r) => (soltar = r));
      const r = await peticionReal(ruta, opciones);
      respondida = true;
      return r;
    });
    const { rerender } = await renderizar(<Voz />);
    await user.press(await screen.findByRole('button', { name: 'Terminar de hablar' }));
    await screen.findByText(TRANSCRIPCION_SIMULADA);

    // Sale de la pantalla. Se reemplaza en vez de unmount(): después de un
    // unmount manual, la siguiente prueba queda sin nada en pantalla.
    await rerender(<View />);
    await act(async () => soltar());
    // Espera a que la respuesta llegue de verdad (la API simulada tarda un poco).
    await waitFor(() => expect(respondida).toBe(true));
    await act(async () => undefined);
    expect(Speech.speak).not.toHaveBeenCalled();
  });

  test('en segundo plano deja de grabar y queda lista para volver a preguntar', async () => {
    // Otras partes de la app también escuchan AppState: se avisa a todas.
    const oyentes: ((estado: AppStateStatus) => void)[] = [];
    const avisarCambio = (estado: AppStateStatus) => oyentes.forEach((fn) => fn(estado));
    jest.mocked(AppState.addEventListener).mockImplementation((tipo, fn) => {
      if (tipo === 'change') oyentes.push(fn as (estado: AppStateStatus) => void);
      return { remove: jest.fn() } as never;
    });
    await renderizar(<Voz />);
    await screen.findByText('Escuchando');

    await act(async () => avisarCambio('background'));

    await waitFor(() => expect(grabadora.stop).toHaveBeenCalled());
    expect(await screen.findByText('Listo')).toBeOnTheScreen();
    expect(Speech.stop).toHaveBeenCalled();
    expect(enviados('/ia/transcribir')).toEqual([]);
  });

  test('si pasa a segundo plano mientras el micrófono se prepara, ya no llega a grabar', async () => {
    const oyentes: ((estado: AppStateStatus) => void)[] = [];
    jest.mocked(AppState.addEventListener).mockImplementation((tipo, fn) => {
      if (tipo === 'change') oyentes.push(fn as (estado: AppStateStatus) => void);
      return { remove: jest.fn() } as never;
    });
    let listo: () => void = () => undefined;
    grabadora.prepareToRecordAsync.mockImplementationOnce(() => new Promise<void>((r) => (listo = r)));
    await renderizar(<Voz />);
    await screen.findByText('Preparando…');

    await act(async () => oyentes.forEach((fn) => fn('background')));
    await act(async () => listo());

    expect(grabadora.record).not.toHaveBeenCalled();
    expect(await screen.findByText('Listo')).toBeOnTheScreen();
  });

  test('si el servidor todavía no tiene /ia/transcribir (404), lo explica en lugar de un error genérico', async () => {
    const user = userEvent.setup();
    jest.spyOn(api, 'peticion').mockImplementation(async (ruta, opciones) => {
      if (ruta === '/ia/transcribir') throw new ErrorApi('NO_ENCONTRADO', 404);
      return peticionReal(ruta, opciones);
    });
    await renderizar(<Voz />);
    await user.press(await screen.findByRole('button', { name: 'Terminar de hablar' }));

    expect(
      await screen.findByText('La consulta por voz todavía no está lista en el servidor. Puedes escribir tu pregunta.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Listo')).toBeOnTheScreen();
  });
});

describe('Reglas de la voz', () => {
  test('velocidad y tono según Ajustes; sin ajustes, la voz del teléfono tal cual', () => {
    expect(opcionesDeVoz(undefined)).toEqual({ rate: 1, pitch: 1 });
    expect(opcionesDeVoz({ voz: 'femenina', velocidad: 2, citarSiempre: true })).toEqual({ rate: 1, pitch: 1.1 });
    expect(opcionesDeVoz({ voz: 'masculina', velocidad: 0, citarSiempre: true })).toEqual({ rate: 0.7, pitch: 0.75 });
    expect(opcionesDeVoz({ voz: 'neutra', velocidad: 4, citarSiempre: true })).toEqual({ rate: 1.4, pitch: 0.95 });
  });

  test('mientras escucha o responde la esfera no se deforma y solo late con la voz; en los demás estados vuelve a moverse', () => {
    expect(movimientoEsfera('escuchando')).toEqual({ quieta: true, crece: 0.12 });
    expect(movimientoEsfera('respondiendo')).toEqual({ quieta: true, crece: 0.12 });
    for (const estado of ['preparando', 'pensando', 'listo'] as const) {
      expect(movimientoEsfera(estado)).toEqual({ quieta: false, crece: 0.06 });
    }
  });

  test('el servidor simulado valida el audio como el backend: base64, m4a, hasta un minuto y sin campos de más', async () => {
    const e400 = (p: Promise<unknown>) =>
      p.then(
        () => null,
        (e) => e,
      );
    expect(await transcribirConIa({ audio: 'QUJD', formato: 'm4a', duracionMs: 1000 })).toEqual({
      texto: TRANSCRIPCION_SIMULADA,
    });
    expect(await e400(transcribirConIa({ audio: 'no es base64!', formato: 'm4a', duracionMs: 1000 }))).toMatchObject({
      estado: 400,
      campos: { audio: expect.any(String) },
    });
    expect(
      await e400(transcribirConIa({ audio: 'QUJD', formato: 'm4a', duracionMs: MAXIMOS_IA.audioMs + 1 })),
    ).toMatchObject({ estado: 400, campos: { duracionMs: expect.any(String) } });
    expect(
      await e400(transcribirConIa({ audio: 'QUJD', formato: 'm4a', duracionMs: 1000, tenantId: 'emp-otra' } as never)),
    ).toMatchObject({ estado: 400, campos: { tenantId: 'Campo no permitido' } });
  });

  test('nivel del micrófono, pregunta partida en dos y texto para leer', () => {
    expect(nivelDesdeDb(undefined)).toBe(0);
    expect(nivelDesdeDb(-160)).toBe(0);
    expect(nivelDesdeDb(-50)).toBe(0);
    expect(nivelDesdeDb(-5)).toBe(1);
    expect(nivelDesdeDb(0)).toBe(1);
    expect(nivelDesdeDb(-27.5)).toBeCloseTo(0.5);

    expect(partirPregunta('¿Qué plazos tengo?')).toEqual(['¿Qué plazos tengo?', '']);
    expect(partirPregunta('¿Qué audiencias tengo esta semana y quién es el responsable?')).toEqual([
      '¿Qué audiencias tengo esta semana',
      'y quién es el responsable?',
    ]);

    expect(textoParaLeer('**Plazo:** 10 días.\n\n# Nota')).toBe('Plazo: 10 días. Nota');
    expect(textoParaLeer('a'.repeat(5000))).toHaveLength(3900);
  });
});

describe('Voz del teléfono', () => {
  beforeEach(olvidarVoces);
  const voz = (identifier: string, language: string) => ({ identifier, name: identifier, language, quality: 'Default' }) as Speech.Voice;
  const VOCES = [
    voz('es-es-x-eea-network', 'es-ES'),
    voz('es-es-x-eed-local', 'es-ES'),
    voz('es-us-x-esf-network', 'es-US'),
    voz('es-us-x-esd-local', 'es-US'),
    voz('en-us-x-iol-local', 'en-US'),
    voz('en-gb-x-gbb-local', 'en_GB'),
  ];

  test('elige una voz instalada (no "por internet") con el acento preferido del idioma', () => {
    expect(elegirVoz(VOCES, 'es')?.identifier).toBe('es-us-x-esd-local');
    expect(elegirVoz(VOCES, 'en')?.identifier).toBe('en-us-x-iol-local');
    // Sin el acento preferido, cualquiera instalada del idioma.
    expect(elegirVoz([VOCES[0], VOCES[1]], 'es')?.identifier).toBe('es-es-x-eed-local');
    // Si solo hay voces por internet, se usa una antes que ninguna.
    expect(elegirVoz([VOCES[2]], 'es')?.identifier).toBe('es-us-x-esf-network');
    expect(elegirVoz([], 'es')).toBeUndefined();
  });

  test('Masculina usa una voz de hombre real y Femenina una de mujer, con su tono natural', async () => {
    const voces = [
      voz('es-us-x-sfb-local', 'es-US'),
      voz('es-us-x-esd-local', 'es-US'),
      voz('en-us-x-tpc-local', 'en-US'),
      voz('en-us-x-iom-local', 'en-US'),
    ];
    expect(generoDeVoz(voz('es-us-x-esf-local', 'es-US'))).toBe('hombre');
    expect(generoDeVoz(voz('es-US-SMTf00-female', 'es-US'))).toBe('mujer');
    expect(generoDeVoz(voz('es-US-language', 'es-US'))).toBeUndefined();
    expect(elegirVoz(voces, 'es', 'hombre')?.identifier).toBe('es-us-x-esd-local');
    expect(elegirVoz(voces, 'es', 'mujer')?.identifier).toBe('es-us-x-sfb-local');
    expect(elegirVoz(voces, 'en', 'hombre')?.identifier).toBe('en-us-x-iom-local');

    jest.mocked(Speech.getAvailableVoicesAsync).mockResolvedValueOnce(voces);
    await prepararVoz();
    const ajustes = { velocidad: 2, citarSiempre: true } as const;
    // Voz real de hombre: tono natural (1), no la de mujer más grave.
    expect(opcionesDeHabla('es', { ...ajustes, voz: 'masculina' })).toMatchObject({ voice: 'es-us-x-esd-local', pitch: 1 });
    expect(opcionesDeHabla('es', { ...ajustes, voz: 'femenina' })).toMatchObject({ voice: 'es-us-x-sfb-local', pitch: 1 });
  });

  test('si el celular no tiene voz de hombre, se baja el tono como aproximación', async () => {
    jest.mocked(Speech.getAvailableVoicesAsync).mockResolvedValueOnce([voz('es-us-x-sfb-local', 'es-US')]);
    await prepararVoz();
    expect(opcionesDeHabla('es', { velocidad: 2, citarSiempre: true, voz: 'masculina' })).toMatchObject({
      voice: 'es-us-x-sfb-local',
      pitch: 0.75,
    });
  });

  test('en Android el idioma va como código ("es", "en"): con "es-ES" Android lo descarta', async () => {
    jest.mocked(Speech.getAvailableVoicesAsync).mockResolvedValueOnce(VOCES);
    await prepararVoz();
    const original = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      expect(opcionesDeHabla('en', undefined)).toEqual({ language: 'en', voice: 'en-us-x-iol-local', rate: 1, pitch: 1 });
      expect(opcionesDeHabla('es', undefined)).toMatchObject({ language: 'es', voice: 'es-us-x-esd-local' });
    } finally {
      Object.defineProperty(Platform, 'OS', { value: original, configurable: true });
    }
    // En iOS, el idioma completo de la voz elegida.
    expect(opcionesDeHabla('es', undefined)).toMatchObject({ language: 'es-US', voice: 'es-us-x-esd-local' });
  });
});
