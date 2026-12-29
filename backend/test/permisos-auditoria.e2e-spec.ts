import { randomUUID } from 'node:crypto';
import { claveCache } from './../src/permisos/cache-permisos';
import type { PrismaClient } from './../src/generated/prisma/client';
import { RedisService } from './../src/redis/redis.service';
import { AyudasEmpresa, type Empresa } from './ayudas-empresa';

// B43 (caché de permisos en Redis), B44 (permisos por rol) y B46/B47
// (eventos y GET /audit) contra el PostgreSQL y el Redis de docker compose.
// Todo cuelga de correos @pruebas-b43.leggal.test y se borra al terminar.
const DOMINIO = '@pruebas-b43.leggal.test';
const OKHTTP = 'okhttp/4.12.0';

interface PermisoApi {
  modulo: string;
  nivel: string;
  niveles: string[];
}
interface RolApi {
  id: string;
  codigo: string | null;
  nombre: string;
  esSistema: boolean;
  miembros: number;
  permisos: PermisoApi[];
}
interface EventoApi {
  id: string;
  accion: string;
  entidad: string | null;
  entidadId: string | null;
  actor: { id: string; nombre: string } | null;
  dispositivo: Record<string, unknown> | null;
  detalle: Record<string, unknown>;
  ip: string | null;
  creadoEn: string;
}

