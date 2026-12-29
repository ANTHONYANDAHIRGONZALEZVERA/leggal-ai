import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { DespuesDeTransicion } from '../despues-de-transicion';
import { useTrasTransicion } from '../use-tras-transicion';

jest.mock('../use-tras-transicion', () => ({ useTrasTransicion: jest.fn() }));

const esfera = jest.fn((aparicion: { get: () => number }) => <Text>{`esfera ${typeof aparicion.get}`}</Text>);

// Lo pesado (esferas y ondas con Skia) espera a que la pantalla termine de entrar.
describe('DespuesDeTransicion', () => {
  beforeEach(() => esfera.mockClear());

  test('mientras la pantalla entra no dibuja nada', async () => {
    jest.mocked(useTrasTransicion).mockReturnValue(false);

    await render(<DespuesDeTransicion>{esfera}</DespuesDeTransicion>);

    expect(screen.queryByText(/esfera/)).not.toBeOnTheScreen();
    expect(esfera).not.toHaveBeenCalled();
  });

  test('cuando terminó de entrar, lo dibuja y le pasa la opacidad de aparición para usarla dentro del Canvas', async () => {
    jest.mocked(useTrasTransicion).mockReturnValue(true);

    await render(<DespuesDeTransicion>{esfera}</DespuesDeTransicion>);

    expect(screen.getByText('esfera function')).toBeOnTheScreen();
  });

  test('no envuelve el Canvas en una vista con opacidad (en Android la esfera quedaba en blanco)', async () => {
    jest.mocked(useTrasTransicion).mockReturnValue(true);

    await render(<DespuesDeTransicion style={{ height: 40 }}>{esfera}</DespuesDeTransicion>);

    const estilo = StyleSheet.flatten(screen.getByTestId('despues-de-transicion').props.style) ?? {};
    expect(estilo).toEqual({ height: 40 });
    expect(screen.getByTestId('despues-de-transicion').props).not.toHaveProperty('jestInlineStyle');
  });
});
