import { act, screen, userEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as Speech from 'expo-speech';

import Voz from '@/app/voz';
import { iniciarSesion } from '@/features/auth/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { ADVERTENCIA_LEGAL, TRANSCRIPCION_SIMULADA } from '@/services/api/mock-asistente';
import { useSesion } from '@/services/sesion';

import { transcribirConIa } from '../api';
import { MAXIMOS_IA } from '../contrato';
import { useHistorialAsistente } from '../historial-local';
import { nivelDesdeDb, partirPregunta, textoParaLeer } from '../voz';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/ondas', () => ({ Ondas: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: jest.fn(() => true) },
}));

type Grabadora = { uri: string | null; duracion: number; stop: jest.Mock; record: jest.Mock };
const grabadora: Grabadora = jest.requireMock('expo-audio').__grabadora;

/** Los cuerpos enviados a una ruta. */
const enviados = (ruta: string) =>
  jest
    .mocked(api.peticion)
    .mock.calls.filter(([r]) => r === ruta)
    .map(([, o]) => o?.cuerpo as Record<string, unknown>);

/** Termina la lectura en voz alta como lo haría el teléfono (sola o detenida). */
const terminarDeLeer = (como: 'onDone' | 'onStopped' = 'onDone') =>
  act(() => {
    const opciones = jest.mocked(Speech.speak).mock.calls.at(-1)?.[1];
    opciones?.[como]?.();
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
  test('escucha al abrir; al terminar transcribe, pregunta, muestra y lee la respuesta, y la guarda como voz', async () => {
    const user = userEvent.setup();
    await renderizar(<Voz />);

    expect(await screen.findByText('Escuchando')).toBeOnTheScreen();
    expect(screen.getByText('Espacio: ACCONS S.A.S.')).toBeOnTheScreen();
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

describe('Reglas de la voz', () => {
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
