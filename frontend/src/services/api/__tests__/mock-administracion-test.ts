import { reiniciarMock, transporteSimulado, USUARIO_DEMO, USUARIO_NUEVO } from '../mock';

// Administración en la API simulada (B40-B44, docs/api/administracion-borrador-frontend.md):
// el guard de permisos (docs/api/permisos.md) y las reglas para no quedar sin
// administrador. Debe responder como el backend para que lo probado siga valiendo.

type Respuesta = { estado: number; datos: any };

async function pedir(metodo: string, ruta: string, token: string, cuerpo?: object): Promise<Respuesta> {
  const r = await transporteSimulado(`https://api${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}` },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  return { estado: r.status, datos: texto ? JSON.parse(texto) : undefined };
}

async function entrar(cuenta: { correo: string; contrasena: string }) {
  const r = await transporteSimulado('https://api/auth/login', { method: 'POST', headers: {}, body: JSON.stringify(cuenta) });
  return JSON.parse(await r.text()).tokenAcceso as string;
}

/** La demo entra y queda en ACCONS S.A.S., donde es la única Administradora. */
const comoAdmin = () => entrar(USUARIO_DEMO);

async function cambiarA(token: string, empresaId: string) {
  return (await pedir('POST', '/auth/switch-tenant', token, { empresaId })).datos.tokenAcceso as string;
}

/** La cuenta nueva pide entrar a ACCONS con su código y queda esperando. */
async function nuevoPideEntrar() {
  const token = await entrar(USUARIO_NUEVO);
  const { datos } = await pedir('POST', '/invitations/redeem', token, { codigo: 'ACC-7K2' });
  return { token, solicitudId: datos.solicitud.id as string };
}

const miembro = async (token: string, nombre: string) =>
  (await pedir('GET', '/members', token)).datos.miembros.find((m: { nombre: string }) => m.nombre === nombre);

beforeEach(() => reiniciarMock());

describe('Guard de permisos', () => {
  test('el Administrador ve el resumen: datos, contadores y código de invitación', async () => {
    const { estado, datos } = await pedir('GET', '/tenants/current/admin-summary', await comoAdmin());

    expect(estado).toBe(200);
    expect(datos).toEqual({
      empresa: { id: 'emp-accons', razonSocial: 'ACCONS S.A.S.', ruc: '1790012345001', verificada: true, plan: 'Prueba' },
      contadores: { miembros: 5, solicitudesPendientes: 2 },
      invitacion: { codigo: 'ACC-7K2', rol: { clave: 'abogado', nombre: 'Abogado/a' }, requiereAprobacion: true },
    });
  });

  test('con un rol sin Administración: 403 SIN_PERMISO; sus propios permisos sí los puede ver', async () => {
    const token = await cambiarA(await comoAdmin(), 'emp-andrade');

    for (const ruta of ['/tenants/current/admin-summary', '/members', '/join-requests', '/roles']) {
      expect(await pedir('GET', ruta, token)).toMatchObject({ estado: 403, datos: { codigo: 'SIN_PERMISO' } });
    }
    expect(await pedir('GET', '/me/permissions', token)).toMatchObject({
      estado: 200,
      datos: { rol: { clave: 'abogado', nombre: 'Abogado/a' }, permisos: { casos: 'editar', administracion: 'ninguno' } },
    });
  });

  test('sin empresa en el token: 403 EMPRESA_NO_ELEGIDA', async () => {
    const { token } = await nuevoPideEntrar();
    expect(await pedir('GET', '/members', token)).toMatchObject({ estado: 403, datos: { codigo: 'EMPRESA_NO_ELEGIDA' } });
  });
});

