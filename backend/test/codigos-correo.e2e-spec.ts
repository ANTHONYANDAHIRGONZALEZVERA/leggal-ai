import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { hashCodigo, huellaCorreo } from './../src/auth/codigos/codigo-correo';
import {
  LIMITES_RECUPERACION,
  type LimitesRecuperacion,
} from './../src/auth/codigos/recuperacion.service';
import { LimitadorVentana } from './../src/comun/limite/limitador-ventana';
import { type Entorno, ENTORNO } from './../src/config/entorno';
import { CorreoService } from './../src/correo/correo.service';
import type { TransporteMemoria } from './../src/correo/transportes';
import type { PrismaClient } from './../src/generated/prisma/client';
import { bdAdmin } from './bd-admin';

// B27 (verificar el correo), B28 (recuperar la contraseña) y B29 (correos)
// contra PostgreSQL real (docker compose up -d). Los correos quedan en memoria
// (CORREO_TRANSPORTE=memoria, test/entorno-pruebas.ts) y de ahí se leen los
// códigos. Todo cuelga de @pruebas-b27.leggal.test y se borra al terminar.
const DOMINIO = '@pruebas-b27.leggal.test';
const CONTRASENA = 'Lunes.Claro.2026';
const NUEVA = 'Martes.Nuevo.2026';
const HORA = 60 * 60 * 1000;

interface Sesion {
  tokenAcceso: string;
  tokenRefresco: string;
  usuario: { id: string; correo: string; correoVerificado: boolean };
}

const limites = (maximo: number): LimitesRecuperacion => ({
  olvide: new LimitadorVentana(maximo, HORA),
  restablecer: new LimitadorVentana(maximo, HORA),
});

async function crearApp(limitesIp: LimitesRecuperacion) {
  const modulo = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LIMITES_RECUPERACION)
    .useValue(limitesIp)
    .compile();
  const app = modulo.createNestApplication<INestApplication<App>>();
  await app.init();
  return app;
}

