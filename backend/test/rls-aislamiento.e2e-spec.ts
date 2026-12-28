import type { PrismaClient } from './../src/generated/prisma/client';
import {
  type ContextoBd,
  conContextoBd,
  fijarContextoBd,
} from './../src/prisma/contexto-bd';
import { PrismaService, SIN_LOTES } from './../src/prisma/prisma.service';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

// B37: el aislamiento entre empresas lo garantiza PostgreSQL (RLS, B36), no
// solo los filtros del código. Las consultas van **directo** al cliente de la
// API (PrismaService, rol leggal_api), sin pasar por los controladores ni
// por sus filtros por tenant_id: lo que se ve aquí es lo que PostgreSQL deja
// pasar. Los datos se preparan con la API real y se revisan con bdAdmin().

const DOMINIO = '@pruebas-b37.leggal.test';

/**
 * Corre `fn` como si fuera una petición con ese contexto de RLS. El await
 * va adentro: una consulta de Prisma no se ejecuta al crearla sino al
 * esperarla, y el contexto es el del momento en que se espera.
 */
const comoPeticion = <T>(
  contexto: Partial<ContextoBd>,
  fn: () => Promise<T>,
): Promise<T> =>
  conContextoBd(async () => {
    fijarContextoBd(contexto);
    return await fn();
  });

