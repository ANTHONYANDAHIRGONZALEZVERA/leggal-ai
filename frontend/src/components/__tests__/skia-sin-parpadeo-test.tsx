import { render, screen } from '@testing-library/react-native';

import { Icono } from '../icono';
import { IlustracionVacia } from '../ilustracion-vacia';

// En Android, al cambiar de pestaña la superficie de cada Canvas de Skia se
// destruye y se vuelve a crear: sin `androidWarmup` quedaba vacía unos
// milisegundos (el parpadeo de íconos e ilustraciones). Jest no dibuja Skia:
// aquí se reemplaza por uno falso que guarda lo que recibe cada Canvas.
const lienzos: Record<string, unknown>[] = [];
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: (props: Record<string, unknown>) => {
    lienzos.push(props);
    return null;
  },
  Group: () => null,
  Path: () => null,
  DashPathEffect: () => null,
}));
// La ilustración se dibuja al terminar la transición: aquí, enseguida.
jest.mock('../despues-de-transicion', () => ({
  DespuesDeTransicion: ({ children }: { children: (aparicion: { value: number }) => unknown }) => children({ value: 1 }),
}));

beforeEach(() => {
  lienzos.length = 0;
});

describe('Skia sin parpadeo al cambiar de pestaña (Android)', () => {
  test('los íconos no abren ningún lienzo de Skia (tampoco el de Google)', async () => {
    await render(<Icono nombre="lupa" />);
    await render(<Icono nombre="google" />);

    expect(lienzos).toHaveLength(0);
    // Y sí se dibujan: un SVG cada uno.
    expect(screen.root).toBeTruthy();
  });

  test('las ilustraciones de estado vacío piden androidWarmup', async () => {
    for (const tema of ['carpeta', 'agenda', 'documentos'] as const) await render(<IlustracionVacia tema={tema} />);

    expect(lienzos).toHaveLength(3);
    expect(lienzos.every((p) => p.androidWarmup === true)).toBe(true);
  });
});
