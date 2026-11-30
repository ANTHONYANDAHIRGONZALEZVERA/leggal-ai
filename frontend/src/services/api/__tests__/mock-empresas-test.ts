import { leerCarga } from '../jwt';
import { reiniciarMock, transporteSimulado, USUARIO_NUEVO } from '../mock';
import { APROBAR_LEX_TRAS_MS, CODIGOS_DE_PRUEBA, decidirSolicitud, INTENTOS_POR_HORA, RUC_TOMADO } from '../mock-empresas';

// API simulada de empresas, códigos y solicitudes (B35 y B39), según la
// propuesta de docs/api/empresas-borrador-frontend.md.

type Respuesta = { estado: number; datos: any };

async function pedir(metodo: string, ruta: string, cuerpo?: object, token?: string): Promise<Respuesta> {
  const r = await transporteSimulado(`https://cualquier.dominio${ruta}`, {
    method: metodo,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  return { estado: r.status, datos: texto ? JSON.parse(texto) : undefined };
}

let token: string;
beforeEach(async () => {
  reiniciarMock();
  const { datos } = await pedir('POST', '/auth/login', { correo: USUARIO_NUEVO.correo, contrasena: USUARIO_NUEVO.contrasena });
  token = datos.tokenAcceso;
});

const vistaPrevia = (codigo: string) => pedir('POST', '/invitations/preview', { codigo }, token);
const canjear = (codigo: string) => pedir('POST', '/invitations/redeem', { codigo }, token);
const EMPRESA = { tipo: 'empresa', razonSocial: 'Mi Estudio', ruc: '1790099999001', tamanoEquipo: '1-5' };

describe('API simulada: vista previa del código', () => {
  test('devuelve empresa, rol y si requiere aprobación, sin canjearlo', async () => {
    const r = await vistaPrevia(CODIGOS_DE_PRUEBA.accons);

    expect(r).toEqual({
      estado: 200,
      datos: {
        empresa: { id: 'emp-accons', nombre: 'ACCONS S.A.S.', verificada: true },
        rol: { codigo: 'abogado', nombre: 'Abogado/a' },
        requiereAprobacion: true,
      },
    });
    expect((await pedir('GET', '/join-requests/me', undefined, token)).datos.solicitudes).toEqual([]);
  });

  test('acepta el código en minúsculas o sin guion', async () => {
    expect((await vistaPrevia('acc7k2')).estado).toBe(200);
  });

  test('un código que no existe responde 404 CODIGO_INVALIDO', async () => {
    expect(await vistaPrevia('ZZZ-999')).toMatchObject({ estado: 404, datos: { codigo: 'CODIGO_INVALIDO' } });
  });

  test('un código vencido responde 410 CODIGO_VENCIDO', async () => {
    expect(await vistaPrevia(CODIGOS_DE_PRUEBA.vencido)).toMatchObject({ estado: 410, datos: { codigo: 'CODIGO_VENCIDO' } });
  });

  test(`después de ${INTENTOS_POR_HORA} intentos en la hora responde 429 DEMASIADOS_INTENTOS`, async () => {
    for (let i = 0; i < INTENTOS_POR_HORA; i++) await vistaPrevia('ZZZ-999');

    expect(await vistaPrevia(CODIGOS_DE_PRUEBA.accons)).toMatchObject({ estado: 429, datos: { codigo: 'DEMASIADOS_INTENTOS' } });
  });

  test('sin sesión responde 401', async () => {
    expect((await pedir('POST', '/invitations/preview', { codigo: CODIGOS_DE_PRUEBA.accons })).estado).toBe(401);
  });
});

describe('API simulada: solicitudes de acceso', () => {
  test('canjear crea una solicitud en espera, sin sesión y sin devolver el código (contrato #38)', async () => {
    const r = await canjear('acc7k2');

    expect(r.estado).toBe(201);
    expect(r.datos).toMatchObject({
      solicitud: { estado: 'en_espera', empresa: { nombre: 'ACCONS S.A.S.' }, rol: { codigo: 'abogado', nombre: 'Abogado/a' } },
      sesion: null,
    });
    // El servidor guarda solo la huella del código: no lo devuelve.
    expect(r.datos.solicitud).not.toHaveProperty('codigo');
    expect(r.datos.solicitud).not.toHaveProperty('usuarioId');
  });

  test('sin aprobación entra directo: la respuesta trae una sesión dentro de la empresa', async () => {
    const r = await canjear(CODIGOS_DE_PRUEBA.directo);

    expect(r.datos.solicitud.estado).toBe('aprobada');
    expect(r.datos.sesion).toMatchObject({ tokenAcceso: expect.any(String), tokenRefresco: expect.any(String) });
    expect(JSON.parse(atob(r.datos.sesion.tokenAcceso.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).tid).toBe('emp-andina');
  });

  test('la vista previa avisa antes: formato (400), ya es miembro o ya pidió (409)', async () => {
    expect(await vistaPrevia('ACC7')).toMatchObject({ estado: 400, datos: { codigo: 'VALIDACION', campos: { codigo: expect.any(String) } } });
    await canjear(CODIGOS_DE_PRUEBA.directo);
    expect(await vistaPrevia(CODIGOS_DE_PRUEBA.directo)).toMatchObject({ estado: 409, datos: { codigo: 'YA_ES_MIEMBRO' } });
    await canjear(CODIGOS_DE_PRUEBA.accons);
    expect(await vistaPrevia(CODIGOS_DE_PRUEBA.accons)).toMatchObject({ estado: 409, datos: { codigo: 'SOLICITUD_EXISTENTE' } });
  });

  test('no deja dos solicitudes pendientes a la misma empresa (409 SOLICITUD_EXISTENTE)', async () => {
    await canjear(CODIGOS_DE_PRUEBA.accons);

    expect(await canjear(CODIGOS_DE_PRUEBA.accons)).toMatchObject({ estado: 409, datos: { codigo: 'SOLICITUD_EXISTENTE' } });
  });

  test('GET /join-requests/me devuelve las solicitudes de la persona, al día', async () => {
    const { datos } = await canjear(CODIGOS_DE_PRUEBA.accons);
    decidirSolicitud(datos.solicitud.id, 'aprobada');

    const r = await pedir('GET', '/join-requests/me', undefined, token);

    expect(r.datos.solicitudes).toEqual([expect.objectContaining({ id: datos.solicitud.id, estado: 'aprobada' })]);
  });

  test('cancelar la deja cancelada y es idempotente; una que no existe responde 404', async () => {
    const { datos } = await canjear(CODIGOS_DE_PRUEBA.accons);
    const ruta = `/join-requests/me/${datos.solicitud.id}`;

    expect((await pedir('DELETE', ruta, undefined, token)).estado).toBe(204);
    expect((await pedir('DELETE', ruta, undefined, token)).estado).toBe(204);
    expect((await pedir('GET', '/join-requests/me', undefined, token)).datos.solicitudes[0].estado).toBe('cancelada');
    expect((await pedir('DELETE', '/join-requests/me/sol-99', undefined, token)).estado).toBe(404);
  });

  test('con DIR-8M3 entra directo: la solicitud nace aprobada', async () => {
    const r = await canjear(CODIGOS_DE_PRUEBA.directo);

    expect(r).toMatchObject({ estado: 201, datos: { solicitud: { estado: 'aprobada', empresa: { id: 'emp-andina' } } } });
  });

  test('con LEX-4P9 el administrador simulado aprueba solo a los 40 s, no antes', async () => {
    const { datos } = await canjear(CODIGOS_DE_PRUEBA.estudio);
    const misSolicitudes = async () => (await pedir('GET', '/join-requests/me', undefined, token)).datos.solicitudes[0].estado;
    const ahora = Date.now();
    const reloj = jest.spyOn(Date, 'now');

    reloj.mockReturnValue(ahora + APROBAR_LEX_TRAS_MS - 1_000);
    expect(await misSolicitudes()).toBe('en_espera');

    reloj.mockReturnValue(ahora + APROBAR_LEX_TRAS_MS);
    expect(await misSolicitudes()).toBe('aprobada');
    expect(datos.solicitud.estado).toBe('en_espera');
    reloj.mockRestore();
  });

  test('ACC-7K2 no se aprueba solo: espera al administrador', async () => {
    await canjear(CODIGOS_DE_PRUEBA.accons);
    const reloj = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60_000);

    expect((await pedir('GET', '/join-requests/me', undefined, token)).datos.solicitudes[0].estado).toBe('en_espera');
    reloj.mockRestore();
  });

  test('después de cancelar se puede volver a pedir', async () => {
    const { datos } = await canjear(CODIGOS_DE_PRUEBA.accons);
    await pedir('DELETE', `/join-requests/me/${datos.solicitud.id}`, undefined, token);

    expect((await canjear(CODIGOS_DE_PRUEBA.accons)).estado).toBe(201);
  });
});

describe('API simulada: GET /auth/me con empresas (B11)', () => {
  const yo = async (conToken = token) => (await pedir('GET', '/auth/me', undefined, conToken)).datos;

  test('sin nada todavía, no tiene empresas ni espacio activo', async () => {
    expect(await yo()).toMatchObject({ empresaActivaId: null, empresas: [] });
  });

  test('su espacio personal es el activo de la sesión que lo creó', async () => {
    const { datos } = await pedir('POST', '/tenants', { tipo: 'personal' }, token);

    expect(await yo(datos.tokenAcceso)).toMatchObject({
      empresaActivaId: datos.empresa.id,
      empresas: [{ id: datos.empresa.id, nombre: 'Espacio personal', tipo: 'personal', rol: 'Administrador', estadoMembresia: 'activa' }],
    });
  });

  test('la empresa que creó aparece como Administrador', async () => {
    const { datos } = await pedir('POST', '/tenants', EMPRESA, token);

    expect((await yo(datos.tokenAcceso)).empresas).toEqual([
      { id: datos.empresa.id, nombre: 'Mi Estudio', tipo: 'empresa', rol: 'Administrador', estadoMembresia: 'activa' },
    ]);
  });

  test('una solicitud pendiente aparece en espera y una aprobada como activa, con su rol', async () => {
    await canjear(CODIGOS_DE_PRUEBA.accons);
    await canjear(CODIGOS_DE_PRUEBA.directo);

    expect((await yo()).empresas).toEqual([
      { id: 'emp-accons', nombre: 'ACCONS S.A.S.', tipo: 'empresa', rol: 'Abogado/a', estadoMembresia: 'en_espera' },
      { id: 'emp-andina', nombre: 'Consultora Jurídica Andina', tipo: 'empresa', rol: 'Abogado/a', estadoMembresia: 'activa' },
    ]);
  });

  test('las solicitudes rechazadas o canceladas no aparecen', async () => {
    const { datos } = await canjear(CODIGOS_DE_PRUEBA.accons);
    decidirSolicitud(datos.solicitud.id, 'rechazada');

    expect((await yo()).empresas).toEqual([]);
  });
});

describe('API simulada: crear empresa', () => {
  test('crea la empresa y devuelve una sesión cuyo token ya trae su tid', async () => {
    const r = await pedir('POST', '/tenants', EMPRESA, token);

    expect(r.estado).toBe(201);
    expect(r.datos.empresa).toMatchObject({ nombre: 'Mi Estudio', tipo: 'empresa' });
    expect(leerCarga(r.datos.tokenAcceso)?.tid).toBe(r.datos.empresa.id);
    expect(r.datos.usuario.correo).toBe(USUARIO_NUEVO.correo);
  });

  test('un RUC ya registrado responde 409 RUC_EN_USO', async () => {
    expect(await pedir('POST', '/tenants', { ...EMPRESA, ruc: RUC_TOMADO }, token)).toMatchObject({
      estado: 409,
      datos: { codigo: 'RUC_EN_USO' },
    });
  });

  test('datos incompletos responden 400 VALIDACION señalando cada campo', async () => {
    const r = await pedir('POST', '/tenants', { tipo: 'empresa', razonSocial: 'a', ruc: '12', tamanoEquipo: 'x' }, token);

    expect(r).toMatchObject({ estado: 400, datos: { codigo: 'VALIDACION' } });
    expect(Object.keys(r.datos.campos).sort()).toEqual(['razonSocial', 'ruc', 'tamanoEquipo']);
  });
});

describe('API simulada: espacio personal (modo Personal)', () => {
  test('crea una empresa personal y es idempotente: la segunda vez devuelve la misma', async () => {
    const primera = await pedir('POST', '/tenants', { tipo: 'personal' }, token);
    const segunda = await pedir('POST', '/tenants', { tipo: 'personal' }, token);

    expect(primera.estado).toBe(201);
    expect(primera.datos.empresa).toMatchObject({ tipo: 'personal', nombre: 'Espacio personal' });
    expect(segunda.estado).toBe(200);
    expect(segunda.datos.empresa.id).toBe(primera.datos.empresa.id);
    expect(leerCarga(segunda.datos.tokenAcceso)?.tid).toBe(primera.datos.empresa.id);
  });
});

describe('API simulada: envío del onboarding', () => {
  const ONBOARDING = {
    nombreVisible: 'Andrea Ruiz',
    nombreUsuario: 'andrea.r',
    perfilProfesional: { rol: 'abogado', materias: ['laboral'], matricula: null },
    modo: 'personal',
    preferencias: { usos: ['resumir_documentos'], canal: 'ambos', notificaciones: { plazos: true, resumenDiario: false } },
  };

  test('guarda los datos y deja el onboarding completo; el @usuario queda tomado', async () => {
    const r = await pedir('PATCH', '/users/me/onboarding', ONBOARDING, token);

    expect(r).toMatchObject({
      estado: 200,
      datos: { usuario: { nombreVisible: 'Andrea Ruiz', nombreUsuario: 'andrea.r', onboardingCompleto: true } },
    });
    const disponible = await pedir('GET', '/usuarios/disponible?usuario=andrea.r', undefined, token);
    expect(disponible.datos.disponible).toBe(false);
  });

  test('un @usuario ya tomado responde 409 USUARIO_EN_USO', async () => {
    expect(await pedir('PATCH', '/users/me/onboarding', { ...ONBOARDING, nombreUsuario: 'andrea.ruiz' }, token)).toMatchObject({
      estado: 409,
      datos: { codigo: 'USUARIO_EN_USO' },
    });
  });

  test('datos incompletos responden 400 VALIDACION señalando cada campo', async () => {
    const r = await pedir('PATCH', '/users/me/onboarding', { nombreVisible: '', nombreUsuario: '1x', modo: 'x' }, token);

    expect(r).toMatchObject({ estado: 400, datos: { codigo: 'VALIDACION' } });
    expect(Object.keys(r.datos.campos).sort()).toEqual(['modo', 'nombreUsuario', 'nombreVisible', 'perfilProfesional', 'preferencias']);
  });
});
