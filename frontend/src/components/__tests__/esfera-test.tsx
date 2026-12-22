import { render, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Esfera, pintarEsfera } from '../esfera';

// La esfera se pinta UNA vez con Skia fuera de pantalla y se muestra como
// imagen: un Canvas en pantalla la repintaba en cada cuadro y bajaba el Inicio
// a ~41 cuadros por segundo en un celular de gama baja (docs/pruebas/fluidez.md).
// Jest no dibuja Skia: aquí se reemplaza por uno falso que cuenta lo que se pide.
const mockLienzos: unknown[] = [];
const mockDibujar = jest.fn();
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: (props: unknown) => {
    mockLienzos.push(props);
    return null;
  },
  drawAsImage: (...args: unknown[]) => mockDibujar(...args),
  Skia: { PathBuilder: { Make: () => ({ moveTo() {}, lineTo() {}, cubicTo() {}, close() {}, build: () => ({}) }) } },
  vec: (x: number, y: number) => ({ x, y }),
  Blur: () => null,
  Group: () => null,
  Oval: () => null,
  Path: () => null,
  RadialGradient: () => null,
  Shadow: () => null,
  SweepGradient: () => null,
}));
jest.mock('../despues-de-transicion', () => ({
  ...jest.requireActual('../despues-de-transicion'),
  DespuesDeTransicion: ({ children }: { children: (aparicion: { value: number }) => unknown }) => children({ value: 1 }),
}));

const imagenFalsa = { encodeToBase64: () => 'QUJD', dispose: jest.fn() };

beforeEach(() => {
  mockLienzos.length = 0;
  mockDibujar.mockReset();
  mockDibujar.mockResolvedValue(imagenFalsa);
});

// La esfera es decorativa (oculta a los lectores de pantalla): hay que pedir lo oculto.
const oculto = { includeHiddenElements: true };
const fuentes = () => screen.queryAllByTestId('esfera-imagen', oculto).map((i) => (i.props.source as { uri: string }).uri);

// Cada prueba usa otro tamaño: las imágenes pintadas se guardan entre pantallas.
describe('Esfera', () => {
  test('se muestra como imagen pintada, sin ningún lienzo de Skia en pantalla', async () => {
    await render(<Esfera ancho={100} alto={80} />);

    await waitFor(() => expect(fuentes()).toEqual(['data:image/png;base64,QUJD']));
    expect(mockLienzos).toHaveLength(0);
    // Y Skia ya no necesita la imagen original: la suelta enseguida.
    expect(imagenFalsa.dispose).toHaveBeenCalled();
  });

  test('varias esferas iguales se pintan una sola vez', async () => {
    await render(
      <>
        <Esfera ancho={101} alto={80} />
        <Esfera ancho={101} alto={80} />
        <Esfera ancho={101} alto={80} tono="oscuro" />
      </>,
    );

    await waitFor(() => expect(fuentes()).toHaveLength(3));
    // Dos tamaños/tonos distintos: dos dibujos, no tres.
    expect(mockDibujar).toHaveBeenCalledTimes(2);
  });

  test('si Skia falla no muestra esfera, la pantalla sigue y la próxima vez lo reintenta', async () => {
    mockDibujar.mockRejectedValueOnce(new Error('sin memoria'));

    await expect(pintarEsfera(102, 80, 'claro')).resolves.toBeNull();
    await render(<Esfera ancho={102} alto={80} />);

    await waitFor(() => expect(fuentes()).toEqual(['data:image/png;base64,QUJD']));
    expect(mockDibujar).toHaveBeenCalledTimes(2);
  });

  test('en pausa (pantalla detrás o pedida) la respiración se detiene', async () => {
    await render(<Esfera ancho={103} alto={80} pausada />);

    await waitFor(() => expect(fuentes()).toHaveLength(1));
    // Reanimated guarda en jestInlineStyle la animación CSS que recibió la vista.
    const estilo = StyleSheet.flatten(screen.getByTestId('esfera-respiracion', oculto).props.jestInlineStyle);
    expect(estilo).toMatchObject({ animationPlayState: 'paused' });
  });
});
