import { reiniciarMock, transporteSimulado, USUARIO_DEMO } from '../mock';
import { datosDe } from '../mock-datos';

// GET /grafos/red en la API simulada (docs/api/grafos.md + el tipo `cliente`
// y la red por cliente o caso que pedimos en la PR #68).

async function pedir(ruta: string, token: string) {
  const r = await transporteSimulado(`https://x${ruta}`, { method: 'GET', headers: { Authorization: `Bearer ${token}` } });
  const texto = await r.text();
  return { estado: r.status, datos: texto ? JSON.parse(texto) : undefined };
}

let token = '';
beforeEach(async () => {
  reiniciarMock();
  const r = await transporteSimulado('https://x/auth/login', {
    method: 'POST',
    headers: {},
    body: JSON.stringify({ correo: USUARIO_DEMO.correo, contrasena: USUARIO_DEMO.contrasena }),
  });
  token = JSON.parse(await r.text()).tokenAcceso;
});

const etiquetas = (datos: { nodos: { etiqueta: string }[] }) => datos.nodos.map((n) => n.etiqueta);

test('el grafo de un cliente trae al cliente al centro, sus casos y lo que cuelga de cada caso', async () => {
  const { estado, datos } = await pedir('/grafos/red?centralTipo=cliente&centralReferenciaId=cli-1&profundidad=2', token);

  expect(estado).toBe(200);
  expect(datos.nodos[0]).toMatchObject({ tipo: 'cliente', etiqueta: 'Pedro Salinas', referenciaId: 'cli-1', nivel: 0 });
  expect(datos.nodos).toContainEqual(expect.objectContaining({ tipo: 'caso', referenciaId: 'cas-0142', nivel: 1 }));
  expect(etiquetas(datos)).toEqual(expect.arrayContaining(['Demanda.pdf', 'Contrato de trabajo.pdf']));
  // Solo aristas entre nodos devueltos, y los totales cuadran.
  const ids = new Set(datos.nodos.map((n: { id: string }) => n.id));
  for (const a of datos.aristas) expect(ids.has(a.origenId) && ids.has(a.destinoId)).toBe(true);
  expect(datos).toMatchObject({ totalNodos: datos.nodos.length, totalAristas: datos.aristas.length, truncado: false });
  // Otro cliente no aparece en el mapa de este.
  expect(etiquetas(datos)).not.toContain('Comercial Andina S.A.');
});

test('la misma parte en dos documentos es un solo nodo que los une', async () => {
  const { datos } = await pedir('/grafos/red?centralTipo=caso&centralReferenciaId=cas-0142&profundidad=3', token);
  const sol = datos.nodos.filter((n: { etiqueta: string }) => n.etiqueta === 'Distribuidora El Sol S.A.');
  expect(sol).toHaveLength(1);
  expect(sol[0].tipo).toBe('empresa');
  expect(datos.aristas.filter((a: { origenId: string }) => a.origenId === sol[0].id)).toHaveLength(2);
});

test('profundidad, tipos y límite recortan la red como en el backend', async () => {
  const base = '/grafos/red?centralTipo=cliente&centralReferenciaId=cli-1';
  const uno = (await pedir(`${base}&profundidad=1`, token)).datos;
  expect(Math.max(...uno.nodos.map((n: { nivel: number }) => n.nivel))).toBe(1);

  const soloCasos = (await pedir(`${base}&profundidad=3&tipos=caso`, token)).datos;
  expect(new Set(soloCasos.nodos.map((n: { tipo: string }) => n.tipo))).toEqual(new Set(['cliente', 'caso']));

  const corto = (await pedir(`${base}&profundidad=3&limite=3`, token)).datos;
  expect(corto.nodos).toHaveLength(3);
  expect(corto.truncado).toBe(true);
});

test('un caso nuevo aparece solo en el grafo de su cliente', async () => {
  const empresa = datosDe('emp-accons');
  empresa.casos.push({ ...empresa.casos[0], id: 'cas-nuevo', numero: '0200', titulo: 'Caso nuevo', clienteId: 'cli-1' });

  const { datos } = await pedir('/grafos/red?centralTipo=cliente&centralReferenciaId=cli-1&profundidad=1', token);
  expect(etiquetas(datos)).toContain('0200 · Caso nuevo');
});

test('sin nodo todavía: red vacía (no 404); nodo inexistente por id: 404; campos de más: 400', async () => {
  const vacia = await pedir('/grafos/red?centralTipo=cliente&centralReferenciaId=cli-que-no-existe', token);
  expect(vacia).toEqual({ estado: 200, datos: { nodos: [], aristas: [], totalNodos: 0, totalAristas: 0, truncado: false } });

  expect((await pedir('/grafos/red?nodoCentralId=nodo-x', token)).estado).toBe(404);

  const mala = await pedir('/grafos/red?tenantId=emp-otra&profundidad=9', token);
  expect(mala.estado).toBe(400);
  expect(mala.datos.campos).toMatchObject({ tenantId: 'Campo no permitido', profundidad: 'De 1 a 3' });
});

test('otra empresa no ve el grafo de ACCONS', async () => {
  // Bufete Andrade: la demo también es miembro, pero sus datos están vacíos.
  const cambio = await transporteSimulado('https://x/auth/switch-tenant', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ empresaId: 'emp-andrade' }),
  });
  const otro = JSON.parse(await cambio.text()).tokenAcceso;

  const { estado, datos } = await pedir('/grafos/red?centralTipo=cliente&centralReferenciaId=cli-1', otro);
  expect(estado).toBe(200);
  expect(datos.nodos).toEqual([]);
});