describe('Códigos por correo: verificar y recuperar (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let buzon: TransporteMemoria;
  let secreto: string;
  const inicio = new Date();
  /** Correos usados en "forgot": sus huellas se borran al terminar. */
  const correosUsados = new Set<string>();

  const http = () => request(app.getHttpServer());
  const con = (peticion: request.Test, token: string) =>
    peticion.set('Authorization', `Bearer ${token}`);
  const correoNuevo = () => `persona.${randomUUID()}${DOMINIO}`;

  async function registrar(correo = correoNuevo()): Promise<Sesion> {
    const { body } = await http()
      .post('/auth/register')
      .send({
        nombre: 'Andrea Ruiz Mora',
        correo,
        contrasena: CONTRASENA,
        aceptaTerminos: true,
      })
      .expect(201);
    return body as Sesion;
  }

  const verificar = (sesion: Sesion, codigo: string) =>
    con(http().post('/auth/verify-email'), sesion.tokenAcceso).send({ codigo });
  const reenviar = (sesion: Sesion) =>
    con(http().post('/auth/verify-email/resend'), sesion.tokenAcceso);
  const olvide = (correo: string) => {
    correosUsados.add(correo);
    return http().post('/auth/password/forgot').send({ correo });
  };
  const restablecer = (correo: string, codigo: string, contrasena = NUEVA) =>
    http().post('/auth/password/reset').send({ correo, codigo, contrasena });

  /** Un código que no es el bueno (el bueno nunca termina en el mismo dígito). */
  const otroCodigo = (codigo: string) =>
    `${codigo.slice(0, 5)}${(Number(codigo[5]) + 1) % 10}`;

  /** Simula que el último código de ese dueño se pidió hace `ms`. */
  const atrasar = (filtro: object, ms: number) =>
    prisma.$executeRawUnsafe(
      `UPDATE codigos_verificacion SET creado_en = creado_en - interval '${ms} milliseconds' WHERE ${Object.entries(
        filtro,
      )
        .map(([columna, valor]) => `${columna} = '${String(valor)}'`)
        .join(' AND ')}`,
    );

  const codigosDe = (usuarioId: string) =>
    prisma.codigoVerificacion.findMany({
      where: { usuarioId },
      orderBy: { creadoEn: 'asc' },
    });

  beforeAll(async () => {
    app = await crearApp(limites(10_000));
    prisma = bdAdmin();
    buzon = app.get(CorreoService).buzon()!;
    secreto = app.get<Entorno>(ENTORNO).JWT_SECRETO;
  });

  afterAll(async () => {
    const deEstasPruebas = { correo: { endsWith: DOMINIO } };
    await prisma.codigoVerificacion.deleteMany({
      where: {
        huellaCorreo: {
          in: [...correosUsados].map((c) => huellaCorreo(c, secreto)),
        },
      },
    });
    await prisma.auditoria.deleteMany({
      where: {
        OR: [
          { actor: deEstasPruebas },
          // forgot y login sin cuenta: sin actor, se reconocen por la hora.
          {
            actorId: null,
            tenantId: null,
            accion: { in: ['auth.olvide_contrasena', 'auth.login_fallido'] },
            creadoEn: { gte: inicio },
          },
        ],
      },
    });
    await prisma.usuario.deleteMany({ where: deEstasPruebas });
    await app.close();
  });

  // -------------------------------------------------------------------------
  describe('Verificar el correo (B27)', () => {
    it('registrarse envía el código por correo, guardado solo como HMAC', async () => {
      const ana = await registrar();
      expect(ana.usuario.correoVerificado).toBe(false);
      const [mensaje] = buzon.para(ana.usuario.correo);
      expect(mensaje.asunto).toMatch(/^\d{6} es tu código de Leggal AI$/);
      expect(mensaje.texto).toContain('Hola, Andrea:');
      expect(mensaje.texto).toContain('vence en 10 minutos');

      const codigo = buzon.ultimoCodigo(ana.usuario.correo)!;
      const [fila] = await codigosDe(ana.usuario.id);
      expect(fila).toMatchObject({
        tipo: 'verificar_correo',
        intentos: 0,
        usadoEn: null,
        huellaCorreo: null,
      });
      expect(fila.hashCodigo).toMatch(/^[0-9a-f]{64}$/);
      expect(fila.hashCodigo).not.toContain(codigo);
      const vida = fila.venceEn.getTime() - fila.creadoEn.getTime();
      expect(vida).toBe(10 * 60 * 1000);
    });

    it('código correcto: 200 con correoVerificado, bitácora, e idempotente', async () => {
      const ana = await registrar();
      const codigo = buzon.ultimoCodigo(ana.usuario.correo)!;

      const { body: error } = await verificar(ana, otroCodigo(codigo)).expect(
        400,
      );
      expect(error).toEqual({
        codigo: 'CODIGO_INCORRECTO',
        mensaje: 'El código no es correcto.',
        campos: { codigo: 'El código no es correcto' },
      });

      const { body } = await verificar(ana, codigo).expect(200);
      expect(body.usuario).toMatchObject({
        id: ana.usuario.id,
        correoVerificado: true,
      });
      const [evento] = await prisma.auditoria.findMany({
        where: { actorId: ana.usuario.id, accion: 'auth.verificar_correo' },
      });
      expect(evento.tenantId).toBeNull();
      expect(evento.detalle).toHaveProperty('dispositivo');

      // Ya verificado: 200 aunque el código esté mal o ya usado.
      await verificar(ana, '000000').expect(200);
      const { body: yo } = await con(
        http().get('/auth/me'),
        ana.tokenAcceso,
      ).expect(200);
      expect(yo.usuario.correoVerificado).toBe(true);
    });

    it('5 intentos fallidos: el sexto responde 429, también con el código correcto', async () => {
      const ana = await registrar();
      const codigo = buzon.ultimoCodigo(ana.usuario.correo)!;
      for (let i = 0; i < 5; i++) {
        await verificar(ana, otroCodigo(codigo)).expect(400);
      }
      const { body } = await verificar(ana, codigo).expect(429);
      expect(body.codigo).toBe('DEMASIADOS_INTENTOS');
      const [fila] = await codigosDe(ana.usuario.id);
      expect(fila.intentos).toBe(5);
    });

    it('5 intentos simultáneos nunca cuentan más de 5', async () => {
      const ana = await registrar();
      const codigo = buzon.ultimoCodigo(ana.usuario.correo)!;
      const respuestas = await Promise.all(
        Array.from({ length: 8 }, () => verificar(ana, otroCodigo(codigo))),
      );
      const estados = respuestas.map((r) => r.status);
      expect(estados.filter((e) => e === 400).length).toBeLessThanOrEqual(5);
      expect(estados.every((e) => e === 400 || e === 429)).toBe(true);
      const [fila] = await codigosDe(ana.usuario.id);
      expect(fila.intentos).toBe(5);
    });

    it('código vencido: 410 CODIGO_EXPIRADO', async () => {
      const ana = await registrar();
      const codigo = buzon.ultimoCodigo(ana.usuario.correo)!;
      await prisma.codigoVerificacion.updateMany({
        where: { usuarioId: ana.usuario.id },
        data: { venceEn: new Date(Date.now() - 1000) },
      });
      const { body } = await verificar(ana, codigo).expect(410);
      expect(body.codigo).toBe('CODIGO_EXPIRADO');
    });

    it('reenviar: espera 45 s (429 con Retry-After); después el código anterior deja de servir', async () => {
      const ana = await registrar();
      const viejo = buzon.ultimoCodigo(ana.usuario.correo)!;

      const espera = await reenviar(ana).expect(429);
      expect(espera.body.codigo).toBe('ESPERA_REENVIO');
      const segundos = Number(espera.headers['retry-after']);
      expect(segundos).toBeGreaterThan(40);
      expect(segundos).toBeLessThanOrEqual(45);

      await atrasar({ usuario_id: ana.usuario.id }, 46_000);
      await reenviar(ana).expect(204);
      const nuevo = buzon.ultimoCodigo(ana.usuario.correo)!;
      expect(buzon.para(ana.usuario.correo)).toHaveLength(2);

      if (viejo !== nuevo) {
        const { body } = await verificar(ana, viejo).expect(400);
        expect(body.codigo).toBe('CODIGO_INCORRECTO');
      }
      await verificar(ana, nuevo).expect(200);
    });

    it('tope de 5 códigos por hora: el sexto responde 429 con Retry-After cercano a una hora', async () => {
      const ana = await registrar();
      for (let i = 0; i < 4; i++) {
        await atrasar({ usuario_id: ana.usuario.id }, 46_000);
        await reenviar(ana).expect(204);
      }
      await atrasar({ usuario_id: ana.usuario.id }, 46_000);
      const { body, headers } = await reenviar(ana).expect(429);
      expect(body.codigo).toBe('ESPERA_REENVIO');
      expect(Number(headers['retry-after'])).toBeGreaterThan(3000);
      expect(buzon.para(ana.usuario.correo)).toHaveLength(5);
    });

    it('reenviar con el correo ya verificado: 204 sin enviar nada', async () => {
      const ana = await registrar();
      await verificar(ana, buzon.ultimoCodigo(ana.usuario.correo)!).expect(200);
      await atrasar({ usuario_id: ana.usuario.id }, 46_000);
      await reenviar(ana).expect(204);
      expect(buzon.para(ana.usuario.correo)).toHaveLength(1);
    });

    it('sin token: 401 en las tres rutas', async () => {
      await http()
        .post('/auth/verify-email')
        .send({ codigo: '123456' })
        .expect(401);
      await http().post('/auth/verify-email/resend').expect(401);
      await http()
        .patch('/auth/email')
        .send({ correo: correoNuevo() })
        .expect(401);
    });
  });

  // -------------------------------------------------------------------------
  describe('Cambiar el correo antes de verificarlo (B27)', () => {
    const cambiar = (sesion: Sesion, correo: string) =>
      con(http().patch('/auth/email'), sesion.tokenAcceso).send({ correo });

    it('cambia el correo, envía un código al nuevo e invalida el del anterior', async () => {
      const ana = await registrar();
      const viejo = buzon.ultimoCodigo(ana.usuario.correo)!;
      const nuevoCorreo = correoNuevo();

      const { body } = await cambiar(ana, nuevoCorreo.toUpperCase()).expect(
        200,
      );
      expect(body.usuario).toMatchObject({
        correo: nuevoCorreo,
        correoVerificado: false,
      });
      const nuevo = buzon.ultimoCodigo(nuevoCorreo)!;
      expect(nuevo).toMatch(/^\d{6}$/);

      if (viejo !== nuevo) await verificar(ana, viejo).expect(400);
      await verificar(ana, nuevo).expect(200);

      const [evento] = await prisma.auditoria.findMany({
        where: { actorId: ana.usuario.id, accion: 'auth.cambiar_correo' },
      });
      expect(evento.detalle).toMatchObject({
        correoAnterior: ana.usuario.correo,
        correoNuevo: nuevoCorreo,
      });
      // Con el correo nuevo se inicia sesión; con el anterior ya no.
      await http()
        .post('/auth/login')
        .send({ correo: nuevoCorreo, contrasena: CONTRASENA })
        .expect(200);
      await http()
        .post('/auth/login')
        .send({ correo: ana.usuario.correo, contrasena: CONTRASENA })
        .expect(401);
    });

    it('409 CORREO_EN_USO con el correo de otra cuenta', async () => {
      const ana = await registrar();
      const luis = await registrar();
      const { body } = await cambiar(ana, luis.usuario.correo).expect(409);
      expect(body).toEqual({
        codigo: 'CORREO_EN_USO',
        mensaje: 'Ya existe una cuenta con este correo.',
        campos: { correo: 'Ya existe una cuenta con este correo.' },
      });
    });

    it('409 CORREO_YA_VERIFICADO después de verificar', async () => {
      const ana = await registrar();
      await verificar(ana, buzon.ultimoCodigo(ana.usuario.correo)!).expect(200);
      const { body } = await cambiar(ana, correoNuevo()).expect(409);
      expect(body.codigo).toBe('CORREO_YA_VERIFICADO');
    });

    it('al mismo correo cuenta como reenviar: respeta los 45 s', async () => {
      const ana = await registrar();
      const { body } = await cambiar(ana, ana.usuario.correo).expect(429);
      expect(body.codigo).toBe('ESPERA_REENVIO');
    });

    it('400 VALIDACION con un correo mal escrito', async () => {
      const ana = await registrar();
      const { body } = await cambiar(ana, 'no-es-un-correo').expect(400);
      expect(body.campos).toHaveProperty('correo');
    });
  });

  // -------------------------------------------------------------------------
  describe('Recuperar la contraseña sin revelar qué correos existen (B28)', () => {
    /** Una cuenta y un correo sin cuenta, para comparar las respuestas. */
    async function pareja() {
      const ana = await registrar();
      return { conCuenta: ana.usuario.correo, sinCuenta: correoNuevo(), ana };
    }

    const respuesta = (r: request.Response) => ({
      estado: r.status,
      cuerpo: r.body as unknown,
      reintentar: r.headers['retry-after'],
    });

    it('control: sin "forgot" previo, las dos responden exactamente igual (410)', async () => {
      const { conCuenta, sinCuenta } = await pareja();
      const a = await restablecer(conCuenta, '123456');
      const b = await restablecer(sinCuenta, '123456');
      expect(a.status).toBe(410);
      expect(respuesta(a)).toEqual(respuesta(b));
      expect(a.body.codigo).toBe('CODIGO_EXPIRADO');
    });

    it('forgot: 204 en los dos, código pendiente en los dos, correo solo a la cuenta', async () => {
      const { conCuenta, sinCuenta } = await pareja();
      const a = await olvide(conCuenta).expect(204);
      const b = await olvide(sinCuenta).expect(204);
      expect(a.body).toEqual(b.body);

      const pendientes = await prisma.codigoVerificacion.findMany({
        where: {
          tipo: 'recuperar_contrasena',
          huellaCorreo: {
            in: [
              huellaCorreo(conCuenta, secreto),
              huellaCorreo(sinCuenta, secreto),
            ],
          },
        },
      });
      expect(pendientes).toHaveLength(2);
      // Por la huella: ninguno guarda el correo ni la persona.
      expect(pendientes.every((p) => p.usuarioId === null)).toBe(true);
      expect(JSON.stringify(pendientes)).not.toContain(sinCuenta);

      const recuperaciones = buzon
        .para(conCuenta)
        .filter((m) => m.asunto.includes('contraseña'));
      expect(recuperaciones).toHaveLength(1);
      expect(buzon.para(sinCuenta)).toHaveLength(0);
    });

    it('control: después de "forgot", código equivocado, sexto intento y vencido responden igual', async () => {
      const { conCuenta, sinCuenta } = await pareja();
      await olvide(conCuenta).expect(204);
      await olvide(sinCuenta).expect(204);
      const bueno = buzon.ultimoCodigo(conCuenta)!;
      const malo = otroCodigo(bueno);

      // Equivocado: 400 idéntico, y cuenta el intento en los dos.
      const a = await restablecer(conCuenta, malo);
      const b = await restablecer(sinCuenta, malo);
      expect(a.status).toBe(400);
      expect(respuesta(a)).toEqual(respuesta(b));

      for (let i = 0; i < 4; i++) {
        await restablecer(conCuenta, malo).expect(400);
        await restablecer(sinCuenta, malo).expect(400);
      }
      // Sexto: 429 idéntico, aunque el de la cuenta sea el código correcto.
      const c = await restablecer(conCuenta, bueno);
      const d = await restablecer(sinCuenta, bueno);
      expect(c.status).toBe(429);
      expect(respuesta(c)).toEqual(respuesta(d));

      // Vencido: 410 idéntico.
      await prisma.codigoVerificacion.updateMany({
        where: {
          huellaCorreo: {
            in: [
              huellaCorreo(conCuenta, secreto),
              huellaCorreo(sinCuenta, secreto),
            ],
          },
        },
        data: { venceEn: new Date(Date.now() - 1000), intentos: 0 },
      });
      const e = await restablecer(conCuenta, bueno);
      const f = await restablecer(sinCuenta, bueno);
      expect(e.status).toBe(410);
      expect(respuesta(e)).toEqual(respuesta(f));
    });

    it('sin cuenta, hasta el código correcto es un intento fallido', async () => {
      const sinCuenta = correoNuevo();
      await olvide(sinCuenta).expect(204);
      // Nadie recibió el código. La prueba lo recupera probando el millón de
      // combinaciones contra el HMAC guardado (posible solo porque conoce el
      // secreto de pruebas; sin él, no).
      const huella = huellaCorreo(sinCuenta, secreto);
      const [fila] = await prisma.codigoVerificacion.findMany({
        where: { huellaCorreo: huella },
      });
      let correcto = '';
      for (let n = 0; n < 1_000_000 && !correcto; n++) {
        const intento = String(n).padStart(6, '0');
        if (hashCodigo(intento, huella, secreto) === fila.hashCodigo) {
          correcto = intento;
        }
      }
      expect(correcto).toMatch(/^\d{6}$/);

      const { body } = await restablecer(sinCuenta, correcto).expect(400);
      expect(body.codigo).toBe('CODIGO_INCORRECTO');
      const despues = await prisma.codigoVerificacion.findUniqueOrThrow({
        where: { id: fila.id },
      });
      expect(despues).toMatchObject({ intentos: 1, usadoEn: null });
      // Y no aparece ninguna cuenta con ese correo.
      expect(await prisma.usuario.count({ where: { correo: sinCuenta } })).toBe(
        0,
      );
      // Probar el millón de combinaciones tarda unos segundos solo, pero con
      // todas las suites en paralelo puede pasar de los 30 s por defecto.
    }, 120_000);

    it('forgot muy seguido: 204 igual, pero no emite otro código ni otro correo', async () => {
      const { conCuenta } = await pareja();
      await olvide(conCuenta).expect(204);
      await olvide(conCuenta).expect(204);
      await olvide(`  ${conCuenta.toUpperCase()} `).expect(204);
      const codigos = await prisma.codigoVerificacion.count({
        where: { huellaCorreo: huellaCorreo(conCuenta, secreto) },
      });
      expect(codigos).toBe(1);
      expect(
        buzon.para(conCuenta).filter((m) => m.asunto.includes('contraseña')),
      ).toHaveLength(1);
    });

    it('reset correcto: cambia la contraseña, cierra todas las sesiones y verifica el correo', async () => {
      const { conCuenta, ana } = await pareja();
      // Otra sesión abierta, como en otro teléfono.
      const { body: otra } = await http()
        .post('/auth/login')
        .send({ correo: conCuenta, contrasena: CONTRASENA })
        .expect(200);

      await olvide(conCuenta).expect(204);
      const codigo = buzon.ultimoCodigo(conCuenta)!;
      await restablecer(conCuenta, codigo).expect(204);

      // Las dos sesiones quedaron cerradas.
      for (const sesion of [ana, otra as Sesion]) {
        const { body } = await http()
          .post('/auth/refresh')
          .send({ tokenRefresco: sesion.tokenRefresco })
          .expect(401);
        expect(body.codigo).toBe('SESION_REVOCADA');
        await con(http().get('/auth/me'), sesion.tokenAcceso).expect(401);
      }
      // Contraseña vieja no; nueva sí. Y el correo quedó verificado.
      await http()
        .post('/auth/login')
        .send({ correo: conCuenta, contrasena: CONTRASENA })
        .expect(401);
      const { body: nueva } = await http()
        .post('/auth/login')
        .send({ correo: conCuenta, contrasena: NUEVA })
        .expect(200);
      expect(nueva.usuario.correoVerificado).toBe(true);

      const [evento] = await prisma.auditoria.findMany({
        where: {
          actorId: ana.usuario.id,
          accion: 'auth.restablecer_contrasena',
        },
      });
      expect(evento.detalle).toMatchObject({ sesionesCerradas: 2 });
      expect(JSON.stringify(evento)).not.toContain(NUEVA);

      // El código no sirve dos veces.
      const { body: otraVez } = await restablecer(conCuenta, codigo).expect(
        410,
      );
      expect(otraVez.codigo).toBe('CODIGO_EXPIRADO');
    });

    it('400 VALIDACION: contraseña corta, código con letras o campos de más', async () => {
      const { conCuenta } = await pareja();
      for (const [cuerpo, campo] of [
        [
          { correo: conCuenta, codigo: '123456', contrasena: 'corta' },
          'contrasena',
        ],
        [{ correo: conCuenta, codigo: 'abcdef', contrasena: NUEVA }, 'codigo'],
        [{ correo: conCuenta, codigo: '123456', contrasena: NUEVA, x: 1 }, 'x'],
      ] as const) {
        const { body } = await http()
          .post('/auth/password/reset')
          .send(cuerpo)
          .expect(400);
        expect(body.codigo).toBe('VALIDACION');
        expect(body.campos).toHaveProperty(campo);
      }
      const { body } = await http()
        .post('/auth/password/forgot')
        .send({ correo: 'no-es-un-correo' })
        .expect(400);
      expect(body.campos).toHaveProperty('correo');
    });

    it('forgot deja una fila en la bitácora con o sin cuenta, sin el correo escrito', async () => {
      const { conCuenta, sinCuenta, ana } = await pareja();
      await olvide(conCuenta).expect(204);
      await olvide(sinCuenta).expect(204);
      const eventos = await prisma.auditoria.findMany({
        where: {
          accion: 'auth.olvide_contrasena',
          creadoEn: { gte: inicio },
          OR: [{ actorId: ana.usuario.id }, { actorId: null }],
        },
      });
      expect(eventos.some((e) => e.actorId === ana.usuario.id)).toBe(true);
      expect(JSON.stringify(eventos)).not.toContain(sinCuenta);
    });
  });

  // -------------------------------------------------------------------------
  describe('Límite por IP de forgot y reset (B28)', () => {
    let chica: INestApplication<App>;

    beforeAll(async () => {
      chica = await crearApp(limites(2));
    });
    afterAll(() => chica.close());

    it('el tercer pedido desde la misma IP responde 429 DEMASIADOS_INTENTOS con Retry-After', async () => {
      const correo = correoNuevo();
      correosUsados.add(correo);
      const pedir = () =>
        request(chica.getHttpServer())
          .post('/auth/password/forgot')
          .send({ correo });
      await pedir().expect(204);
      await pedir().expect(204);
      const { body, headers } = await pedir().expect(429);
      expect(body.codigo).toBe('DEMASIADOS_INTENTOS');
      expect(Number(headers['retry-after'])).toBeGreaterThan(3500);

      const reset = () =>
        request(chica.getHttpServer())
          .post('/auth/password/reset')
          .send({ correo, codigo: '123456', contrasena: NUEVA });
      await reset().expect(400);
      await reset().expect(400);
      expect((await reset().expect(429)).body.codigo).toBe(
        'DEMASIADOS_INTENTOS',
      );
    });
  });
});
