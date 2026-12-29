import { randomInt, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { type Entorno, ENTORNO } from './../src/config/entorno';
import { hashCodigo } from './../src/empresas/codigo-invitacion';
import type { EstadoMembresia } from './../src/generated/prisma/enums';
import type { ClaveRolBase } from './../src/permisos/catalogo';
import type { PrismaClient } from './../src/generated/prisma/client';
import { bdAdmin } from './bd-admin';

// B35 (empresas y espacio personal), B39 (códigos y solicitudes), B34
// (onboarding) y B45 (switch-tenant y refresh con membresía) contra
// PostgreSQL real (docker compose up -d). Todo lo que crean estas pruebas
// cuelga de correos @pruebas-b35.leggal.test y se borra al terminar.
const DOMINIO = '@pruebas-b35.leggal.test';
const CONTRASENA = 'Lunes.Claro.2026';

interface Sesion {
  tokenAcceso: string;
  tokenRefresco: string;
  usuario: { id: string; correo: string };
}

describe('Empresas, códigos, onboarding y switch-tenant (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let jwt: JwtService;
  let secreto: string;

  const http = () => request(app.getHttpServer());
  const con = (peticion: request.Test, token: string) =>
    peticion.set('Authorization', `Bearer ${token}`);
  const contenido = (token: string) =>
    jwt.decode<{ sub: string; tid: string | null; sid: string }>(token);

  async function registrar(): Promise<Sesion> {
    const { body } = await http()
      .post('/auth/register')
      .send({
        nombre: 'Andrea Ruiz Mora',
        correo: `persona.${randomUUID()}${DOMINIO}`,
        contrasena: CONTRASENA,
        aceptaTerminos: true,
      })
      .expect(201);
    return body as Sesion;
  }

  /** RUC de sociedad (tercer dígito 9, sin verificador) único en cada llamada. */
  const rucNuevo = () =>
    `179${String(randomInt(0, 10_000_000)).padStart(7, '0')}001`;

  async function crearEmpresa(sesion: Sesion, razonSocial = 'Estudio Ruiz') {
    const { body } = await con(http().post('/tenants'), sesion.tokenAcceso)
      .send({
        tipo: 'empresa',
        razonSocial,
        ruc: rucNuevo(),
        tamanoEquipo: '1-5',
      })
      .expect(201);
    return body as Sesion & {
      empresa: {
        id: string;
        nombre: string;
        verificada: boolean;
        tipo: string;
      };
    };
  }

  /**
   * Crea un código directo en la base y devuelve el texto. Así se arman casos
   * vencidos o revocados sin esperar; la ruta de B38 se prueba en
   * administracion-empresa.e2e-spec.ts.
   */
  async function crearCodigo(
    tenantId: string,
    opciones: {
      rol?: ClaveRolBase;
      requiereAprobacion?: boolean;
      venceEn?: Date | null;
      usosMaximos?: number | null;
      revocado?: boolean;
    } = {},
  ) {
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const codigo = Array.from(
      { length: 6 },
      () => letras[randomInt(letras.length)],
    ).join('');
    const rol = await prisma.rol.findUniqueOrThrow({
      where: { tenantId_clave: { tenantId, clave: opciones.rol ?? 'abogado' } },
    });
    await prisma.invitacion.create({
      data: {
        tenantId,
        hashCodigo: hashCodigo(codigo, secreto),
        rolId: rol.id,
        requiereAprobacion: opciones.requiereAprobacion ?? true,
        venceEn: opciones.venceEn ?? null,
        usosMaximos: opciones.usosMaximos ?? null,
        revocadoEn: opciones.revocado ? new Date() : null,
      },
    });
    return `${codigo.slice(0, 3)}-${codigo.slice(3)}`;
  }

  const ponerEstado = (
    tenantId: string,
    usuarioId: string,
    estado: EstadoMembresia,
  ) =>
    prisma.membresia.update({
      where: { tenantId_usuarioId: { tenantId, usuarioId } },
      data: { estado },
    });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();
    prisma = bdAdmin();
    jwt = app.get(JwtService);
    secreto = app.get<Entorno>(ENTORNO).JWT_SECRETO;
  });

  afterAll(async () => {
    const deEstasPruebas = { correo: { endsWith: DOMINIO } };
    // Empresas donde participó alguien de estas pruebas (en cascada: roles,
    // permisos, membresías e invitaciones), su bitácora y las personas. La
    // bitácora va primero: su llave a empresas es Restrict, y desde B46 crear
    // una empresa deja una fila con su tenant.
    const empresas = await prisma.empresa.findMany({
      where: { membresias: { some: { usuario: deEstasPruebas } } },
      select: { id: true },
    });
    const ids = empresas.map((e) => e.id);
    await prisma.auditoria.deleteMany({
      where: { OR: [{ tenantId: { in: ids } }, { actor: deEstasPruebas }] },
    });
    await prisma.empresa.deleteMany({ where: { id: { in: ids } } });
    await prisma.usuario.deleteMany({ where: deEstasPruebas });
    await app.close();
  });

  describe('POST /tenants (B35)', () => {
    it('201: crea la empresa, deja al creador como Administrador y la sesión entra en ella', async () => {
      const ana = await registrar();
      const { sid } = contenido(ana.tokenAcceso);
      const creada = await crearEmpresa(ana, '  Estudio Ruiz & Asociados ');

      expect(creada.empresa).toEqual({
        id: expect.any(String),
        nombre: 'Estudio Ruiz & Asociados',
        verificada: false,
        tipo: 'empresa',
      });
      // Misma sesión (sid), ya con la empresa en el token.
      expect(contenido(creada.tokenAcceso)).toMatchObject({
        sub: ana.usuario.id,
        tid: creada.empresa.id,
        sid,
      });

      const empresa = await prisma.empresa.findUniqueOrThrow({
        where: { id: creada.empresa.id },
        include: {
          roles: { include: { permisos: true } },
          membresias: { include: { rol: true } },
        },
      });
      expect(empresa).toMatchObject({
        tipo: 'empresa',
        tamanoEquipo: 'de_1_a_5',
        verificada: false,
      });
      expect(empresa.roles).toHaveLength(5);
      expect(empresa.roles.flatMap((r) => r.permisos)).toHaveLength(40);
      expect(empresa.membresias).toEqual([
        expect.objectContaining({
          usuarioId: ana.usuario.id,
          estado: 'activa',
          origen: 'creador',
          rol: expect.objectContaining({ clave: 'administrador' }),
        }),
      ]);

      const { body: yo } = await con(
        http().get('/auth/me'),
        creada.tokenAcceso,
      ).expect(200);
      expect(yo.empresaActivaId).toBe(creada.empresa.id);
      expect(yo.empresas).toEqual([
        {
          id: creada.empresa.id,
          nombre: 'Estudio Ruiz & Asociados',
          tipo: 'empresa',
          rol: 'Administrador',
          estadoMembresia: 'activa',
        },
      ]);
    });

    it('el refresh anterior deja de servir (401 SESION_REVOCADA) y el nuevo conserva la empresa', async () => {
      const ana = await registrar();
      const creada = await crearEmpresa(ana);

      const viejo = await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: ana.tokenRefresco })
        .expect(401);
      expect(viejo.body.codigo).toBe('SESION_REVOCADA');

      const { body } = await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: creada.tokenRefresco })
        .expect(200);
      expect(contenido(body.tokenAcceso).tid).toBe(creada.empresa.id);
      // Revocar el refresh viejo no cerró la sesión: el token nuevo sigue sirviendo.
      await con(http().get('/auth/me'), body.tokenAcceso).expect(200);
    });

    it('409 RUC_EN_USO con un RUC ya registrado, marcado en el campo', async () => {
      const ana = await registrar();
      const luis = await registrar();
      const ruc = rucNuevo();
      const datos = {
        tipo: 'empresa',
        razonSocial: 'Primera',
        ruc,
        tamanoEquipo: '6-20',
      };
      await con(http().post('/tenants'), ana.tokenAcceso)
        .send(datos)
        .expect(201);

      const { body } = await con(http().post('/tenants'), luis.tokenAcceso)
        .send({ ...datos, razonSocial: 'Segunda' })
        .expect(409);
      expect(body).toEqual({
        codigo: 'RUC_EN_USO',
        mensaje: 'Ya hay una empresa registrada con este RUC.',
        campos: { ruc: 'Ya hay una empresa registrada con este RUC.' },
      });
    });

    it.each([
      [
        'RUC de persona natural con cédula inválida',
        { ruc: '1710034064001' },
        'ruc',
      ],
      ['tamaño de equipo desconocido', { tamanoEquipo: '7' }, 'tamanoEquipo'],
      ['tenantId en el cuerpo', { tenantId: randomUUID() }, 'tenantId'],
    ])('400 VALIDACION: %s', async (_caso, cambio, campo) => {
      const ana = await registrar();
      const { body } = await con(http().post('/tenants'), ana.tokenAcceso)
        .send({
          tipo: 'empresa',
          razonSocial: 'Estudio',
          ruc: rucNuevo(),
          tamanoEquipo: '1-5',
          ...cambio,
        })
        .expect(400);
      expect(body.codigo).toBe('VALIDACION');
      expect(body.campos).toHaveProperty(campo);
    });

    it('espacio personal: 201 la primera vez y 200 con el mismo espacio después (idempotente)', async () => {
      const ana = await registrar();
      const primero = await con(http().post('/tenants'), ana.tokenAcceso)
        .send({ tipo: 'personal' })
        .expect(201);
      expect(primero.body.empresa).toEqual({
        id: expect.any(String),
        nombre: 'Espacio personal',
        verificada: false,
        tipo: 'personal',
      });
      expect(contenido(primero.body.tokenAcceso).tid).toBe(
        primero.body.empresa.id,
      );

      const segundo = await con(
        http().post('/tenants'),
        primero.body.tokenAcceso,
      )
        .send({ tipo: 'personal' })
        .expect(200);
      expect(segundo.body.empresa.id).toBe(primero.body.empresa.id);
      expect(
        await prisma.membresia.count({
          where: { usuarioId: ana.usuario.id, empresa: { tipo: 'personal' } },
        }),
      ).toBe(1);
    });

    it('espacio personal: el de otra persona no se hereda ni acepta códigos', async () => {
      const ana = await registrar();
      const luis = await registrar();
      const { body: deAna } = await con(
        http().post('/tenants'),
        ana.tokenAcceso,
      )
        .send({ tipo: 'personal' })
        .expect(201);

      // Un código del espacio personal de Ana no sirve: se responde como si
      // no existiera.
      const codigo = await crearCodigo(deAna.empresa.id, {
        requiereAprobacion: false,
      });
      const vista = await con(
        http().post('/invitations/preview'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(404);
      expect(vista.body.codigo).toBe('CODIGO_INVALIDO');
      const canje = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(404);
      expect(canje.body.codigo).toBe('CODIGO_INVALIDO');

      // Aunque Luis tuviera una membresía en el espacio de Ana (por ejemplo,
      // de antes de esta regla), su espacio personal es otro y es suyo.
      const rol = await prisma.rol.findUniqueOrThrow({
        where: {
          tenantId_clave: { tenantId: deAna.empresa.id, clave: 'abogado' },
        },
      });
      await prisma.membresia.create({
        data: {
          tenantId: deAna.empresa.id,
          usuarioId: luis.usuario.id,
          rolId: rol.id,
          estado: 'activa',
          origen: 'codigo',
        },
      });
      const { body: deLuis } = await con(
        http().post('/tenants'),
        luis.tokenAcceso,
      )
        .send({ tipo: 'personal' })
        .expect(201);
      expect(deLuis.empresa.id).not.toBe(deAna.empresa.id);
      expect(contenido(deLuis.tokenAcceso).tid).toBe(deLuis.empresa.id);
    });

    it('espacio personal: dos pedidos al mismo tiempo crean uno solo', async () => {
      const ana = await registrar();
      const respuestas = await Promise.all(
        [1, 2].map(() =>
          con(http().post('/tenants'), ana.tokenAcceso).send({
            tipo: 'personal',
          }),
        ),
      );
      expect(respuestas.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        200, 201,
      ]);
      expect(
        await prisma.membresia.count({
          where: { usuarioId: ana.usuario.id, empresa: { tipo: 'personal' } },
        }),
      ).toBe(1);
    });

    it('aislamiento: el espacio personal de cada persona es suyo', async () => {
      const ana = await registrar();
      const luis = await registrar();
      const deAna = await con(http().post('/tenants'), ana.tokenAcceso)
        .send({ tipo: 'personal' })
        .expect(201);
      const deLuis = await con(http().post('/tenants'), luis.tokenAcceso)
        .send({ tipo: 'personal' })
        .expect(201);
      expect(deLuis.body.empresa.id).not.toBe(deAna.body.empresa.id);
      const { body } = await con(
        http().get('/auth/me'),
        deLuis.body.tokenAcceso,
      ).expect(200);
      expect(body.empresas.map((e: { id: string }) => e.id)).toEqual([
        deLuis.body.empresa.id,
      ]);
    });

    it('401 sin token', async () => {
      await http().post('/tenants').send({ tipo: 'personal' }).expect(401);
    });
  });

  describe('POST /auth/switch-tenant y refresh con membresía (B45)', () => {
    it('200: cambia de empresa en la misma sesión; el refresh anterior deja de servir', async () => {
      const ana = await registrar();
      const a = await crearEmpresa(ana, 'Empresa A');
      const b = await crearEmpresa(a, 'Empresa B'); // la sesión queda en B
      const { sid } = contenido(b.tokenAcceso);

      const { body } = await con(
        http().post('/auth/switch-tenant'),
        b.tokenAcceso,
      )
        .send({ empresaId: a.empresa.id })
        .expect(200);
      expect(contenido(body.tokenAcceso)).toMatchObject({
        tid: a.empresa.id,
        sid,
      });
      expect(body.usuario.id).toBe(ana.usuario.id);

      const { body: yo } = await con(
        http().get('/auth/me'),
        body.tokenAcceso,
      ).expect(200);
      expect(yo.empresaActivaId).toBe(a.empresa.id);

      const viejo = await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: b.tokenRefresco })
        .expect(401);
      expect(viejo.body.codigo).toBe('SESION_REVOCADA');
      const { body: renovado } = await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: body.tokenRefresco })
        .expect(200);
      expect(contenido(renovado.tokenAcceso).tid).toBe(a.empresa.id);
    });

    it('gracia del refresh después de un switch: conserva la empresa nueva', async () => {
      const ana = await registrar();
      const a = await crearEmpresa(ana, 'Empresa A');
      const b = await crearEmpresa(a, 'Empresa B'); // la sesión queda en B

      // R1 → R2 y, con la sesión de R2, cambio a A (R3). Si la respuesta del
      // primer refresh se perdió, la app reenvía R1 dentro de la gracia.
      const { body: r2 } = await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: b.tokenRefresco })
        .expect(200);
      await con(http().post('/auth/switch-tenant'), r2.tokenAcceso)
        .send({ empresaId: a.empresa.id })
        .expect(200);
      const { body: reenviado } = await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: b.tokenRefresco })
        .expect(200);
      expect(contenido(reenviado.tokenAcceso).tid).toBe(a.empresa.id);
    });

    it('aislamiento: 403 SIN_ACCESO_EMPRESA con la empresa de otra persona', async () => {
      const ana = await registrar();
      const luis = await registrar();
      const deLuis = await crearEmpresa(luis);
      const { body } = await con(
        http().post('/auth/switch-tenant'),
        ana.tokenAcceso,
      )
        .send({ empresaId: deLuis.empresa.id })
        .expect(403);
      expect(body).toEqual({
        codigo: 'SIN_ACCESO_EMPRESA',
        mensaje: 'No tienes acceso a esta empresa.',
        campos: null,
      });
      // Y la sesión de Ana no cambió ni se cerró.
      const { body: yo } = await con(
        http().get('/auth/me'),
        ana.tokenAcceso,
      ).expect(200);
      expect(yo.empresaActivaId).toBeNull();
    });

    it.each(['en_espera', 'suspendida', 'rechazada', 'cancelada'] as const)(
      '403 SIN_ACCESO_EMPRESA con la membresía %s',
      async (estado) => {
        const duena = await crearEmpresa(await registrar());
        const luis = await registrar();
        const codigo = await crearCodigo(duena.empresa.id);
        await con(http().post('/invitations/redeem'), luis.tokenAcceso)
          .send({ codigo })
          .expect(201);
        await ponerEstado(duena.empresa.id, luis.usuario.id, estado);
        const { body } = await con(
          http().post('/auth/switch-tenant'),
          luis.tokenAcceso,
        )
          .send({ empresaId: duena.empresa.id })
          .expect(403);
        expect(body.codigo).toBe('SIN_ACCESO_EMPRESA');
      },
    );

    it('400 VALIDACION sin empresaId o con un id mal formado', async () => {
      const ana = await registrar();
      for (const cuerpo of [{}, { empresaId: 'no-es-uuid' }]) {
        const { body } = await con(
          http().post('/auth/switch-tenant'),
          ana.tokenAcceso,
        )
          .send(cuerpo)
          .expect(400);
        expect(body.campos).toHaveProperty('empresaId');
      }
    });

    it('refresh: si suspenden a la persona en la empresa, el token nuevo sale sin empresa', async () => {
      const duena = await crearEmpresa(await registrar());
      const luis = await registrar();
      const codigo = await crearCodigo(duena.empresa.id, {
        requiereAprobacion: false,
      });
      const { body: canje } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      expect(contenido(canje.sesion.tokenAcceso).tid).toBe(duena.empresa.id);

      await ponerEstado(duena.empresa.id, luis.usuario.id, 'suspendida');
      const { body } = await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: canje.sesion.tokenRefresco })
        .expect(200);
      expect(contenido(body.tokenAcceso).tid).toBeNull();
      const { body: yo } = await con(
        http().get('/auth/me'),
        body.tokenAcceso,
      ).expect(200);
      expect(yo.empresaActivaId).toBeNull();
    });

    it('login: recupera la última empresa si la membresía sigue activa; si no, entra sin empresa', async () => {
      const ana = await registrar();
      const creada = await crearEmpresa(ana);
      const login = () =>
        http()
          .post('/auth/login')
          .send({ correo: ana.usuario.correo, contrasena: CONTRASENA })
          .expect(200);

      expect(contenido((await login()).body.tokenAcceso).tid).toBe(
        creada.empresa.id,
      );
      await ponerEstado(creada.empresa.id, ana.usuario.id, 'suspendida');
      expect(contenido((await login()).body.tokenAcceso).tid).toBeNull();
    });
  });

  describe('Códigos y solicitudes (B39)', () => {
    it('vista previa: 200 con la empresa, el rol y si pide aprobación; acepta el código sin guion y en minúsculas', async () => {
      const duena = await crearEmpresa(await registrar(), 'Bufete Andrade');
      const luis = await registrar();
      const codigo = await crearCodigo(duena.empresa.id, {
        rol: 'asistente_legal',
      });

      const { body } = await con(
        http().post('/invitations/preview'),
        luis.tokenAcceso,
      )
        .send({ codigo: codigo.replace('-', '').toLowerCase() })
        .expect(200);
      expect(body).toEqual({
        empresa: {
          id: duena.empresa.id,
          nombre: 'Bufete Andrade',
          verificada: false,
        },
        rol: { codigo: 'asistente_legal', nombre: 'Asistente legal' },
        requiereAprobacion: true,
      });
      // La vista previa no crea nada.
      expect(
        await prisma.membresia.count({ where: { usuarioId: luis.usuario.id } }),
      ).toBe(0);
    });

    it('404 CODIGO_INVALIDO con un código que no existe', async () => {
      const luis = await registrar();
      const { body } = await con(
        http().post('/invitations/preview'),
        luis.tokenAcceso,
      )
        .send({ codigo: 'ZZZ-999' })
        .expect(404);
      expect(body.codigo).toBe('CODIGO_INVALIDO');
    });

    it.each([
      ['vencido', { venceEn: new Date(Date.now() - 60_000) }],
      ['revocado', { revocado: true }],
      ['sin usos', { usosMaximos: 0 }],
    ])(
      '410 CODIGO_VENCIDO: %s (vista previa y canje)',
      async (_caso, opciones) => {
        const duena = await crearEmpresa(await registrar());
        const luis = await registrar();
        const codigo = await crearCodigo(duena.empresa.id, opciones);
        for (const ruta of ['/invitations/preview', '/invitations/redeem']) {
          const { body } = await con(http().post(ruta), luis.tokenAcceso)
            .send({ codigo })
            .expect(410);
          expect(body.codigo).toBe('CODIGO_VENCIDO');
        }
      },
    );

    it('409 YA_ES_MIEMBRO si ya es parte de la empresa', async () => {
      const ana = await registrar();
      const creada = await crearEmpresa(ana);
      const codigo = await crearCodigo(creada.empresa.id);
      const { body } = await con(
        http().post('/invitations/redeem'),
        creada.tokenAcceso,
      )
        .send({ codigo })
        .expect(409);
      expect(body.codigo).toBe('YA_ES_MIEMBRO');
    });

    it('canje con aprobación: 201 solicitud en espera, sin sesión; repetir da 409 SOLICITUD_EXISTENTE', async () => {
      const duena = await crearEmpresa(await registrar(), 'Notaría Primera');
      const luis = await registrar();
      const codigo = await crearCodigo(duena.empresa.id);

      const { body } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      expect(body).toEqual({
        solicitud: {
          id: expect.any(String),
          estado: 'en_espera',
          empresa: {
            id: duena.empresa.id,
            nombre: 'Notaría Primera',
            verificada: false,
          },
          rol: { codigo: 'abogado', nombre: 'Abogado/a' },
          creadaEn: expect.any(String),
        },
        sesion: null,
      });
      const membresia = await prisma.membresia.findUniqueOrThrow({
        where: { id: body.solicitud.id },
      });
      expect(membresia).toMatchObject({
        estado: 'en_espera',
        origen: 'codigo',
        usuarioId: luis.usuario.id,
      });
      expect(
        (
          await prisma.invitacion.findFirstOrThrow({
            where: { tenantId: duena.empresa.id },
          })
        ).usos,
      ).toBe(1);

      // /auth/me la muestra como pendiente; no es el espacio activo.
      const { body: yo } = await con(
        http().get('/auth/me'),
        luis.tokenAcceso,
      ).expect(200);
      expect(yo.empresas).toEqual([
        expect.objectContaining({
          id: duena.empresa.id,
          estadoMembresia: 'en_espera',
        }),
      ]);
      expect(yo.empresaActivaId).toBeNull();

      for (const ruta of ['/invitations/redeem', '/invitations/preview']) {
        const repetido = await con(http().post(ruta), luis.tokenAcceso)
          .send({ codigo })
          .expect(409);
        expect(repetido.body.codigo).toBe('SOLICITUD_EXISTENTE');
      }
    });

    it('canje con acceso inmediato: 201 aprobada y la sesión nueva ya trae la empresa', async () => {
      const duena = await crearEmpresa(await registrar());
      const luis = await registrar();
      const { sid } = contenido(luis.tokenAcceso);
      const codigo = await crearCodigo(duena.empresa.id, {
        requiereAprobacion: false,
        rol: 'contador',
      });

      const { body } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      expect(body.solicitud).toMatchObject({
        estado: 'aprobada',
        rol: { codigo: 'contador', nombre: 'Contador/a' },
      });
      expect(contenido(body.sesion.tokenAcceso)).toMatchObject({
        tid: duena.empresa.id,
        sid,
      });
      const { body: yo } = await con(
        http().get('/auth/me'),
        body.sesion.tokenAcceso,
      ).expect(200);
      expect(yo.empresas).toEqual([
        expect.objectContaining({
          id: duena.empresa.id,
          rol: 'Contador/a',
          estadoMembresia: 'activa',
        }),
      ]);
    });

    it('después de un rechazo puede volver a pedir: se reutiliza la misma membresía', async () => {
      const duena = await crearEmpresa(await registrar());
      const luis = await registrar();
      const codigo = await crearCodigo(duena.empresa.id);
      const { body: primera } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      await ponerEstado(duena.empresa.id, luis.usuario.id, 'rechazada');

      const { body: segunda } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      expect(segunda.solicitud).toMatchObject({
        id: primera.solicitud.id,
        estado: 'en_espera',
      });
      expect(
        await prisma.membresia.count({ where: { usuarioId: luis.usuario.id } }),
      ).toBe(1);
    });

    it('403 SIN_ACCESO_EMPRESA: un código no sirve para saltarse una suspensión', async () => {
      const duena = await crearEmpresa(await registrar());
      const luis = await registrar();
      const codigo = await crearCodigo(duena.empresa.id);
      await con(http().post('/invitations/redeem'), luis.tokenAcceso)
        .send({ codigo })
        .expect(201);
      await ponerEstado(duena.empresa.id, luis.usuario.id, 'suspendida');
      const { body } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(403);
      expect(body.codigo).toBe('SIN_ACCESO_EMPRESA');
    });

    it('el último uso del código: si dos personas canjean a la vez, solo una entra', async () => {
      const duena = await crearEmpresa(await registrar());
      const [luis, eva] = await Promise.all([registrar(), registrar()]);
      const codigo = await crearCodigo(duena.empresa.id, { usosMaximos: 1 });
      const respuestas = await Promise.all(
        [luis, eva].map((p) =>
          con(http().post('/invitations/redeem'), p.tokenAcceso).send({
            codigo,
          }),
        ),
      );
      expect(respuestas.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 410,
      ]);
    });

    it('GET /join-requests/me: lista las de la persona (aislamiento: nunca las de otra)', async () => {
      const duena = await crearEmpresa(await registrar(), 'Consultora Andina');
      const [luis, eva] = await Promise.all([registrar(), registrar()]);
      const codigo = await crearCodigo(duena.empresa.id);
      await con(http().post('/invitations/redeem'), luis.tokenAcceso)
        .send({ codigo })
        .expect(201);

      const { body } = await con(
        http().get('/join-requests/me'),
        luis.tokenAcceso,
      ).expect(200);
      expect(body.solicitudes).toEqual([
        expect.objectContaining({
          estado: 'en_espera',
          empresa: expect.objectContaining({ nombre: 'Consultora Andina' }),
        }),
      ]);
      const deEva = await con(
        http().get('/join-requests/me'),
        eva.tokenAcceso,
      ).expect(200);
      expect(deEva.body).toEqual({ solicitudes: [] });
      // El creador de la empresa no aparece: no fue una solicitud.
      const deDuena = await con(
        http().get('/join-requests/me'),
        duena.tokenAcceso,
      ).expect(200);
      expect(deDuena.body).toEqual({ solicitudes: [] });
    });

    it('DELETE /join-requests/me/:id: 204, idempotente, y después se puede volver a pedir', async () => {
      const duena = await crearEmpresa(await registrar());
      const luis = await registrar();
      const codigo = await crearCodigo(duena.empresa.id);
      const { body } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      const ruta = `/join-requests/me/${body.solicitud.id}`;

      await con(http().delete(ruta), luis.tokenAcceso).expect(204);
      await con(http().delete(ruta), luis.tokenAcceso).expect(204);
      const { body: lista } = await con(
        http().get('/join-requests/me'),
        luis.tokenAcceso,
      ).expect(200);
      expect(lista.solicitudes[0].estado).toBe('cancelada');
      // /auth/me ya no la muestra.
      const { body: yo } = await con(
        http().get('/auth/me'),
        luis.tokenAcceso,
      ).expect(200);
      expect(yo.empresas).toEqual([]);

      const { body: otraVez } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      expect(otraVez.solicitud).toMatchObject({
        id: body.solicitud.id,
        estado: 'en_espera',
      });
    });

    it('DELETE: nunca saca a alguien ya aprobado (204 sin cambios)', async () => {
      const duena = await crearEmpresa(await registrar());
      const luis = await registrar();
      const codigo = await crearCodigo(duena.empresa.id, {
        requiereAprobacion: false,
      });
      const { body } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);
      await con(
        http().delete(`/join-requests/me/${body.solicitud.id}`),
        luis.tokenAcceso,
      ).expect(204);
      expect(
        (
          await prisma.membresia.findUniqueOrThrow({
            where: { id: body.solicitud.id },
          })
        ).estado,
      ).toBe('activa');
    });

    it('DELETE: aislamiento, 404 con la solicitud de otra persona (y no la toca); 404 con un id mal formado', async () => {
      const duena = await crearEmpresa(await registrar());
      const [luis, eva] = await Promise.all([registrar(), registrar()]);
      const codigo = await crearCodigo(duena.empresa.id);
      const { body } = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo })
        .expect(201);

      const ajena = await con(
        http().delete(`/join-requests/me/${body.solicitud.id}`),
        eva.tokenAcceso,
      ).expect(404);
      expect(ajena.body.codigo).toBe('NO_ENCONTRADO');
      expect(
        (
          await prisma.membresia.findUniqueOrThrow({
            where: { id: body.solicitud.id },
          })
        ).estado,
      ).toBe('en_espera');
      await con(
        http().delete('/join-requests/me/no-es-uuid'),
        luis.tokenAcceso,
      ).expect(404);
    });

    it('429 DEMASIADOS_INTENTOS al sexto intento de la hora, con Retry-After; no afecta a otra persona', async () => {
      const duena = await crearEmpresa(await registrar());
      const [luis, eva] = await Promise.all([registrar(), registrar()]);
      const bueno = await crearCodigo(duena.empresa.id);
      // 5 intentos entre vista previa y canje, aunque fallen.
      for (const ruta of [
        '/invitations/preview',
        '/invitations/redeem',
        '/invitations/preview',
        '/invitations/redeem',
        '/invitations/preview',
      ]) {
        await con(http().post(ruta), luis.tokenAcceso)
          .send({ codigo: 'ZZZ-999' })
          .expect(404);
      }
      const bloqueado = await con(
        http().post('/invitations/redeem'),
        luis.tokenAcceso,
      )
        .send({ codigo: bueno })
        .expect(429);
      expect(bloqueado.body.codigo).toBe('DEMASIADOS_INTENTOS');
      const espera = Number(bloqueado.headers['retry-after']);
      expect(espera).toBeGreaterThan(3500);
      expect(espera).toBeLessThanOrEqual(3600);
      // La bitácora no guarda el código.
      const intentos = await prisma.auditoria.findMany({
        where: { actorId: luis.usuario.id, accion: 'invitacion.intento' },
      });
      expect(intentos).toHaveLength(5);
      expect(JSON.stringify(intentos)).not.toContain('ZZZ');

      await con(http().post('/invitations/preview'), eva.tokenAcceso)
        .send({ codigo: bueno })
        .expect(200);
    });
  });

  describe('PATCH /users/me/onboarding (B34)', () => {
    const datos = (nombreUsuario: string) => ({
      nombreVisible: 'Andrea Ruiz',
      nombreUsuario,
      perfilProfesional: {
        rol: 'abogado',
        materias: ['penal', 'laboral'],
        matricula: '17-2015-123a',
      },
      modo: 'colaborativo',
      preferencias: {
        usos: ['redactar_escritos', 'resumir_documentos'],
        canal: 'voz',
        notificaciones: { plazos: false, resumenDiario: true },
      },
    });
    const usuarioUnico = () =>
      `andrea.${randomUUID().slice(0, 8).replace(/^\d/, 'a')}`;

    it('200: guarda todo y marca el onboarding como completo', async () => {
      const ana = await registrar();
      const nombreUsuario = usuarioUnico();
      const { body } = await con(
        http().patch('/users/me/onboarding'),
        ana.tokenAcceso,
      )
        .send(datos(`@${nombreUsuario.toUpperCase()} `))
        .expect(200);
      expect(body.usuario).toMatchObject({
        id: ana.usuario.id,
        nombreVisible: 'Andrea Ruiz',
        nombreUsuario,
        onboardingCompleto: true,
      });
      const perfil = await prisma.perfil.findUniqueOrThrow({
        where: { usuarioId: ana.usuario.id },
      });
      expect(perfil).toMatchObject({
        rolProfesional: 'abogado',
        materias: ['laboral', 'penal'],
        matricula: '17-2015-123A',
        modoTrabajo: 'colaborativo',
        usos: ['resumir_documentos', 'redactar_escritos'],
        canalPreferido: 'voz',
        notificarPlazos: false,
        resumenDiario: true,
      });
      const { body: yo } = await con(
        http().get('/auth/me'),
        ana.tokenAcceso,
      ).expect(200);
      expect(yo.usuario.onboardingCompleto).toBe(true);
    });

    it('se puede repetir: actualiza los datos y conserva la fecha en que terminó', async () => {
      const ana = await registrar();
      await con(http().patch('/users/me/onboarding'), ana.tokenAcceso)
        .send(datos(usuarioUnico()))
        .expect(200);
      const antes = await prisma.usuario.findUniqueOrThrow({
        where: { id: ana.usuario.id },
      });

      const otro = { ...datos(usuarioUnico()), modo: 'personal' };
      await con(http().patch('/users/me/onboarding'), ana.tokenAcceso)
        .send(otro)
        .expect(200);
      const despues = await prisma.usuario.findUniqueOrThrow({
        where: { id: ana.usuario.id },
        include: { perfil: true },
      });
      expect(despues.onboardingCompletoEn).toEqual(antes.onboardingCompletoEn);
      expect(despues.perfil?.modoTrabajo).toBe('personal');
    });

    it('409 USUARIO_EN_USO si otra persona ya tiene ese @usuario', async () => {
      const [ana, luis] = await Promise.all([registrar(), registrar()]);
      const nombreUsuario = usuarioUnico();
      await con(http().patch('/users/me/onboarding'), ana.tokenAcceso)
        .send(datos(nombreUsuario))
        .expect(200);
      const { body } = await con(
        http().patch('/users/me/onboarding'),
        luis.tokenAcceso,
      )
        .send(datos(nombreUsuario))
        .expect(409);
      expect(body.codigo).toBe('USUARIO_EN_USO');
      expect(body.campos).toHaveProperty('nombreUsuario');
      // A Luis no se le guardó nada a medias.
      expect(
        await prisma.perfil.findUnique({
          where: { usuarioId: luis.usuario.id },
        }),
      ).toBeNull();
    });

    it('400 VALIDACION con los campos marcados', async () => {
      const ana = await registrar();
      const { body } = await con(
        http().patch('/users/me/onboarding'),
        ana.tokenAcceso,
      )
        .send({
          ...datos('admin'),
          perfilProfesional: { rol: 'abogado', materias: [], matricula: 'ABC' },
          preferencias: {
            usos: [],
            canal: 'voz',
            notificaciones: { plazos: true, resumenDiario: true },
          },
        })
        .expect(400);
      expect(body.codigo).toBe('VALIDACION');
      expect(Object.keys(body.campos).sort()).toEqual([
        'nombreUsuario',
        'perfilProfesional.matricula',
        'preferencias.usos',
      ]);
    });

    it('401 sin token', async () => {
      await http()
        .patch('/users/me/onboarding')
        .send(datos('andrea'))
        .expect(401);
    });
  });
});
