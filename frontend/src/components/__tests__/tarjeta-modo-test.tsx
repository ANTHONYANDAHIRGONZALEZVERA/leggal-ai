import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { SOMBRA_ELEGIDA, TarjetaModo } from '../tarjeta-modo';

jest.mock('../icono', () => ({ Icono: () => null }));

function Tarjeta({ seleccionada }: { seleccionada: boolean }) {
  return (
    <TarjetaModo
      titulo="Personal"
      descripcion="Un espacio privado."
      ilustracion={<Text>ilustración</Text>}
      seleccionada={seleccionada}
      onPress={() => {}}
    />
  );
}

// Elegir otra tarjeta no debe prender ni apagar la sombra grande (en Android
// recalcularla traba el toque en gama baja): siempre está y solo cambia su opacidad.
describe('TarjetaModo', () => {
  test('la sombra de la elegida siempre está dibujada; al elegir solo aparece', async () => {
    const { rerender } = await render(<Tarjeta seleccionada={false} />);
    expect(screen.getByTestId('halo-elegida')).toHaveStyle({ opacity: 0, boxShadow: SOMBRA_ELEGIDA });

    await rerender(<Tarjeta seleccionada />);

    expect(screen.getByTestId('halo-elegida')).toHaveStyle({ opacity: 1, boxShadow: SOMBRA_ELEGIDA });
  });

  test('el check ya está montado y al elegir solo aparece', async () => {
    const { rerender } = await render(<Tarjeta seleccionada={false} />);
    expect(screen.getByTestId('check-elegida')).toHaveStyle({ opacity: 0 });

    await rerender(<Tarjeta seleccionada />);

    expect(screen.getByTestId('check-elegida')).toHaveStyle({ opacity: 1 });
    expect(screen.getByRole('radio', { name: 'Personal' })).toBeChecked();
  });
});
