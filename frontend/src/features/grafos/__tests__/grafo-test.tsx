import { screen, userEvent, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import GrafoPantalla, { tamanoTarjeta } from '@/app/grafo';
import { iniciarSesion } from '@/features/auth/api';
import { renderizar } from '@/pruebas/renderizar';
import { reiniciarAcceso } from '@/services/acceso';
import { api } from '@/services/api';
import { reiniciarMock, USUARIO_DEMO } from '@/services/api/mock';
import { useSesion } from '@/services/sesion';

// "Mapa del cliente" y "Mapa del caso" (app/grafo.tsx) contra la API simulada.

jest.mock('@/components/esfera', () => ({ Esfera: () => null }));
jest.mock('@/components/icono', () => ({ Icono: () => null }));
jest.mock('@/components/ilustracion-vacia', () => ({ IlustracionVacia: () => null }));
// Skia no corre en Jest: las líneas del mapa se revisan en el teléfono.
jest.mock('@shopify/react-native-skia', () => ({ Canvas: () => null, DashPathEffect: () => null, Group: () => null, Path: () => null }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: jest.fn(() => ({})),
}));

const abrir = async (tipo: 'cliente' | 'caso', id: string) => {
  jest.mocked(useLocalSearchParams).mockReturnValue({ tipo, id });
  await renderizar(<GrafoPantalla />);
};
const tarjeta = () => within(screen.getByTestId('tarjeta-nodo'));
const pedidas = () => jest.mocked(api.peticion).mock.calls.map(([ruta]) => ruta);

beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(api, 'peticion');
  reiniciarMock();
  reiniciarAcceso();
  useSesion.getState().iniciar(await iniciarSesion(USUARIO_DEMO));
});

test('el mapa del cliente lo pone al centro, con sus casos y documentos, y cuenta nodos y relaciones', async () => {
  await abrir('cliente', 'cli-1');

  expect(await screen.findByLabelText('Centro del mapa, Cliente: Pedro Salinas')).toBeOnTheScreen();
  expect(screen.getByLabelText('Caso: 0142 · Despido intempestivo')).toBeOnTheScreen();
  expect(screen.getByLabelText('Documento: Demanda.pdf')).toBeOnTheScreen();
  expect(screen.getByText(/^\d+ nodos · \d+ relaciones$/)).toBeOnTheScreen();
  expect(pedidas()).toContain('/grafos/red?centralTipo=cliente&centralReferenciaId=cli-1&profundidad=2&limite=60');
  // Al abrir, la tarjeta muestra el central.
  expect(tarjeta().getByText('Pedro Salinas')).toBeOnTheScreen();
});

test('tocar una píldora la elige: la tarjeta dice qué es, con qué se relaciona, y "Abrir" lleva a su ficha', async () => {
  const user = userEvent.setup();
  await abrir('cliente', 'cli-1');

  await user.press(await screen.findByLabelText('Caso: 0142 · Despido intempestivo'));
  expect(tarjeta().getByText('CASO')).toBeOnTheScreen();
  // Las relaciones van junto al tipo, no en una etiqueta que le quite ancho al nombre.
  expect(tarjeta().getByText('CASO · 4 relaciones')).toBeOnTheScreen();
  expect(tarjeta().getByText('Caso del cliente → Pedro Salinas')).toBeOnTheScreen();
  expect(screen.getByLabelText('Caso: 0142 · Despido intempestivo')).toBeSelected();

  await user.press(tarjeta().getByRole('button', { name: 'Abrir' }));
  expect(router.push).toHaveBeenCalledWith('/caso/cas-0142');
  await user.press(tarjeta().getByRole('button', { name: 'Preguntar a la IA' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/chat', params: { casoId: 'cas-0142' } });
});

test('los filtros esconden un tipo sin volver a pedir el mapa', async () => {
  const user = userEvent.setup();
  await abrir('cliente', 'cli-1');
  await screen.findByLabelText('Documento: Demanda.pdf');
  const antes = pedidas().length;

  await user.press(screen.getByRole('button', { name: 'Documento' }));
  expect(screen.queryByLabelText('Documento: Demanda.pdf')).toBeNull();
  expect(screen.getByLabelText('Caso: 0142 · Despido intempestivo')).toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: 'Documento' }));
  expect(screen.getByLabelText('Documento: Demanda.pdf')).toBeOnTheScreen();
  expect(pedidas()).toHaveLength(antes);
});

