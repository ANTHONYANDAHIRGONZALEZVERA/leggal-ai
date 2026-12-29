import NetInfo, { useNetInfo } from '@react-native-community/netinfo';
import { onlineManager } from '@tanstack/react-query';
import { screen, userEvent } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking, Text } from 'react-native';

import { renderizar } from '@/pruebas/renderizar';
import { ErrorApi } from '@/services/api/errores';
import { conectarConsultasALaRed, esErrorDeRed, estaSinConexion } from '@/services/conexion';

import { PantallaConfirmacion } from '../pantallas-estado';
import { usePantallaDeEstado } from '../use-pantalla-de-estado';

jest.mock('../esfera', () => ({ Esfera: () => null }));
jest.mock('../icono', () => ({ Icono: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { navigate: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) } }));

const CON_RED = { isConnected: true, isInternetReachable: true };
const SIN_RED = { isConnected: false, isInternetReachable: false };

type Consulta = Parameters<typeof usePantallaDeEstado>[0];
const consulta = (cambios: Partial<Consulta> = {}): Consulta => ({
  data: undefined,
  isError: false,
  error: null,
  isFetching: false,
  refetch: jest.fn(),
  ...cambios,
});

/** Pantalla de prueba: si hay estado lo muestra; si no, su contenido. */
function Pantalla({ c }: { c: Consulta }) {
  return usePantallaDeEstado(c) ?? <Text>contenido</Text>;
}

function conRed(estado: typeof CON_RED) {
  jest.mocked(useNetInfo).mockReturnValue(estado as ReturnType<typeof useNetInfo>);
}

beforeEach(() => {
  jest.clearAllMocks();
  conRed(CON_RED);
});

// Estados reutilizables (F26): "Sin conexión", "Algo salió mal" y confirmación.
describe('Conexión', () => {
  test.each([
    [{ isConnected: true, isInternetReachable: true }, false],
    [{ isConnected: false, isInternetReachable: false }, true],
    [{ isConnected: true, isInternetReachable: false }, true], // wifi sin internet
    [{ isConnected: null, isInternetReachable: null }, false], // todavía no se sabe: se intenta
  ])('%o → sin conexión: %s', (estado, esperado) => {
    expect(estaSinConexion(estado)).toBe(esperado);
  });

  test('no tener red y que el servidor no responda a tiempo cuentan como error de red', () => {
    expect(esErrorDeRed(new ErrorApi('SIN_CONEXION', 0))).toBe(true);
    expect(esErrorDeRed(new ErrorApi('TIEMPO_AGOTADO', 0))).toBe(true);
    expect(esErrorDeRed(new ErrorApi('ERROR_SERVIDOR', 500))).toBe(false);
  });

  test('las consultas esperan sin red y siguen solas al volver', () => {
    conectarConsultasALaRed();
    const [[escuchar]] = jest.mocked(NetInfo.addEventListener).mock.calls;

    escuchar(SIN_RED as never);
    expect(onlineManager.isOnline()).toBe(false);

    escuchar(CON_RED as never);
    expect(onlineManager.isOnline()).toBe(true);
  });
});

describe('Pantalla sin sus datos', () => {
  test('con datos se sigue viendo aunque se corte la red', async () => {
    conRed(SIN_RED);
    await renderizar(<Pantalla c={consulta({ data: { empresas: [] } })} />);

    expect(screen.getByText('contenido')).toBeOnTheScreen();
  });

  test('mientras carga con red, muestra su contenido (su propio "cargando")', async () => {
    await renderizar(<Pantalla c={consulta()} />);

    expect(screen.getByText('contenido')).toBeOnTheScreen();
  });

  test('sin red y sin datos: "Sin conexión", y Reintentar vuelve a pedirlos', async () => {
    const user = userEvent.setup();
    conRed(SIN_RED);
    const c = consulta();
    await renderizar(<Pantalla c={c} />);

    expect(screen.getByText('conexión')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Reintentar' }));

    expect(c.refetch).toHaveBeenCalledTimes(1);
  });

  test('si el servidor no respondió a tiempo también es "Sin conexión"', async () => {
    await renderizar(<Pantalla c={consulta({ isError: true, error: new ErrorApi('TIEMPO_AGOTADO', 0) })} />);

    expect(screen.getByText('conexión')).toBeOnTheScreen();
  });

  test('otro error: "Algo salió mal" con su código; "Ir al inicio" y "Reportar problema"', async () => {
    const user = userEvent.setup();
    await renderizar(<Pantalla c={consulta({ isError: true, error: new ErrorApi('ERROR_SERVIDOR', 500) })} />);

    expect(screen.getByText('mal')).toBeOnTheScreen();
    expect(screen.getByText('Código: ERROR_SERVIDOR')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Ir al inicio' }));
    expect(router.navigate).toHaveBeenCalledWith('/inicio');

    // Abre el correo a soporte con el código del error (y sin datos personales).
    const abrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await user.press(screen.getByRole('button', { name: 'Reportar problema' }));
    expect(abrir).toHaveBeenCalledWith(
      expect.stringMatching(/^mailto:soporte@leggal\.ai\?subject=Reportar.*C%C3%B3digo%3A%20ERROR_SERVIDOR$/),
    );
  });
});

describe('PantallaConfirmacion', () => {
  test('muestra qué se hizo, su resumen y sus acciones', async () => {
    const user = userEvent.setup();
    const ver = jest.fn();
    const otro = jest.fn();
    await renderizar(
      <PantallaConfirmacion
        titulo="Caso"
        destacado="creado"
        descripcion="Quedó registrado en la trazabilidad."
        detalles={[
          { etiqueta: 'Cliente', valor: 'ACCONS' },
          { etiqueta: 'Responsable', valor: 'Andrea Ruiz' },
        ]}
        accion={{ titulo: 'Ver caso', onPress: ver }}
        secundaria={{ titulo: 'Crear otro', onPress: otro }}
      />,
    );

    expect(screen.getByText('creado')).toBeOnTheScreen();
    expect(screen.getByLabelText('Cliente: ACCONS')).toBeOnTheScreen();
    expect(screen.getByLabelText('Responsable: Andrea Ruiz')).toBeOnTheScreen();
    // La escena es decorativa: oculta al lector de pantalla.
    expect(screen.getByTestId('escena-exito', { includeHiddenElements: true })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Ver caso' }));
    await user.press(screen.getByRole('button', { name: 'Crear otro' }));
    expect(ver).toHaveBeenCalledTimes(1);
    expect(otro).toHaveBeenCalledTimes(1);
  });
});
