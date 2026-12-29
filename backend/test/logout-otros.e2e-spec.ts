import { randomUUID } from 'node:crypto';
import { AyudasEmpresa, type Sesion } from './ayudas-empresa';

// B30: "Cerrar sesión en otros dispositivos" (pantalla Seguridad) contra
// PostgreSQL real. Todo cuelga de @pruebas-b30.leggal.test y se borra al terminar.
const DOMINIO = '@pruebas-b30.leggal.test';
const CONTRASENA = 'Lunes.Claro.2026';

describe('B30: POST /auth/logout-others (e2e)', () => {
  let ayudas: AyudasEmpresa;

  const http = () => ayudas.http();
  const con = (p: Parameters<AyudasEmpresa['con']>[0], token: string) =>
    ayudas.con(p, token);

  /** Otra sesión de la misma persona (otro teléfono). */
  async function otraSesion(sesion: Sesion): Promise<Sesion> {
    const { body } = await http()
      .post('/auth/login')
      .send({ correo: sesion.usuario.correo, contrasena: CONTRASENA })
      .expect(200);
    return body as Sesion;
  }

  const cerrarOtras = (sesion: Sesion) =>
    con(http().post('/auth/logout-others'), sesion.tokenAcceso);
  const yo = (sesion: Sesion) =>
    con(http().get('/auth/me'), sesion.tokenAcceso);
  const renovar = (sesion: Sesion) =>
    http().post('/auth/refresh').send({ tokenRefresco: sesion.tokenRefresco });
  /** El sid (familia de la sesión) que va dentro del token de acceso. */
  const sidDe = (sesion: Sesion) =>
    JSON.parse(
      Buffer.from(sesion.tokenAcceso.split('.')[1], 'base64url').toString(),
    ).sid as string;
  const tokenPush = () =>
    `ExponentPushToken[${randomUUID().replaceAll('-', '').slice(0, 22)}]`;
  const registrarToken = (sesion: Sesion, token: string) =>
    con(http().post('/users/me/push-tokens'), sesion.tokenAcceso)
      .send({ token, plataforma: 'android' })
      .expect(204);
  const activo = async (token: string) =>
    (await ayudas.prisma.tokenPush.findUniqueOrThrow({ where: { token } }))
      .activo;

  beforeAll(async () => {
    ayudas = await AyudasEmpresa.iniciar(DOMINIO);
  });
  afterAll(() => ayudas.limpiarYCerrar());

  it('sin sesión responde 401', async () => {
    const { body } = await http().post('/auth/logout-others').expect(401);
    expect(body.codigo).toBe('NO_AUTENTICADO');
  });

  it('cierra las otras sesiones y deja abierta la actual', async () => {
    const telefono = await ayudas.registrar();
    const tablet = await otraSesion(telefono);
    const web = await otraSesion(telefono);

    const { body } = await cerrarOtras(telefono).expect(200);
    expect(body).toEqual({ sesionesCerradas: 2 });

    await yo(telefono).expect(200);
    for (const cerrada of [tablet, web]) {
      const { body: error } = await yo(cerrada).expect(401);
      expect(error.codigo).toBe('SESION_REVOCADA');
      const { body: refresco } = await renovar(cerrada).expect(401);
      expect(refresco.codigo).toBe('SESION_REVOCADA');
    }
    // La actual sigue renovándose con normalidad.
    await renovar(telefono).expect(200);
  });

  it('carrera con el refresh de otro teléfono: el otro siempre queda cerrado', async () => {
    // El caso del robo: la app del ladrón renueva sola justo cuando la
    // persona toca "Cerrar sesión en otros dispositivos". Sin el candado por
    // persona, el UPDATE no veía la fila nueva del refresh (READ COMMITTED)
    // y esa sesión seguía viva (~1 de cada 5 veces).
    const duena = await ayudas.registrar();
    for (let intento = 0; intento < 20; intento++) {
      const ladron = await otraSesion(duena);
      const [cierre, refresco] = await Promise.all([
        cerrarOtras(duena),
        renovar(ladron),
      ]);
      expect(cierre.status).toBe(200);
      // Haya llegado antes o después, era una sola sesión abierta.
      expect(cierre.body).toEqual({ sesionesCerradas: 1 });
      expect([200, 401]).toContain(refresco.status);
      // Lo último que tenga el otro teléfono ya no sirve.
      const ultima: Sesion = refresco.status === 200 ? refresco.body : ladron;
      expect((await yo(ultima).expect(401)).body.codigo).toBe(
        'SESION_REVOCADA',
      );
      expect((await renovar(ultima).expect(401)).body.codigo).toBe(
        'SESION_REVOCADA',
      );
    }
    await yo(duena).expect(200);
  });

  it('repetirlo no falla y cuenta 0', async () => {
    const ana = await ayudas.registrar();
    await otraSesion(ana);
    await cerrarOtras(ana).expect(200);
    const { body } = await cerrarOtras(ana).expect(200);
    expect(body).toEqual({ sesionesCerradas: 0 });
  });

  it('una sesión renovada varias veces cuenta una vez; una vencida no cuenta', async () => {
    const ana = await ayudas.registrar();
    let rotada = await otraSesion(ana);
    for (let i = 0; i < 2; i++) {
      rotada = (await renovar(rotada).expect(200)).body as Sesion;
    }
    const vencida = await otraSesion(ana);
    await ayudas.prisma.sesion.updateMany({
      where: { familiaId: sidDe(vencida) },
      data: { venceEn: new Date(Date.now() - 1000) },
    });

    const { body } = await cerrarOtras(ana).expect(200);
    expect(body).toEqual({ sesionesCerradas: 1 });
    await yo(rotada).expect(401);
  });

  it('los teléfonos de las otras sesiones dejan de recibir avisos; el de esta no', async () => {
    const telefono = await ayudas.registrar();
    const tablet = await otraSesion(telefono);
    const propio = tokenPush();
    const ajeno = tokenPush();
    await registrarToken(telefono, propio);
    await registrarToken(tablet, ajeno);

    await cerrarOtras(telefono).expect(200);
    expect(await activo(propio)).toBe(true);
    expect(await activo(ajeno)).toBe(false);
  });

  it('queda en la bitácora de la persona, sin empresa', async () => {
    const ana = await ayudas.registrar();
    await otraSesion(ana);
    await cerrarOtras(ana).expect(200);
    const [evento] = await ayudas.auditoria(
      'auth.cerrar_otras_sesiones',
      ana.usuario.id,
    );
    expect(evento).toMatchObject({
      tenantId: null,
      actorId: ana.usuario.id,
      detalle: expect.objectContaining({ sesionesCerradas: 1 }),
    });
  });

  it('una sesión ya cerrada no puede cerrar a las demás', async () => {
    const telefono = await ayudas.registrar();
    const tablet = await otraSesion(telefono);
    await cerrarOtras(telefono).expect(200);
    const { body } = await cerrarOtras(tablet).expect(401);
    expect(body.codigo).toBe('SESION_REVOCADA');
    await yo(telefono).expect(200);
  });

  it('aislamiento: no toca las sesiones de otra persona ni de otra empresa, y la actual conserva su empresa', async () => {
    const empresa = await ayudas.empresaNueva();
    const otra = await ayudas.empresaNueva();
    const otraTablet = await otraSesion(otra.admin);
    await otraSesion(empresa.admin);

    const { body } = await cerrarOtras(empresa.admin).expect(200);
    expect(body).toEqual({ sesionesCerradas: 1 });

    const { body: actual } = await yo(empresa.admin).expect(200);
    expect(actual.empresaActivaId).toBe(empresa.id);
    await yo(otra.admin).expect(200);
    await yo(otraTablet).expect(200);
  });
});
