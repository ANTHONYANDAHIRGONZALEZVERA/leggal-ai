import type { AristaGrafo, NodoGrafo, RedGrafo, RelacionGrafo, TipoNodo } from '@/features/grafos/contrato';
import { quitarAcentos } from '@/utils/texto';

import { exigirPermiso, negado } from './mock-administracion';
import { datosDe } from './mock-datos';
import type { HerramientasTrabajo } from './mock-trabajo';

// GET /grafos/red en la API simulada (docs/api/grafos.md, PR #68) con lo que
// pedimos agregar: el tipo `cliente` y pedir la red por el id del cliente o
// del caso. El grafo se arma con los datos de trabajo de la empresa (clientes,
// casos y documentos de mock-datos.ts), así "Abrir" lleva a fichas reales y un
// caso nuevo aparece solo. Las partes salen de lo que la IA extrajo de cada
// documento; cláusulas, normas y riesgos, de una lista fija por documento
// (en el backend los crea POST /grafos/generar-desde-analisis).

type Cuerpo = Record<string, unknown>;
type Grafo = { nodos: Map<string, Omit<NodoGrafo, 'nivel'>>; aristas: AristaGrafo[] };

const PARAMETROS = ['nodoCentralId', 'centralTipo', 'centralReferenciaId', 'profundidad', 'tipos', 'limite'];
const TIPOS: TipoNodo[] = ['cliente', 'caso', 'documento', 'persona', 'empresa', 'clausula', 'norma', 'riesgo'];

/** Lo que el análisis con IA encontró en cada documento del diseño, además de sus partes. */
const DEL_ANALISIS: Record<string, { tipo: 'clausula' | 'norma' | 'riesgo'; etiqueta: string; descripcion: string }[]> = {
  'Demanda.pdf': [
    { tipo: 'norma', etiqueta: 'Código del Trabajo, art. 188', descripcion: 'Indemnización por despido intempestivo.' },
    { tipo: 'riesgo', etiqueta: 'Prescripción de la acción', descripcion: 'La acción laboral prescribe en 3 años desde la terminación.' },
  ],
  'Contrato de trabajo.pdf': [
    { tipo: 'clausula', etiqueta: 'Plazo y renovación', descripcion: 'Contrato indefinido desde el 02/03/2020.' },
    { tipo: 'norma', etiqueta: 'Código del Trabajo, art. 188', descripcion: 'Indemnización por despido intempestivo.' },
    { tipo: 'riesgo', etiqueta: 'Despido sin desahucio', descripcion: 'No consta el aviso previo: aumenta la indemnización.' },
  ],
  'Contrato de arrendamiento.pdf': [
    { tipo: 'clausula', etiqueta: 'Aviso previo de 60 días', descripcion: 'Cualquiera de las partes puede terminarlo avisando con 60 días.' },
    { tipo: 'norma', etiqueta: 'Ley de Inquilinato, art. 30', descripcion: 'Causales de terminación del arrendamiento.' },
    { tipo: 'riesgo', etiqueta: 'Mora en el canon', descripcion: 'Dos meses impagos permiten pedir la terminación.' },
  ],
  'Poder especial.pdf': [
    { tipo: 'clausula', etiqueta: 'Facultades del apoderado', descripcion: 'Representar a la compañía en la reforma de estatutos.' },
  ],
};

const normalizar = (t: string) => quitarAcentos(t).toLowerCase().replace(/\s+/g, ' ').trim();
const esEmpresa = (nombre: string) => /\b(s\.?a\.?s?|cia|ltda|asociados)\b\.?/i.test(normalizar(nombre));

/** El grafo completo de la empresa, armado con sus datos de trabajo. */
function grafoDe(empresaId: string): Grafo {
  const { clientes, casos, documentos } = datosDe(empresaId);
  const nodos: Grafo['nodos'] = new Map();
  const aristas: AristaGrafo[] = [];
  // Como en el backend: un nodo por (tipo, etiqueta normalizada), así la misma
  // persona en dos documentos es un solo nodo y une los dos.
  const nodo = (tipo: TipoNodo, etiqueta: string, extra: Partial<NodoGrafo> = {}) => {
    const id = extra.referenciaId ? `nodo-${tipo}-${extra.referenciaId}` : `nodo-${tipo}-${normalizar(etiqueta).replace(/[^a-z0-9]+/g, '-')}`;
    if (!nodos.has(id)) nodos.set(id, { id, tipo, etiqueta, descripcion: null, metadatos: null, referenciaId: null, ...extra });
    return id;
  };
  const unir = (origenId: string, destinoId: string, relacion: RelacionGrafo) => {
    if (origenId === destinoId || aristas.some((a) => a.origenId === origenId && a.destinoId === destinoId && a.relacion === relacion)) return;
    aristas.push({ id: `arista-${aristas.length + 1}`, origenId, destinoId, relacion, peso: 1 });
  };

  for (const cl of clientes) nodo('cliente', cl.nombre, { referenciaId: cl.id, metadatos: { tipo: cl.tipo } });
  for (const c of casos) {
    const id = nodo('caso', `${c.numero} · ${c.titulo}`, {
      referenciaId: c.id,
      descripcion: c.descripcion ?? null,
      metadatos: { materia: c.materia, estado: c.estado },
    });
    if (c.clienteId && clientes.some((cl) => cl.id === c.clienteId)) unir(id, `nodo-cliente-${c.clienteId}`, 'DEL_CLIENTE');
  }
  for (const d of documentos) {
    const id = nodo('documento', d.nombre, { referenciaId: d.id, descripcion: d.resumen });
    if (d.casoId && casos.some((c) => c.id === d.casoId)) unir(id, `nodo-caso-${d.casoId}`, 'PERTENECE_A');
    for (const dato of d.datos) {
      if (dato.clave === 'partes') {
        for (const parte of dato.valor.split(/\s+(?:vs\.?|y)\s+/i).map((p) => p.trim()).filter(Boolean))
          unir(nodo(esEmpresa(parte) ? 'empresa' : 'persona', parte), id, 'FIRMA');
      }
      if (dato.clave === 'otorgante') unir(nodo(esEmpresa(dato.valor) ? 'empresa' : 'persona', dato.valor), id, 'FIRMA');
      if (dato.clave === 'apoderado') unir(nodo('persona', dato.valor), id, 'REPRESENTA_A');
    }
    for (const extra of DEL_ANALISIS[d.nombre] ?? []) {
      const relacion = extra.tipo === 'clausula' ? 'CONTIENE_CLAUSULA' : extra.tipo === 'norma' ? 'CITA_NORMA' : 'TIENE_RIESGO';
      unir(id, nodo(extra.tipo, extra.etiqueta, { descripcion: extra.descripcion }), relacion);
    }
  }
  return { nodos, aristas };
}

