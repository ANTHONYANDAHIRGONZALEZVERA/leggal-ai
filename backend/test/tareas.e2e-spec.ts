import { randomUUID } from 'node:crypto';
import { TareasProgramadasService } from './../src/tareas/tareas-programadas.service';
import { AyudasEmpresa, type Empresa } from './ayudas-empresa';

// Tareas programadas (docs/api/tareas.md): disparo manual de la revisión del
// RAG (permisos y aislamiento entre empresas) y limpieza de sesiones y
// códigos vencidos. Las automáticas no corren aquí (CRON_HABILITADO apagado
// fuera de producción): se llama al servicio directamente.

const DOMINIO = '@pruebas-tareas.leggal.test';
const DIA_MS = 24 * 60 * 60 * 1000;

describe('Tareas programadas (e2e)', () => {
  let a: AyudasEmpresa;
  let empresaA: Empresa;
  let empresaB: Empresa;

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    empresaA = await a.empresaNueva('Estudio A (tareas)');
    empresaB = await a.empresaNueva('Estudio B (tareas)');
  });
  afterAll(() => a.limpiarYCerrar());

  const sincronizar = (token: string, cuerpo?: object) => {
    const peticion = a.con(a.http().post('/tasks/rag/sincronizar'), token);
    return cuerpo ? peticion.send(cuerpo) : peticion;
  };
  const nodo = (
    token: string,
    tipo: string,
    etiqueta: string,
    descripcion?: string,
  ) =>
    a
      .con(a.http().post('/grafos/nodos'), token)
      .send({ tipo, etiqueta, ...(descripcion && { descripcion }) })
      .expect(201);

  describe('POST /tasks/rag/sincronizar', () => {
    it('sin token: 401', async () => {
      await a.http().post('/tasks/rag/sincronizar').expect(401);
    });

    it('token sin empresa: 403 EMPRESA_NO_ELEGIDA', async () => {
      const sinEmpresa = await a.registrar();
      const { body } = await sincronizar(sinEmpresa.tokenAcceso).expect(403);
      expect(body.codigo).toBe('EMPRESA_NO_ELEGIDA');
    });

    it('alcance que no es "propio" ni "empresa": 400 VALIDACION', async () => {
      const { body } = await sincronizar(empresaA.admin.tokenAcceso, {
        alcance: 'todo',
      }).expect(400);
      expect(body).toMatchObject({
        codigo: 'VALIDACION',
        campos: { alcance: 'El alcance es "propio" o "empresa"' },
      });
    });

    it('solo revisa la empresa del token: cuenta y rellena sus nodos, nunca los de otra', async () => {
      await nodo(
        empresaA.admin.tokenAcceso,
        'norma',
        'COGEP art. 256',
        'Plazo de apelación',
      );
      await nodo(empresaA.admin.tokenAcceso, 'riesgo', 'Multa por mora');
      const deB = (
        await nodo(empresaB.admin.tokenAcceso, 'norma', 'Norma secreta de B')
      ).body.nodo;
      // A un nodo de cada empresa se le borra el texto de búsqueda (como tras
      // una restauración con el trigger apagado). Cambiar solo "busqueda" no
      // dispara el trigger, que mira la etiqueta y la descripción.
      await a.prisma.$executeRaw`UPDATE nodos_grafo SET busqueda = NULL
        WHERE tenant_id IN (${empresaA.id}::uuid, ${empresaB.id}::uuid) AND etiqueta IN ('Multa por mora', 'Norma secreta de B')`;

      const { body } = await sincronizar(empresaA.admin.tokenAcceso).expect(
        200,
      );
      expect(body).toMatchObject({
        ejecutadoEn: expect.any(String),
        duracionMs: expect.any(Number),
        alcance: 'empresa',
        estructura: { trigger: true, indice: true, diccionario: true },
        empresa: {
          nodos: 2,
          conDescripcion: 1,
          reindexados: 1,
          porTipo: [
            { tipo: 'norma', nodos: 1 },
            { tipo: 'riesgo', nodos: 1 },
          ],
        },
      });
      // Nada de B en la respuesta, y su nodo sigue sin texto: no se tocó.
      expect(JSON.stringify(body)).not.toContain('secreta');
      const [filaB] = await a.prisma.$queryRaw<{ sinTexto: boolean }[]>`
        SELECT busqueda IS NULL AS "sinTexto" FROM nodos_grafo WHERE id = ${deB.id}::uuid`;
      expect(filaB.sinTexto).toBe(true);

      // El evento queda en la bitácora de A, solo con cifras; B no recibe nada.
      const eventos = await a.prisma.auditoria.findMany({
        where: {
          accion: 'tareas.rag_sincronizar',
          tenantId: { in: [empresaA.id, empresaB.id] },
        },
      });
      expect(eventos.map((e) => e.tenantId)).toEqual([empresaA.id]);
      expect(eventos[0]).toMatchObject({
        actorId: empresaA.admin.usuario.id,
        detalle: expect.objectContaining({ alcance: 'empresa' }),
      });
      expect(JSON.stringify(eventos[0].detalle)).not.toMatch(/COGEP|Multa/);
    });

    it('sin Administración: solo sus nodos de su empresa, aunque pida "empresa"; la segunda vez espera (429)', async () => {
      // Empresas propias: los nodos de la prueba anterior no cuentan aquí.
      const empresaC = await a.empresaNueva('Estudio C (tareas)');
      const empresaD = await a.empresaNueva('Estudio D (tareas)');
      const abogadaC = await a.miembroCon(empresaC, 'abogado', 'Abogada de C');
      await nodo(empresaC.admin.tokenAcceso, 'norma', 'Nodo del admin de C');
      await nodo(
        abogadaC.tokenAcceso,
        'riesgo',
        'Riesgo de la abogada',
        'Con texto',
      );
      await nodo(abogadaC.tokenAcceso, 'norma', 'Norma de la abogada');
      await nodo(empresaD.admin.tokenAcceso, 'norma', 'Nodo de D');
      // Su nodo sin texto de búsqueda se rellena; el del admin, no.
      await a.prisma.$executeRaw`UPDATE nodos_grafo SET busqueda = NULL
        WHERE tenant_id = ${empresaC.id}::uuid AND etiqueta IN ('Norma de la abogada', 'Nodo del admin de C')`;

      const { body } = await sincronizar(abogadaC.tokenAcceso, {
        alcance: 'empresa',
      }).expect(200);
      expect(body).toMatchObject({
        alcance: 'propio',
        estructura: null,
        empresa: {
          nodos: 2,
          conDescripcion: 1,
          reindexados: 1,
          porTipo: [
            { tipo: 'norma', nodos: 1 },
            { tipo: 'riesgo', nodos: 1 },
          ],
        },
      });
      const filas = await a.prisma.$queryRaw<
        { etiqueta: string; sinTexto: boolean }[]
      >`SELECT etiqueta, busqueda IS NULL AS "sinTexto" FROM nodos_grafo
        WHERE tenant_id = ${empresaC.id}::uuid ORDER BY etiqueta`;
      expect(filas).toEqual([
        { etiqueta: 'Nodo del admin de C', sinTexto: true },
        { etiqueta: 'Norma de la abogada', sinTexto: false },
        { etiqueta: 'Riesgo de la abogada', sinTexto: false },
      ]);
      // Los nodos quedaron con su autor.
      const autores = await a.prisma.nodoGrafo.findMany({
        where: { tenantId: empresaC.id },
        select: { etiqueta: true, creadoPorId: true },
        orderBy: { etiqueta: 'asc' },
      });
      expect(autores.map((n) => n.creadoPorId)).toEqual([
        empresaC.admin.usuario.id,
        abogadaC.usuario.id,
        abogadaC.usuario.id,
      ]);

      // Antes de 5 minutos: 429 con Retry-After, sin tocar la base.
      const { body: espera, headers } = await sincronizar(
        abogadaC.tokenAcceso,
      ).expect(429);
      expect(espera.codigo).toBe('SINCRONIZACION_RECIENTE');
      expect(Number(headers['retry-after'])).toBeGreaterThan(0);
      expect(Number(headers['retry-after'])).toBeLessThanOrEqual(300);

      // El evento de la bitácora dice el alcance; solo uno (el 429 no deja).
      const eventos = await a.prisma.auditoria.findMany({
        where: { accion: 'tareas.rag_sincronizar', tenantId: empresaC.id },
      });
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({
        actorId: abogadaC.usuario.id,
        detalle: expect.objectContaining({ alcance: 'propio', nodos: 2 }),
      });

      // El Administrador no espera y puede pedir toda la empresa.
      const { body: deAdmin } = await sincronizar(
        empresaC.admin.tokenAcceso,
      ).expect(200);
      expect(deAdmin).toMatchObject({
        alcance: 'empresa',
        empresa: { nodos: 3, reindexados: 1 },
      });
      // Y D no se tocó.
      expect(JSON.stringify(deAdmin)).not.toContain('Nodo de D');
    });
  });

  describe('limpieza de vencidos', () => {
    it('borra sesiones vencidas o cerradas hace más de 30 días y códigos vencidos hace más de un día; deja el resto', async () => {
      const persona = await a.registrar('Persona Limpieza');
      const ahora = Date.now();
      const sesion = (dias: { vence: number; revocada?: number }) =>
        a.prisma.sesion.create({
          data: {
            familiaId: randomUUID(),
            usuarioId: persona.usuario.id,
            hashRefresco: `prueba-limpieza-${randomUUID()}`,
            dispositivo: { plataforma: 'web' },
            venceEn: new Date(ahora + dias.vence * DIA_MS),
            revocadoEn:
              dias.revocada === undefined
                ? null
                : new Date(ahora + dias.revocada * DIA_MS),
          },
          select: { id: true },
        });
      const vieja = await sesion({ vence: -40 });
      const cerradaVieja = await sesion({ vence: 10, revocada: -31 });
      const vencidaReciente = await sesion({ vence: -10 });
      const cerradaReciente = await sesion({ vence: 10, revocada: -1 });
      const codigo = (horas: number) =>
        a.prisma.codigoVerificacion.create({
          data: {
            usuarioId: persona.usuario.id,
            tipo: 'verificar_correo',
            hashCodigo: 'x',
            venceEn: new Date(ahora + horas * 60 * 60 * 1000),
          },
          select: { id: true },
        });
      const codigoViejo = await codigo(-48);
      const codigoReciente = await codigo(-1);

      const resultado = await a.app
        .get(TareasProgramadasService)
        .limpiarVencidos();
      expect(resultado?.sesiones).toBeGreaterThanOrEqual(2);
      expect(resultado?.codigos).toBeGreaterThanOrEqual(1);

      const sesiones = await a.prisma.sesion.findMany({
        where: {
          usuarioId: persona.usuario.id,
          hashRefresco: { startsWith: 'prueba-limpieza-' },
        },
        select: { id: true },
      });
      const quedan = sesiones.map((s) => s.id);
      expect(quedan).not.toContain(vieja.id);
      expect(quedan).not.toContain(cerradaVieja.id);
      expect(quedan).toEqual(
        expect.arrayContaining([vencidaReciente.id, cerradaReciente.id]),
      );

      const codigos = await a.prisma.codigoVerificacion.findMany({
        where: { id: { in: [codigoViejo.id, codigoReciente.id] } },
        select: { id: true },
      });
      expect(codigos.map((c) => c.id)).toEqual([codigoReciente.id]);
    });

    it('la sesión con la que se inició sesión sigue sirviendo después de limpiar', async () => {
      const persona = await a.registrar('Persona Activa');
      await a.app.get(TareasProgramadasService).limpiarVencidos();
      await a.con(a.http().get('/auth/me'), persona.tokenAcceso).expect(200);
    });
  });
});
