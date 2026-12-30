import { acomodarGrafo, CENTRAL, PILDORA } from '../acomodo';
import type { AristaGrafo, NodoGrafo, TipoNodo } from '../contrato';

// Acomodo propio del mapa (sin d3-force): cada píldora en su lugar, sin
// taparse, y siempre igual para el mismo grafo.

const nodo = (id: string, tipo: TipoNodo, nivel: number | null = null): NodoGrafo => ({
  id,
  tipo,
  etiqueta: id,
  descripcion: null,
  metadatos: null,
  referenciaId: null,
  nivel,
});
let n = 0;
const arista = (origenId: string, destinoId: string): AristaGrafo => ({
  id: `a${(n += 1)}`,
  origenId,
  destinoId,
  relacion: 'RELACIONADO_CON',
  peso: 1,
});

/** Un cliente con 4 casos y 5 documentos o partes por caso: 25 nodos en dos anillos. */
function clienteGrande() {
  const nodos = [nodo('cliente', 'cliente', 0)];
  const aristas: AristaGrafo[] = [];
  for (let c = 0; c < 4; c += 1) {
    nodos.push(nodo(`caso${c}`, 'caso', 1));
    aristas.push(arista(`caso${c}`, 'cliente'));
    for (let d = 0; d < 5; d += 1) {
      nodos.push(nodo(`doc${c}-${d}`, d % 2 ? 'persona' : 'documento', 2));
      aristas.push(arista(`doc${c}-${d}`, `caso${c}`));
    }
  }
  return { nodos, aristas };
}

const cajaDe = (id: string) => (id === 'cliente' ? CENTRAL : PILDORA);

test('ninguna píldora tapa a otra (ni a la esfera central)', () => {
  const { nodos, aristas } = clienteGrande();
  const { posiciones } = acomodarGrafo(nodos, aristas);

  for (let i = 0; i < nodos.length; i += 1) {
    for (let j = i + 1; j < nodos.length; j += 1) {
      const a = posiciones.get(nodos[i].id)!;
      const b = posiciones.get(nodos[j].id)!;
      const sepX = Math.abs(a.x - b.x) >= (cajaDe(nodos[i].id).ancho + cajaDe(nodos[j].id).ancho) / 2;
      const sepY = Math.abs(a.y - b.y) >= (cajaDe(nodos[i].id).alto + cajaDe(nodos[j].id).alto) / 2;
      expect({ par: `${nodos[i].id}/${nodos[j].id}`, separadas: sepX || sepY }).toEqual({
        par: `${nodos[i].id}/${nodos[j].id}`,
        separadas: true,
      });
    }
  }
});

test('el central va en el medio y cada nivel más afuera; todo cabe en el lienzo', () => {
  const { nodos, aristas } = clienteGrande();
  const { posiciones, ancho, alto, centroId } = acomodarGrafo(nodos, aristas);
  const centro = posiciones.get('cliente')!;
  const distancia = (id: string) => Math.hypot(posiciones.get(id)!.x - centro.x, posiciones.get(id)!.y - centro.y);

  expect(centroId).toBe('cliente');
  const casos = nodos.filter((x) => x.nivel === 1).map((x) => distancia(x.id));
  const docs = nodos.filter((x) => x.nivel === 2).map((x) => distancia(x.id));
  expect(Math.max(...casos)).toBeLessThan(Math.min(...docs));
  for (const p of posiciones.values()) {
    expect(p.x - PILDORA.ancho / 2).toBeGreaterThanOrEqual(0);
    expect(p.y - PILDORA.alto / 2).toBeGreaterThanOrEqual(0);
    expect(p.x + PILDORA.ancho / 2).toBeLessThanOrEqual(ancho);
    expect(p.y + PILDORA.alto / 2).toBeLessThanOrEqual(alto);
  }
});

test('cada documento queda más cerca de su caso que de los otros casos', () => {
  const { nodos, aristas } = clienteGrande();
  const { posiciones } = acomodarGrafo(nodos, aristas);
  const d = (a: string, b: string) =>
    Math.hypot(posiciones.get(a)!.x - posiciones.get(b)!.x, posiciones.get(a)!.y - posiciones.get(b)!.y);

  for (let c = 0; c < 4; c += 1) {
    for (let k = 0; k < 5; k += 1) {
      const propio = d(`doc${c}-${k}`, `caso${c}`);
      for (let otro = 0; otro < 4; otro += 1) if (otro !== c) expect(propio).toBeLessThan(d(`doc${c}-${k}`, `caso${otro}`));
    }
  }
});

test('el mismo grafo sale siempre igual (sin azar)', () => {
  const uno = clienteGrande();
  const dos = clienteGrande();
  expect([...acomodarGrafo(uno.nodos, uno.aristas).posiciones]).toEqual([...acomodarGrafo(dos.nodos, dos.aristas).posiciones]);
});

test('sin central elige el más conectado; un nodo suelto también tiene lugar; vacío no falla', () => {
  const nodos = [nodo('a', 'documento'), nodo('b', 'persona'), nodo('c', 'persona'), nodo('suelto', 'norma')];
  const { posiciones, centroId } = acomodarGrafo(nodos, [arista('b', 'a'), arista('c', 'a')]);
  expect(centroId).toBe('a');
  expect(posiciones.size).toBe(4);
  expect(acomodarGrafo([], [])).toEqual({ posiciones: new Map(), ancho: 0, alto: 0, centroId: null });
});

test('con un solo caso, sus documentos quedan en abanico junto a él y no a los lados del central', () => {
  // Pedro Salinas: un caso y tres documentos. Antes los documentos se abrían
  // en casi toda la vuelta y dos quedaban fuera de la pantalla.
  const nodos = [nodo('cliente', 'cliente', 0), nodo('caso', 'caso', 1), nodo('d1', 'documento', 2), nodo('d2', 'documento', 2), nodo('d3', 'documento', 2)];
  const aristas = [arista('caso', 'cliente'), arista('d1', 'caso'), arista('d2', 'caso'), arista('d3', 'caso')];
  const { posiciones } = acomodarGrafo(nodos, aristas);
  const centro = posiciones.get('cliente')!;
  const caso = posiciones.get('caso')!;
  for (const d of ['d1', 'd2', 'd3']) {
    const p = posiciones.get(d)!;
    // Del mismo lado que el caso (arriba del central) y no más lejos de él que una píldora y media.
    expect(Math.sign(p.y - centro.y)).toBe(Math.sign(caso.y - centro.y));
    expect(Math.abs(p.x - caso.x)).toBeLessThanOrEqual(PILDORA.ancho * 1.5);
  }
});
