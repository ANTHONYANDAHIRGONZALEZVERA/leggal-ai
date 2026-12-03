import { randomInt, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { type Entorno, ENTORNO } from './../src/config/entorno';
import { hashCodigo } from './../src/empresas/codigo-invitacion';
import type { ClaveRolBase } from './../src/permisos/catalogo';
import { PrismaService } from './../src/prisma/prisma.service';

// B38 (códigos de invitación) y B40 (solicitudes de acceso) contra PostgreSQL
// real (docker compose up -d). Todo cuelga de correos
// @pruebas-b38.leggal.test y se borra al terminar.
const DOMINIO = '@pruebas-b38.leggal.test';

interface Sesion {
  tokenAcceso: string;
  usuario: { id: string };
}

interface Empresa {
  id: string;
  admin: Sesion;
}

interface CodigoCreado {
  id: string;
  codigo: string;
  estado: string;
  usos: number;
  rol: { id: string; codigo: string | null; nombre: string };
}

describe('Administración de la empresa: códigos y solicitudes (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let secreto: string;

  const http = () => request(app.getHttpServer());
  const con = (peticion: request.Test, token: string) =>
    peticion.set('Authorization', `Bearer ${token}`);

  async function registrar(): Promise<Sesion> {
    const { body } = await http()
      .post('/auth/register')
      .send({
        nombre: 'Andrea Ruiz Mora',
        correo: `persona.${randomUUID()}${DOMINIO}`,
        contrasena: 'Lunes.Claro.2026',
        aceptaTerminos: true,
      })
      .expect(201);
    return body as Sesion;
  }

  /** Empresa nueva; su creador queda como Administrador con el tid en el token. */
  async function empresaNueva(): Promise<Empresa> {
    const persona = await registrar();
    const { body } = await con(http().post('/tenants'), persona.tokenAcceso)
      .send({
        tipo: 'empresa',
        razonSocial: 'Estudio B38',
        ruc: `179${String(randomInt(0, 10_000_000)).padStart(7, '0')}001`,
        tamanoEquipo: '6-20',
      })
      .expect(201);
    return { id: body.empresa.id, admin: body as Sesion };
  }

  const rolId = async (tenantId: string, clave: ClaveRolBase) =>
    (
      await prisma.rol.findUniqueOrThrow({
        where: { tenantId_clave: { tenantId, clave } },
      })
    ).id;

  async function generar(
    empresa: Empresa,
    datos: Record<string, unknown> = {},
    clave: ClaveRolBase = 'abogado',
  ): Promise<CodigoCreado> {
    const { body } = await con(
      http().post('/invitations'),
      empresa.admin.tokenAcceso,
    )
      .send({ rolId: await rolId(empresa.id, clave), ...datos })
      .expect(201);
    return body.invitacion as CodigoCreado;
  }

  /** Una persona nueva canjea el código; devuelve su sesión y la respuesta. */
  async function canjear(codigo: string) {
    const persona = await registrar();
    const { body } = await con(
      http().post('/invitations/redeem'),
      persona.tokenAcceso,
    )
      .send({ codigo })
      .expect(201);
    return {
      persona,
      solicitudId: body.solicitud.id as string,
      sesion: body.sesion as Sesion | null,
    };
  }

  /** Alguien de la empresa con un rol sin Administración, ya dentro (tid). */
  async function miembroCon(empresa: Empresa, clave: ClaveRolBase) {
    const { codigo } = await generar(
      empresa,
      { requiereAprobacion: false },
      clave,
    );
    const { sesion } = await canjear(codigo);
    return sesion!;
  }

  const auditoria = (accion: string, entidadId: string) =>
    prisma.auditoria.findMany({ where: { accion, entidadId } });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    secreto = app.get<Entorno>(ENTORNO).JWT_SECRETO;
  });

  afterAll(async () => {
    const deEstasPruebas = { correo: { endsWith: DOMINIO } };
    const empresas = await prisma.empresa.findMany({
      where: { membresias: { some: { usuario: deEstasPruebas } } },
      select: { id: true },
    });
    const ids = empresas.map((e) => e.id);
    // La bitácora primero: su llave a empresas es Restrict.
    await prisma.auditoria.deleteMany({
      where: { OR: [{ tenantId: { in: ids } }, { actor: deEstasPruebas }] },
    });
    await prisma.empresa.deleteMany({ where: { id: { in: ids } } });
    await prisma.usuario.deleteMany({ where: deEstasPruebas });
    await app.close();
  });

  // -------------------------------------------------------------------------
  describe('Permisos y espacio personal (B38 y B40)', () => {
    const rutas: [string, string][] = [
      ['post', '/invitations'],
      ['get', '/invitations'],
      ['post', `/invitations/${randomUUID()}/revoke`],
      ['get', '/join-requests'],
      ['post', `/join-requests/${randomUUID()}/approve`],
      ['post', `/join-requests/${randomUUID()}/reject`],
      ['post', '/join-requests/approve-all'],
    ];
    const pedir = (metodo: string, ruta: string, token?: string) => {
      const peticion =
        metodo === 'get' ? http().get(ruta) : http().post(ruta).send({});
      return token ? con(peticion, token) : peticion;
    };

    let empresa: Empresa;
    beforeAll(async () => {
      empresa = await empresaNueva();
    });

    it.each(rutas)('%s %s sin token: 401', async (metodo, ruta) => {
      await pedir(metodo, ruta).expect(401);
    });

    it.each(rutas)(
      '%s %s sin empresa en el token: 403 EMPRESA_NO_ELEGIDA',
      async (metodo, ruta) => {
        const persona = await registrar();
        const { body } = await pedir(metodo, ruta, persona.tokenAcceso).expect(
          403,
        );
        expect(body.codigo).toBe('EMPRESA_NO_ELEGIDA');
      },
    );

    it.each([
      'abogado',
      'asistente_legal',
      'contador',
      'solo_lectura',
    ] as const)(
      'rol %s (sin Administración): 403 SIN_PERMISO en las 7 rutas',
      async (clave) => {
        const miembro = await miembroCon(empresa, clave);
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

    it('espacio personal: 403 ESPACIO_PERSONAL en las 7 rutas, aunque sea su Administrador', async () => {
      const persona = await registrar();
      const { body: espacio } = await con(
        http().post('/tenants'),
        persona.tokenAcceso,
      )
        .send({ tipo: 'personal' })
        .expect(201);
      const admin = await rolId(espacio.empresa.id, 'administrador');

      for (const [metodo, ruta] of rutas) {
        const peticion =
          ruta === '/invitations' && metodo === 'post'
            ? con(http().post(ruta), espacio.tokenAcceso).send({
                rolId: admin,
              })
            : pedir(metodo, ruta, espacio.tokenAcceso);
        const { body } = await peticion.expect(403);
        expect(body.codigo).toBe('ESPACIO_PERSONAL');
      }
      expect(
        await prisma.invitacion.count({
          where: { tenantId: espacio.empresa.id },
        }),
      ).toBe(0);
    });

    it('membresía suspendida del administrador: 403 SIN_ACCESO_EMPRESA', async () => {
      const otra = await empresaNueva();
      await prisma.membresia.update({
        where: {
          tenantId_usuarioId: {
            tenantId: otra.id,
            usuarioId: otra.admin.usuario.id,
          },
        },
        data: { estado: 'suspendida' },
      });
      const { body } = await con(
        http().get('/invitations'),
        otra.admin.tokenAcceso,
      ).expect(403);
      expect(body.codigo).toBe('SIN_ACCESO_EMPRESA');
    });
  });

  // -------------------------------------------------------------------------
  describe('Códigos de invitación (B38)', () => {
    it('201: genera ACC-7K2, guarda solo su huella y queda en la bitácora sin el código', async () => {
      const empresa = await empresaNueva();
      const abogado = await rolId(empresa.id, 'abogado');
      const venceEn = new Date(Date.now() + 7 * 86_400_000).toISOString();
      const { body } = await con(
        http().post('/invitations'),
        empresa.admin.tokenAcceso,
      )
        .set('User-Agent', 'okhttp/4.12.0')
        .set('X-Dispositivo', 'android')
        .send({ rolId: abogado, usosMaximos: 3, venceEn })
        .expect(201);

      expect(body.invitacion).toEqual({
        id: expect.any(String),
        codigo: expect.stringMatching(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/),
        rol: { id: abogado, codigo: 'abogado', nombre: 'Abogado/a' },
        requiereAprobacion: true,
        usosMaximos: 3,
        usos: 0,
        venceEn: new Date(venceEn).toISOString(),
        estado: 'vigente',
        revocadoEn: null,
        creadoPor: { id: empresa.admin.usuario.id, nombre: 'Andrea Ruiz Mora' },
        creadoEn: expect.any(String),
      });

      const codigo = body.invitacion.codigo as string;
      const fila = await prisma.invitacion.findUniqueOrThrow({
        where: { id: body.invitacion.id },
      });
      expect(fila).toMatchObject({
        tenantId: empresa.id,
        hashCodigo: hashCodigo(codigo, secreto),
        creadoPorId: empresa.admin.usuario.id,
      });
      expect(JSON.stringify(fila)).not.toContain(codigo.replace('-', ''));

      const [evento] = await auditoria('invitacion.crear', fila.id);
      expect(evento).toMatchObject({
        tenantId: empresa.id,
        actorId: empresa.admin.usuario.id,
        entidad: 'invitacion',
      });
      // El dispositivo va dentro de detalle (jsonb), no en una columna aparte.
      expect(evento.detalle).toMatchObject({
        rolId: abogado,
        dispositivo: {
          plataforma: 'android',
          cliente: 'app',
          movil: true,
          navegador: null,
          fuente: 'user-agent',
          userAgent: 'okhttp/4.12.0',
        },
      });
      const detalle = JSON.stringify(evento.detalle);
      expect(detalle).not.toContain(codigo.replace('-', ''));
      expect(detalle).not.toContain(fila.hashCodigo);

      // El código generado sirve para unirse (B39).
      const persona = await registrar();
      const safari =
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
      const { body: vista } = await con(
        http().post('/invitations/preview'),
        persona.tokenAcceso,
      )
        .set('User-Agent', safari)
        .send({ codigo: codigo.toLowerCase() })
        .expect(200);
      // El intento de B39 también guarda el dispositivo en detalle.
      const intento = await prisma.auditoria.findFirstOrThrow({
        where: { actorId: persona.usuario.id, accion: 'invitacion.intento' },
      });
      expect(intento.detalle).toEqual({
        dispositivo: {
          plataforma: 'ios',
          cliente: 'navegador',
          movil: true,
          navegador: 'Safari 18',
          fuente: 'user-agent',
          userAgent: safari,
        },
      });
      expect(vista).toMatchObject({
        empresa: { id: empresa.id },
        rol: { codigo: 'abogado' },
        requiereAprobacion: true,
      });
    });

    it('acceso inmediato: quien lo canjea entra con la sesión de la empresa', async () => {
      const empresa = await empresaNueva();
      const { codigo } = await generar(
        empresa,
        { requiereAprobacion: false },
        'contador',
      );
      const { sesion } = await canjear(codigo);
      expect(sesion).not.toBeNull();
    });

    it('400 VALIDACION: rol de otra empresa, rol inexistente, fecha pasada o tenantId', async () => {
      const empresa = await empresaNueva();
      const otra = await empresaNueva();
      const propio = await rolId(empresa.id, 'abogado');
      const casos: [Record<string, unknown>, string][] = [
        [{ rolId: await rolId(otra.id, 'abogado') }, 'rolId'],
        [{ rolId: randomUUID() }, 'rolId'],
        [{ rolId: propio, venceEn: '2020-01-01T00:00:00Z' }, 'venceEn'],
        [{ rolId: propio, usosMaximos: 0 }, 'usosMaximos'],
        [{ rolId: propio, tenantId: otra.id }, 'tenantId'],
      ];
      for (const [datos, campo] of casos) {
        const { body } = await con(
          http().post('/invitations'),
          empresa.admin.tokenAcceso,
        )
          .send(datos)
          .expect(400);
        expect(body.codigo).toBe('VALIDACION');
        expect(body.campos).toHaveProperty(campo);
      }
      expect(
        await prisma.invitacion.count({ where: { tenantId: empresa.id } }),
      ).toBe(0);
    });

    it('lista: el más nuevo primero, sin el código, con estado, usos y vencimiento', async () => {
      const empresa = await empresaNueva();
      const agotado = await generar(empresa, { usosMaximos: 1 });
      await canjear(agotado.codigo);
      const vencido = await generar(empresa);
      await prisma.invitacion.update({
        where: { id: vencido.id },
        data: { venceEn: new Date(Date.now() - 1000) },
      });
      const vigente = await generar(empresa, {}, 'asistente_legal');

      const { body } = await con(
        http().get('/invitations'),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(
        body.invitaciones.map((i: CodigoCreado) => [i.id, i.estado, i.usos]),
      ).toEqual([
        [vigente.id, 'vigente', 0],
        [vencido.id, 'vencido', 0],
        [agotado.id, 'agotado', 1],
      ]);
      expect(body.invitaciones[0].rol.codigo).toBe('asistente_legal');
      for (const invitacion of body.invitaciones) {
        expect(invitacion).not.toHaveProperty('codigo');
        expect(invitacion).not.toHaveProperty('hashCodigo');
      }
    });

    it('aislamiento: otra empresa no ve ni revoca los códigos', async () => {
      const empresa = await empresaNueva();
      const otra = await empresaNueva();
      const propio = await generar(empresa);

      const { body } = await con(
        http().get('/invitations'),
        otra.admin.tokenAcceso,
      ).expect(200);
      expect(body.invitaciones).toEqual([]);

      const { body: error } = await con(
        http().post(`/invitations/${propio.id}/revoke`),
        otra.admin.tokenAcceso,
      ).expect(404);
      expect(error.codigo).toBe('NO_ENCONTRADO');
      const fila = await prisma.invitacion.findUniqueOrThrow({
        where: { id: propio.id },
      });
      expect(fila.revocadoEn).toBeNull();
    });

    it('revocar: 200 idempotente, una sola fila en la bitácora y el código deja de servir', async () => {
      const empresa = await empresaNueva();
      const { id, codigo } = await generar(empresa);
      const revocar = () =>
        con(
          http().post(`/invitations/${id}/revoke`),
          empresa.admin.tokenAcceso,
        ).expect(200);

      const { body: primera } = await revocar();
      expect(primera.invitacion).toMatchObject({
        id,
        estado: 'revocado',
        revocadoEn: expect.any(String),
      });
      expect(primera.invitacion).not.toHaveProperty('codigo');
      const { body: segunda } = await revocar();
      expect(segunda.invitacion.revocadoEn).toBe(primera.invitacion.revocadoEn);
      expect(await auditoria('invitacion.revocar', id)).toHaveLength(1);

      const persona = await registrar();
      const { body } = await con(
        http().post('/invitations/redeem'),
        persona.tokenAcceso,
      )
        .send({ codigo })
        .expect(410);
      expect(body.codigo).toBe('CODIGO_VENCIDO');
    });

    it('revocar con un id mal formado o inexistente: 404 NO_ENCONTRADO', async () => {
      const empresa = await empresaNueva();
      for (const id of ['no-es-un-id', randomUUID()]) {
        const { body } = await con(
          http().post(`/invitations/${id}/revoke`),
          empresa.admin.tokenAcceso,
        ).expect(404);
        expect(body.codigo).toBe('NO_ENCONTRADO');
      }
    });
  });

  // -------------------------------------------------------------------------
  describe('Solicitudes de acceso (B40)', () => {
    it('lista: solo las pendientes de la empresa, la más antigua primero, con solicitante, rol y origen', async () => {
      const empresa = await empresaNueva();
      const { codigo } = await generar(empresa);
      const primera = await canjear(codigo);
      const segunda = await canjear(codigo);
      // Una ya decidida y una con acceso inmediato no aparecen.
      const cancelada = await canjear(codigo);
      await con(
        http().delete(`/join-requests/me/${cancelada.solicitudId}`),
        cancelada.persona.tokenAcceso,
      ).expect(204);
      await miembroCon(empresa, 'contador');

      const { body } = await con(
        http().get('/join-requests'),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(body.solicitudes).toEqual([
        {
          id: primera.solicitudId,
          estado: 'en_espera',
          solicitante: {
            id: primera.persona.usuario.id,
            nombre: 'Andrea Ruiz Mora',
            nombreUsuario: null,
            correo: expect.stringMatching(/@pruebas-b38\.leggal\.test$/),
          },
          rol: {
            id: await rolId(empresa.id, 'abogado'),
            codigo: 'abogado',
            nombre: 'Abogado/a',
          },
          origen: 'codigo',
          creadaEn: expect.any(String),
        },
        expect.objectContaining({ id: segunda.solicitudId }),
      ]);
    });

    it('aislamiento: otra empresa no ve, aprueba ni rechaza las solicitudes', async () => {
      const empresa = await empresaNueva();
      const otra = await empresaNueva();
      const { codigo } = await generar(empresa);
      const { solicitudId } = await canjear(codigo);

      const { body } = await con(
        http().get('/join-requests'),
        otra.admin.tokenAcceso,
      ).expect(200);
      expect(body.solicitudes).toEqual([]);

      for (const accion of ['approve', 'reject']) {
        const { body: error } = await con(
          http().post(`/join-requests/${solicitudId}/${accion}`),
          otra.admin.tokenAcceso,
        ).expect(404);
        expect(error.codigo).toBe('NO_ENCONTRADO');
      }
      const { body: todas } = await con(
        http().post('/join-requests/approve-all'),
        otra.admin.tokenAcceso,
      ).expect(200);
      expect(todas.solicitudes).toEqual([]);

      const fila = await prisma.membresia.findUniqueOrThrow({
        where: { id: solicitudId },
      });
      expect(fila.estado).toBe('en_espera');
    });

    it('aprobar con otro rol: queda activa con ese rol, la persona lo ve y entra con switch-tenant', async () => {
      const empresa = await empresaNueva();
      const { codigo } = await generar(empresa);
      const { persona, solicitudId } = await canjear(codigo);
      const asistente = await rolId(empresa.id, 'asistente_legal');

      const { body } = await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresa.admin.tokenAcceso,
      )
        .send({ rolId: asistente })
        .expect(200);
      expect(body.solicitud).toMatchObject({
        id: solicitudId,
        estado: 'aprobada',
        rol: { id: asistente, codigo: 'asistente_legal' },
      });

      const fila = await prisma.membresia.findUniqueOrThrow({
        where: { id: solicitudId },
      });
      expect(fila).toMatchObject({
        estado: 'activa',
        rolId: asistente,
        aprobadoPorId: empresa.admin.usuario.id,
        aprobadoEn: expect.any(Date),
      });
      const [evento] = await auditoria('membresia.aprobar', solicitudId);
      expect(evento).toMatchObject({
        tenantId: empresa.id,
        actorId: empresa.admin.usuario.id,
        detalle: {
          rolId: asistente,
          rolSolicitadoId: await rolId(empresa.id, 'abogado'),
          enLote: false,
        },
      });

      const { body: mias } = await con(
        http().get('/join-requests/me'),
        persona.tokenAcceso,
      ).expect(200);
      expect(mias.solicitudes[0]).toMatchObject({
        id: solicitudId,
        estado: 'aprobada',
        rol: { codigo: 'asistente_legal' },
      });
      await con(http().post('/auth/switch-tenant'), persona.tokenAcceso)
        .send({ empresaId: empresa.id })
        .expect(200);
    });

    it('aprobar sin cuerpo: entra con el rol del código', async () => {
      const empresa = await empresaNueva();
      const { codigo } = await generar(empresa, {}, 'contador');
      const { solicitudId } = await canjear(codigo);
      const { body } = await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(body.solicitud).toMatchObject({
        estado: 'aprobada',
        rol: { codigo: 'contador' },
      });
    });

    it('aprobar con un rol de otra empresa: 400 VALIDACION y la solicitud sigue en espera', async () => {
      const empresa = await empresaNueva();
      const otra = await empresaNueva();
      const { codigo } = await generar(empresa);
      const { solicitudId } = await canjear(codigo);
      const { body } = await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresa.admin.tokenAcceso,
      )
        .send({ rolId: await rolId(otra.id, 'administrador') })
        .expect(400);
      expect(body).toMatchObject({
        codigo: 'VALIDACION',
        campos: { rolId: 'Elige un rol de tu empresa' },
      });
      const fila = await prisma.membresia.findUniqueOrThrow({
        where: { id: solicitudId },
      });
      expect(fila.estado).toBe('en_espera');
    });

    it('409 SOLICITUD_NO_PENDIENTE: ya aprobada, ya rechazada o cancelada por la persona', async () => {
      const empresa = await empresaNueva();
      const { codigo } = await generar(empresa);
      const aprobada = await canjear(codigo);
      const cancelada = await canjear(codigo);
      const decidir = (id: string, accion: string) =>
        con(
          http().post(`/join-requests/${id}/${accion}`),
          empresa.admin.tokenAcceso,
        );

      await decidir(aprobada.solicitudId, 'approve').expect(200);
      await con(
        http().delete(`/join-requests/me/${cancelada.solicitudId}`),
        cancelada.persona.tokenAcceso,
      ).expect(204);

      for (const [id, accion] of [
        [aprobada.solicitudId, 'approve'],
        [aprobada.solicitudId, 'reject'],
        [cancelada.solicitudId, 'approve'],
      ]) {
        const { body } = await decidir(id, accion).expect(409);
        expect(body.codigo).toBe('SOLICITUD_NO_PENDIENTE');
      }
      // El rechazo fallido no tocó al miembro ya aprobado.
      const fila = await prisma.membresia.findUniqueOrThrow({
        where: { id: aprobada.solicitudId },
      });
      expect(fila.estado).toBe('activa');
      expect(await auditoria('membresia.aprobar', fila.id)).toHaveLength(1);
    });

    it('404: id mal formado, inexistente o la membresía del creador', async () => {
      const empresa = await empresaNueva();
      const creador = await prisma.membresia.findUniqueOrThrow({
        where: {
          tenantId_usuarioId: {
            tenantId: empresa.id,
            usuarioId: empresa.admin.usuario.id,
          },
        },
      });
      for (const id of ['abc', randomUUID(), creador.id]) {
        const { body } = await con(
          http().post(`/join-requests/${id}/reject`),
          empresa.admin.tokenAcceso,
        ).expect(404);
        expect(body.codigo).toBe('NO_ENCONTRADO');
      }
    });

    it('rechazar: queda rechazada, la persona lo ve y puede volver a pedir con la misma membresía', async () => {
      const empresa = await empresaNueva();
      const { codigo } = await generar(empresa);
      const { persona, solicitudId } = await canjear(codigo);

      const { body } = await con(
        http().post(`/join-requests/${solicitudId}/reject`),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(body.solicitud).toMatchObject({
        id: solicitudId,
        estado: 'rechazada',
      });
      const [evento] = await auditoria('membresia.rechazar', solicitudId);
      expect(evento).toMatchObject({
        tenantId: empresa.id,
        actorId: empresa.admin.usuario.id,
      });

      const { body: mias } = await con(
        http().get('/join-requests/me'),
        persona.tokenAcceso,
      ).expect(200);
      expect(mias.solicitudes[0].estado).toBe('rechazada');

      // No entra a la empresa.
      const { body: sinAcceso } = await con(
        http().post('/auth/switch-tenant'),
        persona.tokenAcceso,
      )
        .send({ empresaId: empresa.id })
        .expect(403);
      expect(sinAcceso.codigo).toBe('SIN_ACCESO_EMPRESA');

      // Vuelve a pedir (B39): la misma membresía regresa a la cola.
      const { body: otraVez } = await con(
        http().post('/invitations/redeem'),
        persona.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      expect(otraVez.solicitud).toMatchObject({
        id: solicitudId,
        estado: 'en_espera',
      });
      const { body: cola } = await con(
        http().get('/join-requests'),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(cola.solicitudes.map((s: { id: string }) => s.id)).toEqual([
        solicitudId,
      ]);
    });

    it('aprobar todas: cada una con el rol de su código, en lote, y otra empresa no se toca', async () => {
      const empresa = await empresaNueva();
      const otra = await empresaNueva();
      const deAbogado = await generar(empresa);
      const deContador = await generar(empresa, {}, 'contador');
      const a = await canjear(deAbogado.codigo);
      const b = await canjear(deContador.codigo);
      const c = await canjear(deAbogado.codigo);
      const ajena = await canjear((await generar(otra)).codigo);

      const { body } = await con(
        http().post('/join-requests/approve-all'),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(
        body.solicitudes.map(
          (s: { id: string; estado: string; rol: { codigo: string } }) => [
            s.id,
            s.estado,
            s.rol.codigo,
          ],
        ),
      ).toEqual([
        [a.solicitudId, 'aprobada', 'abogado'],
        [b.solicitudId, 'aprobada', 'contador'],
        [c.solicitudId, 'aprobada', 'abogado'],
      ]);

      const filas = await prisma.membresia.findMany({
        where: { id: { in: [a.solicitudId, b.solicitudId, c.solicitudId] } },
      });
      for (const fila of filas) {
        expect(fila).toMatchObject({
          estado: 'activa',
          aprobadoPorId: empresa.admin.usuario.id,
        });
      }
      const eventos = await prisma.auditoria.findMany({
        where: { tenantId: empresa.id, accion: 'membresia.aprobar' },
      });
      expect(eventos).toHaveLength(3);
      expect(
        eventos.every((e) => (e.detalle as { enLote: boolean }).enLote),
      ).toBe(true);

      const fila = await prisma.membresia.findUniqueOrThrow({
        where: { id: ajena.solicitudId },
      });
      expect(fila.estado).toBe('en_espera');

      // Ya no queda nada pendiente.
      const { body: otraVez } = await con(
        http().post('/join-requests/approve-all'),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(otraVez.solicitudes).toEqual([]);
      const { body: cola } = await con(
        http().get('/join-requests'),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(cola.solicitudes).toEqual([]);
    });
  });
});
