import { randomUUID } from 'node:crypto';
import type { PrismaClient } from './../src/generated/prisma/client';
import { AyudasEmpresa, type Empresa, type Sesion } from './ayudas-empresa';

// B41 (miembros) y B42 (datos y contadores de la empresa) contra PostgreSQL
// real (docker compose up -d). Todo cuelga de correos
// @pruebas-b41.leggal.test y se borra al terminar.
const DOMINIO = '@pruebas-b41.leggal.test';

interface MiembroApi {
  id: string;
  usuario: { id: string; nombre: string; nombreUsuario: string | null };
  rol: { id: string; codigo: string | null };
  estado: string;
  esYo: boolean;
}

describe('Administración de la empresa: miembros y datos (e2e)', () => {
  let a: AyudasEmpresa;
  let prisma: PrismaClient;

  const get = (ruta: string, token: string) => a.con(a.http().get(ruta), token);
  const post = (ruta: string, token: string) =>
    a.con(a.http().post(ruta), token);
  const patch = (ruta: string, token: string) =>
    a.con(a.http().patch(ruta), token);
  const del = (ruta: string, token: string) =>
    a.con(a.http().delete(ruta), token);

  /** La membresía del creador (Administrador) de la empresa. */
  const membresiaDe = (
    empresa: Empresa,
    usuarioId = empresa.admin.usuario.id,
  ) =>
    prisma.membresia.findUniqueOrThrow({
      where: { tenantId_usuarioId: { tenantId: empresa.id, usuarioId } },
    });

  const ids = (miembros: MiembroApi[]) => miembros.map((m) => m.id);

  beforeAll(async () => {
    a = await AyudasEmpresa.iniciar(DOMINIO);
    prisma = a.prisma;
  });

  afterAll(() => a.limpiarYCerrar());

  // -------------------------------------------------------------------------
  describe('Permisos y espacio personal (B41 y B42)', () => {
    let empresa: Empresa;
    let rutas: [string, string][];

    beforeAll(async () => {
      empresa = await a.empresaNueva();
      const otroId = randomUUID();
      rutas = [
        ['get', '/members'],
        ['get', `/members/${otroId}`],
        ['patch', `/members/${otroId}`],
        ['post', `/members/${otroId}/suspend`],
        ['post', `/members/${otroId}/reactivate`],
        ['delete', `/members/${otroId}`],
        ['get', `/tenants/${empresa.id}`],
        ['patch', `/tenants/${empresa.id}`],
        ['get', `/tenants/${empresa.id}/admin-summary`],
      ];
    });

    const pedir = (metodo: string, ruta: string, token: string) =>
      ({ get, post, patch, delete: del })[metodo]!(ruta, token);

    it('sin empresa en el token: 403 EMPRESA_NO_ELEGIDA en las 9 rutas', async () => {
      const persona = await a.registrar();
      for (const [metodo, ruta] of rutas) {
        const { body } = await pedir(metodo, ruta, persona.tokenAcceso).expect(
          403,
        );
        expect(body.codigo).toBe('EMPRESA_NO_ELEGIDA');
      }
    });

    it('sin token: 401 en las 9 rutas', async () => {
      for (const [metodo, ruta] of rutas) {
        await a
          .http()
          [metodo as 'get' | 'post' | 'patch' | 'delete'](ruta)
          .expect(401);
      }
    });

    it.each([
      'abogado',
      'asistente_legal',
      'contador',
      'solo_lectura',
    ] as const)(
      'rol %s (sin Administración): 403 SIN_PERMISO en las 9 rutas',
      async (clave) => {
        const miembro = await a.miembroCon(empresa, clave);
        for (const [metodo, ruta] of rutas) {
          const { body } = await pedir(
            metodo,
            ruta,
            miembro.tokenAcceso,
          ).expect(403);
          expect(body.codigo).toBe('SIN_PERMISO');
        }
      },
    );

    it('espacio personal: 403 ESPACIO_PERSONAL, aunque sea su Administrador', async () => {
      const persona = await a.registrar();
      const { body: espacio } = await a
        .con(a.http().post('/tenants'), persona.tokenAcceso)
        .send({ tipo: 'personal' })
        .expect(201);
      const propias: [string, string][] = [
        ['get', '/members'],
        ['get', `/tenants/${espacio.empresa.id}`],
        ['patch', `/tenants/${espacio.empresa.id}`],
        ['get', `/tenants/${espacio.empresa.id}/admin-summary`],
      ];
      for (const [metodo, ruta] of propias) {
        const peticion = pedir(metodo, ruta, espacio.tokenAcceso);
        const { body } = await (
          metodo === 'patch'
            ? peticion.send({ razonSocial: 'Mi espacio' })
            : peticion
        ).expect(403);
        expect(body.codigo).toBe('ESPACIO_PERSONAL');
      }
      const membresia = await prisma.membresia.findFirstOrThrow({
        where: { usuarioId: persona.usuario.id },
      });
      const { body } = await post(
        `/members/${membresia.id}/suspend`,
        espacio.tokenAcceso,
      ).expect(403);
      expect(body.codigo).toBe('ESPACIO_PERSONAL');
    });
  });

  // -------------------------------------------------------------------------
  describe('Lista y detalle (B41)', () => {
    let empresa: Empresa;
    let bea: Sesion & { membresiaId: string };
    let carlos: Sesion & { membresiaId: string };
    let pendiente: string;

    beforeAll(async () => {
      empresa = await a.empresaNueva('Estudio Lista');
      bea = await a.miembroCon(empresa, 'abogado', 'Beatriz Solís Paredes');
      carlos = await a.miembroCon(empresa, 'contador', 'Carlos Vélez Toro');
      await prisma.usuario.update({
        where: { id: bea.usuario.id },
        data: { nombreUsuario: 'bea.solis' },
      });
      await post(
        `/members/${carlos.membresiaId}/suspend`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      // Una solicitud en espera no es un miembro.
      pendiente = (await a.canjear((await a.generar(empresa)).codigo))
        .solicitudId;
    });

    const listar = async (consulta = '') => {
      const { body } = await get(
        `/members${consulta}`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      return body.miembros as MiembroApi[];
    };

    it('sin filtros: activos y suspendidos, por nombre; nunca las solicitudes', async () => {
      const miembros = await listar();
      expect(miembros.map((m) => [m.usuario.nombre, m.estado, m.esYo])).toEqual(
        [
          ['Andrea Ruiz Mora', 'activa', true],
          ['Beatriz Solís Paredes', 'activa', false],
          ['Carlos Vélez Toro', 'suspendida', false],
        ],
      );
      expect(ids(miembros)).not.toContain(pendiente);
      expect(miembros[1]).toMatchObject({
        id: bea.membresiaId,
        usuario: {
          id: bea.usuario.id,
          nombreUsuario: 'bea.solis',
          correo: bea.usuario.correo,
        },
        rol: { codigo: 'abogado', nombre: 'Abogado/a' },
        origen: 'codigo',
        miembroDesde: expect.any(String),
      });
    });

    it.each([
      ['nombre, sin distinguir mayúsculas', '?q=beatriz', ['Beatriz']],
      ['parte del apellido', '?q=VÉLEZ', ['Carlos']],
      ['@usuario con arroba', '?q=%40bea.so', ['Beatriz']],
      ['correo', `?q=${encodeURIComponent('pruebas-b41')}`, null],
      ['sin coincidencias', '?q=zzz', []],
    ])('búsqueda por %s', async (_caso, consulta, nombres) => {
      const miembros = await listar(consulta);
      if (nombres === null) {
        expect(miembros).toHaveLength(3);
      } else {
        expect(miembros.map((m) => m.usuario.nombre.split(' ')[0])).toEqual(
          nombres,
        );
      }
    });

    it('búsqueda literal: % y _ no son comodines (@carla_ruiz no encuentra a carlaxruiz)', async () => {
      // Empresa aparte: los @usuario son únicos en toda la base, así que
      // llevan un sufijo por si quedó algo de una corrida anterior.
      const otra = await a.empresaNueva('Estudio Comodines');
      const carla = await a.miembroCon(otra, 'abogado', 'Carla Ruiz Paz');
      const parecida = await a.miembroCon(otra, 'abogado', 'Carlota Ruiz Paz');
      const sufijo = String(Date.now()).slice(-6);
      await prisma.usuario.update({
        where: { id: carla.usuario.id },
        data: { nombreUsuario: `carla_ruiz${sufijo}` },
      });
      await prisma.usuario.update({
        where: { id: parecida.usuario.id },
        data: { nombreUsuario: `carlaxruiz${sufijo}` },
      });
      const buscar = async (q: string) => {
        const { body } = await get(
          `/members?q=${encodeURIComponent(q)}`,
          otra.admin.tokenAcceso,
        ).expect(200);
        return ids(body.miembros as MiembroApi[]);
      };

      // En SQL LIKE, "_" es cualquier carácter y "%" cualquier texto: sin
      // escaparlos, @carla_ruiz encontraría también a carlaxruiz.
      expect(await buscar(`@carla_ruiz${sufijo}`)).toEqual([carla.membresiaId]);
      expect(await buscar('_')).toEqual([carla.membresiaId]);
      expect(await buscar('%')).toEqual([]);
      expect(await buscar('carla%ruiz')).toEqual([]);
      expect(await buscar('\\')).toEqual([]);
    });

    it('filtro por rol y por estado, también combinados', async () => {
      const abogado = await a.rolId(empresa.id, 'abogado');
      expect(ids(await listar(`?rolId=${abogado}`))).toEqual([bea.membresiaId]);
      expect(ids(await listar('?estado=suspendida'))).toEqual([
        carlos.membresiaId,
      ]);
      expect(await listar(`?rolId=${abogado}&estado=suspendida`)).toEqual([]);
      expect(await listar('?q=andrea&estado=activa')).toHaveLength(1);
    });

    it('400 VALIDACION con un filtro inválido', async () => {
      for (const consulta of [
        '?estado=en_espera',
        '?rolId=abogado',
        '?tenantId=x',
      ]) {
        const { body } = await get(
          `/members${consulta}`,
          empresa.admin.tokenAcceso,
        ).expect(400);
        expect(body.codigo).toBe('VALIDACION');
      }
    });

    it('detalle: el miembro con quién lo aprobó', async () => {
      const { codigo } = await a.generar(empresa, {}, 'asistente_legal');
      const { solicitudId } = await a.canjear(codigo);
      await post(
        `/join-requests/${solicitudId}/approve`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      const { body } = await get(
        `/members/${solicitudId}`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(body.miembro).toMatchObject({
        id: solicitudId,
        estado: 'activa',
        rol: { codigo: 'asistente_legal' },
        aprobadoPor: {
          id: empresa.admin.usuario.id,
          nombre: 'Andrea Ruiz Mora',
        },
        actualizadoEn: expect.any(String),
        esYo: false,
      });
    });

    it('detalle de una solicitud, un id inexistente o mal formado: 404', async () => {
      for (const id of [pendiente, randomUUID(), 'no-es-un-id']) {
        const { body } = await get(
          `/members/${id}`,
          empresa.admin.tokenAcceso,
        ).expect(404);
        expect(body.codigo).toBe('NO_ENCONTRADO');
      }
    });

    it('aislamiento: otra empresa no ve, cambia, suspende ni quita a estos miembros', async () => {
      const otra = await a.empresaNueva('Otra empresa');
      const { body } = await get('/members', otra.admin.tokenAcceso).expect(
        200,
      );
      expect(ids(body.miembros)).toEqual([(await membresiaDe(otra)).id]);

      const ruta = `/members/${bea.membresiaId}`;
      const intentos = [
        get(ruta, otra.admin.tokenAcceso),
        patch(ruta, otra.admin.tokenAcceso).send({
          rolId: await a.rolId(otra.id, 'contador'),
        }),
        post(`${ruta}/suspend`, otra.admin.tokenAcceso),
        del(ruta, otra.admin.tokenAcceso),
      ];
      for (const intento of intentos) {
        const { body: error } = await intento.expect(404);
        expect(error.codigo).toBe('NO_ENCONTRADO');
      }
      const fila = await prisma.membresia.findUniqueOrThrow({
        where: { id: bea.membresiaId },
      });
      expect(fila.estado).toBe('activa');
    });
  });

  // -------------------------------------------------------------------------
  describe('Cambiar rol, suspender, reactivar y quitar (B41)', () => {
    it('cambiar el rol: 200, bitácora con el dispositivo y el permiso cambia en el momento', async () => {
      const empresa = await a.empresaNueva();
      const bea = await a.miembroCon(empresa, 'abogado');
      await get('/members', bea.tokenAcceso).expect(403);

      const administrador = await a.rolId(empresa.id, 'administrador');
      const { body } = await patch(
        `/members/${bea.membresiaId}`,
        empresa.admin.tokenAcceso,
      )
        .set('User-Agent', 'okhttp/4.12.0')
        .send({ rolId: administrador })
        .expect(200);
      expect(body.miembro).toMatchObject({
        id: bea.membresiaId,
        rol: { id: administrador, codigo: 'administrador' },
      });
      // Con el mismo token: el guard lee el rol en cada petición.
      await get('/members', bea.tokenAcceso).expect(200);

      const [evento] = await a.auditoria(
        'membresia.cambiar_rol',
        bea.membresiaId,
      );
      expect(evento).toMatchObject({
        tenantId: empresa.id,
        actorId: empresa.admin.usuario.id,
        detalle: {
          usuarioId: bea.usuario.id,
          rolAnteriorId: await a.rolId(empresa.id, 'abogado'),
          rolId: administrador,
          dispositivo: { plataforma: 'android', cliente: 'app' },
        },
      });

      // Mismo rol otra vez: 200 sin otra fila en la bitácora.
      await patch(`/members/${bea.membresiaId}`, empresa.admin.tokenAcceso)
        .send({ rolId: administrador })
        .expect(200);
      expect(
        await a.auditoria('membresia.cambiar_rol', bea.membresiaId),
      ).toHaveLength(1);
    });

    it('cambiar a un rol de otra empresa: 400 VALIDACION en rolId', async () => {
      const empresa = await a.empresaNueva();
      const otra = await a.empresaNueva();
      const bea = await a.miembroCon(empresa, 'abogado');
      const { body } = await patch(
        `/members/${bea.membresiaId}`,
        empresa.admin.tokenAcceso,
      )
        .send({ rolId: await a.rolId(otra.id, 'administrador') })
        .expect(400);
      expect(body).toMatchObject({
        codigo: 'VALIDACION',
        campos: { rolId: 'Elige un rol de tu empresa' },
      });
    });

    it('suspender: pierde el acceso al momento, el refresh sale sin tid y es idempotente', async () => {
      const empresa = await a.empresaNueva();
      const bea = await a.miembroCon(empresa, 'administrador');
      await get('/members', bea.tokenAcceso).expect(200);

      const suspender = () =>
        post(
          `/members/${bea.membresiaId}/suspend`,
          empresa.admin.tokenAcceso,
        ).expect(200);
      const { body } = await suspender();
      expect(body.miembro.estado).toBe('suspendida');
      await suspender();
      expect(
        await a.auditoria('membresia.suspender', bea.membresiaId),
      ).toHaveLength(1);

      // El mismo token ya no entra: el guard revisa la membresía.
      const { body: error } = await get('/members', bea.tokenAcceso).expect(
        403,
      );
      expect(error.codigo).toBe('SIN_ACCESO_EMPRESA');
      // Su sesión en esta empresa quedó sin empresa activa.
      const sesiones = await prisma.sesion.findMany({
        where: { usuarioId: bea.usuario.id, revocadoEn: null },
      });
      expect(sesiones.every((s) => s.empresaActivaId === null)).toBe(true);
      const { body: renovada } = await a
        .http()
        .post('/auth/refresh')
        .send({ tokenRefresco: bea.tokenRefresco })
        .expect(200);
      const { body: yo } = await get('/auth/me', renovada.tokenAcceso).expect(
        200,
      );
      expect(yo.empresaActivaId).toBeNull();
      // Un código no salta la suspensión (B39).
      const { body: canje } = await a
        .con(a.http().post('/invitations/redeem'), renovada.tokenAcceso)
        .send({ codigo: (await a.generar(empresa)).codigo })
        .expect(403);
      expect(canje.codigo).toBe('SIN_ACCESO_EMPRESA');
    });

    it('suspender con motivo: queda solo en la bitácora; vacío cuenta como ninguno y más de 500 caracteres es 400', async () => {
      const empresa = await a.empresaNueva();
      const bea = await a.miembroCon(empresa, 'abogado');
      const carlos = await a.miembroCon(empresa, 'abogado');
      const ruta = (id: string) => `/members/${id}/suspend`;

      const { body: largo } = await post(
        ruta(bea.membresiaId),
        empresa.admin.tokenAcceso,
      )
        .send({ motivo: 'x'.repeat(501) })
        .expect(400);
      expect(largo).toMatchObject({
        codigo: 'VALIDACION',
        campos: { motivo: 'El motivo puede tener hasta 500 caracteres' },
      });
      // Campos de más: 400, como en el resto de la API.
      await post(ruta(bea.membresiaId), empresa.admin.tokenAcceso)
        .send({ razon: 'otra cosa' })
        .expect(400);

      const { body } = await post(
        ruta(bea.membresiaId),
        empresa.admin.tokenAcceso,
      )
        .send({ motivo: '  Licencia sin goce de sueldo  ' })
        .expect(200);
      expect(body.miembro.estado).toBe('suspendida');
      expect(JSON.stringify(body)).not.toContain('Licencia');
      const [evento] = await a.auditoria(
        'membresia.suspender',
        bea.membresiaId,
      );
      expect(evento.detalle).toMatchObject({
        usuarioId: bea.usuario.id,
        motivo: 'Licencia sin goce de sueldo',
      });

      await post(ruta(carlos.membresiaId), empresa.admin.tokenAcceso)
        .send({ motivo: '   ' })
        .expect(200);
      const [sinMotivo] = await a.auditoria(
        'membresia.suspender',
        carlos.membresiaId,
      );
      expect(sinMotivo.detalle).not.toHaveProperty('motivo');
    });

    it('reactivar: vuelve a entrar con switch-tenant; idempotente', async () => {
      const empresa = await a.empresaNueva();
      const bea = await a.miembroCon(empresa, 'abogado');
      await post(
        `/members/${bea.membresiaId}/suspend`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      for (let i = 0; i < 2; i++) {
        const { body } = await post(
          `/members/${bea.membresiaId}/reactivate`,
          empresa.admin.tokenAcceso,
        ).expect(200);
        expect(body.miembro.estado).toBe('activa');
      }
      expect(
        await a.auditoria('membresia.reactivar', bea.membresiaId),
      ).toHaveLength(1);
      await a
        .con(a.http().post('/auth/switch-tenant'), bea.tokenAcceso)
        .send({ empresaId: empresa.id })
        .expect(200);
    });

    it('quitar: 204, borra la membresía, no vuelve con el login y puede volver a pedir', async () => {
      const empresa = await a.empresaNueva();
      const bea = await a.miembroCon(empresa, 'abogado');
      await prisma.usuario.update({
        where: { id: bea.usuario.id },
        data: { ultimaEmpresaId: empresa.id },
      });

      await del(
        `/members/${bea.membresiaId}`,
        empresa.admin.tokenAcceso,
      ).expect(204);
      expect(
        await prisma.membresia.findUnique({ where: { id: bea.membresiaId } }),
      ).toBeNull();
      const usuario = await prisma.usuario.findUniqueOrThrow({
        where: { id: bea.usuario.id },
      });
      expect(usuario.ultimaEmpresaId).toBeNull();
      const [evento] = await a.auditoria('membresia.quitar', bea.membresiaId);
      expect(evento.detalle).toMatchObject({
        usuarioId: bea.usuario.id,
        estado: 'activa',
        dispositivo: expect.any(Object),
      });

      const { body: error } = await get('/members', bea.tokenAcceso).expect(
        403,
      );
      expect(error.codigo).toBe('SIN_ACCESO_EMPRESA');
      await del(
        `/members/${bea.membresiaId}`,
        empresa.admin.tokenAcceso,
      ).expect(404);

      const { body: canje } = await a
        .con(a.http().post('/invitations/redeem'), bea.tokenAcceso)
        .send({ codigo: (await a.generar(empresa)).codigo })
        .expect(201);
      expect(canje.solicitud.estado).toBe('en_espera');
    });
  });

  // -------------------------------------------------------------------------
  describe('Regla del último Administrador (B41)', () => {
    it('al único Administrador no se le quita el rol, ni se suspende, ni se quita: 409', async () => {
      const empresa = await a.empresaNueva();
      const propia = await membresiaDe(empresa);
      // Un Administrador suspendido no cuenta como "otro".
      const suspendida = await a.miembroCon(empresa, 'administrador');
      await post(
        `/members/${suspendida.membresiaId}/suspend`,
        empresa.admin.tokenAcceso,
      ).expect(200);

      const ruta = `/members/${propia.id}`;
      const intentos = [
        patch(ruta, empresa.admin.tokenAcceso).send({
          rolId: await a.rolId(empresa.id, 'abogado'),
        }),
        post(`${ruta}/suspend`, empresa.admin.tokenAcceso),
        del(ruta, empresa.admin.tokenAcceso),
      ];
      for (const intento of intentos) {
        const { body } = await intento.expect(409);
        expect(body.codigo).toBe('ULTIMO_ADMINISTRADOR');
      }
      const fila = await membresiaDe(empresa);
      expect(fila).toMatchObject({ estado: 'activa', rolId: propia.rolId });
      expect(await a.auditoria('membresia.cambiar_rol', propia.id)).toEqual([]);
    });

    it('con otro Administrador activo, sí se puede (también sobre uno mismo)', async () => {
      const empresa = await a.empresaNueva();
      const propia = await membresiaDe(empresa);
      await a.miembroCon(empresa, 'administrador');
      const { body } = await patch(
        `/members/${propia.id}`,
        empresa.admin.tokenAcceso,
      )
        .send({ rolId: await a.rolId(empresa.id, 'abogado') })
        .expect(200);
      expect(body.miembro).toMatchObject({
        esYo: true,
        rol: { codigo: 'abogado' },
      });
    });

    it('un Administrador suspendido se puede quitar aunque sea el único con el rol', async () => {
      const empresa = await a.empresaNueva();
      const otro = await a.miembroCon(empresa, 'administrador');
      await post(
        `/members/${otro.membresiaId}/suspend`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      await del(
        `/members/${otro.membresiaId}`,
        empresa.admin.tokenAcceso,
      ).expect(204);
    });

    it('dos Administradores que se quitan el rol a la vez: uno pasa, el otro 409, y queda uno', async () => {
      const empresa = await a.empresaNueva();
      const ana = {
        token: empresa.admin.tokenAcceso,
        id: (await membresiaDe(empresa)).id,
      };
      const bea = await a.miembroCon(empresa, 'administrador');
      const abogado = await a.rolId(empresa.id, 'abogado');

      const respuestas = await Promise.all([
        patch(`/members/${ana.id}`, ana.token).send({ rolId: abogado }),
        patch(`/members/${bea.membresiaId}`, bea.tokenAcceso).send({
          rolId: abogado,
        }),
      ]);
      expect(respuestas.map((r) => r.status).sort((x, y) => x - y)).toEqual([
        200, 409,
      ]);
      expect(respuestas.find((r) => r.status === 409)?.body.codigo).toBe(
        'ULTIMO_ADMINISTRADOR',
      );
      const administradores = await prisma.membresia.count({
        where: {
          tenantId: empresa.id,
          estado: 'activa',
          rol: { clave: 'administrador' },
        },
      });
      expect(administradores).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  describe('Datos de la empresa (B42)', () => {
    it('GET: los datos de la empresa activa', async () => {
      const empresa = await a.empresaNueva('Estudio Datos');
      const { body } = await get(
        `/tenants/${empresa.id}`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      const fila = await prisma.empresa.findUniqueOrThrow({
        where: { id: empresa.id },
      });
      expect(body.empresa).toEqual({
        id: empresa.id,
        nombre: 'Estudio Datos',
        verificada: false,
        tipo: 'empresa',
        ruc: fila.ruc,
        tamanoEquipo: '6-20',
        plan: 'beta',
        creadaEn: fila.creadoEn.toISOString(),
      });
    });

    it('aislamiento: otra empresa, aunque también la administre, da 403 SIN_ACCESO_EMPRESA', async () => {
      const ana = await a.registrar();
      const primera = await a.empresaNueva('Primera', ana);
      const segunda = await a.empresaNueva('Segunda', ana);
      // El token de la segunda (la última creada) contra la primera.
      for (const peticion of [
        get(`/tenants/${primera.id}`, segunda.admin.tokenAcceso),
        patch(`/tenants/${primera.id}`, segunda.admin.tokenAcceso).send({
          razonSocial: 'Cambiada desde otra',
        }),
        get(`/tenants/${primera.id}/admin-summary`, segunda.admin.tokenAcceso),
        get(`/tenants/${randomUUID()}`, segunda.admin.tokenAcceso),
        get('/tenants/no-es-un-id', segunda.admin.tokenAcceso),
      ]) {
        const { body } = await peticion.expect(403);
        expect(body.codigo).toBe('SIN_ACCESO_EMPRESA');
      }
      const fila = await prisma.empresa.findUniqueOrThrow({
        where: { id: primera.id },
      });
      expect(fila.nombre).toBe('Primera');
    });

    it('PATCH: cambia razón social y RUC, deja la bitácora con antes, después y dispositivo', async () => {
      const empresa = await a.empresaNueva('Estudio Viejo');
      const antes = await prisma.empresa.findUniqueOrThrow({
        where: { id: empresa.id },
      });
      // Un RUC nuevo pierde la verificación del anterior.
      await prisma.empresa.update({
        where: { id: empresa.id },
        data: { verificada: true },
      });
      const ruc = a.rucNuevo();
      const { body } = await patch(
        `/tenants/${empresa.id}`,
        empresa.admin.tokenAcceso,
      )
        .set('User-Agent', 'okhttp/4.12.0')
        .send({ razonSocial: '  Estudio Nuevo ', ruc })
        .expect(200);
      expect(body.empresa).toMatchObject({
        nombre: 'Estudio Nuevo',
        ruc,
        verificada: false,
      });

      const [evento] = await a.auditoria('empresa.actualizar', empresa.id);
      expect(evento).toMatchObject({
        tenantId: empresa.id,
        entidad: 'empresa',
        detalle: {
          antes: { razonSocial: 'Estudio Viejo', ruc: antes.ruc },
          despues: { razonSocial: 'Estudio Nuevo', ruc },
          dispositivo: { plataforma: 'android', cliente: 'app' },
        },
      });

      // La app ve el nombre nuevo en /auth/me.
      const { body: yo } = await get(
        '/auth/me',
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(yo.empresas[0].nombre).toBe('Estudio Nuevo');

      // Los mismos datos otra vez: 200 sin otra fila ni perder la verificación.
      await prisma.empresa.update({
        where: { id: empresa.id },
        data: { verificada: true },
      });
      const { body: igual } = await patch(
        `/tenants/${empresa.id}`,
        empresa.admin.tokenAcceso,
      )
        .send({ razonSocial: 'Estudio Nuevo', ruc })
        .expect(200);
      expect(igual.empresa.verificada).toBe(true);
      expect(await a.auditoria('empresa.actualizar', empresa.id)).toHaveLength(
        1,
      );
    });

    it('PATCH con el RUC de otra empresa: 409 RUC_EN_USO y no cambia nada', async () => {
      const empresa = await a.empresaNueva('Estudio Propio');
      const otra = await a.empresaNueva();
      const { ruc } = await prisma.empresa.findUniqueOrThrow({
        where: { id: otra.id },
      });
      const { body } = await patch(
        `/tenants/${empresa.id}`,
        empresa.admin.tokenAcceso,
      )
        .send({ razonSocial: 'Estudio Cambiado', ruc })
        .expect(409);
      expect(body).toEqual({
        codigo: 'RUC_EN_USO',
        mensaje: 'Ya hay una empresa registrada con este RUC.',
        campos: { ruc: 'Ya hay una empresa registrada con este RUC.' },
      });
      const fila = await prisma.empresa.findUniqueOrThrow({
        where: { id: empresa.id },
      });
      expect(fila.nombre).toBe('Estudio Propio');
      expect(await a.auditoria('empresa.actualizar', empresa.id)).toEqual([]);
    });

    it('PATCH inválido: 400 VALIDACION', async () => {
      const empresa = await a.empresaNueva();
      for (const [datos, campo] of [
        [{}, '_cuerpo'],
        [{ ruc: '1710034064001' }, 'ruc'],
        [{ razonSocial: 'ab' }, 'razonSocial'],
        [{ razonSocial: 'Estudio', tenantId: randomUUID() }, 'tenantId'],
      ] as const) {
        const { body } = await patch(
          `/tenants/${empresa.id}`,
          empresa.admin.tokenAcceso,
        )
          .send(datos)
          .expect(400);
        expect(body.codigo).toBe('VALIDACION');
        expect(body.campos).toHaveProperty(campo);
      }
    });
  });

  // -------------------------------------------------------------------------
  describe('Contadores de "Administrar empresa" (B42)', () => {
    it('cuenta miembros, solicitudes y códigos vigentes de esta empresa y de ninguna otra', async () => {
      const empresa = await a.empresaNueva();
      const resumen = async () =>
        (
          await get(
            `/tenants/${empresa.id}/admin-summary`,
            empresa.admin.tokenAcceso,
          ).expect(200)
        ).body.resumen;

      expect(await resumen()).toEqual({
        miembrosActivos: 1,
        miembrosSuspendidos: 0,
        solicitudesPendientes: 0,
        codigosVigentes: 0,
      });

      // 2 miembros más (cada uno gasta un código de acceso inmediato de 1 uso).
      await a.miembroCon(empresa, 'abogado');
      const carlos = await a.miembroCon(empresa, 'contador');
      await post(
        `/members/${carlos.membresiaId}/suspend`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      // Código vigente con 2 solicitudes pendientes.
      const conAprobacion = await a.generar(empresa);
      await a.canjear(conAprobacion.codigo);
      await a.canjear(conAprobacion.codigo);
      // Uno agotado, uno revocado y uno vencido: no cuentan.
      const agotado = await a.generar(empresa, { usosMaximos: 1 });
      await a.canjear(agotado.codigo);
      const revocado = await a.generar(empresa);
      await post(
        `/invitations/${revocado.id}/revoke`,
        empresa.admin.tokenAcceso,
      ).expect(200);
      const vencido = await a.generar(empresa);
      await prisma.invitacion.update({
        where: { id: vencido.id },
        data: { venceEn: new Date(Date.now() - 1000) },
      });
      // Otra empresa con su propio movimiento no suma.
      const otra = await a.empresaNueva();
      await a.canjear((await a.generar(otra)).codigo);
      await a.miembroCon(otra, 'abogado');

      // Los códigos de acceso inmediato de miembroCon no tienen límite de
      // usos ni vencimiento: siguen vigentes (2) + conAprobacion (1).
      expect(await resumen()).toEqual({
        miembrosActivos: 2,
        miembrosSuspendidos: 1,
        solicitudesPendientes: 3,
        codigosVigentes: 3,
      });
    });
  });
});
