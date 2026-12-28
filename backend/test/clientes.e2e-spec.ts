import { randomInt, randomUUID } from 'node:crypto';
import {
  conContextoBd,
  type ContextoBd,
  fijarContextoBd,
} from './../src/prisma/contexto-bd';
import { PrismaService } from './../src/prisma/prisma.service';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

// Clientes, versión mínima (docs/api/clientes.md): permisos por rol,
// validación de cédula y RUC, duplicados, bitácora sin datos personales y
// aislamiento entre empresas (API y RLS).

const DOMINIO = '@pruebas-clientes.leggal.test';

const comoPeticion = <T>(contexto: Partial<ContextoBd>, fn: () => Promise<T>) =>
  conContextoBd(async () => {
    fijarContextoBd(contexto);
    return await fn();
  });

/** Cédula de 10 dígitos con su verificador (módulo 10), provincia 17. */
function cedulaNueva(): string {
  const base = `17${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  const suma = base.split('').reduce((total, c, i) => {
    const producto = Number(c) * (i % 2 === 0 ? 2 : 1);
    return total + (producto > 9 ? producto - 9 : producto);
  }, 0);
  return `${base}${(10 - (suma % 10)) % 10}`;
}
const rucNuevo = () =>
  `179${String(randomInt(0, 10_000_000)).padStart(7, '0')}001`;

describe('Clientes: versión mínima (e2e)', () => {
  let a: AyudasEmpresa;
  let empresaA: Empresa;
  let empresaB: Empresa;
  let abogadoA: Sesion;
  let lectorA: Sesion;

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    empresaA = await a.empresaNueva('Estudio A (clientes)');
    empresaB = await a.empresaNueva('Estudio B (clientes)');
    abogadoA = await a.miembroCon(empresaA, 'abogado', 'Abogado de A');
    lectorA = await a.miembroCon(empresaA, 'solo_lectura', 'Lector de A');
  });
  afterAll(() => a.limpiarYCerrar());

  const post = (token: string, cuerpo: object) =>
    a.con(a.http().post('/clients'), token).send(cuerpo);
  const get = (ruta: string, token: string) => a.con(a.http().get(ruta), token);

  describe('acceso y permisos', () => {
    it('sin token: 401 en las 3 rutas', async () => {
      await a.http().get('/clients').expect(401);
      await a.http().get(`/clients/${randomUUID()}`).expect(401);
      await a.http().post('/clients').send({}).expect(401);
    });

    it('token sin empresa: 403 EMPRESA_NO_ELEGIDA', async () => {
      const sinEmpresa = await a.registrar('Persona sin empresa');
      const { body } = await get('/clients', sinEmpresa.tokenAcceso).expect(
        403,
      );
      expect(body.codigo).toBe('EMPRESA_NO_ELEGIDA');
    });

    it('Solo lectura lista, pero recibe 403 SIN_PERMISO al crear', async () => {
      await get('/clients', lectorA.tokenAcceso).expect(200);
      const { body } = await post(lectorA.tokenAcceso, {
        tipo: 'persona',
        nombre: 'Intruso',
        identificacion: cedulaNueva(),
      }).expect(403);
      expect(body.codigo).toBe('SIN_PERMISO');
      expect(
        await a.prisma.cliente.count({ where: { nombre: 'Intruso' } }),
      ).toBe(0);
    });
  });

  describe('validación (400 VALIDACION)', () => {
    it.each([
      [
        'cédula con verificador incorrecto',
        { tipo: 'persona', nombre: 'Ana', identificacion: '1710034064' },
        'identificacion',
      ],
      [
        'persona con un RUC',
        { tipo: 'persona', nombre: 'Ana', identificacion: '1790012345001' },
        'identificacion',
      ],
      [
        'RUC con provincia inválida',
        { tipo: 'empresa', nombre: 'Acme', identificacion: '9990012345001' },
        'identificacion',
      ],
      [
        'nombre vacío',
        { tipo: 'persona', nombre: '  ', identificacion: '1710034065' },
        'nombre',
      ],
      [
        'tipo desconocido',
        { tipo: 'otro', nombre: 'Ana', identificacion: '1710034065' },
        'tipo',
      ],
      [
        'tenantId en el cuerpo',
        {
          tipo: 'persona',
          nombre: 'Ana',
          identificacion: '1710034065',
          tenantId: randomUUID(),
        },
        null,
      ],
    ])('%s', async (_caso, cuerpo, campo) => {
      const { body } = await post(abogadoA.tokenAcceso, cuerpo).expect(400);
      expect(body.codigo).toBe('VALIDACION');
      if (campo) expect(body.campos).toHaveProperty(campo);
    });
  });

  describe('crear, listar y ver', () => {
    it('crea (201) con autor, deja la bitácora sin nombre ni identificación y no se repite (409)', async () => {
      const identificacion = cedulaNueva();
      const { body } = await post(abogadoA.tokenAcceso, {
        tipo: 'persona',
        nombre: '  María Pérez Ruiz ',
        identificacion,
      }).expect(201);
      expect(body.cliente).toEqual({
        id: expect.any(String),
        tipo: 'persona',
        nombre: 'María Pérez Ruiz',
        identificacion,
        creadoPor: { id: abogadoA.usuario.id, nombre: expect.any(String) },
        creadoEn: expect.any(String),
      });
      expect(body.cliente).not.toHaveProperty('tenantId');

      const [evento] = await a.auditoria('cliente.crear', body.cliente.id);
      expect(evento).toMatchObject({
        tenantId: empresaA.id,
        actorId: abogadoA.usuario.id,
        entidad: 'cliente',
      });
      const detalle = JSON.stringify(evento.detalle);
      expect(detalle).not.toContain('María');
      expect(detalle).not.toContain(identificacion);

      const repetido = await post(empresaA.admin.tokenAcceso, {
        tipo: 'persona',
        nombre: 'Otra persona',
        identificacion,
      }).expect(409);
      expect(repetido.body).toMatchObject({
        codigo: 'CLIENTE_EXISTENTE',
        campos: { identificacion: expect.any(String) },
      });
    });

    it('empresa con RUC; la misma identificación puede ser cliente de otra empresa', async () => {
      const ruc = rucNuevo();
      const deA = await post(abogadoA.tokenAcceso, {
        tipo: 'empresa',
        nombre: 'Constructora Andina S.A.',
        identificacion: ruc,
      }).expect(201);
      const deB = await post(empresaB.admin.tokenAcceso, {
        tipo: 'empresa',
        nombre: 'Constructora Andina S.A.',
        identificacion: ruc,
      }).expect(201);
      expect(deB.body.cliente.id).not.toBe(deA.body.cliente.id);
    });

    it('lista por nombre y busca por nombre o identificación', async () => {
      const cedula = cedulaNueva();
      await post(abogadoA.tokenAcceso, {
        tipo: 'persona',
        nombre: 'Zoila Buscable',
        identificacion: cedula,
      }).expect(201);
      const todos = (await get('/clients', lectorA.tokenAcceso).expect(200))
        .body.clientes as { nombre: string }[];
      const nombres = todos.map((c) => c.nombre);
      expect(nombres).toEqual(
        [...nombres].sort((x, y) => x.localeCompare(y, 'es')),
      );

      const porNombre = await get(
        '/clients?q=buscable',
        lectorA.tokenAcceso,
      ).expect(200);
      expect(
        porNombre.body.clientes.map((c: { nombre: string }) => c.nombre),
      ).toEqual(['Zoila Buscable']);
      const porCedula = await get(
        `/clients?q=${cedula.slice(0, 8)}`,
        lectorA.tokenAcceso,
      ).expect(200);
      expect(porCedula.body.clientes).toHaveLength(1);
      await get('/clients?otro=1', lectorA.tokenAcceso).expect(400);
    });

    it('la empresa B no lista ni ve los clientes de A (404)', async () => {
      const { body } = await post(abogadoA.tokenAcceso, {
        tipo: 'persona',
        nombre: 'Cliente Privado de A',
        identificacion: cedulaNueva(),
      }).expect(201);
      await get(`/clients/${body.cliente.id}`, lectorA.tokenAcceso).expect(200);

      const lista = await get('/clients', empresaB.admin.tokenAcceso).expect(
        200,
      );
      expect(
        lista.body.clientes.map((c: { id: string }) => c.id),
      ).not.toContain(body.cliente.id);
      const ajeno = await get(
        `/clients/${body.cliente.id}`,
        empresaB.admin.tokenAcceso,
      ).expect(404);
      expect(ajeno.body.codigo).toBe('NO_ENCONTRADO');
      await get('/clients/no-es-uuid', lectorA.tokenAcceso).expect(404);
    });
  });

  describe('RLS: aislamiento en PostgreSQL aunque el código fallara', () => {
    it('con el contexto de B, la API no lee, no cambia ni agrega clientes de A; sin contexto no ve ninguno', async () => {
      const api = a.app.get(PrismaService);
      const clienteA = await a.prisma.cliente.findFirstOrThrow({
        where: { tenantId: empresaA.id },
      });
      await comoPeticion(
        { tenantId: empresaB.id, usuarioId: empresaB.admin.usuario.id },
        async () => {
          expect(
            await api.cliente.count({ where: { tenantId: empresaA.id } }),
          ).toBe(0);
          expect(
            (
              await api.cliente.updateMany({
                where: { id: clienteA.id },
                data: { nombre: 'Cambiado por B' },
              })
            ).count,
          ).toBe(0);
          await expect(
            api.cliente.createMany({
              data: [
                {
                  tenantId: empresaA.id,
                  tipo: 'persona',
                  nombre: 'Plantado',
                  identificacion: cedulaNueva(),
                },
              ],
            }),
          ).rejects.toThrow(/row-level security/);
        },
      );
      expect(await api.cliente.count()).toBe(0);
      const intacto = await a.prisma.cliente.findUniqueOrThrow({
        where: { id: clienteA.id },
      });
      expect(intacto.nombre).toBe(clienteA.nombre);
    });

    it('la API no puede borrar clientes (sin GRANT DELETE)', async () => {
      const api = a.app.get(PrismaService);
      await expect(
        comoPeticion({ tenantId: empresaA.id }, () =>
          api.cliente.deleteMany({ where: { tenantId: empresaA.id } }),
        ),
      ).rejects.toThrow(/permission denied/);
    });
  });
});
