import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { BackHandler, StyleSheet } from 'react-native';

import Tour from '@/app/tour';
import { entradaApp, marcarTourPendiente, reiniciarEntrada } from '@/services/entrada';

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@shopify/react-native-skia', () => ({ Canvas: () => null, DashPathEffect: () => null, Group: () => null, Line: () => null, vec: () => ({}) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  reiniciarEntrada();
  marcarTourPendiente(); // como al terminar el onboarding
});

const titulo = (nombre: string) => screen.getByRole('header', { name: nombre });

/** El "atrás" del teléfono que escucha el Tour. */
async function atras(escuchar: jest.SpyInstance) {
  const llamadas = escuchar.mock.calls.filter(([evento]) => evento === 'hardwareBackPress');
  const manejar = llamadas.at(-1)?.[1] as () => boolean;
  let consumido = false;
  await act(() => {
    consumido = manejar();
  });
  return consumido;
}

// Tour de bienvenida (F32): tres diapositivas, Siguiente y Omitir.
describe('Tour', () => {
  test('recorre las tres diapositivas con Siguiente y termina con Empezar', async () => {
    const user = userEvent.setup();
    await render(<Tour />);

    expect(titulo('Pregunta por texto o por voz')).toBeOnTheScreen();
    expect(screen.getByLabelText('Paso 1 de 3')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Siguiente' }));
    expect(titulo('Todo conectado')).toBeOnTheScreen();
    expect(screen.getByLabelText('Paso 2 de 3')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Siguiente' }));
    expect(titulo('Tú tienes la última palabra')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Siguiente' })).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Empezar' }));
    expect(router.replace).toHaveBeenCalledWith('/inicio');
    // Ya no se vuelve a mostrar.
    expect(entradaApp()).toBe('/inicio');
  });

  test('"Omitir" lleva al Inicio desde cualquier diapositiva y no se vuelve a mostrar', async () => {
    const user = userEvent.setup();
    await render(<Tour />);

    await user.press(screen.getByRole('button', { name: 'Omitir el tour' }));

    expect(router.replace).toHaveBeenCalledWith('/inicio');
    expect(entradaApp()).toBe('/inicio');
  });

  test('el "atrás" del teléfono vuelve a la diapositiva anterior; en la primera, omite', async () => {
    const user = userEvent.setup();
    const escuchar = jest.spyOn(BackHandler, 'addEventListener');
    await render(<Tour />);
    await user.press(screen.getByRole('button', { name: 'Siguiente' }));

    expect(await atras(escuchar)).toBe(true);
    expect(titulo('Pregunta por texto o por voz')).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();

    expect(await atras(escuchar)).toBe(true);
    expect(router.replace).toHaveBeenCalledWith('/inicio');
    escuchar.mockRestore();
  });

  test('cada diapositiva tiene su escena: la conversación, el grafo y la revisión', async () => {
    const user = userEvent.setup();
    await render(<Tour />);
    // La escena es decorativa (oculta al lector de pantalla) y se dibuja al medirse.
    const oculto = { includeHiddenElements: true };
    await act(() => fireEvent(screen.getByTestId('escena-tour', oculto), 'layout', { nativeEvent: { layout: { width: 350, height: 380 } } }));

    const poseEsfera = () => StyleSheet.flatten(screen.getByTestId('esfera-tour', oculto).props.style).transform;

    expect(screen.getByText('Resume este contrato', oculto)).toBeOnTheScreen();
    const centroGrande = poseEsfera();
    await user.press(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByText('Demanda.pdf', oculto)).toBeOnTheScreen();
    expect(screen.queryByText('Resume este contrato', oculto)).not.toBeOnTheScreen();
    // La misma esfera se achica para que el grafo la rodee...
    const centroChica = poseEsfera();
    expect(centroChica).not.toEqual(centroGrande);
    await user.press(screen.getByRole('button', { name: 'Siguiente' }));
    expect(screen.getByText('Aprobado por el abogado', oculto)).toBeOnTheScreen();
    // ...y se va arriba a la derecha.
    expect(poseEsfera()).not.toEqual(centroChica);
  });
});
