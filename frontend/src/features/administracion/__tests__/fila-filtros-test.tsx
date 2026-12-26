import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ChipFiltro, FilaFiltros } from '../piezas';

// Una lista horizontal de React Native viene con flexShrink: 1. En Casos, Docs,
// Miembros y otras, la lista de abajo le quitaba alto y Android mostraba los
// filtros cortados por abajo (visto en el emulador el 23 dic 2026).
describe('FilaFiltros', () => {
  test('no se encoge ni crece: siempre mide lo que miden sus filtros', async () => {
    await render(
      <FilaFiltros style={{ paddingTop: 8 }}>
        <ChipFiltro texto="Todos" elegido onPress={() => {}} />
      </FilaFiltros>,
    );

    const fila = screen.getByTestId('fila-filtros');
    expect(StyleSheet.flatten(fila.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 });
    expect(StyleSheet.flatten(fila.props.contentContainerStyle)).toMatchObject({ paddingTop: 8, gap: 6 });
    expect(screen.getByText('Todos')).toBeOnTheScreen();
  });
});