test('"Centrar aquí" pide la red alrededor de ese nodo; "Volver al caso" (fijo sobre el mapa) regresa al caso', async () => {
  const user = userEvent.setup();
  await abrir('caso', 'cas-0142');
  // En el mapa con el que se abrió no hay a dónde volver.
  expect(screen.queryByRole('button', { name: 'Volver al caso' })).toBeNull();

  await user.press(await screen.findByLabelText('Documento: Contrato de trabajo.pdf'));
  await user.press(tarjeta().getByRole('button', { name: 'Centrar aquí' }));

  expect(await screen.findByLabelText('Centro del mapa, Documento: Contrato de trabajo.pdf')).toBeOnTheScreen();
  expect(pedidas()).toContain('/grafos/red?nodoCentralId=nodo-documento-doc-2&profundidad=2&limite=60');
  // Lo que la IA sacó del contrato (cláusula, norma y riesgo) cuelga de él.
  expect(screen.getByLabelText('Riesgo: Despido sin desahucio')).toBeOnTheScreen();

  // Se ve aunque el elegido no sea el central: no depende de la tarjeta.
  await user.press(screen.getByLabelText('Riesgo: Despido sin desahucio'));
  await user.press(screen.getByRole('button', { name: 'Volver al caso' }));
  expect(await screen.findByLabelText('Centro del mapa, Caso: 0142 · Despido intempestivo')).toBeOnTheScreen();
});

test('un nodo que solo vive en el grafo no tiene "Abrir" y "Preguntar a la IA" lo pregunta por su nombre', async () => {
  const user = userEvent.setup();
  await abrir('caso', 'cas-0142');

  await user.press(await screen.findByLabelText('Empresa: Distribuidora El Sol S.A.'));
  expect(tarjeta().queryByRole('button', { name: 'Abrir' })).toBeNull();
  await user.press(tarjeta().getByRole('button', { name: 'Preguntar a la IA' }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/chat',
    params: { pregunta: '¿Qué sabes de Distribuidora El Sol S.A. en mis casos?' },
  });
});

test('un cliente sin nada analizado muestra "Todavía no hay mapa"', async () => {
  await abrir('cliente', 'cli-que-no-tiene-nodo');
  expect(await screen.findByText('Todavía no hay')).toBeOnTheScreen();
  expect(screen.getByText('0 nodos · 0 relaciones')).toBeOnTheScreen();
});

test('el mapa del cliente vuelve con "Volver al cliente" y siempre tiene la mira para ver todo el mapa', async () => {
  const user = userEvent.setup();
  await abrir('cliente', 'cli-1');

  expect(await screen.findByRole('button', { name: 'Ver todo el mapa' })).toBeOnTheScreen();
  await user.press(screen.getByLabelText('Documento: Demanda.pdf'));
  await user.press(tarjeta().getByRole('button', { name: 'Centrar aquí' }));
  expect(await screen.findByLabelText('Centro del mapa, Documento: Demanda.pdf')).toBeOnTheScreen();

  await user.press(screen.getByRole('button', { name: 'Volver al cliente' }));
  expect(await screen.findByLabelText('Centro del mapa, Cliente: Pedro Salinas')).toBeOnTheScreen();
});

test('"Preguntar a la IA" nunca comparte fila con otro botón (en un celular angosto se encimaban)', async () => {
  const user = userEvent.setup();
  await abrir('caso', 'cas-0142');
  const filaDe = (nombre: string) => tarjeta().getByRole('button', { name: nombre }).parent;

  // Documento: Abrir, Centrar aquí y la IA.
  await user.press(await screen.findByLabelText('Documento: Demanda.pdf'));
  expect(filaDe('Abrir')).toBe(filaDe('Centrar aquí'));
  expect(filaDe('Preguntar a la IA')).not.toBe(filaDe('Abrir'));

  // Persona (sin ficha): Centrar aquí y la IA.
  await user.press(screen.getAllByLabelText('Persona: Pedro Salinas')[0]);
  expect(filaDe('Preguntar a la IA')).not.toBe(filaDe('Centrar aquí'));
});

test('en un celular bajo la tarjeta se achica para no comerse el mapa', () => {
  // 320 x 711 (el emulador con densidad 360) y un celular común de 411 x 914.
  expect(tamanoTarjeta(711)).toEqual({ relaciones: 1, lineasDescripcion: 1 });
  expect(tamanoTarjeta(914)).toEqual({ relaciones: 3, lineasDescripcion: 2 });
});