/** Recorrido en los dos sentidos desde el central, como el WITH RECURSIVE del backend. */
function recorrer(grafo: Grafo, centralId: string, profundidad: number, tipos: TipoNodo[] | null) {
  const nivel = new Map([[centralId, 0]]);
  const cola = [centralId];
  for (let i = 0; i < cola.length; i += 1) {
    const actual = cola[i];
    if (nivel.get(actual)! >= profundidad) continue;
    for (const a of grafo.aristas) {
      const otro = a.origenId === actual ? a.destinoId : a.destinoId === actual ? a.origenId : null;
      if (!otro || nivel.has(otro)) continue;
      // Con `tipos`, solo avanza por nodos de esos tipos (el central siempre va).
      if (tipos && !tipos.includes(grafo.nodos.get(otro)!.tipo)) continue;
      nivel.set(otro, nivel.get(actual)! + 1);
      cola.push(otro);
    }
  }
  return nivel;
}

export function crearRutasGrafos(h: HerramientasTrabajo) {
  return {
    'GET /grafos/red': (cuerpo: Cuerpo, persona: { id: string }, sid: string) => {
      const g = exigirPermiso(h, persona, sid, 'documentos', 'ver');
      if (negado(g)) return g;

      const campos: Record<string, string> = {};
      for (const clave of Object.keys(cuerpo)) if (!PARAMETROS.includes(clave)) campos[clave] = 'Campo no permitido';
      const profundidad = cuerpo.profundidad === undefined ? 2 : Number(cuerpo.profundidad);
      const limite = cuerpo.limite === undefined ? 100 : Number(cuerpo.limite);
      const tipos = cuerpo.tipos === undefined ? null : String(cuerpo.tipos).split(',');
      if (!Number.isInteger(profundidad) || profundidad < 1 || profundidad > 3) campos.profundidad = 'De 1 a 3';
      if (!Number.isInteger(limite) || limite < 1 || limite > 500) campos.limite = 'De 1 a 500';
      if (tipos?.some((t) => !TIPOS.includes(t as TipoNodo))) campos.tipos = 'Tipo no válido';
      const { centralTipo, centralReferenciaId, nodoCentralId } = cuerpo;
      if ((centralTipo === undefined) !== (centralReferenciaId === undefined))
        campos.centralTipo = 'centralTipo y centralReferenciaId van juntos';
      else if (centralTipo !== undefined && !['cliente', 'caso', 'documento'].includes(String(centralTipo)))
        campos.centralTipo = 'cliente, caso o documento';
      if (Object.keys(campos).length) return h.fallar(400, 'VALIDACION', 'Revisa los datos enviados.', campos);

      const grafo = grafoDe(g.empresaId);
      let centralId: string | null = null;
      if (nodoCentralId !== undefined) {
        centralId = String(nodoCentralId);
        if (!grafo.nodos.has(centralId)) return h.fallar(404, 'NO_ENCONTRADO', 'Ese nodo no existe.');
      } else if (centralTipo !== undefined) {
        centralId = `nodo-${String(centralTipo)}-${String(centralReferenciaId)}`;
        // Todavía sin nodo (cliente nuevo, caso sin documentos): red vacía, no 404.
        if (!grafo.nodos.has(centralId)) {
          const vacia: RedGrafo = { nodos: [], aristas: [], totalNodos: 0, totalAristas: 0, truncado: false };
          return h.responder(200, vacia);
        }
      }

      let elegidos: [string, number | null][];
      if (centralId) {
        elegidos = [...recorrer(grafo, centralId, profundidad, tipos as TipoNodo[] | null)].sort((a, b) => a[1] - b[1]);
      } else {
        // Sin central: los más conectados.
        const grado = (id: string) => grafo.aristas.filter((a) => a.origenId === id || a.destinoId === id).length;
        elegidos = [...grafo.nodos.values()]
          .filter((n) => !tipos || tipos.includes(n.tipo))
          .sort((a, b) => grado(b.id) - grado(a.id))
          .map((n) => [n.id, null]);
      }
      const truncado = elegidos.length > limite;
      const quedan = new Map(elegidos.slice(0, limite));
      const nodos = [...quedan].map(([id, nivel]) => ({ ...grafo.nodos.get(id)!, nivel }));
      const aristas = grafo.aristas.filter((a) => quedan.has(a.origenId) && quedan.has(a.destinoId));
      const red: RedGrafo = { nodos, aristas, totalNodos: nodos.length, totalAristas: aristas.length, truncado };
      return h.responder(200, red);
    },
  };
}
