import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HojaInferior } from '../hoja-inferior';

// El medidor de verdad depende del teléfono: aquí se decide cuánto miden los
// botones del sistema y se revisa que el Modal tenga su propio medidor.
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useSafeAreaInsets: jest.fn(),
}));

const relleno = () => StyleSheet.flatten(screen.getByRole('header', { name: 'Analizar un documento' }).parent!.props.style).paddingBottom;

function dibujar() {
  return render(
    <HojaInferior visible onCerrar={() => {}} titulo="Analizar un documento">
      <Text>Pegar o escribir el texto</Text>
    </HojaInferior>,
  );
}

describe('HojaInferior', () => {
  test('la última opción queda por encima de los botones del teléfono, con aire', async () => {
    jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 24, bottom: 48, left: 0, right: 0 });
    await dibujar();

    expect(relleno()).toBe(48 + 20);
  });

  test('con navegación por gestos (sin botones) tampoco queda pegada al borde', async () => {
    jest.mocked(useSafeAreaInsets).mockReturnValue({ top: 24, bottom: 0, left: 0, right: 0 });
    await dibujar();

    expect(relleno()).toBe(16 + 20);
  });
});