describe('Permisos por rol, caché y bitácora (e2e)', () => {
  let a: AyudasEmpresa;
  let prisma: PrismaClient;

  const get = (ruta: string, token: string) => a.con(a.http().get(ruta), token);
  const patch = (ruta: string, token: string) =>
    a.con(a.http().patch(ruta), token);
  const nivelDe = (rol: RolApi, modulo: string) =>
    rol.permisos.find((p) => p.modulo === modulo)!;

  async function rolesDe(empresa: Empresa): Promise<RolApi[]> {
    const { body } = await get('/roles', empresa.admin.tokenAcceso).expect(200);
    return body.roles as RolApi[];
  }

  async function bitacora(
    empresa: Empresa,
    consulta = '',
  ): Promise<{ eventos: EventoApi[]; siguiente: string | null }> {
    const { body } = await get(
      `/audit${consulta}`,
      empresa.admin.tokenAcceso,
    ).expect(200);
    return body;
  }

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    prisma = a.prisma;
  });

  afterAll(() => a.limpiarYCerrar());

  // -------------------------------------------------------------------------
  describe('Permisos por rol (B44)', () => {
    it('GET /roles: los 5 roles base en orden, con su matriz, miembros y niveles bloqueados', async () => {
      const empresa = await a.empresaNueva();
      await a.miembroCon(empresa, 'abogado');
      await a.miembroCon(empresa, 'abogado');
      const roles = await rolesDe(empresa);

      expect(
        roles.map((r) => [r.codigo, r.nombre, r.esSistema, r.miembros]),
      ).toEqual([
        ['administrador', 'Administrador', true, 1],
        ['abogado', 'Abogado/a', true, 2],
        ['asistente_legal', 'Asistente legal', true, 0],
        ['contador', 'Contador/a', true, 0],
        ['solo_lectura', 'Solo lectura', true, 0],
      ]);
      const [administrador, abogado, asistente] = roles;
      expect(administrador.permisos.map((p) => p.modulo)).toEqual([
        'casos',
        'clientes',
        'documentos',
        'actividades',
        'asistente_ia',
        'aprobar_ia',
        'administracion',
        'auditoria',
      ]);
      expect(nivelDe(administrador, 'administracion')).toMatchObject({
        nivel: 'editar',
        niveles: ['editar'],
      });
      expect(nivelDe(abogado, 'aprobar_ia')).toMatchObject({
        nivel: 'editar',
        niveles: ['ninguno', 'ver', 'editar'],
      });
      expect(nivelDe(asistente, 'aprobar_ia')).toMatchObject({
        nivel: 'ninguno',
        niveles: ['ninguno'],
      });
      expect(nivelDe(abogado, 'auditoria').niveles).toEqual(['ninguno', 'ver']);
    });

    it('PATCH: cambia solo lo enviado, deja la bitácora y repetirlo no escribe', async () => {
      const empresa = await a.empresaNueva();
      const contador = (await rolesDe(empresa)).find(
        (r) => r.codigo === 'contador',
      )!;
      const ruta = `/roles/${contador.id}/permissions`;
      const { body } = await patch(ruta, empresa.admin.tokenAcceso)
        .set('User-Agent', OKHTTP)
        .send({ permisos: { casos: 'editar', clientes: 'ninguno' } })
        .expect(200);
      expect(nivelDe(body.rol, 'casos').nivel).toBe('editar');
      expect(nivelDe(body.rol, 'clientes').nivel).toBe('ninguno');
      expect(nivelDe(body.rol, 'documentos').nivel).toBe('ver');

      const [evento] = await a.auditoria('rol.cambiar_permisos', contador.id);
      expect(evento).toMatchObject({
        tenantId: empresa.id,
        actorId: empresa.admin.usuario.id,
        entidad: 'rol',
        detalle: {
          cambios: {
            casos: { antes: 'ver', despues: 'editar' },
            clientes: { antes: 'ver', despues: 'ninguno' },
          },
          dispositivo: { plataforma: 'android', cliente: 'app' },
        },
      });

      await patch(ruta, empresa.admin.tokenAcceso)
        .send({ permisos: { casos: 'editar' } })
        .expect(200);
      expect(
        await a.auditoria('rol.cambiar_permisos', contador.id),
      ).toHaveLength(1);
    });

    it('400: las reglas fijas no se pueden romper, y no se guarda nada a medias', async () => {
      const empresa = await a.empresaNueva();
      const roles = await rolesDe(empresa);
      const id = (codigo: string) => roles.find((r) => r.codigo === codigo)!.id;
      const casos: [string, Record<string, string>, string][] = [
        ['administrador', { administracion: 'ver' }, 'permisos.administracion'],
        ['asistente_legal', { aprobar_ia: 'editar' }, 'permisos.aprobar_ia'],
        ['contador', { aprobar_ia: 'ver' }, 'permisos.aprobar_ia'],
        ['administrador', { auditoria: 'editar' }, 'permisos.auditoria'],
        ['abogado', { casos: 'todo' }, 'permisos.casos'],
        ['abogado', { facturacion: 'ver' }, 'facturacion'],
      ];
      for (const [codigo, permisos, campo] of casos) {
        const { body } = await patch(
          `/roles/${id(codigo)}/permissions`,
          empresa.admin.tokenAcceso,
        )
          .send({ permisos })
          .expect(400);
        expect(body.codigo).toBe('VALIDACION');
        expect(body.campos).toHaveProperty([campo]);
      }
      // Un cambio válido junto a uno inválido: no se guarda ninguno.
      await patch(
        `/roles/${id('asistente_legal')}/permissions`,
        empresa.admin.tokenAcceso,
      )
        .send({ permisos: { casos: 'ver', aprobar_ia: 'editar' } })
        .expect(400);
      const asistente = (await rolesDe(empresa)).find(
        (r) => r.codigo === 'asistente_legal',
      )!;
      expect(nivelDe(asistente, 'casos').nivel).toBe('editar');
      // Vacío también es un error.
      await patch(
        `/roles/${id('abogado')}/permissions`,
        empresa.admin.tokenAcceso,
      )
        .send({ permisos: {} })
        .expect(400);
    });

    it('aislamiento: el rol de otra empresa responde 404 y no cambia', async () => {
      const empresa = await a.empresaNueva();
      const otra = await a.empresaNueva();
      const ajeno = (await rolesDe(otra)).find((r) => r.codigo === 'contador')!;
      for (const peticion of [
        get(`/roles/${ajeno.id}/permissions`, empresa.admin.tokenAcceso),
        patch(`/roles/${ajeno.id}/permissions`, empresa.admin.tokenAcceso).send(
          {
            permisos: { casos: 'editar' },
          },
        ),
        get(`/roles/${randomUUID()}/permissions`, empresa.admin.tokenAcceso),
        get('/roles/no-es-un-id/permissions', empresa.admin.tokenAcceso),
      ]) {
        const { body } = await peticion.expect(404);
        expect(body.codigo).toBe('NO_ENCONTRADO');
      }
      const sigue = (await rolesDe(otra)).find((r) => r.codigo === 'contador')!;
      expect(nivelDe(sigue, 'casos').nivel).toBe('ver');
      // Y la lista de cada empresa trae solo sus roles.
      const propios = new Set((await rolesDe(empresa)).map((r) => r.id));
      expect(propios.has(ajeno.id)).toBe(false);
    });

    it('permisos: Abogado/a 403 SIN_PERMISO; espacio personal 403 ESPACIO_PERSONAL', async () => {
      const empresa = await a.empresaNueva();
      const abogado = await a.miembroCon(empresa, 'abogado');
      const { body } = await get('/roles', abogado.tokenAcceso).expect(403);
      expect(body.codigo).toBe('SIN_PERMISO');

      const persona = await a.registrar();
      const { body: espacio } = await a
        .con(a.http().post('/tenants'), persona.tokenAcceso)
        .send({ tipo: 'personal' })
        .expect(201);
      const { body: error } = await get('/roles', espacio.tokenAcceso).expect(
        403,
      );
      expect(error.codigo).toBe('ESPACIO_PERSONAL');
    });
  });

  // -------------------------------------------------------------------------
  describe('Caché de permisos en Redis (B43)', () => {
    it('guarda los permisos tras la primera petición, con la versión de la empresa', async () => {
      const empresa = await a.empresaNueva();
      await get('/roles', empresa.admin.tokenAcceso).expect(200);
      const redis = a.app.get(RedisService).cliente!;
      const guardada = await redis.hget(
        claveCache(empresa.id),
        empresa.admin.usuario.id,
      );
      expect(JSON.parse(guardada!)).toMatchObject({
        v: '0',
        p: {
          rolClave: 'administrador',
          permisos: { administracion: 'editar', auditoria: 'ver' },
        },
      });
    });

    it('un cambio en la matriz aplica en la siguiente petición, con el mismo token', async () => {
      const empresa = await a.empresaNueva();
      const contador = await a.miembroCon(empresa, 'contador');
      // Queda en la caché sin Administración.
      await get('/members', contador.tokenAcceso).expect(403);
      await get('/members', contador.tokenAcceso).expect(403);

      const rol = (await rolesDe(empresa)).find(
        (r) => r.codigo === 'contador',
      )!;
      const ruta = `/roles/${rol.id}/permissions`;
      await patch(ruta, empresa.admin.tokenAcceso)
        .send({ permisos: { administracion: 'ver' } })
        .expect(200);
      await get('/members', contador.tokenAcceso).expect(200);

      await patch(ruta, empresa.admin.tokenAcceso)
        .send({ permisos: { administracion: 'ninguno' } })
        .expect(200);
      const { body } = await get('/members', contador.tokenAcceso).expect(403);
      expect(body.codigo).toBe('SIN_PERMISO');

      const version = await a.app
        .get(RedisService)
        .cliente!.hget(claveCache(empresa.id), 'version');
      expect(Number(version)).toBeGreaterThanOrEqual(2);
    });

    it('con Redis caído la API sigue funcionando con la base', async () => {
      const anterior = process.env.REDIS_URL;
      // Un puerto donde no hay Redis.
      process.env.REDIS_URL = 'redis://127.0.0.1:6390';
      const sinRedis = await AyudasEmpresa.iniciar(DOMINIO);
      process.env.REDIS_URL = anterior;
      try {
        const empresa = await sinRedis.empresaNueva();
        const abogado = await sinRedis.miembroCon(empresa, 'abogado');
        const inicio = Date.now();
        await sinRedis
          .con(sinRedis.http().get('/roles'), empresa.admin.tokenAcceso)
          .expect(200);
        await sinRedis
          .con(sinRedis.http().get('/roles'), abogado.tokenAcceso)
          .expect(403);
        // Sin esperar timeouts: los comandos fallan en el acto.
        expect(Date.now() - inicio).toBeLessThan(3_000);
      } finally {
        // Lo que creó se borra en el afterAll general (mismo dominio).
        await sinRedis.app.close();
      }
    });
  });

  // -------------------------------------------------------------------------
  describe('Eventos de la bitácora (B46)', () => {
    it('registro, login y login fallido quedan sin empresa y con el dispositivo', async () => {
      const persona = await a.registrar();
      await a
        .http()
        .post('/auth/login')
        .set('User-Agent', OKHTTP)
        .send({
          correo: persona.usuario.correo,
          contrasena: 'Lunes.Claro.2026',
        })
        .expect(200);
      await a
        .http()
        .post('/auth/login')
        .send({ correo: persona.usuario.correo, contrasena: 'Otra.Clave.2026' })
        .expect(401);

      const eventos = await prisma.auditoria.findMany({
        where: { actorId: persona.usuario.id },
        orderBy: { creadoEn: 'asc' },
      });
      expect(eventos.map((e) => [e.accion, e.tenantId])).toEqual([
        ['auth.registro', null],
        ['auth.login', null],
        ['auth.login_fallido', null],
      ]);
      expect(eventos[1].detalle).toMatchObject({
        dispositivo: { plataforma: 'android', cliente: 'app' },
      });
      expect(eventos[2].detalle).toMatchObject({ motivo: 'credenciales' });
      expect(JSON.stringify(eventos)).not.toContain('Clave.2026');
    });

    it('crear empresa y canjear un código quedan en la bitácora de la empresa', async () => {
      const empresa = await a.empresaNueva();
      const { codigo, id: invitacionId } = await a.generar(empresa);
      const { persona, solicitudId } = await a.canjear(codigo);

      const crear = await prisma.auditoria.findFirstOrThrow({
        where: { accion: 'empresa.crear', entidadId: empresa.id },
      });
      expect(crear).toMatchObject({
        tenantId: empresa.id,
        actorId: empresa.admin.usuario.id,
        detalle: { tipo: 'empresa' },
      });
      const [canje] = await a.auditoria('invitacion.canjear', solicitudId);
      expect(canje).toMatchObject({
        tenantId: empresa.id,
        actorId: persona.usuario.id,
        detalle: { invitacionId, estado: 'en_espera' },
      });
      expect(JSON.stringify(canje)).not.toContain(codigo.replace('-', ''));
    });
  });

  // -------------------------------------------------------------------------
  describe('GET /audit (B46/B47)', () => {
    let empresa: Empresa;
    let bea: Awaited<ReturnType<AyudasEmpresa['miembroCon']>>;

    beforeAll(async () => {
      empresa = await a.empresaNueva('Estudio Bitácora');
      // Movimiento variado: canje inmediato, un cambio de rol desde la app
      // Android y una suspensión desde un navegador.
      bea = await a.miembroCon(empresa, 'abogado', 'Beatriz Solís');
      await patch(`/members/${bea.membresiaId}`, empresa.admin.tokenAcceso)
        .set('User-Agent', OKHTTP)
        .send({ rolId: await a.rolId(empresa.id, 'contador') })
        .expect(200);
      await a
        .con(
          a.http().post(`/members/${bea.membresiaId}/suspend`),
          empresa.admin.tokenAcceso,
        )
        .set(
          'User-Agent',
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        )
        .expect(200);
    });

    it('la más nueva primero, solo eventos de la empresa, con actor, dispositivo e IP aparte', async () => {
      const { eventos, siguiente } = await bitacora(empresa);
      expect(eventos.map((e) => e.accion)).toEqual([
        'membresia.suspender',
        'membresia.cambiar_rol',
        'invitacion.canjear',
        'invitacion.crear',
        'empresa.crear',
      ]);
      expect(siguiente).toBeNull();
      // Sin auth.registro ni auth.login: son de la persona, no de la empresa.
      expect(eventos.some((e) => e.accion.startsWith('auth.'))).toBe(false);
      expect(eventos[0]).toMatchObject({
        entidad: 'membresia',
        entidadId: bea.membresiaId,
        actor: { id: empresa.admin.usuario.id, nombre: 'Andrea Ruiz Mora' },
        dispositivo: {
          plataforma: 'windows',
          cliente: 'navegador',
          navegador: 'Chrome 131',
        },
        detalle: { usuarioId: bea.usuario.id },
        ip: expect.any(String),
      });
      expect(eventos[0].detalle).not.toHaveProperty('dispositivo');
    });

    it('paginación por cursor: recorre todo sin repetir ni saltar', async () => {
      const vistos: string[] = [];
      let cursor: string | null = '';
      let paginas = 0;
      while (cursor !== null) {
        const consulta: string = `?limite=2${cursor ? `&cursor=${cursor}` : ''}`;
        const pagina = await bitacora(empresa, consulta);
        expect(pagina.eventos.length).toBeLessThanOrEqual(2);
        vistos.push(...pagina.eventos.map((e) => e.id));
        cursor = pagina.siguiente;
        paginas++;
      }
      expect(paginas).toBe(3);
      const todos = (await bitacora(empresa)).eventos.map((e) => e.id);
      expect(vistos).toEqual(todos);
    });

    it.each([
      ['acción exacta', '?accion=membresia.suspender', ['membresia.suspender']],
      [
        'todas las de una entidad (con .*)',
        '?accion=membresia.*',
        ['membresia.suspender', 'membresia.cambiar_rol'],
      ],
      [
        'todas las de una entidad (sin .*)',
        '?accion=invitacion',
        ['invitacion.canjear', 'invitacion.crear'],
      ],
      [
        'plataforma del dispositivo',
        '?plataforma=android',
        ['membresia.cambiar_rol'],
      ],
      [
        'cliente del dispositivo',
        '?cliente=navegador',
        ['membresia.suspender'],
      ],
      ['sin coincidencias', '?accion=rol.cambiar_permisos', []],
      // "_" es literal, no el comodín de LIKE: sin escaparlo, membresi_ y
      // invitaci_n encontrarían membresia.* e invitacion.*.
      ['"_" literal (r_l)', '?accion=r_l', []],
      ['"_" literal (membresi_)', '?accion=membresi_', []],
      ['"_" literal (invitaci_n.*)', '?accion=invitaci_n.*', []],
    ])('filtro: %s', async (_caso, consulta, acciones) => {
      const { eventos } = await bitacora(empresa, consulta);
      expect(eventos.map((e) => e.accion)).toEqual(acciones);
    });

    it('filtro por usuario y por fechas, combinables', async () => {
      const deBea = await bitacora(empresa, `?usuarioId=${bea.usuario.id}`);
      expect(deBea.eventos.map((e) => e.accion)).toEqual([
        'invitacion.canjear',
      ]);

      const todos = (await bitacora(empresa)).eventos;
      const medio = todos[2].creadoEn;
      const desde = await bitacora(
        empresa,
        `?desde=${encodeURIComponent(medio)}`,
      );
      expect(desde.eventos.map((e) => e.id)).toEqual(
        todos.slice(0, 3).map((e) => e.id),
      );
      const hasta = await bitacora(
        empresa,
        `?hasta=${encodeURIComponent(medio)}`,
      );
      expect(hasta.eventos.map((e) => e.id)).toEqual(
        todos.slice(2).map((e) => e.id),
      );
      const adminAntes = await bitacora(
        empresa,
        `?usuarioId=${empresa.admin.usuario.id}&hasta=${encodeURIComponent(medio)}`,
      );
      expect(adminAntes.eventos.map((e) => e.accion)).toEqual([
        'invitacion.crear',
        'empresa.crear',
      ]);
    });

    it('400 VALIDACION con filtros o cursor inválidos', async () => {
      for (const [consulta, campo] of [
        ['?limite=0', 'limite'],
        ['?limite=101', 'limite'],
        ['?accion=DROP%20TABLE', 'accion'],
        ['?usuarioId=ana', 'usuarioId'],
        ['?desde=ayer', 'desde'],
        ['?desde=2026-12-02T00:00:00Z&hasta=2026-12-01T00:00:00Z', 'hasta'],
        ['?cursor=no-es-un-cursor', 'cursor'],
        ['?tenantId=x', 'tenantId'],
      ]) {
        const { body } = await get(
          `/audit${consulta}`,
          empresa.admin.tokenAcceso,
        ).expect(400);
        expect(body.codigo).toBe('VALIDACION');
        expect(body.campos).toHaveProperty([campo]);
      }
    });

    it('aislamiento: otra empresa no ve nada de esta, ni con un usuarioId de aquí', async () => {
      const otra = await a.empresaNueva();
      const { eventos } = await bitacora(otra);
      expect(eventos.map((e) => e.accion)).toEqual(['empresa.crear']);
      const ajenos = await bitacora(
        otra,
        `?usuarioId=${empresa.admin.usuario.id}`,
      );
      expect(ajenos.eventos).toEqual([]);
    });

    it('permisos: sin Auditoría en "ver" responde 403 SIN_PERMISO', async () => {
      const abogado = await a.miembroCon(empresa, 'abogado');
      const { body } = await get('/audit', abogado.tokenAcceso).expect(403);
      expect(body.codigo).toBe('SIN_PERMISO');
    });
  });
});
