import { terminosBusqueda } from '../../ia/rag.service';
import { LARGO_ETIQUETA, normalizarEtiqueta } from '../normalizar';
import { NODO_CUERPO, NORMAS_BASE, RELACIONES_BASE } from './normativa-ecuador';
import { tenantPedido } from './sembrar';

// Reglas del conjunto de normativa base (sin base de datos): lo que el seed
// necesita para ser idempotente y lo que el RAG necesita para encontrarlo.
// La siembra real (idempotencia, RLS, RAG) está en
// test/normativa-base.e2e-spec.ts.

/** Texto que indexa el trigger de nodos_grafo, sin tildes, en minúsculas y completo. */
const indexado = (etiqueta: string) => {
  const n = NORMAS_BASE.find((x) => x.etiqueta === etiqueta)!;
  return `${n.etiqueta} ${n.descripcion}`
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
};

describe('Normativa base: conjunto', () => {
  it('trae los cuatro cuerpos normativos, cada uno con su nodo y al menos 4 artículos', () => {
    for (const [cuerpo, etiqueta] of Object.entries(NODO_CUERPO)) {
      expect(NORMAS_BASE.filter((n) => n.etiqueta === etiqueta)).toHaveLength(
        1,
      );
      expect(
        NORMAS_BASE.filter((n) => n.cuerpo === cuerpo && n.articulos.length)
          .length,
      ).toBeGreaterThanOrEqual(4);
    }
  });

  it('etiquetas únicas ya normalizadas (la llave del upsert) y dentro del largo', () => {
    const claves = NORMAS_BASE.map((n) => normalizarEtiqueta(n.etiqueta));
    expect(new Set(claves).size).toBe(NORMAS_BASE.length);
    for (const n of NORMAS_BASE) {
      expect(n.etiqueta.length).toBeLessThanOrEqual(LARGO_ETIQUETA);
      expect(n.etiqueta).toBe(n.etiqueta.trim());
    }
  });

  it('descripciones útiles y dentro del límite: el RAG manda 1.500 caracteres', () => {
    for (const n of NORMAS_BASE) {
      expect(n.descripcion.length).toBeGreaterThan(200);
      expect(n.descripcion.length).toBeLessThanOrEqual(1_500);
    }
  });

  it('las relaciones unen nodos del conjunto, sin repetir', () => {
    const etiquetas = new Set(NORMAS_BASE.map((n) => n.etiqueta));
    for (const r of RELACIONES_BASE) {
      expect(etiquetas.has(r.origen)).toBe(true);
      expect(etiquetas.has(r.destino)).toBe(true);
      expect(r.origen).not.toBe(r.destino);
    }
    const claves = RELACIONES_BASE.map(
      (r) => `${r.origen}|${r.destino}|${r.relacion}`,
    );
    expect(new Set(claves).size).toBe(claves.length);
    // Ningún nodo pasa de las 5 relaciones que el RAG manda por nodo, salvo
    // los cuerpos normativos (que reciben un CITA_NORMA por artículo).
    const cuerpos = new Set(Object.values(NODO_CUERPO));
    for (const n of NORMAS_BASE.filter((x) => !cuerpos.has(x.etiqueta))) {
      const suyas = RELACIONES_BASE.filter(
        (r) => r.origen === n.etiqueta || r.destino === n.etiqueta,
      );
      expect(suyas.length).toBeLessThanOrEqual(5);
    }
  });

  it.each([
    ['Recurso de apelación', ['apelacion', 'plazo', 'termino', 'diez']],
    ['causales del empleador', ['visto bueno', 'causales', 'inspector']],
    ['Despido intempestivo', ['despido intempestivo', 'indemnizacion']],
    ['Despido ineficaz', ['embarazada', 'reintegro']],
    ['Derechos ARCO', ['arco', 'acceso', 'rectificacion', 'eliminacion']],
    ['consentimiento', ['consentimiento', 'libre', 'informado']],
    ['Debido proceso', ['debido proceso', 'defensa', 'motivacion']],
  ])('"%s" se puede encontrar por: %j', (parte, palabras) => {
    const etiqueta = NORMAS_BASE.find((n) =>
      n.etiqueta.includes(parte),
    )!.etiqueta;
    for (const palabra of palabras) {
      expect(indexado(etiqueta)).toContain(palabra);
    }
  });

  it('una pregunta típica da términos de búsqueda que están en el nodo', () => {
    const terminos = terminosBusqueda('plazo para apelar en el COGEP')!;
    expect(terminos).toContain('cogep');
    expect(indexado(NODO_CUERPO.COGEP)).toContain('cogep');
  });
});

describe('Normativa base: tenant pedido al seed', () => {
  const uuid = '3f0c6a7e-1b2d-4c5e-8f9a-0b1c2d3e4f5a';

  it('--tenant <uuid>, --tenant=<uuid> o SEED_TENANT_ID; el argumento manda', () => {
    expect(tenantPedido(['--tenant', uuid], {})).toBe(uuid);
    expect(tenantPedido([`--tenant=${uuid}`], {})).toBe(uuid);
    expect(tenantPedido([], { SEED_TENANT_ID: ` ${uuid} ` })).toBe(uuid);
    expect(tenantPedido(['--tenant', uuid], { SEED_TENANT_ID: 'otro' })).toBe(
      uuid,
    );
  });

  it('sin nada (o vacío): undefined, es decir, todas las empresas', () => {
    expect(tenantPedido([], {})).toBeUndefined();
    expect(tenantPedido([], { SEED_TENANT_ID: '  ' })).toBeUndefined();
  });

  it('--tenant sin valor: error claro', () => {
    expect(() => tenantPedido(['--tenant'], {})).toThrow(/Falta el uuid/);
    expect(() => tenantPedido(['--tenant='], {})).toThrow(/Falta el uuid/);
  });
});