describe('Miembros (B41)', () => {
  test('cambiar el rol se ve en la lista y en su /auth/me', async () => {
    const admin = await comoAdmin();
    const { token, solicitudId } = await nuevoPideEntrar();
    await pedir('POST', `/join-requests/${solicitudId}/approve`, admin);
    const andrea = await miembro(admin, 'Andrea Ruiz');

    const r = await pedir('PATCH', `/members/${andrea.id}`, admin, { rolClave: 'contador' });

    expect(r).toMatchObject({ estado: 200, datos: { miembro: { rol: { clave: 'contador', nombre: 'Contador/a' }, esYo: false } } });
    const yo = await pedir('GET', '/auth/me', token);
    expect(yo.datos.empresas).toContainEqual(expect.objectContaining({ id: 'emp-accons', rol: 'Contador/a', estadoMembresia: 'activa' }));
  });

  test('suspender o quitar le cierra la empresa: ya no aparece en su /auth/me y el guard responde SIN_ACCESO_EMPRESA', async () => {
    const admin = await comoAdmin();
    const { token, solicitudId } = await nuevoPideEntrar();
    await pedir('POST', `/join-requests/${solicitudId}/approve`, admin);
    const enAccons = await cambiarA(token, 'emp-accons');
    const andrea = await miembro(admin, 'Andrea Ruiz');

    await pedir('PATCH', `/members/${andrea.id}`, admin, { estado: 'suspendida' });
    expect((await pedir('GET', '/auth/me', token)).datos.empresas.some((e: { id: string }) => e.id === 'emp-accons')).toBe(false);
    expect(await pedir('GET', '/me/permissions', enAccons)).toMatchObject({ estado: 403, datos: { codigo: 'SIN_ACCESO_EMPRESA' } });

    await pedir('PATCH', `/members/${andrea.id}`, admin, { estado: 'activa' });
    expect((await pedir('GET', '/me/permissions', enAccons)).estado).toBe(200);

    expect((await pedir('DELETE', `/members/${andrea.id}`, admin)).estado).toBe(204);
    expect(await miembro(admin, 'Andrea Ruiz')).toBeUndefined();
    expect(await pedir('GET', '/me/permissions', enAccons)).toMatchObject({ estado: 403, datos: { codigo: 'SIN_ACCESO_EMPRESA' } });
  });

  test('siempre queda un Administrador activo: no se puede bajar, suspender ni quitar al último', async () => {
    const admin = await comoAdmin();
    const yo = await miembro(admin, 'Usuario Demo');

    for (const [metodo, cuerpo] of [
      ['PATCH', { rolClave: 'abogado' }],
      ['PATCH', { estado: 'suspendida' }],
      ['DELETE', undefined],
    ] as const) {
      expect(await pedir(metodo, `/members/${yo.id}`, admin, cuerpo)).toMatchObject({ estado: 409, datos: { codigo: 'ULTIMO_ADMINISTRADOR' } });
    }
    // Con otra Administradora, sí.
    const maria = await miembro(admin, 'María Fernanda López');
    await pedir('PATCH', `/members/${maria.id}`, admin, { rolClave: 'administrador' });
    expect((await pedir('PATCH', `/members/${yo.id}`, admin, { rolClave: 'abogado' })).estado).toBe(200);
    // Y desde ahí la demo ya no administra.
    expect(await pedir('GET', '/members', admin)).toMatchObject({ estado: 403, datos: { codigo: 'SIN_PERMISO' } });
  });
});

