import { acomodarGrafo, MARGEN } from '../acomodo';
import type { AristaGrafo, NodoGrafo } from '../contrato';
import { encuadre, escalaInicial, puntoAlMedio } from '../lienzo';

jest.mock('@shopify/react-native-skia', () => ({}));
jest.mock('@/components/esfera', () => ({ Esfera: () => null }));

// Cómo se ve el mapa al abrirlo: todo a la vista, centrado, sin achicarlo
// tanto que no se lea.

const nodo = (id: string, nivel: number): NodoGrafo => ({
  id,
  tipo: nivel === 0 ? 'cliente' : 'documento',
  etiqueta: id,
  descripcion: null,
  metadatos: null,
  referenciaId: null,
  nivel,
});
const arista = (origenId: string, destinoId: string): AristaGrafo => ({ id: origenId + destinoId, origenId, destinoId, relacion: 'RELACIONADO_CON', peso: 1 });

const vista = { ancho: 360, alto: 600 };

test('la escala mide lo dibujado y no el margen del lienzo: un mapa chico se ve completo y entero', () => {
  // El de Pedro Salinas: un caso y tres documentos.
  const chico = acomodarGrafo(
    [nodo('c', 0), nodo('caso', 1), nodo('d1', 2), nodo('d2', 2), nodo('d3', 2)],
    [arista('caso', 'c'), arista('d1', 'caso'), arista('d2', 'caso'), arista('d3', 'caso')],
  );
  const s = escalaInicial(chico, vista);
  expect((chico.ancho - MARGEN * 2) * s).toBeLessThanOrEqual(vista.ancho);
  // Y aprovecha la pantalla: con el margen contado quedaba chico, con aire a los lados.
  expect((chico.ancho - MARGEN * 2) * s).toBeGreaterThanOrEqual(vista.ancho * 0.85);
});

test('si todo cabe, al medio va el centro del mapa; si no cabe, el nodo central', () => {
  const nodos = [nodo('c', 0), nodo('a', 1), nodo('b', 2)];
  const linea = acomodarGrafo(nodos, [arista('a', 'c'), arista('b', 'a')]);
  expect(puntoAlMedio(linea, vista, 0.6)).toEqual({ x: linea.ancho / 2, y: linea.alto / 2 });
  expect(puntoAlMedio(linea, { ancho: 100, alto: 100 }, 1)).toEqual(linea.posiciones.get('c'));
});

test('nunca se achica de 0,6 ni se agranda de 1', () => {
  const grande = acomodarGrafo(
    [nodo('c', 0), ...Array.from({ length: 60 }, (_, i) => nodo(`n${i}`, 1))],
    Array.from({ length: 60 }, (_, i) => arista(`n${i}`, 'c')),
  );
  expect(escalaInicial(grande, vista)).toBe(0.6);
  expect(escalaInicial(acomodarGrafo([nodo('c', 0)], []), { ancho: 2000, alto: 2000 })).toBe(1);
});

test('la mira vuelve exactamente a como se abrió el mapa', () => {
  const mapa = acomodarGrafo([nodo('c', 0), nodo('a', 1), nodo('b', 2)], [arista('a', 'c'), arista('b', 'a')]);
  const inicio = encuadre(mapa, vista);
  const s = escalaInicial(mapa, vista);
  const medio = puntoAlMedio(mapa, vista, s);
  expect(inicio).toEqual({ escala: s, x: vista.ancho / 2 - medio.x * s, y: vista.alto / 2 - medio.y * s });
  // El punto que va al medio queda, en pantalla, justo en el medio.
  expect(medio.x * inicio.escala + inicio.x).toBeCloseTo(vista.ancho / 2);
  expect(medio.y * inicio.escala + inicio.y).toBeCloseTo(vista.alto / 2);
});
