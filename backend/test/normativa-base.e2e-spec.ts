import type { PrismaClient } from './../src/generated/prisma/client';
import {
  NORMAS_BASE,
  ORIGEN_NORMATIVA_BASE,
  RELACIONES_BASE,
} from './../src/grafos/normativa-base/normativa-ecuador';
import {
  clienteConRls,
  empresasDestino,
  sembrarNormativaBase,
} from './../src/grafos/normativa-base/sembrar';
import { AyudasEmpresa, type Empresa } from './ayudas-empresa';

// Normativa base de Ecuador (prisma/seed-rag-ecuador.ts, docs/api/grafos.md
// "Normativa base"): el seed es idempotente, deja nodos de la empresa (sin
// cliente ni autor) que el RAG encuentra en la consulta global y que la
// sincronización con alcance "empresa" reconoce, y nunca llegan a otra
// empresa ni a sus clientes.

const DOMINIO = '@pruebas-normativa.leggal.test';
const N = NORMAS_BASE.length;

describe('Normativa base de Ecuador para el RAG (e2e)', () => {
  let a: AyudasEmpresa;
  let rls: PrismaClient;
  let empresaA: Empresa;
  let empresaB: Empresa;
  let clienteDeB: string;

  const post = (ruta: string, token: string, cuerpo: object) =>
    a.con(a.http().post(ruta), token).send(cuerpo);
  const get = (ruta: string, token: string) => a.con(a.http().get(ruta), token);
  const fuentes = async (token: string, consulta: string) =>
    (
      (await post('/ia/consultar', token, { consulta }).expect(200)).body as {
        fuentes: { titulo: string; origen: string }[];
      }
    ).fuentes.map((f) => f.titulo);
  const nodosDe = (tenantId: string) =>
    a.prisma.nodoGrafo.findMany({
      where: { tenantId },
      orderBy: { etiqueta: 'asc' },
    });

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    rls = clienteConRls(process.env.DATABASE_URL as string);
    empresaA = await a.empresaNueva('Estudio A (normativa)');
    empresaB = await a.empresaNueva('Estudio B (normativa)');
    clienteDeB = (
      await post('/clients', empresaB.admin.tokenAcceso, {
        tipo: 'empresa',
        nombre: 'Cliente de B',
        identificacion: a.rucNuevo(),
      }).expect(201)
    ).body.cliente.id;
  });
  afterAll(async () => {
    await rls.$disconnect();
    await a.limpiarYCerrar();
  });

  it('idempotente: la segunda corrida no crea, no actualiza ni duplica nada', async () => {
    const primera = await sembrarNormativaBase(rls, empresaA.id);
    expect(primera).toEqual({
      tenantId: empresaA.id,
      creados: N,
      actualizados: 0,
      sinCambios: 0,
      respetados: 0,
      aristasCreadas: RELACIONES_BASE.length,
    });
    const antes = await nodosDe(empresaA.id);

    const segunda = await sembrarNormativaBase(rls, empresaA.id);
    expect(segunda).toEqual({
      tenantId: empresaA.id,
      creados: 0,
      actualizados: 0,
      sinCambios: N,
      respetados: 0,
      aristasCreadas: 0,
    });
    const despues = await nodosDe(empresaA.id);
    expect(despues).toHaveLength(N);
    // Ni siquiera cambia actualizado_en: no se reescribió ninguna fila.
    expect(despues.map((n) => n.actualizadoEn.getTime())).toEqual(
      antes.map((n) => n.actualizadoEn.getTime()),
    );
    expect(
      await a.prisma.aristaGrafo.count({ where: { tenantId: empresaA.id } }),
    ).toBe(RELACIONES_BASE.length);
  });

  it('nodos de la empresa: norma, sin cliente ni autor, con texto de búsqueda y su origen', async () => {
    const nodos = await nodosDe(empresaA.id);
    for (const nodo of nodos) {
      expect(nodo).toMatchObject({
        tipo: 'norma',
        clienteId: null,
        creadoPorId: null,
        metadatos: expect.objectContaining({ origen: ORIGEN_NORMATIVA_BASE }),
      });
      expect(nodo.descripcion?.length).toBeGreaterThan(200);
    }
    const [{ sinTexto }] = await a.prisma.$queryRaw<{ sinTexto: number }[]>`
      SELECT count(*)::int AS "sinTexto" FROM nodos_grafo
      WHERE tenant_id = ${empresaA.id}::uuid AND busqueda IS NULL`;
    expect(sinTexto).toBe(0);
  });

  it('si cambia el texto de una norma sembrada, la vuelve a poner al día', async () => {
    const etiqueta = NORMAS_BASE[1].etiqueta;
    await a.prisma.nodoGrafo.updateMany({
      where: { tenantId: empresaA.id, etiqueta },
      data: { descripcion: 'Texto viejo' },
    });
    const r = await sembrarNormativaBase(rls, empresaA.id);
    expect(r).toMatchObject({ creados: 0, actualizados: 1, sinCambios: N - 1 });
    const nodo = await a.prisma.nodoGrafo.findFirstOrThrow({
      where: { tenantId: empresaA.id, etiqueta },
    });
    expect(nodo.descripcion).toBe(NORMAS_BASE[1].descripcion);
  });

  it('no pisa una norma que la empresa ya tenía con la misma etiqueta', async () => {
    const empresaC = await a.empresaNueva('Estudio C (normativa)');
    const etiqueta = NORMAS_BASE[2].etiqueta;
    await post('/grafos/nodos', empresaC.admin.tokenAcceso, {
      tipo: 'norma',
      etiqueta,
      descripcion: 'Nota propia del estudio',
    }).expect(201);

    const r = await sembrarNormativaBase(rls, empresaC.id);
    expect(r).toMatchObject({ creados: N - 1, respetados: 1 });
    const propia = await a.prisma.nodoGrafo.findFirstOrThrow({
      where: { tenantId: empresaC.id, etiqueta },
    });
    expect(propia.descripcion).toBe('Nota propia del estudio');
    expect(propia.creadoPorId).toBe(empresaC.admin.usuario.id);
  });

  it('empresasDestino: valida el tenant pedido (uuid y que exista)', async () => {
    await expect(empresasDestino(rls, empresaA.id)).resolves.toEqual([
      { id: empresaA.id, nombre: 'Estudio A (normativa)' },
    ]);
    await expect(empresasDestino(rls, 'no-es-uuid')).rejects.toThrow(
      /inválido/,
    );
    await expect(
      empresasDestino(rls, '00000000-0000-4000-8000-000000000000'),
    ).rejects.toThrow(/No existe/);
  });

  it('RLS: el cliente del seed sin app.tenant_id no ve ningún nodo sembrado', async () => {
    expect(await rls.nodoGrafo.count()).toBe(0);
  });

  it('POST /tasks/rag/sincronizar (alcance empresa) los reconoce; en el "propio" de nadie', async () => {
    const { body } = await post(
      '/tasks/rag/sincronizar',
      empresaA.admin.tokenAcceso,
      { alcance: 'empresa' },
    ).expect(200);
    expect(body).toMatchObject({
      alcance: 'empresa',
      empresa: {
        nodos: N,
        conDescripcion: N,
        reindexados: 0,
        porTipo: [{ tipo: 'norma', nodos: N }],
      },
    });

    const abogado = await a.miembroCon(empresaA, 'abogado', 'Abogado de A');
    const propio = await post('/tasks/rag/sincronizar', abogado.tokenAcceso, {
      alcance: 'propio',
    }).expect(200);
    expect(propio.body).toMatchObject({
      alcance: 'propio',
      empresa: { nodos: 0 },
    });
  });

  it('el RAG global de la empresa los encuentra con preguntas en español', async () => {
    const token = empresaA.admin.tokenAcceso;
    const titulo = (etiqueta: string) => `${etiqueta} (norma)`;
    const de = (texto: string) =>
      NORMAS_BASE.find((n) => n.etiqueta.includes(texto))!.etiqueta;

    expect(
      await fuentes(token, '¿Cuál es el plazo para apelar una sentencia?'),
    ).toContain(titulo(de('Recurso de apelación')));
    expect(
      await fuentes(token, 'causales de visto bueno del empleador'),
    ).toContain(titulo(de('causales del empleador')));
    expect(
      await fuentes(token, 'indemnizacion por despido intempestivo'),
    ).toContain(titulo(de('Despido intempestivo')));
    expect(
      await fuentes(token, 'derechos ARCO y consentimiento del titular'),
    ).toEqual(
      expect.arrayContaining([
        titulo(de('Derechos ARCO')),
        titulo(de('consentimiento')),
      ]),
    );
    expect(await fuentes(token, 'garantías del debido proceso')).toContain(
      titulo(de('Debido proceso')),
    );
  });

  it('otra empresa no los ve: ni su RAG, ni su grafo, ni la vista de su cliente', async () => {
    const token = empresaB.admin.tokenAcceso;
    expect(await fuentes(token, 'plazo para apelar en el COGEP')).toEqual([]);
    expect(await fuentes(token, 'causales de visto bueno')).toEqual([]);

    const red = await get('/grafos/red', token).expect(200);
    expect(red.body.nodos).toEqual([]);
    const local = await get(
      `/grafos/red?clienteId=${clienteDeB}`,
      token,
    ).expect(200);
    expect(local.body.nodos).toEqual([]);

    const { body } = await post('/tasks/rag/sincronizar', token, {
      alcance: 'empresa',
    }).expect(200);
    expect(body.empresa).toMatchObject({ nodos: 0, porTipo: [] });
    expect(await nodosDe(empresaB.id)).toEqual([]);
  });
});
