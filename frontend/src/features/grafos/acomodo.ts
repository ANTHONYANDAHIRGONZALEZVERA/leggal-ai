import { TIPOS_NODO, type AristaGrafo, type NodoGrafo } from './contrato';

// Dónde va cada nodo del mapa. Acomodo propio (sin d3-force) pensado para un
// celular barato: se calcula una sola vez al llegar los datos, sin azar (el
// mismo grafo sale siempre igual) y sin animar una simulación cuadro a cuadro.
//
// 1. El central va en el medio; cada nivel (saltos desde el central) en un
//    anillo más afuera.
// 2. El primer anillo se reparte en partes iguales, agrupado por tipo (los
//    casos juntos, los documentos juntos); cada nodo de un anillo siguiente
//    queda cerca del ángulo de su padre, así las líneas casi no se cruzan.
// 3. Un ajuste final separa las píldoras que se tocan (son rectángulos, no
//    puntos) y las devuelve un poco hacia su anillo.

export type Punto = { x: number; y: number };
export type Acomodo = {
  posiciones: Map<string, Punto>;
  /** Tamaño del lienzo que contiene todo, con margen. */
  ancho: number;
  alto: number;
  centroId: string | null;
};

/** Caja de cada píldora (ícono + etiqueta en una línea) y de la esfera central. */
export const PILDORA = { ancho: 148, alto: 48 };
export const CENTRAL = { ancho: 128, alto: 128 };
const RADIO_ANILLO = 150;
/** De un anillo al siguiente: la píldora y espacio para la línea. */
const PASO_ANILLO = 110;
export const MARGEN = 90;
const VUELTAS_AJUSTE = 80;

function vecinosDe(nodos: NodoGrafo[], aristas: AristaGrafo[]) {
  const vecinos = new Map<string, string[]>(nodos.map((n) => [n.id, []]));
  for (const a of aristas) {
    if (!vecinos.has(a.origenId) || !vecinos.has(a.destinoId)) continue;
    vecinos.get(a.origenId)!.push(a.destinoId);
    vecinos.get(a.destinoId)!.push(a.origenId);
  }
  return vecinos;
}

/** El que mandó el servidor con nivel 0; si se pidió sin central, el más conectado. */
function elegirCentro(nodos: NodoGrafo[], vecinos: Map<string, string[]>) {
  const conNivelCero = nodos.find((n) => n.nivel === 0);
  if (conNivelCero) return conNivelCero.id;
  let mejor: string | null = null;
  for (const n of nodos) if (mejor === null || vecinos.get(n.id)!.length > vecinos.get(mejor)!.length) mejor = n.id;
  return mejor;
}

/** Saltos desde el central, recorriendo las aristas en los dos sentidos. */
function niveles(centroId: string, vecinos: Map<string, string[]>) {
  const nivel = new Map<string, number>([[centroId, 0]]);
  const cola = [centroId];
  for (let i = 0; i < cola.length; i += 1) {
    for (const v of vecinos.get(cola[i])!) {
      if (nivel.has(v)) continue;
      nivel.set(v, nivel.get(cola[i])! + 1);
      cola.push(v);
    }
  }
  return nivel;
}

const ordenTipo = (n: NodoGrafo) => TIPOS_NODO.indexOf(n.tipo);
const caja = (id: string, centroId: string | null) => (id === centroId ? CENTRAL : PILDORA);

