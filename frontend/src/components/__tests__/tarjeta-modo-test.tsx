import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { colors } from '@/theme';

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

const tarjeta = () => screen.getByRole('radio', { name: 'Personal' });
const borde = () => StyleSheet.flatten(tarjeta().props.style).borderColor;

// Elegir otra tarjeta debe verse fluido en gama baja: nada cambia de golpe y
// lo único que se anima es la opacidad de capas que ya están dibujadas.
describe('TarjetaModo', () => {
  test('la tarjeta no cambia de estilo al elegirla (borde y fondo no saltan)', async () => {
    const { rerender } = await render(<Tarjeta seleccionada={false} />);
    const antes = borde();

    await rerender(<Tarjeta seleccionada />);

    expect(borde()).toBe(antes);
    expect(borde()).toBe(colors.superficie);
  });

  test('borde morado, halo y sombra están siempre dibujados; al elegir solo aparecen', async () => {
    const { rerender } = await render(<Tarjeta seleccionada={false} />);
    expect(screen.getByTestId('capa-elegida')).toHaveStyle({ opacity: 0, boxShadow: SOMBRA_ELEGIDA, borderColor: colors.acento });

    await rerender(<Tarjeta seleccionada />);

    expect(screen.getByTestId('capa-elegida')).toHaveStyle({ opacity: 1, boxShadow: SOMBRA_ELEGIDA, borderColor: colors.acento });
  });

  test('el check ya está montado y al elegir solo aparece', async () => {
    const { rerender } = await render(<Tarjeta seleccionada={false} />);
    expect(screen.getByTestId('check-elegida')).toHaveStyle({ opacity: 0 });

    await rerender(<Tarjeta seleccionada />);

    expect(screen.getByTestId('check-elegida')).toHaveStyle({ opacity: 1 });
    expect(tarjeta()).toBeChecked();
  });
});
