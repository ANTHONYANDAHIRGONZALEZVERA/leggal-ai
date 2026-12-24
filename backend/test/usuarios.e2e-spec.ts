import { randomInt, randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import type { PrismaClient } from './../src/generated/prisma/client';
import { bdAdmin } from './bd-admin';
import { CONSULTAS_USUARIO_POR_MINUTO } from './../src/usuarios/usuarios.service';

// B33 (disponibilidad y sugerencias de @usuario) contra PostgreSQL real
// (docker compose up -d). Todo lo que crean estas pruebas cuelga de correos
// @pruebas-b33.leggal.test y se borra al terminar.
const DOMINIO = '@pruebas-b33.leggal.test';
const CONTRASENA = 'Lunes.Claro.2026';

interface Sesion {
  tokenAcceso: string;
  usuario: { id: string };
}

/** Letras al azar: nombres que no chocan con los de otras corridas. */
const letras = (largo: number) =>
  Array.from({ length: largo }, () =>
    String.fromCharCode(97 + randomInt(26)),
  ).join('');

describe('Consultas de @usuario (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;

  const http = () => request(app.getHttpServer());
  const con = (peticion: request.Test, token: string) =>
    peticion.set('Authorization', `Bearer ${token}`);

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

  const ponerUsuario = (usuarioId: string, nombreUsuario: string) =>
    prisma.usuario.update({
      where: { id: usuarioId },
      data: { nombreUsuario },
    });

  const disponible = (token: string, usuario: string) =>
    con(http().get('/usuarios/disponible'), token).query({ usuario });
  const sugerencias = (token: string, nombre: string) =>
    con(http().get('/usuarios/sugerencias'), token).query({ nombre });

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();
    prisma = bdAdmin();
  });

  afterAll(async () => {
    const deEstasPruebas = { correo: { endsWith: DOMINIO } };
    await prisma.auditoria.deleteMany({ where: { actor: deEstasPruebas } });
    await prisma.usuario.deleteMany({ where: deEstasPruebas });
    await app.close();
  });

  describe('GET /usuarios/disponible', () => {
    it('200: libre, normalizado como al guardarlo', async () => {
      const ana = await registrar();
      const libre = `n${letras(10)}`;
      const { body } = await disponible(
        ana.tokenAcceso,
        `  @${libre.toUpperCase()} `,
      ).expect(200);
      expect(body).toEqual({ usuario: libre, disponible: true });
    });

    it('aislamiento: el @usuario de otra persona está ocupado; el propio, libre', async () => {
      const ana = await registrar();
      const luis = await registrar();
      const deLuis = `l${letras(10)}`;
      await ponerUsuario(luis.usuario.id, deLuis);

      const paraAna = await disponible(ana.tokenAcceso, deLuis).expect(200);
      expect(paraAna.body).toEqual({ usuario: deLuis, disponible: false });
      // Luis puede repetir el onboarding con el suyo.
      const paraLuis = await disponible(luis.tokenAcceso, deLuis).expect(200);
      expect(paraLuis.body).toEqual({ usuario: deLuis, disponible: true });
    });

    it('un nombre reservado aparece como no disponible', async () => {
      const ana = await registrar();
      const { body } = await disponible(ana.tokenAcceso, 'Soporte').expect(200);
      expect(body).toEqual({ usuario: 'soporte', disponible: false });
    });

    it.each([
      ['sin el parámetro', undefined],
      ['muy corto', 'ab'],
      ['empieza con número', '1andrea'],
      ['dos símbolos seguidos', 'andrea..r'],
      ['termina en punto', 'andrea.'],
      ['caracteres no permitidos', 'andrea-r'],
    ])('400 VALIDACION: %s', async (_caso, usuario) => {
      const ana = await registrar();
      const peticion = con(http().get('/usuarios/disponible'), ana.tokenAcceso);
      const { body } = await (
        usuario === undefined ? peticion : peticion.query({ usuario })
      ).expect(400);
      expect(body.codigo).toBe('VALIDACION');
      expect(Object.keys(body.campos)).toEqual(['usuario']);
    });

    it('401 sin token', async () => {
      await http()
        .get('/usuarios/disponible')
        .query({ usuario: 'andrea' })
        .expect(401);
    });
  });

  describe('GET /usuarios/sugerencias', () => {
    it('200: hasta 3, libres, sin repetidos y con formato válido', async () => {
      const ana = await registrar();
      const nombre = `Z${letras(8)}`;
      const apellido = `Q${letras(8)}`;
      const n = nombre.toLowerCase();
      const a = apellido.toLowerCase();

      const { body } = await sugerencias(
        ana.tokenAcceso,
        `${nombre} ${apellido} Mora`,
      ).expect(200);
      expect(body).toEqual({
        sugerencias: [`${n}.${a}`, `${n}${a}`, `${n[0]}${a}`],
      });
    });

    it('aislamiento: no sugiere el @usuario de otra persona, sí el propio', async () => {
      const ana = await registrar();
      const luis = await registrar();
      const nombre = `Z${letras(8)}`;
      const apellido = `Q${letras(8)}`;
      const tomado = `${nombre}.${apellido}`.toLowerCase();
      await ponerUsuario(luis.usuario.id, tomado);

      const paraAna = await sugerencias(
        ana.tokenAcceso,
        `${nombre} ${apellido}`,
      ).expect(200);
      expect(paraAna.body.sugerencias).toHaveLength(3);
      expect(paraAna.body.sugerencias).not.toContain(tomado);

      const paraLuis = await sugerencias(
        luis.tokenAcceso,
        `${nombre} ${apellido}`,
      ).expect(200);
      expect(paraLuis.body.sugerencias[0]).toBe(tomado);
    });

    it('sin letras responde una lista vacía', async () => {
      const ana = await registrar();
      const { body } = await sugerencias(ana.tokenAcceso, '123 !!').expect(200);
      expect(body).toEqual({ sugerencias: [] });
    });

    it('400 VALIDACION con menos de 2 caracteres', async () => {
      const ana = await registrar();
      const { body } = await sugerencias(ana.tokenAcceso, 'a').expect(400);
      expect(body.codigo).toBe('VALIDACION');
      expect(Object.keys(body.campos)).toEqual(['nombre']);
    });

    it('401 sin token', async () => {
      await http()
        .get('/usuarios/sugerencias')
        .query({ nombre: 'Andrea' })
        .expect(401);
    });
  });

  it('límite: la consulta siguiente al máximo por minuto (sumando las dos rutas) da 429 con Retry-After; otra persona no se ve afectada', async () => {
    const ana = await registrar();
    const luis = await registrar();
    const mitad = CONSULTAS_USUARIO_POR_MINUTO / 2;
    for (let i = 0; i < mitad; i++) {
      await disponible(ana.tokenAcceso, `n${letras(8)}`).expect(200);
      await sugerencias(ana.tokenAcceso, 'Andrea Ruiz').expect(200);
    }

    const { body, headers } = await disponible(
      ana.tokenAcceso,
      'andrea',
    ).expect(429);
    expect(body).toEqual({
      codigo: 'DEMASIADOS_INTENTOS',
      mensaje: 'Hiciste demasiadas consultas. Espera un momento.',
      campos: null,
    });
    const espera = Number(headers['retry-after']);
    expect(espera).toBeGreaterThan(0);
    expect(espera).toBeLessThanOrEqual(60);
    await sugerencias(ana.tokenAcceso, 'Andrea').expect(429);

    await disponible(luis.tokenAcceso, 'andrea').expect(200);
  });
});
