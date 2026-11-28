import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { DespuesDeTransicion } from '../despues-de-transicion';
import { useTrasTransicion } from '../use-tras-transicion';

jest.mock('../use-tras-transicion', () => ({ useTrasTransicion: jest.fn() }));

// Lo pesado (esferas y ondas con Skia) espera a que la pantalla termine de entrar.
describe('DespuesDeTransicion', () => {
  test('mientras la pantalla entra no dibuja nada', async () => {
    jest.mocked(useTrasTransicion).mockReturnValue(false);

    await render(
      <DespuesDeTransicion>
        <Text>esfera</Text>
      </DespuesDeTransicion>,
    );

    expect(screen.queryByText('esfera')).not.toBeOnTheScreen();
  });

  test('cuando terminó de entrar, lo dibuja', async () => {
    jest.mocked(useTrasTransicion).mockReturnValue(true);

    await render(
      <DespuesDeTransicion>
        <Text>esfera</Text>
      </DespuesDeTransicion>,
    );

    expect(screen.getByText('esfera')).toBeOnTheScreen();
  });
});