describe('B37: aislamiento entre empresas con RLS (e2e)', () => {
  let a: AyudasEmpresa;
  let api: PrismaService;
  let admin: PrismaClient;

  let empresaA: Empresa;
  let empresaB: Empresa;
  /** Abogada de A, sin relación con B. */
  let abogadaA: Sesion & { membresiaId: string };
  /** Las dos empresas de prueba: los conteos se limitan a ellas. */
  let nuestras: { tenantId: { in: string[] } };

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    api = a.app.get(PrismaService);
    admin = a.prisma;
    empresaA = await a.empresaNueva('Estudio A (RLS)');
    empresaB = await a.empresaNueva('Estudio B (RLS)');
    abogadaA = await a.miembroCon(empresaA, 'abogado', 'Abogada de A');
    // Un código vigente en cada empresa (invitaciones) y eventos en la
    // bitácora de las dos (los dejan la API al crear y canjear).
    await a.generar(empresaA);
    await a.generar(empresaB);
    nuestras = { tenantId: { in: [empresaA.id, empresaB.id] } };
  });
  afterAll(() => a.limpiarYCerrar());

  /** Lo que hay en cada tabla de las dos empresas, visto sin RLS. */
  const totalesAdmin = async () => ({
    roles: await admin.rol.count({ where: nuestras }),
    rolPermisos: await admin.rolPermiso.count({ where: nuestras }),
    membresias: await admin.membresia.count({ where: nuestras }),
    invitaciones: await admin.invitacion.count({ where: nuestras }),
    auditoria: await admin.auditoria.count({ where: nuestras }),
  });

  /** Lo mismo, visto por la API (con RLS). */
  const totalesApi = async () => ({
    roles: await api.rol.count({ where: nuestras }),
    rolPermisos: await api.rolPermiso.count({ where: nuestras }),
    membresias: await api.membresia.count({ where: nuestras }),
    invitaciones: await api.invitacion.count({ where: nuestras }),
    auditoria: await api.auditoria.count({ where: nuestras }),
  });

  describe('La conexión de la API', () => {
    it('trabaja con el rol leggal_api: no es superusuario ni se salta RLS', async () => {
      const [fila] = await api.$queryRaw<
        { usuario: string; superusuario: boolean; saltaRls: boolean }[]
      >`SELECT current_user AS usuario, r.rolsuper AS superusuario, r.rolbypassrls AS "saltaRls"
        FROM pg_roles r WHERE r.rolname = current_user`;
      expect(fila).toEqual({
        usuario: 'leggal_api',
        superusuario: false,
        saltaRls: false,
      });
    });

    it('las nueve tablas con tenant_id tienen RLS activado y forzado', async () => {
      const tablas = await admin.$queryRaw<
        { tabla: string; activa: boolean; forzada: boolean }[]
      >`SELECT relname AS tabla, relrowsecurity AS activa, relforcerowsecurity AS forzada
        FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
          AND relrowsecurity ORDER BY relname`;
      expect(tablas).toEqual(
        [
          'aristas_grafo',
          'auditoria',
          'clientes',
          'consumos_ia',
          'invitaciones',
          'membresias',
          'nodos_grafo',
          'rol_permisos',
          'roles',
        ].map((tabla) => ({ tabla, activa: true, forzada: true })),
      );
    });

    it('los lotes $transaction([...]) se rechazan: perderían el contexto', () => {
      expect(() =>
        api.$transaction([api.rol.count(), api.membresia.count()]),
      ).toThrow(SIN_LOTES);
    });
  });

  describe('a) Sin contexto (sin app.tenant_id): 0 filas y nada se escribe', () => {
    it('hay datos de las dos empresas, pero la API no ve ninguno', async () => {
      const reales = await totalesAdmin();
      for (const cantidad of Object.values(reales)) {
        expect(cantidad).toBeGreaterThan(0);
      }
      const vacios = {
        roles: 0,
        rolPermisos: 0,
        membresias: 0,
        invitaciones: 0,
        auditoria: 0,
      };
      // Fuera de una petición y dentro de una con el contexto vacío.
      expect(await totalesApi()).toEqual(vacios);
      expect(await comoPeticion({}, totalesApi)).toEqual(vacios);
    });

    it('tampoco con SQL crudo, ni dentro de una transacción', async () => {
      const [fila] = await api.$queryRaw<{ total: bigint }[]>`
        SELECT count(*) AS total FROM membresias
        WHERE tenant_id IN (${empresaA.id}::uuid, ${empresaB.id}::uuid)`;
      expect(Number(fila.total)).toBe(0);
      expect(
        await api.$transaction((tx) => tx.membresia.count({ where: nuestras })),
      ).toBe(0);
    });

    it('crear, actualizar y borrar quedan bloqueados', async () => {
      const antes = await totalesAdmin();
      await expect(
        api.rol.create({
          data: { tenantId: empresaA.id, nombre: 'Intruso sin contexto' },
        }),
      ).rejects.toThrow(/row-level security/);
      await expect(
        api.auditoria.createMany({
          data: { tenantId: empresaA.id, accion: 'prueba.intruso' },
        }),
      ).rejects.toThrow(/row-level security/);
      expect(
        await api.membresia.updateMany({
          where: nuestras,
          data: { estado: 'suspendida' },
        }),
      ).toEqual({ count: 0 });
      expect(await api.invitacion.deleteMany({ where: nuestras })).toEqual({
        count: 0,
      });
      expect(await api.rolPermiso.deleteMany({ where: nuestras })).toEqual({
        count: 0,
      });
      expect(await totalesAdmin()).toEqual(antes);
    });
  });

  describe('b) Desde la empresa A, la empresa B no existe (aunque falte el filtro)', () => {
    const comoA = <T>(fn: () => Promise<T>) =>
      comoPeticion({ tenantId: empresaA.id }, fn);

    it('consultas sin filtro por tenant_id devuelven solo filas de A', async () => {
      const filas = await comoA(async () => ({
        roles: await api.rol.findMany({ where: nuestras }),
        rolPermisos: await api.rolPermiso.findMany({ where: nuestras }),
        membresias: await api.membresia.findMany({ where: nuestras }),
        invitaciones: await api.invitacion.findMany({ where: nuestras }),
        auditoria: await api.auditoria.findMany({ where: nuestras }),
      }));
      for (const lista of Object.values(filas)) {
        expect(lista.length).toBeGreaterThan(0);
        expect(new Set(lista.map((f) => f.tenantId))).toEqual(
          new Set([empresaA.id]),
        );
      }
    });

    it('una fila de B buscada por su id: no está', async () => {
      const [rolB, membresiaB, invitacionB] = await Promise.all([
        admin.rol.findFirstOrThrow({ where: { tenantId: empresaB.id } }),
        admin.membresia.findFirstOrThrow({ where: { tenantId: empresaB.id } }),
        admin.invitacion.findFirstOrThrow({ where: { tenantId: empresaB.id } }),
      ]);
      await comoA(async () => {
        expect(await api.rol.findUnique({ where: { id: rolB.id } })).toBeNull();
        expect(
          await api.membresia.findUnique({ where: { id: membresiaB.id } }),
        ).toBeNull();
        expect(
          await api.invitacion.findUnique({ where: { id: invitacionB.id } }),
        ).toBeNull();
        // Ni por la relación: el include tampoco trae filas de B.
        const empresa = await api.empresa.findUniqueOrThrow({
          where: { id: empresaB.id },
          include: { roles: true, membresias: true, invitaciones: true },
        });
        expect(empresa.roles).toEqual([]);
        expect(empresa.membresias).toEqual([]);
        expect(empresa.invitaciones).toEqual([]);
      });
    });

    it('actualizar o borrar filas de B no afecta nada', async () => {
      const antes = await totalesAdmin();
      const membresiaB = await admin.membresia.findFirstOrThrow({
        where: { tenantId: empresaB.id },
      });
      await comoA(async () => {
        expect(
          await api.membresia.updateMany({
            where: { tenantId: empresaB.id },
            data: { estado: 'suspendida' },
          }),
        ).toEqual({ count: 0 });
        // update de una sola fila: Prisma no la encuentra (P2025).
        await expect(
          api.membresia.update({
            where: { id: membresiaB.id },
            data: { estado: 'suspendida' },
          }),
        ).rejects.toMatchObject({ code: 'P2025' });
        expect(
          await api.invitacion.deleteMany({
            where: { tenantId: empresaB.id },
          }),
        ).toEqual({ count: 0 });
        expect(
          await api.rolPermiso.updateMany({
            where: { tenantId: empresaB.id },
            data: { nivel: 'editar' },
          }),
        ).toEqual({ count: 0 });
        // Con SQL crudo y sin WHERE: solo toca las filas de A (ninguna de B).
        await api.$executeRaw`UPDATE invitaciones SET usos = usos WHERE tenant_id = ${empresaB.id}::uuid`;
      });
      expect(await totalesAdmin()).toEqual(antes);
      expect(
        (
          await admin.membresia.findUniqueOrThrow({
            where: { id: membresiaB.id },
          })
        ).estado,
      ).toBe(membresiaB.estado);
    });

    it('no puede crear filas en B ni pasar una fila suya a B', async () => {
      await comoA(async () => {
        await expect(
          api.rol.create({
            data: { tenantId: empresaB.id, nombre: 'Intruso desde A' },
          }),
        ).rejects.toThrow(/row-level security/);
        await expect(
          api.auditoria.createMany({
            data: { tenantId: empresaB.id, accion: 'prueba.intruso' },
          }),
        ).rejects.toThrow(/row-level security/);
        // WITH CHECK: la fila resultante también tiene que ser de A.
        await expect(
          api.$executeRaw`UPDATE invitaciones SET tenant_id = ${empresaB.id}::uuid WHERE tenant_id = ${empresaA.id}::uuid`,
        ).rejects.toThrow(/row-level security|violates/);
      });
    });

    it('lo mismo dentro de una transacción', async () => {
      const visibles = await comoA(() =>
        api.$transaction((tx) =>
          tx.membresia.findMany({
            where: nuestras,
            select: { tenantId: true },
          }),
        ),
      );
      expect(visibles.length).toBeGreaterThan(0);
      expect(visibles.every((m) => m.tenantId === empresaA.id)).toBe(true);
    });

    it('la bitácora solo se agrega: ni la propia empresa la cambia o la borra', async () => {
      await comoA(async () => {
        await expect(
          api.auditoria.updateMany({
            where: { tenantId: empresaA.id },
            data: { accion: 'alterada' },
          }),
        ).rejects.toThrow(/permission denied/);
        await expect(
          api.auditoria.deleteMany({ where: { tenantId: empresaA.id } }),
        ).rejects.toThrow(/permission denied/);
      });
    });

    it('la empresa no queda pegada a la conexión: dos peticiones a la vez, cada una ve la suya', async () => {
      const contar = (tenantId: string | null) =>
        comoPeticion({ tenantId }, async () => {
          const filas = await api.membresia.findMany({
            where: nuestras,
            select: { tenantId: true },
          });
          return new Set(filas.map((f) => f.tenantId));
        });
      // Muchas a la vez, mezcladas: el pool reparte las mismas conexiones.
      const resultados = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          contar([empresaA.id, empresaB.id, null][i % 3]),
        ),
      );
      resultados.forEach((vistas, i) => {
        const esperada = [empresaA.id, empresaB.id, null][i % 3];
        expect([...vistas]).toEqual(esperada ? [esperada] : []);
      });
    });
  });

  describe('Las excepciones solo abren lo justo', () => {
    it('con solo la persona (antes de elegir empresa): sus membresías y sus roles, nada más', async () => {
      const visto = await comoPeticion(
        { usuarioId: abogadaA.usuario.id },
        async () => ({
          membresias: await api.membresia.findMany({ where: nuestras }),
          roles: await api.rol.findMany({ where: nuestras }),
          rolPermisos: await api.rolPermiso.count({ where: nuestras }),
          invitaciones: await api.invitacion.count({ where: nuestras }),
          auditoria: await api.auditoria.count({ where: nuestras }),
          // Leer la suya no es poder escribirla.
          cambiadas: await api.membresia.updateMany({
            where: { usuarioId: abogadaA.usuario.id },
            data: { estado: 'activa' },
          }),
        }),
      );
      expect(visto.membresias.map((m) => m.id)).toEqual([abogadaA.membresiaId]);
      expect(visto.roles.map((r) => r.id)).toEqual([visto.membresias[0].rolId]);
      expect(visto).toMatchObject({
        rolPermisos: 0,
        invitaciones: 0,
        auditoria: 0,
        cambiadas: { count: 0 },
      });
    });

    it('con el hash de un código: esa invitación y su rol, y ninguna otra de la empresa', async () => {
      const [invitacion] = await admin.invitacion.findMany({
        where: { tenantId: empresaB.id },
        orderBy: { creadoEn: 'asc' },
      });
      // Otra invitación en B, que no debe verse.
      await a.generar(empresaB);
      const visto = await comoPeticion(
        { hashInvitacion: invitacion.hashCodigo },
        async () => ({
          invitaciones: await api.invitacion.findMany({ where: nuestras }),
          roles: await api.rol.findMany({ where: nuestras }),
          membresias: await api.membresia.count({ where: nuestras }),
          usos: await api.invitacion.updateMany({
            where: { id: invitacion.id },
            data: { usos: { increment: 1 } },
          }),
        }),
      );
      expect(visto.invitaciones.map((i) => i.id)).toEqual([invitacion.id]);
      expect(visto.roles.map((r) => r.id)).toEqual([invitacion.rolId]);
      expect(visto).toMatchObject({ membresias: 0, usos: { count: 0 } });
    });

    it('la persona ve sus eventos sin empresa, no los de otras personas', async () => {
      const propios = await comoPeticion(
        { usuarioId: abogadaA.usuario.id },
        () => api.auditoria.findMany({ where: { tenantId: null } }),
      );
      expect(propios.length).toBeGreaterThan(0);
      expect(propios.every((e) => e.actorId === abogadaA.usuario.id)).toBe(
        true,
      );
    });
  });

  describe('c) Los flujos que cruzan empresas siguen funcionando', () => {
    const http = () => a.http();
    const con = (p: Parameters<AyudasEmpresa['con']>[0], token: string) =>
      a.con(p, token);

    it('registro, login, Mis empresas, código, solicitudes, cambio de empresa, permisos y bitácora', async () => {
      const persona = await a.registrar('Persona que cruza');
      const { body: login } = await http()
        .post('/auth/login')
        .send({
          correo: persona.usuario.correo,
          contrasena: 'Lunes.Claro.2026',
        })
        .expect(200);

      // Entra a A con acceso inmediato y pide entrar a B (con aprobación).
      const codigoA = await a.generar(empresaA, { requiereAprobacion: false });
      const codigoB = await a.generar(empresaB);
      await con(http().post('/invitations/preview'), login.tokenAcceso)
        .send({ codigo: codigoB.codigo })
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({
            empresa: { id: empresaB.id },
            rol: { codigo: 'abogado' },
          }),
        );
      const { sesion: enA } = await a.canjear(codigoA.codigo, login);
      const { solicitudId } = await a.canjear(codigoB.codigo, login);

      // Mis empresas: A activa y B en espera, cada una con su rol.
      const { body: yo } = await con(
        http().get('/auth/me'),
        enA!.tokenAcceso,
      ).expect(200);
      expect(
        yo.empresas.map((e: { id: string; estadoMembresia: string }) => [
          e.id,
          e.estadoMembresia,
        ]),
      ).toEqual(
        expect.arrayContaining([
          [empresaA.id, 'activa'],
          [empresaB.id, 'en_espera'],
        ]),
      );
      const { body: mias } = await con(
        http().get('/join-requests/me'),
        enA!.tokenAcceso,
      ).expect(200);
      expect(mias.solicitudes).toHaveLength(2);

      // B aprueba desde su empresa; la persona cambia a B y el guard de
      // permisos la deja ver la lista de miembros de B (no la de A).
      await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresaB.admin.tokenAcceso,
      )
        // Como Administradora: así puede ver la lista de miembros de B.
        .send({ rolId: await a.rolId(empresaB.id, 'administrador') })
        .expect(200);
      const { body: enB } = await con(
        http().post('/auth/switch-tenant'),
        enA!.tokenAcceso,
      )
        .send({ empresaId: empresaB.id })
        .expect(200);
      const { body: miembrosB } = await con(
        http().get('/members'),
        enB.tokenAcceso,
      ).expect(200);
      expect(
        miembrosB.miembros.map(
          (m: { usuario: { id: string } }) => m.usuario.id,
        ),
      ).toContain(persona.usuario.id);

      // La bitácora de B (con su Administrador) muestra el canje de B y nada de A.
      const { body: bitacora } = await con(
        http().get('/audit'),
        empresaB.admin.tokenAcceso,
      ).expect(200);
      const acciones = bitacora.eventos.map(
        (e: { accion: string }) => e.accion,
      );
      expect(acciones).toEqual(
        expect.arrayContaining(['empresa.crear', 'invitacion.canjear']),
      );
      const enBitacoraA = await admin.auditoria.findMany({
        where: { tenantId: empresaA.id },
        select: { id: true },
      });
      const idsB = new Set(bitacora.eventos.map((e: { id: string }) => e.id));
      expect(enBitacoraA.some((e) => idsB.has(e.id))).toBe(false);
    });

    it('cancelar una solicitud propia en otra empresa', async () => {
      const persona = await a.registrar();
      const codigo = await a.generar(empresaB);
      const { solicitudId } = await a.canjear(codigo.codigo, persona);
      await con(
        http().delete(`/join-requests/me/${solicitudId}`),
        persona.tokenAcceso,
      ).expect(204);
      const fila = await admin.membresia.findUniqueOrThrow({
        where: { id: solicitudId },
      });
      expect(fila.estado).toBe('cancelada');
    });

    it('crear una empresa deja sus roles, su matriz y su Administrador', async () => {
      const nueva = await a.empresaNueva('Estudio C (RLS)');
      expect(await admin.rol.count({ where: { tenantId: nueva.id } })).toBe(5);
      expect(
        await admin.membresia.count({
          where: { tenantId: nueva.id, estado: 'activa' },
        }),
      ).toBe(1);
    });

    it('foto de perfil y avisos push (sin empresa) siguen funcionando', async () => {
      const persona = await a.registrar();
      const jpeg = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
        Buffer.from('JFIF'),
        Buffer.alloc(64, 1),
      ]);
      await con(http().post('/users/me/avatar'), persona.tokenAcceso)
        .attach('foto', jpeg, {
          filename: 'foto.jpg',
          contentType: 'image/jpeg',
        })
        .expect(200);
      await con(http().post('/users/me/push-tokens'), persona.tokenAcceso)
        .send({
          token: `ExponentPushToken[rls-${persona.usuario.id}]`,
          plataforma: 'android',
        })
        .expect(204);
      const eventos = await admin.auditoria.findMany({
        where: { actorId: persona.usuario.id, accion: 'usuario.cambiar_foto' },
      });
      expect(eventos).toHaveLength(1);
      expect(eventos[0].tenantId).toBeNull();
    });

    it('un login fallido sin cuenta queda en la bitácora (sin empresa ni persona)', async () => {
      const desde = new Date();
      await http()
        .post('/auth/login')
        .send({
          correo: `nadie.${Date.now()}${DOMINIO}`,
          contrasena: 'Lunes.Claro.2026',
        })
        .expect(401);
      // Sin RETURNING (createMany): la API no necesita poder leer la fila.
      const filas = await admin.auditoria.findMany({
        where: {
          accion: 'auth.login_fallido',
          actorId: null,
          creadoEn: { gte: desde },
        },
      });
      expect(filas.length).toBeGreaterThan(0);
    });
  });
});
