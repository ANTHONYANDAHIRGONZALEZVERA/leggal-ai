import { randomUUID } from 'node:crypto';
import {
  conContextoBd,
  type ContextoBd,
  fijarContextoBd,
} from './../src/prisma/contexto-bd';
import { RagService } from './../src/ia/rag.service';
import { PrismaService } from './../src/prisma/prisma.service';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

// Grafo de conocimiento jurídico (docs/api/grafos.md): permisos por rol,
// validación, nodos y aristas idempotentes, recorrido recursivo, borrado en
// cascada, generación desde el análisis de IA, bitácora y aislamiento entre
// empresas (API y RLS).

const DOMINIO = '@pruebas-grafos.leggal.test';
const NOMBRE_SENSIBLE = 'Juan Pérez Cédula 1712345678';

const comoPeticion = <T>(contexto: Partial<ContextoBd>, fn: () => Promise<T>) =>
  conContextoBd(async () => {
    fijarContextoBd(contexto);
    return await fn();
  });

type Nodo = {
  id: string;
  tipo: string;
  etiqueta: string;
  nivel?: number | null;
};
type Arista = {
  id: string;
  origenId: string;
  destinoId: string;
  relacion: string;
  peso: number;
};

describe('Grafos: grafo de conocimiento jurídico (e2e)', () => {
  let a: AyudasEmpresa;
  let empresaA: Empresa;
  let empresaB: Empresa;
  let abogadoA: Sesion;
  let lectorA: Sesion;

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    empresaA = await a.empresaNueva('Estudio A (grafos)');
    empresaB = await a.empresaNueva('Estudio B (grafos)');
    abogadoA = await a.miembroCon(empresaA, 'abogado', 'Abogado de A');
    lectorA = await a.miembroCon(empresaA, 'solo_lectura', 'Lector de A');
  });
  afterAll(() => a.limpiarYCerrar());

  const post = (ruta: string, token: string, cuerpo: object) =>
    a.con(a.http().post(ruta), token).send(cuerpo);
  const get = (ruta: string, token: string) => a.con(a.http().get(ruta), token);
  const borrar = (id: string, token: string) =>
    a.con(a.http().delete(`/grafos/nodos/${id}`), token);

  const nodo = async (
    token: string,
    tipo: string,
    etiqueta: string,
  ): Promise<Nodo> =>
    (await post('/grafos/nodos', token, { tipo, etiqueta }).expect(201)).body
      .nodo;
  const relacionar = async (
    token: string,
    origenId: string,
    destinoId: string,
    relacion = 'RELACIONADO_CON',
  ): Promise<Arista> =>
    (
      await post('/grafos/aristas', token, {
        origenId,
        destinoId,
        relacion,
      }).expect(201)
    ).body.arista;
  const ids = (nodos: Nodo[]) => nodos.map((n) => n.id);

  describe('acceso y permisos', () => {
    it('sin token: 401 en las 5 rutas', async () => {
      await a.http().get('/grafos/red').expect(401);
      await a.http().post('/grafos/nodos').send({}).expect(401);
      await a.http().post('/grafos/aristas').send({}).expect(401);
      await a.http().delete(`/grafos/nodos/${randomUUID()}`).expect(401);
      await a
        .http()
        .post('/grafos/generar-desde-analisis')
        .send({})
        .expect(401);
    });

    it('token sin empresa: 403 EMPRESA_NO_ELEGIDA', async () => {
      const sinEmpresa = await a.registrar('Persona sin empresa');
      const { body } = await get('/grafos/red', sinEmpresa.tokenAcceso).expect(
        403,
      );
      expect(body.codigo).toBe('EMPRESA_NO_ELEGIDA');
    });

    it('Solo lectura consulta la red, pero recibe 403 SIN_PERMISO al escribir y no crea nada', async () => {
      const existente = await nodo(
        abogadoA.tokenAcceso,
        'norma',
        'COGEP art. 256',
      );
      await get('/grafos/red', lectorA.tokenAcceso).expect(200);

      const intentos = [
        post('/grafos/nodos', lectorA.tokenAcceso, {
          tipo: 'persona',
          etiqueta: 'Intruso',
        }),
        post('/grafos/aristas', lectorA.tokenAcceso, {
          origenId: existente.id,
          destinoId: existente.id,
          relacion: 'FIRMA',
        }),
        borrar(existente.id, lectorA.tokenAcceso),
        post('/grafos/generar-desde-analisis', lectorA.tokenAcceso, {
          tituloDocumento: 'Intento',
          analisis: { resumen: 'x' },
        }),
      ];
      for (const intento of intentos) {
        expect((await intento.expect(403)).body.codigo).toBe('SIN_PERMISO');
      }
      expect(
        await a.prisma.nodoGrafo.count({
          where: { tenantId: empresaA.id, etiqueta: 'Intruso' },
        }),
      ).toBe(0);
      expect(
        await a.prisma.nodoGrafo.count({ where: { id: existente.id } }),
      ).toBe(1);
    });
  });

  describe('validación (400 VALIDACION)', () => {
    it.each([
      [
        'tenantId en el cuerpo',
        '/grafos/nodos',
        { tipo: 'persona', etiqueta: 'X', tenantId: randomUUID() },
        'tenantId',
      ],
      [
        'tipo desconocido',
        '/grafos/nodos',
        { tipo: 'planeta', etiqueta: 'X' },
        'tipo',
      ],
      [
        'etiqueta en blanco',
        '/grafos/nodos',
        { tipo: 'persona', etiqueta: '   ' },
        'etiqueta',
      ],
      [
        'etiqueta de más de 200',
        '/grafos/nodos',
        { tipo: 'persona', etiqueta: 'x'.repeat(201) },
        'etiqueta',
      ],
      [
        'metadatos con objetos adentro',
        '/grafos/nodos',
        { tipo: 'persona', etiqueta: 'X', metadatos: { a: { b: 1 } } },
        'metadatos.a',
      ],
      [
        'arista de un nodo consigo mismo',
        '/grafos/aristas',
        {
          origenId: '6f1d4c2a-1111-4c2a-9a1d-000000000001',
          destinoId: '6f1d4c2a-1111-4c2a-9a1d-000000000001',
          relacion: 'FIRMA',
        },
        'destinoId',
      ],
      [
        'relación desconocida',
        '/grafos/aristas',
        { origenId: randomUUID(), destinoId: randomUUID(), relacion: 'ODIA' },
        'relacion',
      ],
      [
        'análisis sin resumen',
        '/grafos/generar-desde-analisis',
        { tituloDocumento: 'Doc', analisis: {} },
        'analisis.resumen',
      ],
      [
        'tenantId en el análisis generado',
        '/grafos/generar-desde-analisis',
        {
          tituloDocumento: 'Doc',
          analisis: { resumen: 'x' },
          tenantId: randomUUID(),
        },
        'tenantId',
      ],
    ])('%s', async (_caso, ruta, cuerpo, campo) => {
      const { body } = await post(ruta, abogadoA.tokenAcceso, cuerpo).expect(
        400,
      );
      expect(body.codigo).toBe('VALIDACION');
      expect(Object.keys(body.campos)).toContain(campo);
    });

    it.each([
      ['profundidad=0', 'profundidad'],
      ['profundidad=4', 'profundidad'],
      ['profundidad=dos', 'profundidad'],
      ['tipos=persona,planeta', 'tipos.1'],
      ['tipos=,', 'tipos'],
      ['limite=501', 'limite'],
      ['nodoCentralId=123', 'nodoCentralId'],
      [`tenantId=${randomUUID()}`, 'tenantId'],
    ])('GET /grafos/red?%s', async (consulta, campo) => {
      const { body } = await get(
        `/grafos/red?${consulta}`,
        abogadoA.tokenAcceso,
      ).expect(400);
      expect(body.codigo).toBe('VALIDACION');
      expect(Object.keys(body.campos)).toContain(campo);
    });

    it('DELETE con un id que no es uuid: 404 NO_ENCONTRADO', async () => {
      const { body } = await borrar('no-es-un-id', abogadoA.tokenAcceso).expect(
        404,
      );
      expect(body.codigo).toBe('NO_ENCONTRADO');
    });
  });

  describe('nodos', () => {
    it('crea (201) y reutiliza el mismo nodo con la etiqueta escrita distinto (200)', async () => {
      const creado = await post('/grafos/nodos', abogadoA.tokenAcceso, {
        tipo: 'persona',
        etiqueta: 'María Pérez',
        descripcion: 'Arrendadora',
        metadatos: { cedulaVerificada: true },
      }).expect(201);
      expect(creado.body).toMatchObject({
        creado: true,
        nodo: {
          tipo: 'persona',
          etiqueta: 'María Pérez',
          descripcion: 'Arrendadora',
          metadatos: { cedulaVerificada: true },
          referenciaId: null,
        },
      });

      const otraVez = await post('/grafos/nodos', abogadoA.tokenAcceso, {
        tipo: 'persona',
        etiqueta: '  maria   PÉREZ ',
      }).expect(200);
      expect(otraVez.body.creado).toBe(false);
      expect(otraVez.body.nodo).toEqual(creado.body.nodo);

      // Mismo texto, otro tipo: es otro nodo.
      const comoEmpresa = await nodo(
        abogadoA.tokenAcceso,
        'empresa',
        'María Pérez',
      );
      expect(comoEmpresa.id).not.toBe(creado.body.nodo.id);

      const eventos = await a.prisma.auditoria.findMany({
        where: { accion: 'grafo.crear_nodo', entidadId: creado.body.nodo.id },
      });
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({
        tenantId: empresaA.id,
        actorId: abogadoA.usuario.id,
        entidad: 'nodo_grafo',
      });
      expect(eventos[0].detalle).toMatchObject({ tipo: 'persona' });
      expect(JSON.stringify(eventos[0].detalle)).not.toContain('Pérez');
    });

    it('la empresa B puede tener un nodo con la misma etiqueta: es otro', async () => {
      const deB = await nodo(
        empresaB.admin.tokenAcceso,
        'persona',
        'María Pérez',
      );
      const deA = await a.prisma.nodoGrafo.findFirstOrThrow({
        where: {
          tenantId: empresaA.id,
          tipo: 'persona',
          etiquetaNormalizada: 'maria perez',
        },
      });
      expect(deB.id).not.toBe(deA.id);
    });
  });

  describe('aristas', () => {
    let origen: Nodo;
    let destino: Nodo;

    beforeAll(async () => {
      origen = await nodo(abogadoA.tokenAcceso, 'persona', 'Firmante aristas');
      destino = await nodo(
        abogadoA.tokenAcceso,
        'documento',
        'Contrato aristas',
      );
    });

    it('crea la relación (201) y la misma otra vez devuelve la que ya estaba (200), sin duplicar', async () => {
      const cuerpo = {
        origenId: origen.id,
        destinoId: destino.id,
        relacion: 'FIRMA',
        peso: 2.5,
        metadatos: { rol: 'arrendataria' },
      };
      const primera = await post(
        '/grafos/aristas',
        abogadoA.tokenAcceso,
        cuerpo,
      ).expect(201);
      expect(primera.body).toMatchObject({
        creada: true,
        arista: {
          origenId: origen.id,
          destinoId: destino.id,
          relacion: 'FIRMA',
          peso: 2.5,
          metadatos: { rol: 'arrendataria' },
        },
      });
      const segunda = await post(
        '/grafos/aristas',
        abogadoA.tokenAcceso,
        cuerpo,
      ).expect(200);
      expect(segunda.body).toEqual({ ...primera.body, creada: false });
      expect(
        await a.prisma.aristaGrafo.count({
          where: {
            origenId: origen.id,
            destinoId: destino.id,
            relacion: 'FIRMA',
          },
        }),
      ).toBe(1);
      expect(
        await a.prisma.auditoria.count({
          where: {
            accion: 'grafo.crear_arista',
            entidadId: primera.body.arista.id,
          },
        }),
      ).toBe(1);

      // Otra relación entre los mismos nodos sí es otra arista.
      const otra = await relacionar(
        abogadoA.tokenAcceso,
        origen.id,
        destino.id,
        'REPRESENTA_A',
      );
      expect(otra.id).not.toBe(primera.body.arista.id);
    });

    it('un nodo que no existe: 404 NO_ENCONTRADO', async () => {
      const { body } = await post('/grafos/aristas', abogadoA.tokenAcceso, {
        origenId: origen.id,
        destinoId: randomUUID(),
        relacion: 'FIRMA',
      }).expect(404);
      expect(body.codigo).toBe('NO_ENCONTRADO');
    });

    it('un nodo de otra empresa: 404, como si no existiera, y no se crea nada', async () => {
      const deB = await nodo(
        empresaB.admin.tokenAcceso,
        'documento',
        'Documento de B',
      );
      for (const cuerpo of [
        { origenId: origen.id, destinoId: deB.id, relacion: 'FIRMA' },
        { origenId: deB.id, destinoId: origen.id, relacion: 'FIRMA' },
      ]) {
        expect(
          (
            await post('/grafos/aristas', abogadoA.tokenAcceso, cuerpo).expect(
              404,
            )
          ).body.codigo,
        ).toBe('NO_ENCONTRADO');
      }
      // Desde B tampoco se alcanza el nodo de A.
      await post('/grafos/aristas', empresaB.admin.tokenAcceso, {
        origenId: deB.id,
        destinoId: origen.id,
        relacion: 'FIRMA',
      }).expect(404);
      expect(
        await a.prisma.aristaGrafo.count({
          where: { OR: [{ origenId: deB.id }, { destinoId: deB.id }] },
        }),
      ).toBe(0);
    });
  });

  describe('GET /grafos/red: recorrido recursivo', () => {
    // n0 —→ n1 ←— n2 —→ n3 —→ n4, más n1 —→ r (riesgo). Las flechas van en
    // los dos sentidos a propósito: el recorrido no depende de la dirección.
    let n: Nodo[];
    let riesgo: Nodo;
    let aislado: Nodo;

    beforeAll(async () => {
      n = [];
      for (const i of [0, 1, 2, 3, 4])
        n.push(await nodo(abogadoA.tokenAcceso, 'caso', `Caso cadena ${i}`));
      riesgo = await nodo(
        abogadoA.tokenAcceso,
        'riesgo',
        'Riesgo de la cadena',
      );
      aislado = await nodo(abogadoA.tokenAcceso, 'caso', 'Caso aislado');
      await relacionar(abogadoA.tokenAcceso, n[0].id, n[1].id);
      await relacionar(abogadoA.tokenAcceso, n[2].id, n[1].id);
      await relacionar(abogadoA.tokenAcceso, n[2].id, n[3].id);
      await relacionar(abogadoA.tokenAcceso, n[3].id, n[4].id);
      await relacionar(
        abogadoA.tokenAcceso,
        n[1].id,
        riesgo.id,
        'TIENE_RIESGO',
      );
    });

    const red = async (consulta: string) =>
      (await get(`/grafos/red?${consulta}`, abogadoA.tokenAcceso).expect(200))
        .body as {
        nodos: Nodo[];
        aristas: Arista[];
        totalNodos: number;
        totalAristas: number;
        truncado: boolean;
      };

    // El riesgo cuelga de n1: queda a 2 saltos de n0.
    it.each([
      [1, [0, 1]],
      [2, [0, 1, 2]],
      [3, [0, 1, 2, 3]],
    ])(
      'profundidad %i desde n0: hasta ese salto, en los dos sentidos',
      async (profundidad, esperados) => {
        const cuerpo = await red(
          `nodoCentralId=${n[0].id}&profundidad=${profundidad}`,
        );
        const devueltos = new Set(ids(cuerpo.nodos));
        expect(devueltos).toEqual(
          new Set([
            ...esperados.map((i) => n[i].id),
            ...(profundidad >= 2 ? [riesgo.id] : []),
          ]),
        );
        expect(devueltos.has(n[4].id)).toBe(false);
        expect(devueltos.has(aislado.id)).toBe(false);
        // El central primero, con nivel 0; cada nodo con su distancia mínima.
        expect(cuerpo.nodos[0]).toMatchObject({ id: n[0].id, nivel: 0 });
        const nivel = Object.fromEntries(
          cuerpo.nodos.map((x) => [x.id, x.nivel]),
        );
        esperados.forEach((i) => expect(nivel[n[i].id]).toBe(i));
        // Solo aristas entre nodos devueltos, y los totales coinciden.
        for (const arista of cuerpo.aristas) {
          expect(
            devueltos.has(arista.origenId) && devueltos.has(arista.destinoId),
          ).toBe(true);
        }
        expect(cuerpo.totalNodos).toBe(cuerpo.nodos.length);
        expect(cuerpo.totalAristas).toBe(cuerpo.aristas.length);
        expect(cuerpo.truncado).toBe(false);
      },
    );

    it('profundidad por defecto: 2', async () => {
      const cuerpo = await red(`nodoCentralId=${n[0].id}`);
      expect(new Set(ids(cuerpo.nodos))).toEqual(
        new Set([n[0].id, n[1].id, n[2].id, riesgo.id]),
      );
    });

    it('tipos: solo avanza por esos tipos (el central siempre va)', async () => {
      const soloCasos = await red(
        `nodoCentralId=${n[0].id}&profundidad=3&tipos=caso`,
      );
      expect(new Set(ids(soloCasos.nodos))).toEqual(
        new Set([n[0].id, n[1].id, n[2].id, n[3].id]),
      );
      const soloRiesgos = await red(
        `nodoCentralId=${n[1].id}&profundidad=3&tipos=riesgo,%20norma`,
      );
      expect(new Set(ids(soloRiesgos.nodos))).toEqual(
        new Set([n[1].id, riesgo.id]),
      );
    });

    it('limite: corta por los más cercanos y avisa con truncado', async () => {
      const cuerpo = await red(
        `nodoCentralId=${n[0].id}&profundidad=3&limite=2`,
      );
      expect(ids(cuerpo.nodos)).toEqual([n[0].id, n[1].id]);
      expect(cuerpo.truncado).toBe(true);
      expect(cuerpo.aristas).toHaveLength(1);
    });

    it('sin nodo central: los más conectados primero, con nivel null', async () => {
      const cuerpo = await red('tipos=caso,riesgo&limite=3');
      // n1 y n2 tienen 3 y 2 aristas; los demás de la cadena, 1 o 2.
      expect(cuerpo.nodos[0].id).toBe(n[1].id);
      expect(cuerpo.nodos.every((x) => x.nivel === null)).toBe(true);
      expect(
        cuerpo.nodos.every((x) => ['caso', 'riesgo'].includes(x.tipo)),
      ).toBe(true);
      expect(cuerpo.truncado).toBe(true);
    });

    it('nodo central inexistente o de otra empresa: 404', async () => {
      await get(
        `/grafos/red?nodoCentralId=${randomUUID()}`,
        abogadoA.tokenAcceso,
      ).expect(404);
      const { body } = await get(
        `/grafos/red?nodoCentralId=${n[0].id}`,
        empresaB.admin.tokenAcceso,
      ).expect(404);
      expect(body.codigo).toBe('NO_ENCONTRADO');
    });

    it('la red de B no trae nada de A', async () => {
      const { body } = await get(
        '/grafos/red?limite=500',
        empresaB.admin.tokenAcceso,
      ).expect(200);
      const deA = new Set(
        (
          await a.prisma.nodoGrafo.findMany({
            where: { tenantId: empresaA.id },
            select: { id: true },
          })
        ).map((x) => x.id),
      );
      expect(body.nodos.length).toBeGreaterThan(0);
      expect(body.nodos.some((x: Nodo) => deA.has(x.id))).toBe(false);
    });
  });

  describe('DELETE /grafos/nodos/:id', () => {
    it('borra el nodo y sus aristas, y lo deja en la bitácora', async () => {
      const centro = await nodo(
        abogadoA.tokenAcceso,
        'documento',
        'Documento para borrar',
      );
      const p1 = await nodo(
        abogadoA.tokenAcceso,
        'persona',
        'Parte 1 para borrar',
      );
      const p2 = await nodo(
        abogadoA.tokenAcceso,
        'persona',
        'Parte 2 para borrar',
      );
      await relacionar(abogadoA.tokenAcceso, p1.id, centro.id, 'FIRMA');
      await relacionar(
        abogadoA.tokenAcceso,
        centro.id,
        p2.id,
        'RELACIONADO_CON',
      );
      await relacionar(abogadoA.tokenAcceso, p1.id, p2.id, 'RELACIONADO_CON');

      const { body } = await borrar(centro.id, abogadoA.tokenAcceso).expect(
        200,
      );
      expect(body).toEqual({
        id: centro.id,
        eliminado: true,
        aristasEliminadas: 2,
      });
      expect(await a.prisma.nodoGrafo.count({ where: { id: centro.id } })).toBe(
        0,
      );
      expect(
        await a.prisma.aristaGrafo.count({
          where: { OR: [{ origenId: centro.id }, { destinoId: centro.id }] },
        }),
      ).toBe(0);
      // La arista entre las otras dos partes sigue.
      expect(
        await a.prisma.aristaGrafo.count({
          where: { origenId: p1.id, destinoId: p2.id },
        }),
      ).toBe(1);

      const evento = await a.prisma.auditoria.findFirstOrThrow({
        where: { accion: 'grafo.eliminar_nodo', entidadId: centro.id },
      });
      expect(evento.detalle).toMatchObject({
        tipo: 'documento',
        aristasEliminadas: 2,
      });

      expect(
        (await borrar(centro.id, abogadoA.tokenAcceso).expect(404)).body.codigo,
      ).toBe('NO_ENCONTRADO');
    });

    it('la empresa B no puede borrar un nodo de A: 404 y el nodo sigue', async () => {
      const deA = await nodo(
        abogadoA.tokenAcceso,
        'norma',
        'Código Civil art. 1561',
      );
      await borrar(deA.id, empresaB.admin.tokenAcceso).expect(404);
      expect(await a.prisma.nodoGrafo.count({ where: { id: deA.id } })).toBe(1);
    });
  });

  describe('POST /grafos/generar-desde-analisis', () => {
    const ANALISIS = {
      resumen: 'Contrato de arrendamiento de vivienda por un año en Quito.',
      // Como lo devuelve /ia/analizar-documento ({ nombre, rol }) y como texto.
      partes: [
        { nombre: NOMBRE_SENSIBLE, rol: 'arrendatario' },
        { nombre: 'Inmobiliaria Andes S.A.', rol: 'arrendadora' },
        'Notaría Tercera del Cantón Quito',
      ],
      fechasClave: [
        { fecha: '2027-01-31', descripcion: 'Vence el plazo del contrato' },
      ],
      riesgos: [
        { nivel: 'alto', descripcion: 'No fija garantía ni su devolución' },
        { nivel: 'muy raro', descripcion: 'Cláusula de renovación ambigua' },
      ],
      // Lo demás de la respuesta de IA se ignora.
      recomendaciones: ['Agregar garantía'],
      advertenciaLegal: 'Respuesta generada por IA...',
      tokensUsados: 700,
    };
    const documentoId = randomUUID();
    let primera: {
      documento: Nodo & { descripcion: string; referenciaId: string };
      nodos: Nodo[];
      aristas: Arista[];
      totalNodos: number;
      totalAristas: number;
      nodosCreados: number;
      aristasCreadas: number;
    };

    it('crea el documento, las partes, los riesgos y las fechas, con sus aristas', async () => {
      const { body } = await post(
        '/grafos/generar-desde-analisis',
        abogadoA.tokenAcceso,
        {
          tituloDocumento: 'Contrato de arrendamiento Quito 2027',
          documentoId,
          analisis: ANALISIS,
        },
      ).expect(200);
      primera = body;

      expect(body.documento).toMatchObject({
        tipo: 'documento',
        etiqueta: 'Contrato de arrendamiento Quito 2027',
        descripcion: ANALISIS.resumen,
        referenciaId: documentoId,
      });
      const porEtiqueta = Object.fromEntries(
        body.nodos.map((x: Nodo) => [x.etiqueta, x]),
      );
      expect(porEtiqueta[NOMBRE_SENSIBLE].tipo).toBe('persona');
      expect(porEtiqueta['Inmobiliaria Andes S.A.'].tipo).toBe('empresa');
      expect(porEtiqueta['Notaría Tercera del Cantón Quito'].tipo).toBe(
        'persona',
      );
      expect(
        porEtiqueta['2027-01-31 · Vence el plazo del contrato'],
      ).toMatchObject({
        tipo: 'clausula',
        metadatos: { fecha: '2027-01-31', evento: true },
      });
      expect(porEtiqueta['No fija garantía ni su devolución']).toMatchObject({
        tipo: 'riesgo',
        metadatos: { nivel: 'alto' },
      });
      expect(porEtiqueta['Cláusula de renovación ambigua'].metadatos).toEqual({
        nivel: 'medio',
      });
      expect(body.totalNodos).toBe(7);
      expect(body.nodosCreados).toBe(7);

      const doc = body.documento.id;
      const resumen = body.aristas.map((x: Arista) => [
        x.relacion,
        x.origenId === doc
          ? 'doc'
          : body.nodos.find((y: Nodo) => y.id === x.origenId).etiqueta,
        x.destinoId === doc
          ? 'doc'
          : body.nodos.find((y: Nodo) => y.id === x.destinoId).etiqueta,
        x.peso,
      ]);
      expect(resumen).toEqual([
        ['FIRMA', NOMBRE_SENSIBLE, 'doc', 1],
        ['FIRMA', 'Inmobiliaria Andes S.A.', 'doc', 1],
        ['FIRMA', 'Notaría Tercera del Cantón Quito', 'doc', 1],
        ['TIENE_RIESGO', 'doc', 'No fija garantía ni su devolución', 3],
        ['TIENE_RIESGO', 'doc', 'Cláusula de renovación ambigua', 2],
        ['VENCE_EN', 'doc', '2027-01-31 · Vence el plazo del contrato', 1],
      ]);
      expect(body.aristasCreadas).toBe(6);
      expect(body.totalAristas).toBe(6);
    });

    it('repetirlo no duplica nada y reutiliza nodos que ya existían', async () => {
      const { body } = await post(
        '/grafos/generar-desde-analisis',
        abogadoA.tokenAcceso,
        {
          tituloDocumento: 'contrato de ARRENDAMIENTO quito 2027',
          analisis: ANALISIS,
        },
      ).expect(200);
      expect(body.nodosCreados).toBe(0);
      expect(body.aristasCreadas).toBe(0);
      expect(ids(body.nodos)).toEqual(ids(primera.nodos));
      expect(body.aristas.map((x: Arista) => x.id)).toEqual(
        primera.aristas.map((x) => x.id),
      );

      // Un nodo creado a mano antes se reutiliza en otro análisis.
      const maria = await a.prisma.nodoGrafo.findFirstOrThrow({
        where: {
          tenantId: empresaA.id,
          tipo: 'persona',
          etiquetaNormalizada: 'maria perez',
        },
      });
      const otro = await post(
        '/grafos/generar-desde-analisis',
        abogadoA.tokenAcceso,
        {
          tituloDocumento: 'Promesa de compraventa',
          analisis: { resumen: 'Promesa', partes: ['MARÍA PÉREZ'] },
        },
      ).expect(200);
      expect(otro.body.nodosCreados).toBe(1);
      expect(ids(otro.body.nodos)).toContain(maria.id);
    });

    it('la bitácora guarda cifras e ids, sin nombres ni riesgos', async () => {
      const eventos = await a.prisma.auditoria.findMany({
        where: {
          accion: 'grafo.generar_desde_analisis',
          entidadId: primera.documento.id,
        },
        orderBy: { creadoEn: 'asc' },
      });
      expect(eventos).toHaveLength(2);
      expect(eventos[0]).toMatchObject({
        tenantId: empresaA.id,
        actorId: abogadoA.usuario.id,
        entidad: 'nodo_grafo',
      });
      expect(eventos[0].detalle).toMatchObject({
        partes: 3,
        riesgos: 2,
        fechasClave: 1,
        nodosCreados: 7,
        aristasCreadas: 6,
        documentoId,
      });
      const texto = JSON.stringify(eventos);
      for (const sensible of [
        '1712345678',
        'Andes',
        'garantía',
        'arrendamiento',
      ]) {
        expect(texto).not.toContain(sensible);
      }

      const { body } = await get(
        '/audit?accion=grafo',
        empresaA.admin.tokenAcceso,
      ).expect(200);
      const acciones = new Set(
        body.eventos.map((e: { accion: string }) => e.accion),
      );
      for (const accion of [
        'grafo.crear_nodo',
        'grafo.crear_arista',
        'grafo.eliminar_nodo',
        'grafo.generar_desde_analisis',
      ]) {
        expect(acciones.has(accion)).toBe(true);
      }
    });

    it('se encadena con POST /ia/analizar-documento: su respuesta entra tal cual', async () => {
      const analisis = await post(
        '/ia/analizar-documento',
        abogadoA.tokenAcceso,
        {
          titulo: 'Poder especial',
          contenido: 'Yo, Ana Torres, otorgo poder especial a Luis Vera...',
        },
      ).expect(200);
      const { body } = await post(
        '/grafos/generar-desde-analisis',
        abogadoA.tokenAcceso,
        {
          tituloDocumento: 'Poder especial Ana Torres',
          analisis: analisis.body,
        },
      ).expect(200);
      expect(body.documento.tipo).toBe('documento');
      expect(body.totalNodos).toBe(
        1 +
          analisis.body.partes.length +
          analisis.body.riesgos.length +
          analisis.body.fechasClave.length,
      );
    });

    it('el subgrafo generado se ve desde el documento con GET /grafos/red', async () => {
      const { body } = await get(
        `/grafos/red?nodoCentralId=${primera.documento.id}&profundidad=1`,
        abogadoA.tokenAcceso,
      ).expect(200);
      expect(new Set(ids(body.nodos))).toEqual(new Set(ids(primera.nodos)));
      expect(body.totalAristas).toBe(6);
    });
  });

  describe('RLS: aislamiento en PostgreSQL aunque el código fallara', () => {
    it('con el contexto de B, la API no lee, no cambia, no borra ni agrega en el grafo de A', async () => {
      const api = a.app.get(PrismaService);
      const nodoA = await a.prisma.nodoGrafo.findFirstOrThrow({
        where: { tenantId: empresaA.id },
      });
      await comoPeticion(
        { tenantId: empresaB.id, usuarioId: empresaB.admin.usuario.id },
        async () => {
          expect(
            await api.nodoGrafo.count({ where: { tenantId: empresaA.id } }),
          ).toBe(0);
          expect(
            await api.aristaGrafo.count({ where: { tenantId: empresaA.id } }),
          ).toBe(0);
          expect(
            (
              await api.nodoGrafo.updateMany({
                where: { id: nodoA.id },
                data: { etiqueta: 'Cambiado por B' },
              })
            ).count,
          ).toBe(0);
          expect(
            (
              await api.nodoGrafo.deleteMany({
                where: { tenantId: empresaA.id },
              })
            ).count,
          ).toBe(0);
          await expect(
            api.nodoGrafo.createMany({
              data: [
                {
                  tenantId: empresaA.id,
                  tipo: 'persona',
                  etiqueta: 'Plantado',
                  etiquetaNormalizada: 'plantado',
                },
              ],
            }),
          ).rejects.toThrow(/row-level security/);
        },
      );
      const intacto = await a.prisma.nodoGrafo.findUniqueOrThrow({
        where: { id: nodoA.id },
      });
      expect(intacto.etiqueta).toBe(nodoA.etiqueta);
    });

    it('sin contexto la API no ve ningún nodo ni arista', async () => {
      const api = a.app.get(PrismaService);
      expect(await api.nodoGrafo.count()).toBe(0);
      expect(await api.aristaGrafo.count()).toBe(0);
    });

    it('las llaves compuestas impiden unir nodos de dos empresas, aun sin RLS', async () => {
      const nodoA = await a.prisma.nodoGrafo.findFirstOrThrow({
        where: { tenantId: empresaA.id },
      });
      const nodoB = await a.prisma.nodoGrafo.findFirstOrThrow({
        where: { tenantId: empresaB.id },
      });
      await expect(
        a.prisma.aristaGrafo.create({
          data: {
            tenantId: empresaA.id,
            origenId: nodoA.id,
            destinoId: nodoB.id,
            relacion: 'FIRMA',
          },
        }),
      ).rejects.toThrow(/Foreign key constraint|foreign key/i);
    });
  });

  describe('por cliente: vista local, coherencia y consulta global de la empresa', () => {
    let clienteUno: string;
    let clienteDos: string;
    let clienteDeB: string;

    const cliente = async (
      token: string,
      nombre: string,
      identificacion: string,
    ): Promise<string> =>
      (
        await a
          .con(a.http().post('/clients'), token)
          .send({ tipo: 'empresa', nombre, identificacion })
          .expect(201)
      ).body.cliente.id;
    const ruc = () => a.rucNuevo();
    const nodoDe = async (
      token: string,
      clienteId: string | undefined,
      tipo: string,
      etiqueta: string,
      descripcion?: string,
    ): Promise<Nodo & { clienteId: string | null }> =>
      (
        await post('/grafos/nodos', token, {
          tipo,
          etiqueta,
          ...(descripcion && { descripcion }),
          ...(clienteId && { clienteId }),
        }).expect(201)
      ).body.nodo;

    beforeAll(async () => {
      clienteUno = await cliente(abogadoA.tokenAcceso, 'Cliente Uno', ruc());
      clienteDos = await cliente(abogadoA.tokenAcceso, 'Cliente Dos', ruc());
      clienteDeB = await cliente(empresaB.admin.tokenAcceso, 'De B', ruc());
    });

    it('un clienteId de otra empresa (o inexistente) se rechaza con 400 en las 3 rutas y no crea nada', async () => {
      for (const clienteId of [clienteDeB, randomUUID()]) {
        const intentos = [
          post('/grafos/nodos', abogadoA.tokenAcceso, {
            tipo: 'persona',
            etiqueta: 'Nodo con cliente ajeno',
            clienteId,
          }),
          post('/grafos/generar-desde-analisis', abogadoA.tokenAcceso, {
            tituloDocumento: 'Documento con cliente ajeno',
            clienteId,
            analisis: { resumen: 'x' },
          }),
          get(`/grafos/red?clienteId=${clienteId}`, abogadoA.tokenAcceso),
        ];
        for (const intento of intentos) {
          const { body } = await intento.expect(400);
          expect(body).toMatchObject({
            codigo: 'VALIDACION',
            campos: { clienteId: expect.any(String) },
          });
        }
      }
      expect(
        await a.prisma.nodoGrafo.count({
          where: { etiqueta: { contains: 'cliente ajeno' } },
        }),
      ).toBe(0);
    });

    it('la misma etiqueta en dos clientes son dos nodos; en el mismo cliente se reutiliza', async () => {
      const uno = await nodoDe(
        abogadoA.tokenAcceso,
        clienteUno,
        'documento',
        'Contrato marco',
      );
      const dos = await nodoDe(
        abogadoA.tokenAcceso,
        clienteDos,
        'documento',
        'Contrato marco',
      );
      const deEmpresa = await nodoDe(
        abogadoA.tokenAcceso,
        undefined,
        'documento',
        'Contrato marco',
      );
      expect(new Set([uno.id, dos.id, deEmpresa.id]).size).toBe(3);
      expect([uno.clienteId, dos.clienteId, deEmpresa.clienteId]).toEqual([
        clienteUno,
        clienteDos,
        null,
      ]);

      const otraVez = await post('/grafos/nodos', abogadoA.tokenAcceso, {
        tipo: 'documento',
        etiqueta: 'CONTRATO  marco',
        clienteId: clienteUno,
      }).expect(200);
      expect(otraVez.body).toMatchObject({
        creado: false,
        nodo: { id: uno.id, clienteId: clienteUno },
      });
      const fila = await a.prisma.nodoGrafo.findUniqueOrThrow({
        where: { id: uno.id },
      });
      expect(fila.creadoPorId).toBe(abogadoA.usuario.id);
      const [evento] = await a.auditoria('grafo.crear_nodo', uno.id);
      expect(evento.detalle).toMatchObject({ clienteId: clienteUno });
    });

    it('aristas: no une clientes distintos (400); sí un cliente con un nodo de la empresa', async () => {
      const contrato = await nodoDe(
        abogadoA.tokenAcceso,
        clienteUno,
        'documento',
        'Contrato de obra Uno',
      );
      const ajeno = await nodoDe(
        abogadoA.tokenAcceso,
        clienteDos,
        'persona',
        'Representante de Dos',
      );
      const norma = await nodoDe(
        abogadoA.tokenAcceso,
        undefined,
        'norma',
        'Código Civil art. 1453',
      );

      const { body } = await post('/grafos/aristas', abogadoA.tokenAcceso, {
        origenId: ajeno.id,
        destinoId: contrato.id,
        relacion: 'FIRMA',
      }).expect(400);
      expect(body).toMatchObject({
        codigo: 'VALIDACION',
        campos: { destinoId: expect.any(String) },
      });
      expect(
        await a.prisma.aristaGrafo.count({
          where: { origenId: ajeno.id, destinoId: contrato.id },
        }),
      ).toBe(0);

      await relacionar(
        abogadoA.tokenAcceso,
        contrato.id,
        norma.id,
        'CITA_NORMA',
      );
    });

    it('vista local: solo los nodos del cliente, y el recorrido no sale de ellos', async () => {
      const documento = await nodoDe(
        abogadoA.tokenAcceso,
        clienteUno,
        'documento',
        'Escritura Uno',
      );
      const parte = await nodoDe(
        abogadoA.tokenAcceso,
        clienteUno,
        'persona',
        'Gerente de Uno',
      );
      const compartido = await nodoDe(
        abogadoA.tokenAcceso,
        undefined,
        'norma',
        'Ley de Compañías art. 1',
      );
      const deDos = await nodoDe(
        abogadoA.tokenAcceso,
        clienteDos,
        'documento',
        'Escritura Dos',
      );
      await relacionar(abogadoA.tokenAcceso, parte.id, documento.id, 'FIRMA');
      await relacionar(
        abogadoA.tokenAcceso,
        documento.id,
        compartido.id,
        'CITA_NORMA',
      );

      const local = await get(
        `/grafos/red?clienteId=${clienteUno}&limite=500`,
        lectorA.tokenAcceso,
      ).expect(200);
      const locales = local.body.nodos as (Nodo & { clienteId: string })[];
      expect(locales.length).toBeGreaterThan(0);
      expect(new Set(locales.map((n) => n.clienteId))).toEqual(
        new Set([clienteUno]),
      );
      expect(ids(locales)).toEqual(
        expect.arrayContaining([documento.id, parte.id]),
      );
      expect(ids(locales)).not.toContain(compartido.id);
      expect(ids(locales)).not.toContain(deDos.id);

      const desdeDocumento = await get(
        `/grafos/red?clienteId=${clienteUno}&nodoCentralId=${documento.id}`,
        lectorA.tokenAcceso,
      ).expect(200);
      expect(ids(desdeDocumento.body.nodos).sort()).toEqual(
        [documento.id, parte.id].sort(),
      );
      expect(desdeDocumento.body.totalAristas).toBe(1);

      // Sin clienteId: la red de toda la empresa, con el nodo compartido.
      const empresa = await get(
        `/grafos/red?nodoCentralId=${documento.id}`,
        lectorA.tokenAcceso,
      ).expect(200);
      expect(ids(empresa.body.nodos)).toContain(compartido.id);

      // Un nodo central de otro cliente no existe en la vista local.
      const ajeno = await get(
        `/grafos/red?clienteId=${clienteUno}&nodoCentralId=${deDos.id}`,
        lectorA.tokenAcceso,
      ).expect(404);
      expect(ajeno.body.codigo).toBe('NO_ENCONTRADO');
    });

    it('generar-desde-analisis con cliente: todo el subgrafo queda a su nombre, sin mezclarse con otro cliente', async () => {
      const analisis = {
        resumen: 'Arrendamiento de bodega',
        partes: [{ nombre: 'Arrendadora Común S.A.', rol: 'arrendador' }],
        riesgos: [{ nivel: 'alto', descripcion: 'Sin garantía' }],
        fechasClave: [{ fecha: '2027-01-31', descripcion: 'Entrega' }],
      };
      const generar = (clienteId: string) =>
        post('/grafos/generar-desde-analisis', abogadoA.tokenAcceso, {
          tituloDocumento: 'Arrendamiento de bodega',
          clienteId,
          analisis,
        }).expect(200);
      const deUno = (await generar(clienteUno)).body;
      const deDos = (await generar(clienteDos)).body;
      for (const [respuesta, clienteId] of [
        [deUno, clienteUno],
        [deDos, clienteDos],
      ] as const) {
        expect(respuesta.nodosCreados).toBe(4);
        expect(
          new Set(
            respuesta.nodos.map((n: { clienteId: string }) => n.clienteId),
          ),
        ).toEqual(new Set([clienteId]));
      }
      const idsUno = new Set(ids(deUno.nodos));
      expect(ids(deDos.nodos).some((id) => idsUno.has(id))).toBe(false);

      const [evento] = await a.auditoria(
        'grafo.generar_desde_analisis',
        deUno.documento.id,
      );
      expect(evento.detalle).toMatchObject({ clienteId: clienteUno });
    });

    it('consulta global del RAG: encuentra nodos de todos los clientes de la empresa, nunca de otra', async () => {
      const termino = 'Usufructo';
      const deUno = await nodoDe(
        abogadoA.tokenAcceso,
        clienteUno,
        'clausula',
        `${termino} vitalicio de Uno`,
      );
      const deDos = await nodoDe(
        abogadoA.tokenAcceso,
        clienteDos,
        'clausula',
        `${termino} vitalicio de Dos`,
      );
      const deEmpresa = await nodoDe(
        abogadoA.tokenAcceso,
        undefined,
        'norma',
        `${termino}: Código Civil art. 778`,
      );
      const deB = await nodoDe(
        empresaB.admin.tokenAcceso,
        clienteDeB,
        'clausula',
        `${termino} vitalicio de B`,
      );

      const rag = a.app.get(RagService);
      const encontrados = await comoPeticion(
        { tenantId: empresaA.id, usuarioId: abogadoA.usuario.id },
        () => rag.buscar('usufructo vitalicio', empresaA.id),
      );
      const idsEncontrados = encontrados.map((f) => f.id);
      expect(idsEncontrados).toEqual(
        expect.arrayContaining([deUno.id, deDos.id, deEmpresa.id]),
      );
      expect(idsEncontrados).not.toContain(deB.id);

      // Aunque se pidiera el tenant de B desde el contexto de A, RLS no lo deja ver.
      const cruzado = await comoPeticion(
        { tenantId: empresaA.id, usuarioId: abogadoA.usuario.id },
        () => rag.buscar('usufructo vitalicio', empresaB.id),
      );
      expect(cruzado).toEqual([]);
    });

    it('RLS y llave compuesta: un nodo no puede apuntar a un cliente de otra empresa, aun sin RLS', async () => {
      await expect(
        a.prisma.nodoGrafo.create({
          data: {
            tenantId: empresaA.id,
            clienteId: clienteDeB,
            tipo: 'persona',
            etiqueta: 'Plantado con cliente de B',
            etiquetaNormalizada: 'plantado con cliente de b',
          },
        }),
      ).rejects.toThrow(/Foreign key constraint|foreign key/i);
    });
  });
});
