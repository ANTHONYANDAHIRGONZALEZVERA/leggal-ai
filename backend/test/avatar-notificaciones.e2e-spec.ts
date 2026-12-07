import { randomUUID } from 'node:crypto';
import {
  ALMACENAMIENTO,
  type AlmacenamientoMemoria,
} from './../src/almacenamiento/almacenamientos';
import { huellaCorreo } from './../src/auth/codigos/codigo-correo';
import { type Entorno, ENTORNO } from './../src/config/entorno';
import { CorreoService } from './../src/correo/correo.service';
import { NotificacionesService } from './../src/notificaciones/notificaciones.service';
import type { TransporteMemoria } from './../src/notificaciones/transportes';
import { AyudasEmpresa, type Sesion } from './ayudas-empresa';

// Foto de perfil y avisos push contra PostgreSQL real. Los archivos quedan en
// memoria (ALMACENAMIENTO_TRANSPORTE=memoria) y los avisos también
// (NOTIFICACIONES_TRANSPORTE=memoria), ver test/entorno-pruebas.ts.
const DOMINIO = '@pruebas-avatar.leggal.test';
const CONTRASENA = 'Lunes.Claro.2026';

// Primeros bytes reales de cada formato, con relleno.
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  Buffer.from('JFIF'),
  Buffer.alloc(64, 1),
]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 2),
]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x48, 0, 0, 0]),
  Buffer.from('WEBPVP8L'),
  Buffer.alloc(64, 3),
]);
const EJECUTABLE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0x90)]);

const tokenPush = () =>
  `ExponentPushToken[${randomUUID().replaceAll('-', '').slice(0, 22)}]`;

/** El sid (familia de la sesión) que va dentro del token de acceso. */
const sidDe = (sesion: Sesion): string =>
  JSON.parse(
    Buffer.from(sesion.tokenAcceso.split('.')[1], 'base64url').toString(),
  ).sid as string;

