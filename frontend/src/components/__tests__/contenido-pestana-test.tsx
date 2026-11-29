import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ContenidoPestana } from '../contenido-pestana';
import { useEnPausa } from '../use-en-pausa';

jest.mock('../use-en-pausa', () => ({ useEnPausa: jest.fn() }));

// Android cambia de pestaña de golpe: al volver, el contenido aparece con un
// fundido corto que tapa el cuadro en que las esferas se redibujan.
describe('ContenidoPestana', () => {
  test('a la vista, el contenido se ve entero', async () => {
    jest.mocked(useEnPausa).mockReturnValue(false);

    await render(
      <ContenidoPestana>
        <Text>Casos</Text>
      </ContenidoPestana>,
    );

    expect(screen.getByTestId('contenido-pestana')).toHaveStyle({ opacity: 1 });
    expect(screen.getByText('Casos')).toBeOnTheScreen();
  });

  test('en otra pestaña queda transparente, para aparecer con fundido al volver', async () => {
    jest.mocked(useEnPausa).mockReturnValue(true);

    await render(
      <ContenidoPestana>
        <Text>Casos</Text>
      </ContenidoPestana>,
    );

    expect(screen.getByTestId('contenido-pestana')).toHaveStyle({ opacity: 0 });
  });
});
