import { act, render, screen } from '@testing-library/react-native';

import { avisar, useAvisos } from '@/services/avisos';

import { AvisosAnfitrion, DURACION_AVISO_ERROR_MS, DURACION_AVISO_MS } from '../aviso-flotante';

jest.mock('../icono', () => ({ Icono: () => null }));

// Avisos breves de toda la app (F25): cualquier pantalla llama a avisar() y el
// anfitrión, montado una vez en la raíz, lo muestra y lo quita solo.
describe('Avisos breves', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useAvisos.setState({ actual: null });
  });
  afterEach(() => jest.useRealTimers());

  test('avisar() desde cualquier lado lo muestra y se va solo', async () => {
    await render(<AvisosAnfitrion />);

    await act(() => avisar('Guardado'));
    expect(screen.getByText('Guardado')).toBeOnTheScreen();

    await act(() => jest.advanceTimersByTime(DURACION_AVISO_MS));
    expect(screen.queryByText('Guardado')).not.toBeOnTheScreen();
  });

  test('éxito y error llevan su marca; el informativo no', async () => {
    await render(<AvisosAnfitrion />);

    await act(() => avisar('Listo', 'exito'));
    expect(screen.getByTestId('aviso-exito')).toBeOnTheScreen();

    await act(() => avisar('No se pudo guardar', 'error'));
    expect(screen.getByTestId('aviso-error')).toBeOnTheScreen();

    await act(() => avisar('Llega pronto'));
    expect(screen.queryByTestId('aviso-error')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('aviso-exito')).not.toBeOnTheScreen();
  });

  test('un error se queda más tiempo para leerlo con calma', async () => {
    await render(<AvisosAnfitrion />);

    await act(() => avisar('No se pudo guardar', 'error'));
    await act(() => jest.advanceTimersByTime(DURACION_AVISO_MS));
    expect(screen.getByText('No se pudo guardar')).toBeOnTheScreen();

    await act(() => jest.advanceTimersByTime(DURACION_AVISO_ERROR_MS - DURACION_AVISO_MS));
    expect(screen.queryByText('No se pudo guardar')).not.toBeOnTheScreen();
  });

  test('uno nuevo reemplaza al anterior y tiene su tiempo completo', async () => {
    await render(<AvisosAnfitrion />);

    await act(() => avisar('Primero'));
    await act(() => jest.advanceTimersByTime(DURACION_AVISO_MS - 100));
    await act(() => avisar('Segundo'));

    expect(screen.queryByText('Primero')).not.toBeOnTheScreen();
    // El reloj del primero ya no lo quita.
    await act(() => jest.advanceTimersByTime(200));
    expect(screen.getByText('Segundo')).toBeOnTheScreen();
  });

  test('el mismo texto dos veces se vuelve a mostrar', async () => {
    await render(<AvisosAnfitrion />);

    await act(() => avisar('Llega pronto'));
    await act(() => jest.advanceTimersByTime(DURACION_AVISO_MS));
    await act(() => avisar('Llega pronto'));

    expect(screen.getByText('Llega pronto')).toBeOnTheScreen();
  });
});