export function acomodarGrafo(nodos: NodoGrafo[], aristas: AristaGrafo[]): Acomodo {
  const posiciones = new Map<string, Punto>();
  const vecinos = vecinosDe(nodos, aristas);
  const centroId = elegirCentro(nodos, vecinos);
  if (!centroId) return { posiciones, ancho: 0, alto: 0, centroId: null };

  const nivel = niveles(centroId, vecinos);
  // Lo que no se alcanza desde el central (no debería pasar con un central) va al anillo de afuera.
  const ultimo = Math.max(0, ...nivel.values());
  for (const n of nodos) if (!nivel.has(n.id)) nivel.set(n.id, ultimo + 1);

  const porId = new Map(nodos.map((n) => [n.id, n]));
  const anillos: NodoGrafo[][] = [];
  for (const n of nodos) (anillos[nivel.get(n.id)!] ??= []).push(n);

  const angulo = new Map<string, number>([[centroId, 0]]);
  const radio = new Map<string, number>([[centroId, 0]]);
  posiciones.set(centroId, { x: 0, y: 0 });

  let rAnterior = 0;
  for (let k = 1; k < anillos.length; k += 1) {
    const anillo = anillos[k] ?? [];
    if (!anillo.length) continue;
    // El anillo crece si sus píldoras no caben en la vuelta.
    const r = Math.max(rAnterior + (k === 1 ? RADIO_ANILLO : PASO_ANILLO), (anillo.length * PILDORA.alto * 1.6) / (2 * Math.PI));
    rAnterior = r;

    if (k === 1 || !angulo.size) {
      const orden = [...anillo].sort((a, b) => ordenTipo(a) - ordenTipo(b) || a.etiqueta.localeCompare(b.etiqueta));
      orden.forEach((n, i) => {
        angulo.set(n.id, -Math.PI / 2 + (i * 2 * Math.PI) / orden.length);
        radio.set(n.id, r);
      });
      continue;
    }

    // Cada nodo, junto a su padre (el vecino del anillo anterior con menor ángulo).
    const hijos = new Map<string, NodoGrafo[]>();
    const huerfanos: NodoGrafo[] = [];
    for (const n of anillo) {
      const padres = vecinos.get(n.id)!.filter((v) => nivel.get(v) === k - 1 && angulo.has(v));
      if (!padres.length) {
        huerfanos.push(n);
        continue;
      }
      const padre = padres.sort((a, b) => angulo.get(a)! - angulo.get(b)!)[0];
      (hijos.get(padre) ?? hijos.set(padre, []).get(padre)!).push(n);
    }
    const anteriores = (anillos[k - 1] ?? []).length || 1;
    const porcion = ((2 * Math.PI) / anteriores) * 0.9;
    // Separación justa para que dos píldoras vecinas no se toquen: con un solo
    // padre la porción es casi la vuelta entera y los hijos quedaban a los
    // lados, fuera de la pantalla.
    const paso = (PILDORA.ancho + 12) / r;
    for (const [padre, lista] of hijos) {
      lista.sort((a, b) => ordenTipo(a) - ordenTipo(b) || a.etiqueta.localeCompare(b.etiqueta));
      const entre = Math.min(porcion / Math.max(lista.length, 1), paso);
      lista.forEach((n, j) => {
        angulo.set(n.id, angulo.get(padre)! + (j - (lista.length - 1) / 2) * entre);
        radio.set(n.id, r);
      });
    }
    huerfanos.forEach((n, i) => {
      angulo.set(n.id, -Math.PI / 2 + ((i + 0.5) * 2 * Math.PI) / huerfanos.length);
      radio.set(n.id, r);
    });
  }

  for (const n of nodos) {
    if (n.id === centroId) continue;
    const a = angulo.get(n.id)!;
    const r = radio.get(n.id)!;
    posiciones.set(n.id, { x: Math.cos(a) * r, y: Math.sin(a) * r });
  }

  separar(nodos, posiciones, centroId, radio);
  return encuadrar(posiciones, centroId, porId);
}

/** Separa las cajas que se tocan, por el eje en que menos se pisan. El central no se mueve. */
function separar(nodos: NodoGrafo[], posiciones: Map<string, Punto>, centroId: string, radio: Map<string, number>) {
  const ids = nodos.map((n) => n.id);
  for (let vuelta = 0; vuelta < VUELTAS_AJUSTE; vuelta += 1) {
    let movio = false;
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = posiciones.get(ids[i])!;
        const b = posiciones.get(ids[j])!;
        const ca = caja(ids[i], centroId);
        const cb = caja(ids[j], centroId);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const pisaX = (ca.ancho + cb.ancho) / 2 + 8 - Math.abs(dx);
        const pisaY = (ca.alto + cb.alto) / 2 + 8 - Math.abs(dy);
        if (pisaX <= 0 || pisaY <= 0) continue;
        movio = true;
        // Dos en el mismo punto: se abren en un sentido fijo (sin azar).
        const sx = dx === 0 ? (j % 2 ? 1 : -1) : Math.sign(dx);
        const sy = dy === 0 ? (j % 2 ? 1 : -1) : Math.sign(dy);
        const mover = pisaY < pisaX ? { x: 0, y: (pisaY / 2) * sy } : { x: (pisaX / 2) * sx, y: 0 };
        const fijoA = ids[i] === centroId;
        const fijoB = ids[j] === centroId;
        const fa = fijoA ? 0 : fijoB ? 2 : 1;
        const fb = fijoB ? 0 : fijoA ? 2 : 1;
        posiciones.set(ids[i], { x: a.x - mover.x * fa, y: a.y - mover.y * fa });
        posiciones.set(ids[j], { x: b.x + mover.x * fb, y: b.y + mover.y * fb });
      }
    }
    if (!movio) break;
    // Un poco de vuelta hacia su anillo, para que el mapa no se deforme.
    for (const id of ids) {
      if (id === centroId) continue;
      const p = posiciones.get(id)!;
      const d = Math.hypot(p.x, p.y) || 1;
      const objetivo = radio.get(id)!;
      const f = 1 + ((objetivo - d) / d) * 0.05;
      posiciones.set(id, { x: p.x * f, y: p.y * f });
    }
  }
}

/** Lleva todo a coordenadas positivas, con margen, y devuelve el tamaño del lienzo. */
function encuadrar(posiciones: Map<string, Punto>, centroId: string, porId: Map<string, NodoGrafo>): Acomodo {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [id, p] of posiciones) {
    if (!porId.has(id)) continue;
    const c = caja(id, centroId);
    minX = Math.min(minX, p.x - c.ancho / 2);
    maxX = Math.max(maxX, p.x + c.ancho / 2);
    minY = Math.min(minY, p.y - c.alto / 2);
    maxY = Math.max(maxY, p.y + c.alto / 2);
  }
  const listas = new Map<string, Punto>();
  for (const [id, p] of posiciones) listas.set(id, { x: p.x - minX + MARGEN, y: p.y - minY + MARGEN });
  return { posiciones: listas, ancho: maxX - minX + MARGEN * 2, alto: maxY - minY + MARGEN * 2, centroId };
}