/** El aviso se envía después de responder: se espera a que llegue. */
async function esperar<T>(leer: () => T | undefined, ms = 3000): Promise<T> {
  const hasta = Date.now() + ms;
  for (;;) {
    const valor = leer();
    if (valor !== undefined) return valor;
    if (Date.now() > hasta) throw new Error('No llegó a tiempo');
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe('Foto de perfil y avisos push (e2e)', () => {
  let ayudas: AyudasEmpresa;
  let archivos: AlmacenamientoMemoria;
  let avisos: TransporteMemoria;
  const correosRecuperados: string[] = [];

  const http = () => ayudas.http();
  const con = (p: Parameters<AyudasEmpresa['con']>[0], token: string) =>
    ayudas.con(p, token);
  const registrar = () => ayudas.registrar();

  const subir = (
    sesion: Sesion,
    datos: Buffer,
    nombre = 'foto.jpg',
    campo = 'foto',
  ) =>
    con(http().post('/users/me/avatar'), sesion.tokenAcceso).attach(
      campo,
      datos,
      { filename: nombre, contentType: 'image/jpeg' },
    );

  const registrarToken = (
    sesion: Sesion,
    token: string,
    plataforma = 'android',
  ) =>
    con(http().post('/users/me/push-tokens'), sesion.tokenAcceso).send({
      token,
      plataforma,
    });

  const filaToken = (token: string) =>
    ayudas.prisma.tokenPush.findUniqueOrThrow({ where: { token } });

  const archivosDe = (usuarioId: string) =>
    [...archivos.archivos.keys()].filter((k) =>
      k.startsWith(`avatares/${usuarioId}/`),
    );

  beforeAll(async () => {
    ayudas = await AyudasEmpresa.iniciar(DOMINIO);
    archivos = ayudas.app.get(ALMACENAMIENTO);
    avisos = ayudas.app.get(NotificacionesService).buzon()!;
  });

  afterAll(async () => {
    const secreto = ayudas.app.get<Entorno>(ENTORNO).JWT_SECRETO;
    await ayudas.prisma.codigoVerificacion.deleteMany({
      where: {
        huellaCorreo: {
          in: correosRecuperados.map((c) => huellaCorreo(c, secreto)),
        },
      },
    });
    // tokens_push se borra en cascada con las personas.
    await ayudas.limpiarYCerrar();
  });

  it('sin sesión, las cuatro rutas responden 401', async () => {
    for (const [metodo, ruta] of [
      ['post', '/users/me/avatar'],
      ['delete', '/users/me/avatar'],
      ['post', '/users/me/push-tokens'],
      ['delete', '/users/me/push-tokens'],
    ] as const) {
      const { body } = await http()[metodo](ruta).expect(401);
      expect(body.codigo).toBe('NO_AUTENTICADO');
    }
  });

  describe('Foto de perfil', () => {
    it('sube un JPEG: devuelve el usuario con fotoUrl, se sirve con tipo fijo y /auth/me la muestra', async () => {
      const ana = await registrar();
      const { body } = await subir(ana, JPEG).expect(200);
      const fotoUrl = body.usuario.fotoUrl as string;
      expect(fotoUrl).toMatch(
        new RegExp(
          `^/archivos/avatares/${ana.usuario.id}/[0-9a-f-]{36}\\.jpg$`,
        ),
      );

      const foto = await http().get(fotoUrl).expect(200);
      expect(foto.headers['content-type']).toBe('image/jpeg');
      expect(foto.headers['x-content-type-options']).toBe('nosniff');
      // Se puede mostrar desde Expo web u otro origen (helmet pone same-origin al resto).
      expect(foto.headers['cross-origin-resource-policy']).toBe('cross-origin');
      expect(foto.headers['cache-control']).toContain('immutable');
      expect(Buffer.compare(foto.body as Buffer, JPEG)).toBe(0);

      const { body: yo } = await con(
        http().get('/auth/me'),
        ana.tokenAcceso,
      ).expect(200);
      expect(yo.usuario.fotoUrl).toBe(fotoUrl);

      const [evento] = await ayudas.auditoria(
        'usuario.cambiar_foto',
        ana.usuario.id,
      );
      expect(evento).toMatchObject({
        tenantId: null,
        actorId: ana.usuario.id,
        detalle: expect.objectContaining({
          reemplazo: false,
          tipo: 'image/jpeg',
          bytes: JPEG.length,
        }),
      });
    });

    it('PNG y WEBP también; la extensión sale de los bytes, no del nombre', async () => {
      const ana = await registrar();
      const png = await subir(ana, PNG, 'foto.jpg').expect(200);
      expect(png.body.usuario.fotoUrl).toMatch(/\.png$/);
      const webp = await subir(ana, WEBP, 'foto.png').expect(200);
      expect(webp.body.usuario.fotoUrl).toMatch(/\.webp$/);
      const servida = await http().get(webp.body.usuario.fotoUrl).expect(200);
      expect(servida.headers['content-type']).toBe('image/webp');
    });

    it('un ejecutable renombrado a .jpg con Content-Type image/jpeg: 400 en campos.foto y no se guarda nada', async () => {
      const ana = await registrar();
      const { body } = await subir(ana, EJECUTABLE, 'foto.jpg').expect(400);
      expect(body).toMatchObject({
        codigo: 'VALIDACION',
        campos: { foto: expect.any(String) },
      });
      expect(archivosDe(ana.usuario.id)).toEqual([]);
    });

    it('más de 5 MB: 413 ARCHIVO_MUY_GRANDE, sin guardar nada', async () => {
      const ana = await registrar();
      const grande = Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]);
      const { body } = await subir(ana, grande).expect(413);
      expect(body.codigo).toBe('ARCHIVO_MUY_GRANDE');
      expect(archivosDe(ana.usuario.id)).toEqual([]);
    });

    it('exactamente 5 MB sí entra', async () => {
      const ana = await registrar();
      const justo = Buffer.concat([
        JPEG,
        Buffer.alloc(5 * 1024 * 1024 - JPEG.length),
      ]);
      await subir(ana, justo).expect(200);
    });

    it('sin archivo, en otro campo o con dos archivos: 400 VALIDACION en campos.foto', async () => {
      const ana = await registrar();
      const sinArchivo = await con(
        http().post('/users/me/avatar'),
        ana.tokenAcceso,
      ).expect(400);
      expect(sinArchivo.body.campos).toHaveProperty('foto');

      const otroCampo = await subir(ana, JPEG, 'foto.jpg', 'file').expect(400);
      expect(otroCampo.body).toMatchObject({
        codigo: 'VALIDACION',
        campos: { foto: expect.any(String) },
      });

      const dos = await con(http().post('/users/me/avatar'), ana.tokenAcceso)
        .attach('foto', JPEG, 'a.jpg')
        .attach('foto', PNG, 'b.png')
        .expect(400);
      expect(dos.body.campos).toHaveProperty('foto');
      expect(archivosDe(ana.usuario.id)).toEqual([]);
    });

    it('reemplazar borra la foto anterior: su URL deja de existir', async () => {
      const ana = await registrar();
      const primera = (await subir(ana, JPEG).expect(200)).body.usuario
        .fotoUrl as string;
      const segunda = (await subir(ana, PNG).expect(200)).body.usuario
        .fotoUrl as string;
      expect(segunda).not.toBe(primera);
      await http().get(primera).expect(404);
      await http().get(segunda).expect(200);
      expect(archivosDe(ana.usuario.id)).toEqual([
        segunda.replace('/archivos/', ''),
      ]);
      const eventos = await ayudas.auditoria(
        'usuario.cambiar_foto',
        ana.usuario.id,
      );
      expect(
        eventos.map((e) => (e.detalle as { reemplazo: boolean }).reemplazo),
      ).toEqual(expect.arrayContaining([false, true]));
      expect(eventos).toHaveLength(2);
    });

    it('dos subidas a la vez: queda una sola foto y ningún archivo huérfano', async () => {
      const ana = await registrar();
      await Promise.all([subir(ana, JPEG), subir(ana, PNG), subir(ana, WEBP)]);
      const fila = await ayudas.prisma.usuario.findUniqueOrThrow({
        where: { id: ana.usuario.id },
      });
      expect(archivosDe(ana.usuario.id)).toEqual([fila.fotoClave]);
    });

    it('quitar: 204, vuelven las iniciales, se borra el archivo; repetir es idempotente', async () => {
      const ana = await registrar();
      const fotoUrl = (await subir(ana, JPEG).expect(200)).body.usuario
        .fotoUrl as string;

      await con(http().delete('/users/me/avatar'), ana.tokenAcceso).expect(204);
      await http().get(fotoUrl).expect(404);
      expect(archivosDe(ana.usuario.id)).toEqual([]);
      const { body: yo } = await con(
        http().get('/auth/me'),
        ana.tokenAcceso,
      ).expect(200);
      expect(yo.usuario.fotoUrl).toBeNull();

      await con(http().delete('/users/me/avatar'), ana.tokenAcceso).expect(204);
      expect(
        await ayudas.auditoria('usuario.quitar_foto', ana.usuario.id),
      ).toHaveLength(1);
    });

    it('aislamiento: otra persona (de otra empresa) no toca ni ve la foto ajena', async () => {
      const empresa = await ayudas.empresaNueva();
      const otra = await ayudas.empresaNueva();
      const fotoUrl = (await subir(empresa.admin, JPEG).expect(200)).body
        .usuario.fotoUrl as string;

      await con(
        http().delete('/users/me/avatar'),
        otra.admin.tokenAcceso,
      ).expect(204);
      await http().get(fotoUrl).expect(200);
      const { body: yo } = await con(
        http().get('/auth/me'),
        otra.admin.tokenAcceso,
      ).expect(200);
      expect(yo.usuario.fotoUrl).toBeNull();
    });

    it('rutas de archivo mal formadas o con "../": 404 sin tocar el disco', async () => {
      const ana = await registrar();
      for (const ruta of [
        `/archivos/avatares/${ana.usuario.id}/foto.jpg`,
        `/archivos/avatares/${ana.usuario.id}/${randomUUID()}.html`,
        `/archivos/avatares/${ana.usuario.id}/..%2F..%2F.env`,
        `/archivos/avatares/..%2F..%2F/${randomUUID()}.jpg`,
        `/archivos/avatares/${ana.usuario.id}/${randomUUID()}.jpg`,
      ]) {
        const { body } = await http().get(ruta).expect(404);
        expect(body.codigo).toBe('NO_ENCONTRADO');
      }
    });

    it('la subida número 11 en una hora responde 429 con Retry-After', async () => {
      const ana = await registrar();
      for (let i = 0; i < 10; i++) await subir(ana, PNG).expect(200);
      const respuesta = await subir(ana, PNG).expect(429);
      expect(respuesta.body.codigo).toBe('DEMASIADOS_INTENTOS');
      expect(Number(respuesta.headers['retry-after'])).toBeGreaterThan(0);
    });
  });

  describe('Tokens push', () => {
    it('registra el token ligado a la sesión; repetir es idempotente', async () => {
      const ana = await registrar();
      const token = tokenPush();
      await registrarToken(ana, token).expect(204);
      await registrarToken(ana, token, 'ios').expect(204);
      expect(await filaToken(token)).toMatchObject({
        usuarioId: ana.usuario.id,
        sesionId: sidDe(ana),
        plataforma: 'ios',
        activo: true,
      });
    });

    it('formato inválido: 400 VALIDACION en el campo', async () => {
      const ana = await registrar();
      const malo = await registrarToken(ana, 'fcm:abc').expect(400);
      expect(malo.body.campos).toHaveProperty('token');
      const plataforma = await registrarToken(ana, tokenPush(), 'web').expect(
        400,
      );
      expect(plataforma.body.campos).toHaveProperty('plataforma');
    });

    it('si otra cuenta inicia sesión en el mismo teléfono, el token pasa a ella', async () => {
      const ana = await registrar();
      const beto = await registrar();
      const token = tokenPush();
      await registrarToken(ana, token).expect(204);
      await registrarToken(beto, token).expect(204);
      expect(await filaToken(token)).toMatchObject({
        usuarioId: beto.usuario.id,
        sesionId: sidDe(beto),
      });
    });

    it('DELETE desactiva solo los de esta sesión; volver a registrar lo reactiva', async () => {
      const ana = await registrar();
      const { body: otraSesion } = await http()
        .post('/auth/login')
        .send({ correo: ana.usuario.correo, contrasena: CONTRASENA })
        .expect(200);
      const telefono = tokenPush();
      const tablet = tokenPush();
      await registrarToken(ana, telefono).expect(204);
      await registrarToken(otraSesion as Sesion, tablet).expect(204);

      await con(http().delete('/users/me/push-tokens'), ana.tokenAcceso).expect(
        204,
      );
      expect((await filaToken(telefono)).activo).toBe(false);
      expect((await filaToken(tablet)).activo).toBe(true);
      await con(http().delete('/users/me/push-tokens'), ana.tokenAcceso).expect(
        204,
      );

      await registrarToken(ana, telefono).expect(204);
      expect((await filaToken(telefono)).activo).toBe(true);
    });

    it('logout desactiva el token de esa sesión', async () => {
      const ana = await registrar();
      const token = tokenPush();
      await registrarToken(ana, token).expect(204);
      await con(http().post('/auth/logout'), ana.tokenAcceso).expect(204);
      expect((await filaToken(token)).activo).toBe(false);
    });

    it('restablecer la contraseña cierra todas las sesiones y desactiva todos los tokens', async () => {
      const ana = await registrar();
      const { body: otraSesion } = await http()
        .post('/auth/login')
        .send({ correo: ana.usuario.correo, contrasena: CONTRASENA })
        .expect(200);
      const uno = tokenPush();
      const dos = tokenPush();
      await registrarToken(ana, uno).expect(204);
      await registrarToken(otraSesion as Sesion, dos).expect(204);

      correosRecuperados.push(ana.usuario.correo);
      await http()
        .post('/auth/password/forgot')
        .send({ correo: ana.usuario.correo })
        .expect(204);
      const buzon = ayudas.app.get(CorreoService).buzon()!;
      const codigo = await esperar(
        () => buzon.ultimoCodigo(ana.usuario.correo) ?? undefined,
      );
      await http()
        .post('/auth/password/reset')
        .send({
          correo: ana.usuario.correo,
          codigo,
          contrasena: 'Martes.Nuevo.2026',
        })
        .expect(204);

      expect((await filaToken(uno)).activo).toBe(false);
      expect((await filaToken(dos)).activo).toBe(false);
    });
  });

  describe('Avisos al decidir una solicitud', () => {
    /** Una persona con su teléfono registrado pide unirse a la empresa. */
    async function solicitudCon(
      empresa: Awaited<ReturnType<AyudasEmpresa['empresaNueva']>>,
    ) {
      const persona = await registrar();
      const token = tokenPush();
      await registrarToken(persona, token).expect(204);
      const { codigo } = await ayudas.generar(empresa);
      const { solicitudId } = await ayudas.canjear(codigo, persona);
      return { persona, token, solicitudId };
    }

    it('aprobar avisa a quien pidió unirse, con el nombre de la empresa y solo tipo e id en data', async () => {
      const empresa = await ayudas.empresaNueva('Estudio Aviso Aprobado');
      const { token, solicitudId } = await solicitudCon(empresa);
      await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresa.admin.tokenAcceso,
      ).expect(200);

      const [aviso] = await esperar(() => {
        const llegados = avisos.para(token);
        return llegados.length > 0 ? llegados : undefined;
      });
      expect(aviso).toEqual({
        para: token,
        titulo: 'Solicitud aprobada',
        cuerpo:
          'Estudio Aviso Aprobado aprobó tu solicitud. Ya puedes trabajar con tu equipo.',
        datos: { tipo: 'solicitud', id: solicitudId, estado: 'aprobada' },
      });
    });

    it('rechazar avisa que no fue aprobada', async () => {
      const empresa = await ayudas.empresaNueva('Estudio Aviso Rechazado');
      const { token, solicitudId } = await solicitudCon(empresa);
      await con(
        http().post(`/join-requests/${solicitudId}/reject`),
        empresa.admin.tokenAcceso,
      ).expect(200);
      const [aviso] = await esperar(() => {
        const llegados = avisos.para(token);
        return llegados.length > 0 ? llegados : undefined;
      });
      expect(aviso).toMatchObject({
        titulo: 'Solicitud no aprobada',
        cuerpo: 'Tu solicitud a Estudio Aviso Rechazado no fue aprobada.',
        datos: { estado: 'rechazada', id: solicitudId },
      });
    });

    it('aprobar todas avisa a cada persona', async () => {
      const empresa = await ayudas.empresaNueva();
      const a = await solicitudCon(empresa);
      const b = await solicitudCon(empresa);
      await con(
        http().post('/join-requests/approve-all'),
        empresa.admin.tokenAcceso,
      ).expect(200);
      for (const { token, solicitudId } of [a, b]) {
        const [aviso] = await esperar(() => {
          const llegados = avisos.para(token);
          return llegados.length > 0 ? llegados : undefined;
        });
        expect(aviso.datos).toEqual({
          tipo: 'solicitud',
          id: solicitudId,
          estado: 'aprobada',
        });
      }
    });

    it('DeviceNotRegistered deja el token inactivo', async () => {
      const empresa = await ayudas.empresaNueva();
      const { token, solicitudId } = await solicitudCon(empresa);
      avisos.noRegistrados.add(token);
      await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresa.admin.tokenAcceso,
      ).expect(200);
      await esperarAsync(async () => !(await filaToken(token)).activo);
      expect(avisos.para(token)).toHaveLength(1);
    });

    it('si Expo falla, la aprobación igual se guarda y responde 200', async () => {
      const empresa = await ayudas.empresaNueva();
      const { token, solicitudId } = await solicitudCon(empresa);
      const enviar = jest
        .spyOn(avisos, 'enviar')
        .mockRejectedValueOnce(new Error('Expo caído'));
      const { body } = await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresa.admin.tokenAcceso,
      ).expect(200);
      expect(body.solicitud.estado).toBe('aprobada');
      await esperarAsync(async () => enviar.mock.calls.length > 0);
      enviar.mockRestore();
      expect(avisos.para(token)).toEqual([]);
      expect((await filaToken(token)).activo).toBe(true);
    });

    it('sin teléfono registrado no se envía nada y no falla', async () => {
      const empresa = await ayudas.empresaNueva();
      const { codigo } = await ayudas.generar(empresa);
      const { solicitudId } = await ayudas.canjear(codigo);
      const antes = avisos.enviados.length;
      await con(
        http().post(`/join-requests/${solicitudId}/approve`),
        empresa.admin.tokenAcceso,
      ).expect(200);
      await new Promise((r) => setTimeout(r, 100));
      expect(
        avisos.enviados.slice(antes).some((a) => a.datos.id === solicitudId),
      ).toBe(false);
    });
  });
});

/** Como esperar(), para condiciones que leen la base. */
async function esperarAsync(
  condicion: () => Promise<boolean>,
  ms = 3000,
): Promise<boolean> {
  const hasta = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > hasta) throw new Error('No se cumplió a tiempo');
    await new Promise((r) => setTimeout(r, 25));
  }
  return true;
}
