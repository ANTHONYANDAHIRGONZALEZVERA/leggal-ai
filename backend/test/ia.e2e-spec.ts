import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  conContextoBd,
  type ContextoBd,
  fijarContextoBd,
} from './../src/prisma/contexto-bd';
import { PrismaService } from './../src/prisma/prisma.service';
import { MAXIMOS_IA } from './../src/ia/esquemas';
import { ADVERTENCIA_LEGAL } from './../src/ia/instrucciones';
import { PROVEEDOR_IA, type ProveedorIa } from './../src/ia/proveedor-ia';
import { ProveedorGemini } from './../src/ia/proveedor-gemini';
import { ProveedorOpenAiCompatible } from './../src/ia/proveedores';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

// Asistente legal con IA (docs/api/ia.md), con el proveedor simulado
// (entorno-pruebas.ts fuerza IA_MOCK=true): permisos, validación, consumo,
// aislamiento entre empresas y fallos del proveedor.

const DOMINIO = '@pruebas-ia.leggal.test';
const CONSULTA_SENSIBLE = 'Mi cliente Juan Pérez, cédula 1712345678, quiere apelar';

const comoPeticion = <T>(contexto: Partial<ContextoBd>, fn: () => Promise<T>) =>
  conContextoBd(async () => {
    fijarContextoBd(contexto);
    return await fn();
  });