describe('Solicitudes (B40)', () => {
  test('lista las pendientes con origen y rol; aprobar con otro rol la deja dentro con ese rol', async () => {
    const admin = await comoAdmin();
    const { token, solicitudId } = await nuevoPideEntrar();

    const { datos } = await pedir('GET', '/join-requests', admin);
    expect(datos.solicitudes.map((s: { persona: { nombre: string } }) => s.persona.nombre)).toEqual(['Andrea Ruiz', 'Sofía Herrera', 'Andrés Villacís']);
    expect(datos.solicitudes[0]).toMatchObject({ origen: { tipo: 'codigo', codigo: 'ACC-7K2' }, rol: { clave: 'abogado' } });
    expect(datos.solicitudes[1]).toMatchObject({ origen: { tipo: 'dominio', dominio: 'accons.ec' } });

    expect((await pedir('POST', `/join-requests/${solicitudId}/approve`, admin, { rolClave: 'asistente_legal' })).estado).toBe(204);

    const yo = await pedir('GET', '/auth/me', token);
    expect(yo.datos.empresas).toContainEqual(expect.objectContaining({ id: 'emp-accons', rol: 'Asistente legal', estadoMembresia: 'activa' }));
    // Ya no está pendiente: responderla otra vez no hace nada.
    expect(await pedir('POST', `/join-requests/${solicitudId}/reject`, admin)).toMatchObject({ estado: 409, datos: { codigo: 'SOLICITUD_DECIDIDA' } });
  });

  test('rechazar no la deja entrar; aprobar todas suma a todos al equipo', async () => {
    const admin = await comoAdmin();
    const { token, solicitudId } = await nuevoPideEntrar();

    await pedir('POST', `/join-requests/${solicitudId}/reject`, admin);
    expect((await pedir('GET', '/auth/me', token)).datos.empresas.some((e: { id: string }) => e.id === 'emp-accons')).toBe(false);

    expect(await pedir('POST', '/join-requests/approve-all', admin)).toMatchObject({ estado: 200, datos: { aprobadas: 2 } });
    expect((await pedir('GET', '/join-requests', admin)).datos.solicitudes).toEqual([]);
    expect((await pedir('GET', '/tenants/current/admin-summary', admin)).datos.contadores).toEqual({ miembros: 7, solicitudesPendientes: 0 });
  });
});

describe('Permisos por rol (B44)', () => {
  test('los cambios aplican enseguida en el guard', async () => {
    const admin = await comoAdmin();
    const { token, solicitudId } = await nuevoPideEntrar();
    await pedir('POST', `/join-requests/${solicitudId}/approve`, admin);
    const abogada = await cambiarA(token, 'emp-accons');
    expect((await pedir('GET', '/members', abogada)).estado).toBe(403);

    const { datos } = await pedir('GET', '/roles', admin);
    const abogado = datos.roles.find((r: { clave: string }) => r.clave === 'abogado');
    const r = await pedir('PUT', '/roles/abogado/permisos', admin, { permisos: { ...abogado.permisos, administracion: 'ver' } });

    expect(r).toMatchObject({ estado: 200, datos: { rol: { clave: 'abogado', permisos: { administracion: 'ver' } } } });
    expect((await pedir('GET', '/members', abogada)).estado).toBe(200);
    // "ver" no alcanza para cambiar nada.
    expect(await pedir('POST', '/join-requests/approve-all', abogada)).toMatchObject({ estado: 403, datos: { codigo: 'SIN_PERMISO' } });
  });

  test('las reglas que no se pueden cambiar: 400 PERMISO_BLOQUEADO', async () => {
    const admin = await comoAdmin();
    const { datos } = await pedir('GET', '/roles', admin);
    const permisosDe = (clave: string) => datos.roles.find((r: { clave: string }) => r.clave === clave).permisos;

    const casos: [string, object, string][] = [
      ['asistente_legal', { aprobar_ia: 'editar' }, 'aprobar_ia'],
      ['administrador', { administracion: 'ver' }, 'administracion'],
      ['contador', { auditoria: 'editar' }, 'auditoria'],
    ];
    for (const [rol, cambio, campo] of casos) {
      const r = await pedir('PUT', `/roles/${rol}/permisos`, admin, { permisos: { ...permisosDe(rol), ...cambio } });
      expect(r).toMatchObject({ estado: 400, datos: { codigo: 'PERMISO_BLOQUEADO', campos: { [campo]: expect.any(String) } } });
    }
    // No se guardó nada.
    expect((await pedir('GET', '/roles', admin)).datos).toEqual(datos);
  });
});
