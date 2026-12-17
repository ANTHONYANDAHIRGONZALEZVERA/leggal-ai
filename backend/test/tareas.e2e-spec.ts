import { randomUUID } from 'node:crypto';
import { TareasProgramadasService } from './../src/tareas/tareas-programadas.service';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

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
  let abogadoA: Sesion;

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    empresaA = await a.empresaNueva('Estudio A (tareas)');
    empresaB = await a.empresaNueva('Estudio B (tareas)');
    abogadoA = await a.miembroCon(empresaA, 'abogado', 'Abogado de A');
  });
  afterAll(() => a.limpiarYCerrar());

  const sincronizar = (token: string) =>
    a.con(a.http().post('/tasks/rag/sincronizar'), token);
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

    it('pide Administración en "editar": el abogado recibe 403 SIN_PERMISO', async () => {
      const { body } = await sincronizar(abogadoA.tokenAcceso).expect(403);
      expect(body.codigo).toBe('SIN_PERMISO');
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
      expect(eventos[0]).toMatchObject({ actorId: empresaA.admin.usuario.id });
      expect(JSON.stringify(eventos[0].detalle)).not.toMatch(/COGEP|Multa/);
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
