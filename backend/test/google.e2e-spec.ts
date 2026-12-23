import { randomInt, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import {
  type CuentaGoogle,
  GoogleNoDisponible,
  VERIFICADOR_GOOGLE,
  type VerificadorGoogle,
} from './../src/auth/google/verificador-google';
import type { PrismaClient } from './../src/generated/prisma/client';
import { bdAdmin } from './bd-admin';

// B32: POST /auth/google contra PostgreSQL real. Google se reemplaza por un
// verificador falso (sin red): cada "idToken" de prueba es una llave de
// `cuentas`. Lo que hace la librería de Google (firma, vencimiento,
// destinatario) se prueba en src/auth/google/google.spec.ts.
const DOMINIO = '@pruebas-b32.leggal.test';
const CONTRASENA = 'Lunes.Claro.2026';

const cuentas = new Map<string, CuentaGoogle>();
let googleCaido = false;

const verificadorFalso: VerificadorGoogle = {
  verificar: (idToken) => {
    if (googleCaido) return Promise.reject(new GoogleNoDisponible());
    return Promise.resolve(cuentas.get(idToken) ?? null);
  },
};

async function crearApp(verificador: VerificadorGoogle | null) {
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(VERIFICADOR_GOOGLE)
    .useValue(verificador)
    .compile();
  const app = modulo.createNestApplication<INestApplication<App>>();
  await app.init();
  return app;
}

interface Sesion {
  tokenAcceso: string;
  tokenRefresco: string;
  usuario: { id: string; correo: string; correoVerificado: boolean };
}

describe('B32: POST /auth/google (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let jwt: JwtService;

  const http = () => request(app.getHttpServer());
  const con = (peticion: request.Test, token: string) =>
    peticion.set('Authorization', `Bearer ${token}`);
  const contenido = (token: string) =>
    jwt.decode<{ sub: string; tid: string | null; sid: string }>(token);

  /** Una cuenta de Google de prueba; devuelve su idToken falso. */
  function cuentaGoogle(datos: Partial<CuentaGoogle> = {}): string {
    const idToken = `token-${randomUUID()}`;
    cuentas.set(idToken, {
      sub: String(randomInt(10 ** 9, 10 ** 10)),
      correo: `persona.${randomUUID()}${DOMINIO}`,
      correoVerificado: true,
      nombre: 'Andrea Ruiz Mora',
      ...datos,
    });
    return idToken;
  }
  const google = (idToken: string, aceptaTerminos?: true) =>
    http()
      .post('/auth/google')
      .send({ idToken, ...(aceptaTerminos && { aceptaTerminos }) });

  async function registrarConContrasena(correo: string): Promise<Sesion> {
    const { body } = await http()
      .post('/auth/register')
      .send({
        nombre: 'Luis Contrasena',
        correo,
        contrasena: CONTRASENA,
        aceptaTerminos: true,
      })
      .expect(201);
    return body as Sesion;
  }
  const login = (correo: string) =>
    http().post('/auth/login').send({ correo, contrasena: CONTRASENA });

  beforeAll(async () => {
    app = await crearApp(verificadorFalso);
    prisma = bdAdmin();
    jwt = app.get(JwtService);
  });

  afterEach(() => {
    googleCaido = false;
  });

  afterAll(async () => {
    const deEstasPruebas = { correo: { endsWith: DOMINIO } };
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

  describe('validación y errores', () => {
    it.each([
      ['sin idToken', {}],
      ['idToken vacío', { idToken: '' }],
      [
        'con un campo de más (tenantId)',
        { idToken: 'x', tenantId: randomUUID() },
      ],
      ['aceptaTerminos en false', { idToken: 'x', aceptaTerminos: false }],
    ])('%s: 400 VALIDACION', async (_caso, cuerpo) => {
      const { body } = await http()
        .post('/auth/google')
        .send(cuerpo)
        .expect(400);
      expect(body.codigo).toBe('VALIDACION');
    });

    it('un token que Google no reconoce: 401 GOOGLE_TOKEN_INVALIDO', async () => {
      const { body } = await google('token-falso').expect(401);
      expect(body).toEqual({
        codigo: 'GOOGLE_TOKEN_INVALIDO',
        mensaje:
          'No pudimos confirmar tu cuenta de Google. Inténtalo de nuevo.',
        campos: null,
      });
    });

    it('Google no responde: 503 GOOGLE_NO_DISPONIBLE', async () => {
      googleCaido = true;
      const { body } = await google(cuentaGoogle()).expect(503);
      expect(body.codigo).toBe('GOOGLE_NO_DISPONIBLE');
    });

    it('sin GOOGLE_CLIENT_ID: 503 GOOGLE_NO_DISPONIBLE', async () => {
      const sinGoogle = await crearApp(null);
      const { body } = await request(sinGoogle.getHttpServer())
        .post('/auth/google')
        .send({ idToken: cuentaGoogle() })
        .expect(503);
      expect(body.codigo).toBe('GOOGLE_NO_DISPONIBLE');
      await sinGoogle.close();
    });

    it('correo sin verificar en Google: 403 y no crea nada', async () => {
      const idToken = cuentaGoogle({ correoVerificado: false });
      const { body } = await google(idToken, true).expect(403);
      expect(body.codigo).toBe('GOOGLE_CORREO_NO_VERIFICADO');
      const correo = cuentas.get(idToken)!.correo;
      expect(await prisma.usuario.count({ where: { correo } })).toBe(0);
    });
  });

  describe('cuenta nueva', () => {
    it('sin aceptaTerminos: 422 TERMINOS_REQUERIDOS y no crea nada', async () => {
      const idToken = cuentaGoogle();
      const { body } = await google(idToken).expect(422);
      expect(body.codigo).toBe('TERMINOS_REQUERIDOS');
      const correo = cuentas.get(idToken)!.correo;
      expect(await prisma.usuario.count({ where: { correo } })).toBe(0);
    });

    it('con aceptaTerminos: crea la cuenta verificada y sin contraseña, y abre la sesión', async () => {
      const idToken = cuentaGoogle({ nombre: '  María José Pérez  ' });
      const cuenta = cuentas.get(idToken)!;
      const { body } = await google(idToken, true).expect(200);

      expect(body).toMatchObject({
        tokenAcceso: expect.any(String),
        tokenRefresco: expect.any(String),
        venceEn: expect.any(Number),
        usuario: {
          correo: cuenta.correo,
          nombre: 'María José Pérez',
          correoVerificado: true,
        },
      });
      expect(contenido(body.tokenAcceso)).toMatchObject({
        sub: body.usuario.id,
        tid: null,
      });

      const usuario = await prisma.usuario.findUniqueOrThrow({
        where: { id: body.usuario.id },
        include: { identidadesExternas: true, aceptacionesLegales: true },
      });
      expect(usuario.hashContrasena).toBeNull();
      expect(usuario.correoVerificadoEn).not.toBeNull();
      expect(usuario.identidadesExternas).toEqual([
        expect.objectContaining({
          proveedor: 'google',
          idProveedor: cuenta.sub,
          correo: cuenta.correo,
        }),
      ]);
      expect(
        usuario.aceptacionesLegales.map((a) => a.documento).sort(),
      ).toEqual(['privacidad', 'terminos']);

      const eventos = await prisma.auditoria.findMany({
        where: { actorId: usuario.id },
        orderBy: { creadoEn: 'asc' },
      });
      expect(eventos.map((e) => [e.accion, e.detalle])).toEqual([
        ['auth.registro', expect.objectContaining({ metodo: 'google' })],
        ['auth.login', expect.objectContaining({ metodo: 'google' })],
      ]);

      // El token sirve como cualquier otro, y el refresh también.
      await con(http().get('/auth/me'), body.tokenAcceso).expect(200);
      await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: body.tokenRefresco })
        .expect(200);
      // Sin contraseña: el login con correo responde como una equivocada.
      const { body: fallo } = await login(cuenta.correo).expect(401);
      expect(fallo.codigo).toBe('CREDENCIALES_INVALIDAS');
    });

    it('la segunda vez entra a la misma cuenta, sin pedir los Términos otra vez', async () => {
      const idToken = cuentaGoogle();
      const primera = await google(idToken, true).expect(200);
      const segunda = await google(idToken).expect(200);
      expect(segunda.body.usuario.id).toBe(primera.body.usuario.id);
      expect(
        await prisma.identidadExterna.count({
          where: { usuarioId: primera.body.usuario.id },
        }),
      ).toBe(1);
    });

    it('encuentra la cuenta por el id de Google aunque el correo de Google cambie', async () => {
      const idToken = cuentaGoogle();
      const { body } = await google(idToken, true).expect(200);
      const cuenta = cuentas.get(idToken)!;
      const conOtroCorreo = cuentaGoogle({
        sub: cuenta.sub,
        correo: `cambiado.${randomUUID()}${DOMINIO}`,
      });
      const { body: otra } = await google(conOtroCorreo).expect(200);
      expect(otra.usuario.id).toBe(body.usuario.id);
    });

    it('guarda el correo en minúsculas y, sin nombre en Google, usa la parte antes de la @', async () => {
      const local = `mayus.${randomUUID()}`;
      const idToken = cuentaGoogle({
        correo: `${local.toUpperCase()}${DOMINIO.toUpperCase()}`,
        nombre: null,
      });
      const { body } = await google(idToken, true).expect(200);
      expect(body.usuario.correo).toBe(`${local}${DOMINIO}`);
      expect(body.usuario.nombre).toBe(local);
    });

    it('dos pedidos a la vez con la misma cuenta nueva crean una sola cuenta', async () => {
      const idToken = cuentaGoogle();
      const [a, b] = await Promise.all([
        google(idToken, true),
        google(idToken, true),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(a.body.usuario.id).toBe(b.body.usuario.id);
      const correo = cuentas.get(idToken)!.correo;
      expect(await prisma.usuario.count({ where: { correo } })).toBe(1);
    });
  });

  describe('cuenta que ya existe con ese correo', () => {
    it('verificada: vincula Google y la contraseña y las sesiones siguen sirviendo', async () => {
      const correo = `luis.${randomUUID()}${DOMINIO}`;
      const conContrasena = await registrarConContrasena(correo);
      await prisma.usuario.update({
        where: { id: conContrasena.usuario.id },
        data: { correoVerificadoEn: new Date() },
      });

      const { body } = await google(cuentaGoogle({ correo })).expect(200);
      expect(body.usuario.id).toBe(conContrasena.usuario.id);

      await login(correo).expect(200);
      await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: conContrasena.tokenRefresco })
        .expect(200);
      const vinculo = await prisma.auditoria.findFirstOrThrow({
        where: {
          actorId: body.usuario.id,
          accion: 'auth.google_vinculado',
        },
      });
      expect(vinculo.detalle).toMatchObject({ correoSinVerificar: false });
    });

    it('sin verificar: Google prueba el correo, se borra la contraseña ajena y se cierran sus sesiones', async () => {
      // Alguien registró este correo antes que su dueño, para esperarlo adentro.
      const correo = `victima.${randomUUID()}${DOMINIO}`;
      const intruso = await registrarConContrasena(correo);

      const { body } = await google(cuentaGoogle({ correo })).expect(200);
      expect(body.usuario).toMatchObject({
        id: intruso.usuario.id,
        correoVerificado: true,
      });

      // La contraseña del intruso ya no sirve, ni su sesión.
      await login(correo).expect(401);
      await http()
        .post('/auth/refresh')
        .send({ tokenRefresco: intruso.tokenRefresco })
        .expect(401);
      await con(http().get('/auth/me'), intruso.tokenAcceso).expect(401);
      // La sesión que abrió Google sí sirve.
      await con(http().get('/auth/me'), body.tokenAcceso).expect(200);

      const vinculo = await prisma.auditoria.findFirstOrThrow({
        where: {
          actorId: body.usuario.id,
          accion: 'auth.google_vinculado',
        },
      });
      expect(vinculo.detalle).toMatchObject({ correoSinVerificar: true });
    });

    it('suspendida: 403 USUARIO_INACTIVO y queda el intento en la bitácora', async () => {
      const idToken = cuentaGoogle();
      const { body } = await google(idToken, true).expect(200);
      await prisma.usuario.update({
        where: { id: body.usuario.id },
        data: { estado: 'suspendido' },
      });
      const { body: fallo } = await google(idToken).expect(403);
      expect(fallo.codigo).toBe('USUARIO_INACTIVO');
      const intento = await prisma.auditoria.findFirstOrThrow({
        where: { actorId: body.usuario.id, accion: 'auth.login_fallido' },
      });
      expect(intento.detalle).toMatchObject({
        motivo: 'usuario_inactivo',
        metodo: 'google',
      });
    });
  });

  describe('aislamiento entre empresas', () => {
    it('vuelve a la última empresa de la persona, y otra persona de Google no entra a ella', async () => {
      const anaToken = cuentaGoogle();
      const ana = (await google(anaToken, true).expect(200)).body as Sesion;
      const { body: creada } = await con(
        http().post('/tenants'),
        ana.tokenAcceso,
      )
        .send({
          tipo: 'empresa',
          razonSocial: 'Estudio de Ana',
          ruc: `179${String(randomInt(0, 10_000_000)).padStart(7, '0')}001`,
          tamanoEquipo: '6-20',
        })
        .expect(201);
      const empresaId: string = creada.empresa.id;

      // Ana entra de nuevo con Google: vuelve a su empresa.
      const otraVez = await google(anaToken).expect(200);
      expect(contenido(otraVez.body.tokenAcceso).tid).toBe(empresaId);
      await con(http().get('/members'), otraVez.body.tokenAcceso).expect(200);

      // Luis entra con Google: sin empresa, y no puede pasarse a la de Ana.
      const luis = (await google(cuentaGoogle(), true).expect(200))
        .body as Sesion;
      expect(contenido(luis.tokenAcceso).tid).toBeNull();
      const { body: sinEmpresa } = await con(
        http().get('/members'),
        luis.tokenAcceso,
      ).expect(403);
      expect(sinEmpresa.codigo).toBe('EMPRESA_NO_ELEGIDA');
      const { body: ajena } = await con(
        http().post('/auth/switch-tenant'),
        luis.tokenAcceso,
      )
        .send({ empresaId })
        .expect(403);
      expect(ajena.codigo).toBe('SIN_ACCESO_EMPRESA');
    });
  });
});
