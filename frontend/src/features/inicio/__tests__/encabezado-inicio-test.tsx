import { screen } from '@testing-library/react-native';

import { renderizar } from '@/pruebas/renderizar';

import { ANCHO_ANGOSTO, EncabezadoInicio } from '../encabezado-inicio';

// El chip del espacio en el Inicio, según el ancho del celular.

jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/avatar-persona', () => ({ AvatarPersona: () => null }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), push: jest.fn() } }));

const espacio = { id: 'emp-1', nombre: 'ACCONS S.A.S.' } as Parameters<typeof EncabezadoInicio>[0]['espacio'];
// Se simula en su archivo de React Native: espiar el export de 'react-native' no llega al componente.
const ventana = jest.requireMock<{ default: jest.Mock }>('react-native/Libraries/Utilities/useWindowDimensions').default;
const conAncho = (width: number) => ventana.mockReturnValue({ width, height: 800, scale: 2, fontScale: 1 });

test('en un celular angosto el chip muestra solo el espacio, en una línea (antes "Leggal AI" se partía en tres)', async () => {
  conAncho(ANCHO_ANGOSTO - 40);
  await renderizar(<EncabezadoInicio espacio={espacio} cargando={false} nombre="Ana Ruiz" foto={null} onProximamente={jest.fn()} />);

  expect(screen.queryByText('Leggal AI')).toBeNull();
  expect(screen.getByText('ACCONS S.A.S.')).toHaveProp('numberOfLines', 1);
  // El lector de pantalla sigue diciendo todo.
  expect(screen.getByLabelText(/^Leggal AI, espacio ACCONS S\.A\.S\./)).toBeOnTheScreen();
});

test('en un celular común se ven "Leggal AI" y el espacio, cada uno en una línea', async () => {
  conAncho(411);
  await renderizar(<EncabezadoInicio espacio={espacio} cargando={false} nombre="Ana Ruiz" foto={null} onProximamente={jest.fn()} />);

  expect(screen.getByText('Leggal AI')).toHaveProp('numberOfLines', 1);
  expect(screen.getByText('ACCONS S.A.S.')).toHaveProp('numberOfLines', 1);
});