describe('IA: asistente legal (e2e)', () => {
  let a: AyudasEmpresa;
  let empresaA: Empresa;
  let empresaB: Empresa;
  let abogadoA: Sesion;
  let contadorA: Sesion;

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    empresaA = await a.empresaNueva('Estudio A (IA)');
    empresaB = await a.empresaNueva('Estudio B (IA)');
    abogadoA = await a.miembroCon(empresaA, 'abogado', 'Abogado de A');
    contadorA = await a.miembroCon(empresaA, 'contador', 'Contadora de A');
  });
  afterAll(() => a.limpiarYCerrar());

  const post = (ruta: string, token: string, cuerpo: object) =>
    a.con(a.http().post(ruta), token).send(cuerpo);
  const consumo = (token: string) => a.con(a.http().get('/ia/consumo'), token);

  const CUERPOS = {
    '/ia/consultar': { consulta: '¿Plazo para apelar una sentencia civil?' },
    '/ia/analizar-documento': { titulo: 'Arriendo', contenido: 'CLÁUSULA PRIMERA...' },
    '/ia/redactar': { tipoEscrito: 'demanda de alimentos', instrucciones: 'Dos hijos menores' },
  } as const;
  const RUTAS = Object.keys(CUERPOS) as (keyof typeof CUERPOS)[];

  describe('acceso', () => {
    it('sin token: 401 en las 4 rutas', async () => {
      for (const ruta of RUTAS) {
        await a.http().post(ruta).send(CUERPOS[ruta]).expect(401);
      }
      await a.http().get('/ia/consumo').expect(401);
    });

    it('token sin empresa: 403 EMPRESA_NO_ELEGIDA', async () => {
      const sinEmpresa = await a.registrar();
      const { body } = await post('/ia/consultar', sinEmpresa.tokenAcceso, CUERPOS['/ia/consultar']).expect(403);
      expect(body.codigo).toBe('EMPRESA_NO_ELEGIDA');
    });

    it('contador (Asistente IA en "ninguno"): 403 SIN_PERMISO en las 3 operaciones, sin gastar', async () => {
      for (const ruta of RUTAS) {
        const { body } = await post(ruta, contadorA.tokenAcceso, CUERPOS[ruta]).expect(403);
        expect(body.codigo).toBe('SIN_PERMISO');
      }
      expect(await a.prisma.consumoIa.count({ where: { usuarioId: contadorA.usuario.id } })).toBe(0);
    });

    it('el consumo del mes pide Administración: el abogado recibe 403 SIN_PERMISO', async () => {
      const { body } = await consumo(abogadoA.tokenAcceso).expect(403);
      expect(body.codigo).toBe('SIN_PERMISO');
    });
  });

  describe('validación (400 VALIDACION)', () => {
    it.each([
      ['falta la consulta', '/ia/consultar', {}, 'consulta'],
      ['consulta en blanco', '/ia/consultar', { consulta: '   ' }, 'consulta'],
      [
        'consulta demasiado larga',
        '/ia/consultar',
        { consulta: 'x'.repeat(MAXIMOS_IA.consulta + 1) },
        'consulta',
      ],
      [
        'rol desconocido en el historial',
        '/ia/consultar',
        { consulta: 'x', historial: [{ rol: 'sistema', contenido: 'y' }] },
        'historial.0.rol',
      ],
      ['falta el contenido', '/ia/analizar-documento', { titulo: 'x' }, 'contenido'],
      ['faltan las instrucciones', '/ia/redactar', { tipoEscrito: 'demanda' }, 'instrucciones'],
    ])('%s', async (_caso, ruta, cuerpo, campo) => {
      const { body } = await post(ruta, abogadoA.tokenAcceso, cuerpo).expect(400);
      expect(body.codigo).toBe('VALIDACION');
      expect(Object.keys(body.campos)).toContain(campo);
    });

    it('rechaza un tenantId en el cuerpo: la empresa sale solo del token', async () => {
      const { body } = await post('/ia/consultar', abogadoA.tokenAcceso, {
        consulta: 'x',
        tenantId: empresaB.id,
      }).expect(400);
      expect(body.codigo).toBe('VALIDACION');
    });
  });

  describe('operaciones', () => {
    it('consultar: respuesta, advertencia del servidor y tokens', async () => {
      const { body } = await post('/ia/consultar', abogadoA.tokenAcceso, {
        consulta: CONSULTA_SENSIBLE,
        historial: [
          { rol: 'usuario', contenido: 'Hola' },
          { rol: 'asistente', contenido: '¿En qué te ayudo?' },
        ],
      }).expect(200);
      // El contrato completo: los 3 campos de siempre y los 3 del RAG.
      expect(body).toEqual({
        respuesta: expect.any(String),
        advertenciaLegal: ADVERTENCIA_LEGAL,
        tokensUsados: expect.any(Number),
        modo: 'rag_interno',
        fuentes: expect.any(Array),
        sugerirBusquedaActualizada: expect.any(Boolean),
      });
      expect(body.tokensUsados).toBeGreaterThan(0);
    });

    it('analizar-documento: JSON con resumen, partes, fechas, riesgos y recomendaciones', async () => {
      const { body } = await post(
        '/ia/analizar-documento',
        abogadoA.tokenAcceso,
        CUERPOS['/ia/analizar-documento'],
      ).expect(200);
      expect(body).toMatchObject({
        resumen: expect.any(String),
        partes: expect.any(Array),
        fechasClave: expect.any(Array),
        riesgos: [expect.objectContaining({ nivel: expect.stringMatching(/^(bajo|medio|alto)$/) })],
        recomendaciones: expect.any(Array),
        advertenciaLegal: ADVERTENCIA_LEGAL,
        tokensUsados: expect.any(Number),
      });
    });

    it('redactar: borrador y notas de revisión', async () => {
      const { body } = await post('/ia/redactar', abogadoA.tokenAcceso, {
        ...CUERPOS['/ia/redactar'],
        datosPartes: { actora: 'María Pérez', demandado: 'Juan Torres' },
      }).expect(200);
      expect(body).toMatchObject({
        borrador: expect.any(String),
        notasRevision: expect.any(Array),
        tokensUsados: expect.any(Number),
      });
    });

    it('cada operación queda en consumos_ia y en la bitácora, sin el texto del cliente', async () => {
      const filas = await a.prisma.consumoIa.findMany({
        where: { usuarioId: abogadoA.usuario.id },
        orderBy: { creadoEn: 'asc' },
      });
      expect(filas.map((f) => f.operacion)).toEqual(['consultar', 'analizar_documento', 'redactar']);
      for (const fila of filas) {
        expect(fila).toMatchObject({
          tenantId: empresaA.id,
          proveedor: 'simulado',
          modelo: 'simulado-1',
        });
        expect(fila.tokensEntrada).toBeGreaterThan(0);
        expect(fila.duracionMs).toBeGreaterThanOrEqual(0);
      }

      const eventos = await a.prisma.auditoria.findMany({
        where: { actorId: abogadoA.usuario.id, accion: { startsWith: 'ia.' } },
      });
      expect(eventos.map((e) => e.accion).sort()).toEqual([
        'ia.analizar_documento',
        'ia.consultar',
        'ia.redactar',
      ]);
      for (const evento of eventos) {
        expect(evento).toMatchObject({ tenantId: empresaA.id, entidad: 'consumo_ia' });
        expect(filas.map((f) => f.id)).toContain(evento.entidadId);
      }
      expect(JSON.stringify(eventos)).not.toContain('1712345678');
    });

    it('la bitácora muestra los eventos de IA filtrando por "ia"', async () => {
      const { body } = await a
        .con(a.http().get('/audit?accion=ia'), empresaA.admin.tokenAcceso)
        .expect(200);
      expect(body.eventos.length).toBeGreaterThanOrEqual(3);
      expect(body.eventos.every((e: { entidad: string }) => e.entidad === 'consumo_ia')).toBe(true);
    });
  });

  describe('consumo y aislamiento entre empresas', () => {
    it('GET /ia/consumo: el mes en curso de la empresa del token, por operación', async () => {
      const { body } = await consumo(empresaA.admin.tokenAcceso).expect(200);
      expect(body.periodo.zonaHoraria).toBe('America/Guayaquil');
      expect(body.peticiones).toBe(3);
      expect(body.tokensTotales).toBe(body.tokensEntrada + body.tokensSalida);
      expect(
        body.porOperacion.map((o: { operacion: string; peticiones: number }) => [o.operacion, o.peticiones]),
      ).toEqual([
        ['consultar', 1],
        ['analizar_documento', 1],
        ['redactar', 1],
        ['sintetizar_voz', 0],
      ]);
    });

    it('la empresa B no ve el consumo de A, y lo suyo no se suma a A', async () => {
      expect((await consumo(empresaB.admin.tokenAcceso).expect(200)).body.peticiones).toBe(0);
      await post('/ia/consultar', empresaB.admin.tokenAcceso, CUERPOS['/ia/consultar']).expect(200);
      expect((await consumo(empresaB.admin.tokenAcceso).expect(200)).body.peticiones).toBe(1);
      expect((await consumo(empresaA.admin.tokenAcceso).expect(200)).body.peticiones).toBe(3);
    });

    it('RLS: con el contexto de B, la API no lee ni agrega filas de A', async () => {
      const api = a.app.get(PrismaService);
      await comoPeticion({ tenantId: empresaB.id, usuarioId: empresaB.admin.usuario.id }, async () => {
        expect(await api.consumoIa.count({ where: { tenantId: empresaA.id } })).toBe(0);
        expect(await api.consumoIa.count({ where: { tenantId: empresaB.id } })).toBe(1);
        await expect(
          api.consumoIa.createMany({
            data: [
              {
                tenantId: empresaA.id,
                operacion: 'consultar',
                proveedor: 'x',
                modelo: 'x',
                tokensEntrada: 1,
                tokensSalida: 1,
                duracionMs: 1,
              },
            ],
          }),
        ).rejects.toThrow(/row-level security/);
      });
    });

    it('consumos_ia solo se agrega: ni la propia empresa lo cambia o lo borra', async () => {
      const api = a.app.get(PrismaService);
      await comoPeticion({ tenantId: empresaA.id, usuarioId: empresaA.admin.usuario.id }, async () => {
        await expect(
          api.consumoIa.updateMany({ where: { tenantId: empresaA.id }, data: { tokensSalida: 0 } }),
        ).rejects.toThrow(/permission denied/);
        await expect(
          api.consumoIa.deleteMany({ where: { tenantId: empresaA.id } }),
        ).rejects.toThrow(/permission denied/);
      });
    });
  });

  describe('RAG interno y búsqueda actualizada', () => {
    const nodo = (token: string, tipo: string, etiqueta: string, descripcion: string) =>
      a.con(a.http().post('/grafos/nodos'), token).send({ tipo, etiqueta, descripcion }).expect(201);

    beforeAll(async () => {
      // Una palabra rara que solo existe en el grafo de B.
      await nodo(
        empresaB.admin.tokenAcceso,
        'clausula',
        'Cláusula zarandajas',
        'Penalidad por incumplimiento de la entrega de zarandajas',
      );
      await nodo(
        empresaA.admin.tokenAcceso,
        'norma',
        'COGEP art. 256 apelación',
        'Término para apelar sentencias en procesos civiles.',
      );
    });

    it('cada empresa solo encuentra su grafo: A no ve el nodo de B aunque pregunte por él', async () => {
      const deA = await post('/ia/consultar', abogadoA.tokenAcceso, {
        consulta: '¿Qué dice la cláusula de zarandajas?',
      }).expect(200);
      expect(deA.body).toMatchObject({
        modo: 'rag_interno',
        fuentes: [],
        sugerirBusquedaActualizada: true,
      });
      expect(JSON.stringify(deA.body)).not.toContain('zarandajas');

      const deB = await post('/ia/consultar', empresaB.admin.tokenAcceso, {
        consulta: '¿Qué dice la cláusula de zarandajas?',
      }).expect(200);
      expect(deB.body).toMatchObject({
        modo: 'rag_interno',
        fuentes: [{ titulo: 'Cláusula zarandajas (clausula)', url: null, origen: 'bd_interna' }],
        sugerirBusquedaActualizada: false,
      });
    });

    it('encuentra sin tildes lo que se guardó con tildes', async () => {
      const { body } = await post('/ia/consultar', abogadoA.tokenAcceso, {
        consulta: 'plazo de apelacion en el cogep',
      }).expect(200);
      expect(body.fuentes).toEqual([
        { titulo: 'COGEP art. 256 apelación (norma)', url: null, origen: 'bd_interna' },
      ]);
    });

    it('buscarActualizado: modo busqueda_actualizada con fuentes web, y el consumo y la bitácora siguen sin texto', async () => {
      const persona = await a.miembroCon(empresaA, 'asistente_legal');
      const { body } = await post('/ia/consultar', persona.tokenAcceso, {
        consulta: CONSULTA_SENSIBLE,
        buscarActualizado: true,
      }).expect(200);
      expect(body).toMatchObject({
        respuesta: expect.any(String),
        advertenciaLegal: ADVERTENCIA_LEGAL,
        tokensUsados: expect.any(Number),
        modo: 'busqueda_actualizada',
        fuentes: [{ titulo: 'fuente-simulada.ec', url: 'https://fuente-simulada.ec/norma', origen: 'web' }],
        sugerirBusquedaActualizada: false,
      });
      const evento = await a.prisma.auditoria.findFirstOrThrow({
        where: { actorId: persona.usuario.id, accion: 'ia.consultar' },
      });
      expect(evento.detalle).toMatchObject({ modo: 'busqueda_actualizada' });
      expect(JSON.stringify(evento)).not.toContain('1712345678');
    });

    it('buscarActualizado tiene que ser booleano', async () => {
      const { body } = await post('/ia/consultar', abogadoA.tokenAcceso, {
        consulta: 'x',
        buscarActualizado: 'si',
      }).expect(400);
      expect(body.codigo).toBe('VALIDACION');
    });
  });

  describe('fallos del proveedor', () => {
    let servidor: Server;
    let url: string;
    /** Qué hace el proveedor falso en la próxima petición. */
    let modo: 'lento' | 'cuota' | 'saturado' | 'caido' = 'lento';

    beforeAll(async () => {
      servidor = createServer((peticion, respuesta) => {
        peticion.resume();
        if (modo === 'lento') {
          setTimeout(() => respuesta.writeHead(200).end('{}'), 3_000).unref();
        } else if (modo === 'cuota') {
          respuesta
            .writeHead(429, { 'content-type': 'application/json', 'retry-after': '30' })
            .end('{"error":{"message":"quota"}}');
        } else if (modo === 'saturado') {
          respuesta
            .writeHead(503, { 'content-type': 'application/json' })
            .end('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}');
        } else {
          respuesta
            .writeHead(500, { 'content-type': 'application/json' })
            .end('{"error":{"message":"boom"}}');
        }
      });
      await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo));
      url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
    });
    afterAll(async () => {
      servidor.closeAllConnections();
      await new Promise((listo) => servidor.close(listo));
    });

    /**
     * La app sigue igual; solo el proveedor pasa a ser el real contra el
     * servidor falso: el compatible con OpenAI o el nativo de Gemini.
     */
    async function conProveedorReal(tipo: 'openai' | 'gemini', fn: () => Promise<void>) {
      const proveedor = a.app.get<ProveedorIa>(PROVEEDOR_IA);
      const opciones = {
        apiKey: 'clave-falsa',
        baseUrl: url,
        modelo: 'modelo-falso',
        tiempoMaximoMs: 1_000,
      };
      const real =
        tipo === 'gemini' ? new ProveedorGemini(opciones) : new ProveedorOpenAiCompatible(opciones);
      const espia = jest
        .spyOn(proveedor, 'completar')
        .mockImplementation((p) => real.completar(p));
      try {
        await fn();
      } finally {
        espia.mockRestore();
      }
    }

    const CASOS = [
      ['no responde a tiempo', 'lento', 503, 'IA_NO_DISPONIBLE', undefined],
      ['cuota agotada (429)', 'cuota', 503, 'IA_CUOTA_AGOTADA', '30'],
      ['modelo saturado (503)', 'saturado', 503, 'IA_NO_DISPONIBLE', '10'],
      ['error del proveedor (500)', 'caido', 502, 'IA_ERROR_PROVEEDOR', undefined],
    ] as const;
    it.each(
      (['openai', 'gemini'] as const).flatMap((tipo) => CASOS.map((caso) => [tipo, ...caso] as const)),
    )('%s, %s → %s %s, sin registrar consumo', async (tipo, _caso, cual, estado, codigo, reintentar) => {
      modo = cual;
      const persona = await a.miembroCon(empresaA, 'asistente_legal');
      await conProveedorReal(tipo, async () => {
        const respuesta = await post('/ia/consultar', persona.tokenAcceso, {
          consulta: CONSULTA_SENSIBLE,
        }).expect(estado);
        expect(respuesta.body.codigo).toBe(codigo);
        expect(respuesta.headers['retry-after']).toBe(reintentar);
        // El mensaje es para la persona: sin detalles del proveedor.
        expect(JSON.stringify(respuesta.body)).not.toMatch(/quota|boom|clave-falsa/);
      });
      expect(await a.prisma.consumoIa.count({ where: { usuarioId: persona.usuario.id } })).toBe(0);
    });
  });

  describe('límite por minuto', () => {
    it('la persona que se pasa recibe 429 DEMASIADOS_INTENTOS con Retry-After', async () => {
      const persona = await a.miembroCon(empresaA, 'abogado', `Abogada ${randomUUID().slice(0, 4)}`);
      // IA_LIMITE_USUARIO_POR_MINUTO por defecto: 10.
      for (let i = 0; i < 10; i++) {
        await post('/ia/consultar', persona.tokenAcceso, { consulta: `Pregunta ${i}` }).expect(200);
      }
      const { body, headers } = await post('/ia/consultar', persona.tokenAcceso, {
        consulta: 'Una más',
      }).expect(429);
      expect(body.codigo).toBe('DEMASIADOS_INTENTOS');
      expect(Number(headers['retry-after'])).toBeGreaterThan(0);
      expect(await a.prisma.consumoIa.count({ where: { usuarioId: persona.usuario.id } })).toBe(10);
    });
  });
});
