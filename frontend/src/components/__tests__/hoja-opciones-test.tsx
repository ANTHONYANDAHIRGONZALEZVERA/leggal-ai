import { act, render, screen } from '@testing-library/react-native';

import { aplicarTema } from '@/theme';

import { HojaOpciones } from '../hoja-opciones';

const OPCIONES = [{ titulo: 'Tomar foto', onPress: jest.fn() }];

afterEach(() => {
  aplicarTema('claro');
  jest.useRealTimers();
});

// La hoja es nativa (@expo/ui) y por sí sola seguiría el tema del celular.
describe('Hoja de opciones', () => {
  test('usa el tema de la app, no el del celular', async () => {
    aplicarTema('oscuro');
    await render(<HojaOpciones visible opciones={OPCIONES} onCerrar={jest.fn()} />);
    expect(screen.getByTestId('host-dark')).toBeOnTheScreen();
  });

  test('en claro, claro', async () => {
    await render(<HojaOpciones visible opciones={OPCIONES} onCerrar={jest.fn()} />);
    expect(screen.getByTestId('host-light')).toBeOnTheScreen();
  });

  test('su Host ocupa toda la pantalla: cerrada no existe (tras la animación de cierre)', async () => {
    jest.useFakeTimers();
    const { rerender } = await render(<HojaOpciones visible={false} opciones={OPCIONES} onCerrar={jest.fn()} />);
    expect(screen.queryByTestId('host-light')).not.toBeOnTheScreen();

    await rerender(<HojaOpciones visible opciones={OPCIONES} onCerrar={jest.fn()} />);
    expect(screen.getByTestId('host-light')).toBeOnTheScreen();

    await rerender(<HojaOpciones visible={false} opciones={OPCIONES} onCerrar={jest.fn()} />);
    // Mientras baja, sigue montada.
    expect(screen.getByTestId('host-light')).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(500));
    expect(screen.queryByTestId('host-light')).not.toBeOnTheScreen();
  });
});
