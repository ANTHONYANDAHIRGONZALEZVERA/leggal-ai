import { almacenArchivo } from '@/services/almacen-archivo';
import { esquemaUsuario } from '@/features/onboarding/usuario';
import type { PerfilApi } from '@/features/perfil/contrato';
import { esquemaEditarPerfil } from '@/features/perfil/esquemas';
import { quitarAcentos } from '@/utils/texto';

import type { ArchivoSubida, RespuestaTransporte, Transporte } from './cliente';
import { RUTAS_AUTH, type UsuarioApi } from './contrato';
import { leerCarga, leerVencimiento } from './jwt';
import { crearRutasCodigos, emitirVerificacion, reiniciarCodigos } from './mock-codigos';
import { crearRutasAdministracion, olvidarMiembro, otrosAdministradores, reiniciarAdministracion } from './mock-administracion';
import { crearRutasCuenta, olvidarCuenta, recordarAvisosOnboarding, reiniciarCuenta } from './mock-cuenta';
import { crearRutasAsistente } from './mock-asistente';
import { crearRutasAuditoria } from './mock-auditoria';
import { crearRutasGrafos } from './mock-grafos';
import { crearRutasNotificaciones, reiniciarNotificaciones } from './mock-notificaciones';
import { reiniciarBitacora } from './mock-bitacora';
import { crearRutasDocumentosAgenda, reiniciarSubidas } from './mock-documentos-agenda';
import { crearRutasRevision } from './mock-revisiones';
import { crearRutasTrabajo, reiniciarTrabajo } from './mock-trabajo';
import {
  crearRutasEmpresas,
  datosEmpresaCreada,
  decidirSolicitud,
  empresasDe,
  olvidarEmpresasDe,
  pendientesDeEmpresa,
  reiniciarEmpresas,
} from './mock-empresas';
import { cargarEstado, programarGuardado, registrarEstado, usarAlmacen } from './mock-guardado';

// API simulada (F11): responde dentro de la app como el backend según su
// contrato (B03, docs/api/auth.md), para avanzar sin servidor. Se activa con
// EXPO_PUBLIC_API_MOCK=true o cuando no hay EXPO_PUBLIC_API_URL. Los datos
// viven en memoria y se guardan en el teléfono (mock-guardado.ts).

type UsuarioSimulado = UsuarioApi & { contrasena: string };
/** Lo que acepta el servidor (por la firma del archivo): JPEG, PNG o WEBP. */
const TIPOS_FOTO_SERVIDOR = ['image/jpeg', 'image/png', 'image/webp'];
type Cuerpo = Record<string, unknown>;

/** Cuenta lista para probar sin registrarse (ya hizo el onboarding en modo Empresa). */
export const USUARIO_DEMO = { nombre: 'Usuario Demo', correo: 'demo@leggal.ai', contrasena: 'Leggal2026!' } as const;

/**
 * Cuenta para revisar el onboarding sin registrarse: cada vez que entra, lo
 * tiene pendiente. Se llama como en el diseño ("Andrea Ruiz") para ver el caso
 * de @usuario tomado.
 */
export const USUARIO_NUEVO = { nombre: 'Andrea Ruiz', correo: 'nuevo@leggal.ai', contrasena: 'Leggal2026!' } as const;

// Pausa que imita la red real, para ver los estados de carga. En Jest es 0.
// Como un servidor cercano. Con 600 ms cada botón que espera respuesta parecía
// trabado, y no era el teléfono.
const LATENCIA_MS = process.env.NODE_ENV === 'test' ? 0 : 150;

/** Vida del token de acceso: 15 minutos, como en el contrato. */
export const VIDA_TOKEN_MS = 15 * 60 * 1000;

let usuarios = new Map<string, UsuarioSimulado>();
/** Sesión (sid) → dueño y si ya se cerró. */
let sesiones = new Map<string, { usuarioId: string; revocada: boolean; tid?: string }>();
/** Token de refresco → su sesión y si ya se usó (rota en cada uso). */
let refrescos = new Map<string, { sid: string; usado: boolean; revocado?: boolean }>();
let contador = 0;
/** Última empresa en la que trabajó cada persona: el login la recupera (contrato B03). */
let ultimaEmpresa = new Map<string, string>();
/**
 * Marca de esta ejecución del mock. Va dentro de cada token de refresco para
 * reconocer los de una ejecución anterior (ver recordarRefresco).
 */
let arranque = '';
let reinicios = 0;

// @usuarios ya tomados por otras personas (además de los reservados del sistema).
/** Cuenta lista que eligió el modo Personal: solo tiene su espacio personal. */
export const USUARIO_PERSONAL = { nombre: 'Luis Paredes', correo: 'personal@leggal.ai', contrasena: 'Leggal2026!' } as const;

const USUARIOS_TOMADOS = ['admin', 'soporte', 'leggal', 'accons', 'usuario.demo', 'andrea.ruiz'];
let usuariosTomados = new Set<string>();
/** Teléfono y perfil profesional de cada persona (onboarding 2/5 y "Editar perfil"). */
let perfiles = new Map<string, PerfilApi>();

function cuentaDePrueba(
  id: string,
  { nombre, correo, contrasena }: typeof USUARIO_DEMO | typeof USUARIO_NUEVO | typeof USUARIO_PERSONAL,
  onboardingCompleto: boolean,
  nombreUsuario = 'usuario.demo',
): UsuarioSimulado {
  return {
    id,
    nombre,
    nombreVisible: onboardingCompleto ? nombre : null,
    nombreUsuario: onboardingCompleto ? nombreUsuario : null,
    correo,
    correoVerificado: true,
    onboardingCompleto,
    creadoEn: '2026-11-11T00:00:00.000Z',
    fotoUrl: null,
    contrasena,
  };
}

/** Vuelve al estado inicial (solo las cuentas de prueba). Lo usan las pruebas. */
export function reiniciarMock() {
  usuarios = new Map([
    [USUARIO_DEMO.correo, cuentaDePrueba('usr-demo', USUARIO_DEMO, true)],
    [USUARIO_NUEVO.correo, cuentaDePrueba('usr-nuevo', USUARIO_NUEVO, false)],
    [USUARIO_PERSONAL.correo, cuentaDePrueba('usr-personal', USUARIO_PERSONAL, true, 'luis.paredes')],
  ]);
  sesiones = new Map();
  refrescos = new Map();
  contador = 0;
  // Las cuentas listas ya trabajaron antes: la demo en ACCONS y la personal en su espacio.
  ultimaEmpresa = new Map([
    ['usr-demo', 'emp-accons'],
    ['usr-personal', 'esp-personal'],
  ]);
  reinicios += 1;
  arranque = `${Date.now().toString(36)}${reinicios}`;
  usuariosTomados = new Set(USUARIOS_TOMADOS);
  // Lo que la demo eligió en su onboarding.
  perfiles = new Map([
    ['usr-demo', { telefono: null, perfilProfesional: { rol: 'abogado', materias: ['laboral', 'civil'], matricula: null } }],
  ]);
  reiniciarEmpresas();
  reiniciarCodigos();
  reiniciarAdministracion();
  reiniciarBitacora();
  reiniciarNotificaciones();
  reiniciarCuenta();
  reiniciarTrabajo();
  reiniciarSubidas();
}
reiniciarMock();
// Las sesiones y los refrescos no se guardan: al abrir la app, recordarRefresco
// devuelve la sesión si su dueño sigue existiendo.
registrarEstado('mock', () => ({ usuarios, contador, ultimaEmpresa, usuariosTomados, perfiles }), (e) => {
  ({ usuarios, contador, ultimaEmpresa, usuariosTomados, perfiles } = e);
});
// En el teléfono se recupera lo que la persona cambió antes de cerrar la app.
// En Jest no: cada prueba arranca con los datos iniciales.
if (process.env.NODE_ENV !== 'test') usarAlmacen(almacenArchivo);
const estadoCargado = cargarEstado();

/**
 * Deja la cuenta nueva como recién creada (onboarding pendiente), sin tocar
 * las demás. Al terminar el onboarding la API simulada la recuerda como
 * completa hasta recargar la app; así el acceso rápido la puede repetir.
 */
export function reiniciarCuentaNueva() {
  const anterior = usuarios.get(USUARIO_NUEVO.correo);
  if (anterior?.nombreUsuario && !USUARIOS_TOMADOS.includes(anterior.nombreUsuario))
    usuariosTomados.delete(anterior.nombreUsuario);
  usuarios.set(USUARIO_NUEVO.correo, cuentaDePrueba('usr-nuevo', USUARIO_NUEVO, false));
  for (const [sid, sesion] of sesiones) if (sesion.usuarioId === 'usr-nuevo') sesiones.delete(sid);
  ultimaEmpresa.delete('usr-nuevo');
  olvidarEmpresasDe('usr-nuevo');
  olvidarMiembro('usr-nuevo');
  olvidarCuenta('usr-nuevo');
  programarGuardado();
}

function responder(estado: number, cuerpo?: unknown): RespuestaTransporte {
  return {
    ok: estado >= 200 && estado < 300,
    status: estado,
    text: async () => (cuerpo === undefined ? '' : JSON.stringify(cuerpo)),
  };
}

/** Error con el formato estándar del contrato: { codigo, mensaje, campos }. */
function fallar(estado: number, codigo: string, mensaje: string, campos: Record<string, string> | null = null) {
  return responder(estado, { codigo, mensaje, campos });
}

const noAutenticado = () => fallar(401, 'NO_AUTENTICADO', 'Inicia sesión para continuar.');
const sesionRevocada = () => fallar(401, 'SESION_REVOCADA', 'Tu sesión se cerró por seguridad. Vuelve a iniciar sesión.');
const refrescoInvalido = () => fallar(401, 'REFRESCO_INVALIDO', 'Tu sesión expiró. Vuelve a iniciar sesión.');

const texto = (valor: unknown) => (typeof valor === 'string' ? valor : '');

// Token con forma de JWT (cabecera.carga.firma) y la carga del contrato: sub,
// tid, sid, iat y exp. La firma es de mentira.
function tokenDeAcceso(usuarioId: string, sid: string, tid: string | null) {
  const base64url = (datos: object) => btoa(JSON.stringify(datos)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const iat = Math.floor(Date.now() / 1000);
  const carga = { sub: usuarioId, tid, sid, iat, exp: iat + VIDA_TOKEN_MS / 1000, n: contador };
  return `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url(carga)}.simulada`;
}

/** El usuario como sale del servidor: sin contraseña. */
function publico({ contrasena: _contrasena, ...usuario }: UsuarioSimulado): UsuarioApi {
  return usuario;
}

/** Respuesta de sesión del contrato, con un refresco nuevo para esa sesión. */
function respuestaSesion(usuario: UsuarioSimulado, sid: string) {
  contador += 1;
  // Lleva el espacio (tid) para recordarlo si la app se recarga.
  const tokenRefresco = `mock-refresco.${arranque}.${usuario.id}.${contador}.${sesiones.get(sid)?.tid ?? ''}`;
  refrescos.set(tokenRefresco, { sid, usado: false });
  return {
    tokenAcceso: tokenDeAcceso(usuario.id, sid, sesiones.get(sid)?.tid ?? null),
    tokenRefresco,
    venceEn: VIDA_TOKEN_MS / 1000,
    usuario: publico(usuario),
  };
}

/** Sesión nueva; con `tid`, su token ya está dentro de esa empresa. */
function abrirSesion(usuario: UsuarioSimulado, tid?: string) {
  if (tid) ultimaEmpresa.set(usuario.id, tid);
  const sid = `ses-${sesiones.size + 1}`;
  sesiones.set(sid, { usuarioId: usuario.id, revocada: false, tid });
  return respuestaSesion(usuario, sid);
}

const usuarioPorId = (id: string) => [...usuarios.values()].find((u) => u.id === id);

/**
 * El mock guarda las sesiones en memoria y las olvida al recargar la app; el
 * backend real las guarda en su base. Para no sacar a la persona en cada
 * recarga, un refresco de una ejecución anterior se acepta si su dueño todavía
 * existe (las cuentas creadas con el registro también se olvidan al recargar).
 */
function recordarRefresco(token: string) {
  const [prefijo, deArranque, usuarioId, , tid] = token.split('.');
  const usuario = usuarioPorId(usuarioId ?? '');
  if (prefijo !== 'mock-refresco' || deArranque === arranque || !usuario || refrescos.has(token)) return;
  const sid = `ses-${sesiones.size + 1}`;
  // El espacio solo vuelve si la persona sigue siendo miembro activo.
  const sigueActiva = empresasDe(usuario.id).some((e) => e.id === tid && e.estadoMembresia === 'activa');
  sesiones.set(sid, { usuarioId: usuario.id, revocada: false, tid: sigueActiva ? tid : undefined });
  refrescos.set(token, { sid, usado: false });
}

/** Dueño y sesión del token de acceso, si tiene la forma del contrato y no venció. */
function leerToken(cabeceras: Record<string, string>) {
  const token = cabeceras.Authorization?.replace(/^Bearer /, '') ?? '';
  const carga = leerCarga(token);
  const vence = leerVencimiento(token);
  if (typeof carga?.sub !== 'string' || typeof carga.sid !== 'string' || vence === null || vence < Date.now()) {
    return null;
  }
  return { usuarioId: carga.sub, sid: carga.sid };
}

/**
 * Hasta 3 @usuarios libres, distintos entre sí, armados con el nombre que la
 * persona escribe: "Andrea Ruiz" → aruiz.legal, andrearuiz, ruiz.andrea…
 * Siempre cumplen las reglas del @usuario (empiezan con letra, máximo 30).
 */
function sugerenciasPara(nombre: string) {
  const palabras = quitarAcentos(nombre)
    .toLowerCase()
    .replace(/[^a-z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (palabras.length === 0) return [];
  const n = palabras[0];
  const a = palabras.length > 1 ? palabras[palabras.length - 1] : '';
  const candidatos = a
    ? [`${n}.${a}`, `${n[0]}${a}.legal`, `${n}${a}`, `${a}.${n}`, `${n}.${a[0]}`, `${n}_${a}`, `${n}.${a}.legal`]
    : [n, `${n}.legal`, `${n}.abogado`, `${n}_legal`, `${n}.juridico`];
  // Set: sin repetidos. Tomados: fuera. Así ninguna sugerencia falla al elegirla.
  return [...new Set(candidatos.map((c) => c.slice(0, 30)))].filter((c) => c.length >= 3 && !usuariosTomados.has(c)).slice(0, 3);
}

type Manejador = (cuerpo: Cuerpo, cabeceras: Record<string, string>) => RespuestaTransporte;
/** Las rutas privadas reciben además a la persona dueña del token. */
type ManejadorPrivado = (cuerpo: Cuerpo, persona: UsuarioSimulado, sid: string) => RespuestaTransporte;

// Verificar el correo y recuperar la contraseña (B27 y B28).
const codigos = crearRutasCodigos({
  responder,
  fallar,
  publico: (persona) => publico(persona as UsuarioSimulado),
  buscarPorCorreo: (correo) => usuarios.get(correo),
  cambiarCorreo: (persona, correo) => {
    usuarios.delete(persona.correo);
    persona.correo = correo;
    usuarios.set(correo, persona as UsuarioSimulado);
  },
  cerrarSesionesDe: (usuarioId) => {
    for (const sesion of sesiones.values()) if (sesion.usuarioId === usuarioId) sesion.revocada = true;
  },
});

/** Lo que necesitan las rutas de datos de trabajo (casos, documentos, agenda, asistente). */
const trabajo = { responder, fallar, empresaDeSesion: (sid: string) => sesiones.get(sid)?.tid, empresasDe };

const rutasPrivadas: Record<string, ManejadorPrivado> = {
  ...codigos.privadas,
  ...crearRutasEmpresas({
    responder,
    fallar,
    sesionEnEmpresa: (persona, empresaId) => abrirSesion(persona as UsuarioSimulado, empresaId),
  }),
  // Administrar la empresa, miembros, solicitudes y permisos (B40-B44).
  ...crearRutasAdministracion({
    responder,
    fallar,
    empresaDeSesion: (sid) => sesiones.get(sid)?.tid,
    empresasDe,
    usuarioPorId,
    pendientesReales: pendientesDeEmpresa,
    decidirReal: decidirSolicitud,
    datosCreada: datosEmpresaCreada,
  }),
  // Ajustes y Privacidad y datos (propuesta: docs/api/ajustes-privacidad-borrador-frontend.md).
  ...crearRutasCuenta({ responder, fallar, empresasDe, otrosAdministradores, borrarPersona }),
  // Casos y Clientes (propuesta: docs/api/casos-clientes-borrador-frontend.md).
  ...crearRutasTrabajo(trabajo),
  // Documentos, Agenda, Búsqueda y Asistente (propuesta: docs/api/docs-agenda-asistente-borrador-frontend.md).
  ...crearRutasDocumentosAgenda(trabajo),
  ...crearRutasAsistente(trabajo),
  // Bandeja de revisión de la IA (propuesta: docs/api/revision-ia-borrador-frontend.md).
  ...crearRutasRevision(trabajo),
  // Bitácora de la empresa (B47, docs/api/auditoria.md).
  ...crearRutasAuditoria(trabajo),
  ...crearRutasGrafos(trabajo),
  // Bandeja de notificaciones (propuesta: docs/api/notificaciones-bandeja-borrador-frontend.md).
  ...crearRutasNotificaciones(trabajo),
  // Elegir el espacio (B45, docs/api/auth.md): la misma sesión pasa a esa empresa y
  // entrega tokens nuevos con su tid. Solo a un espacio donde es miembro activo.
  [`POST ${RUTAS_AUTH.cambiarEspacio}`]: ({ empresaId }, persona, sid) => {
    const id = texto(empresaId);
    if (!id) return fallar(400, 'VALIDACION', 'Revisa los datos enviados.', { empresaId: 'Elige un espacio' });
    const esMiembro = empresasDe(persona.id).some((e) => e.id === id && e.estadoMembresia === 'activa');
    if (!esMiembro) return fallar(403, 'SIN_ACCESO_EMPRESA', 'No eres miembro activo de ese espacio.');
    const sesion = sesiones.get(sid);
    if (sesion) sesion.tid = id;
    // El refresh vigente de esta sesión deja de servir (contrato B45).
    for (const r of refrescos.values()) if (r.sid === sid && !r.usado) r.revocado = true;
    ultimaEmpresa.set(persona.id, id);
    return responder(200, respuestaSesion(persona as UsuarioSimulado, sid));
  },
  // empresaActivaId es el tid de esta sesión (contrato B03).
  [`GET ${RUTAS_AUTH.yo}`]: (_cuerpo, persona, sid) =>
    responder(200, {
      usuario: publico(persona),
      empresaActivaId: sesiones.get(sid)?.tid ?? null,
      empresas: empresasDe(persona.id),
    }),
  'GET /usuarios/disponible': ({ usuario }) => responder(200, { usuario, disponible: !usuariosTomados.has(texto(usuario)) }),
  'GET /usuarios/sugerencias': ({ nombre }) => responder(200, { sugerencias: sugerenciasPara(texto(nombre)) }),
  // Envío final del onboarding (B34): datos de los 5 pasos; queda completo.
  'PATCH /users/me/onboarding': (cuerpo, persona) => {
    const nombreVisible = texto(cuerpo.nombreVisible).trim();
    const nombreUsuario = texto(cuerpo.nombreUsuario);
    const perfil = cuerpo.perfilProfesional as { rol?: unknown } | undefined;
    const preferencias = cuerpo.preferencias as
      { usos?: unknown[]; notificaciones?: { plazos?: unknown; resumenDiario?: unknown } } | undefined;
    const campos: Record<string, string> = {};
    if (nombreVisible.length < 3) campos.nombreVisible = 'Ingresa tu nombre';
    if (!esquemaUsuario.safeParse(nombreUsuario).success) campos.nombreUsuario = 'Nombre de usuario inválido';
    if (typeof perfil?.rol !== 'string') campos.perfilProfesional = 'Falta el rol';
    if (cuerpo.modo !== 'personal' && cuerpo.modo !== 'colaborativo') campos.modo = 'Modo inválido';
    if (!preferencias?.usos?.length) campos.preferencias = 'Elige al menos un uso';
    if (Object.keys(campos).length > 0) return fallar(400, 'VALIDACION', 'Revisa los datos.', campos);
    if (usuariosTomados.has(nombreUsuario) && persona.nombreUsuario !== nombreUsuario) {
      return fallar(409, 'USUARIO_EN_USO', 'Ese nombre de usuario ya está en uso.');
    }
    usuariosTomados.add(nombreUsuario);
    Object.assign(persona, { nombreVisible, nombreUsuario, onboardingCompleto: true });
    const { rol, materias, matricula } = cuerpo.perfilProfesional as PerfilApi['perfilProfesional'];
    perfiles.set(persona.id, {
      telefono: perfiles.get(persona.id)?.telefono ?? null,
      perfilProfesional: { rol, materias: materias ?? [], matricula: matricula ?? null },
    });
    recordarAvisosOnboarding(persona.id, preferencias?.notificaciones);
    return responder(200, { usuario: publico(persona) });
  },

  // "Editar perfil" (propuesta: docs/api/perfil-seguridad-borrador-frontend.md).
  // Foto de perfil (contrato: docs/api/usuarios.md). La "URL" es el archivo del
  // teléfono: así la app la muestra sin servidor.
  'POST /users/me/avatar': (cuerpo, persona) => {
    const archivo = cuerpo.archivo as ArchivoSubida | undefined;
    if (archivo?.campo !== 'foto' || !TIPOS_FOTO_SERVIDOR.includes(archivo.tipo)) {
      return fallar(400, 'VALIDACION', 'Revisa los datos.', { foto: 'Elige una foto en JPG, PNG o WEBP.' });
    }
    persona.fotoUrl = archivo.uri;
    return responder(200, { usuario: publico(persona) });
  },
  'DELETE /users/me/avatar': (_cuerpo, persona) => {
    persona.fotoUrl = null;
    return responder(204);
  },

  'GET /users/me/perfil': (_cuerpo, persona) => responder(200, { usuario: publico(persona), perfil: perfilDe(persona.id) }),
  'PATCH /users/me/perfil': (cuerpo, persona) => {
    const p = cuerpo.perfilProfesional as Partial<PerfilApi['perfilProfesional']> | undefined;
    // Las mismas reglas que la app (no se confía solo en ella).
    const revisado = esquemaEditarPerfil.safeParse({
      nombre: texto(cuerpo.nombreVisible),
      usuario: texto(cuerpo.nombreUsuario),
      telefono: texto(cuerpo.telefono),
      rol: p?.rol,
      materias: p?.materias ?? [],
      matricula: texto(p?.matricula),
    });
    if (!revisado.success) {
      const nombres: Record<string, string> = { nombre: 'nombreVisible', usuario: 'nombreUsuario' };
      const campos = Object.fromEntries(
        revisado.error.issues.map((i) => [nombres[String(i.path[0])] ?? String(i.path[0]), i.message]),
      );
      return fallar(400, 'VALIDACION', 'Revisa los datos.', campos);
    }
    const { nombreVisible, nombreUsuario, ...perfil } = revisado.data;
    if (usuariosTomados.has(nombreUsuario) && persona.nombreUsuario !== nombreUsuario) {
      return fallar(409, 'USUARIO_EN_USO', 'Ese nombre de usuario ya está en uso.', { nombreUsuario: 'Ya está en uso' });
    }
    // El @usuario anterior queda libre para otra persona.
    if (persona.nombreUsuario && persona.nombreUsuario !== nombreUsuario && !USUARIOS_TOMADOS.includes(persona.nombreUsuario)) {
      usuariosTomados.delete(persona.nombreUsuario);
    }
    usuariosTomados.add(nombreUsuario);
    Object.assign(persona, { nombreVisible, nombreUsuario });
    perfiles.set(persona.id, perfil);
    return responder(200, { usuario: publico(persona), perfil });
  },

  // "Seguridad" (F41): cierra todas las demás sesiones de la persona; esta sigue.
  'POST /auth/logout-others': (_cuerpo, persona, sid) => {
    for (const [otro, sesion] of sesiones) if (sesion.usuarioId === persona.id && otro !== sid) sesion.revocada = true;
    return responder(204);
  },
};

/** Elimina la cuenta: sus sesiones dejan de servir y su @usuario queda libre. */
function borrarPersona(usuarioId: string) {
  const persona = usuarioPorId(usuarioId);
  if (!persona) return;
  usuarios.delete(persona.correo);
  for (const sesion of sesiones.values()) if (sesion.usuarioId === usuarioId) sesion.revocada = true;
  if (persona.nombreUsuario && !USUARIOS_TOMADOS.includes(persona.nombreUsuario)) usuariosTomados.delete(persona.nombreUsuario);
  perfiles.delete(usuarioId);
  ultimaEmpresa.delete(usuarioId);
  olvidarEmpresasDe(usuarioId);
  olvidarMiembro(usuarioId);
  olvidarCuenta(usuarioId);
}

/** Perfil guardado, o uno vacío si aún no terminó el onboarding. */
function perfilDe(usuarioId: string): PerfilApi {
  return perfiles.get(usuarioId) ?? { telefono: null, perfilProfesional: { rol: 'otro', materias: [], matricula: null } };
}

const rutas: Record<string, Manejador> = {
  ...codigos.publicas,
  [`POST ${RUTAS_AUTH.login}`]: ({ correo, contrasena }) => {
    const usuario = usuarios.get(texto(correo));
    // Mismo error si el correo no existe o la contraseña falla: así no se
    // revela qué correos tienen cuenta.
    if (!usuario?.contrasena || usuario.contrasena !== contrasena) {
      return fallar(401, 'CREDENCIALES_INVALIDAS', 'El correo o la contraseña no son correctos.');
    }
    // Recupera la última empresa donde trabajó, si sigue siendo miembro activo (contrato B03).
    const ultima = ultimaEmpresa.get(usuario.id);
    const sigueActiva = empresasDe(usuario.id).some((e) => e.id === ultima && e.estadoMembresia === 'activa');
    return responder(200, abrirSesion(usuario, sigueActiva ? ultima : undefined));
  },

  [`POST ${RUTAS_AUTH.registro}`]: ({ nombre, correo, contrasena, aceptaTerminos }) => {
    if (aceptaTerminos !== true) {
      return fallar(400, 'VALIDACION', 'Revisa los datos marcados.', {
        aceptaTerminos: 'Debes aceptar los Términos y la Política para continuar',
      });
    }
    if (usuarios.has(texto(correo))) {
      return fallar(409, 'CORREO_EN_USO', 'Ya existe una cuenta con este correo. Inicia sesión o recupera tu contraseña.');
    }
    // Una cuenta nueva empieza sin verificar ni onboarding: la app la lleva al paso 1/5.
    const usuario: UsuarioSimulado = {
      id: `usr-${usuarios.size + 1}`,
      nombre: texto(nombre),
      nombreVisible: null,
      nombreUsuario: null,
      correo: texto(correo),
      correoVerificado: false,
      onboardingCompleto: false,
      creadoEn: new Date().toISOString(),
      fotoUrl: null,
      contrasena: texto(contrasena),
    };
    usuarios.set(usuario.correo, usuario);
    // Le llega el código para verificar el correo ("Revisa tu correo", B27).
    emitirVerificacion(usuario.id);
    return responder(201, abrirSesion(usuario));
  },

  // "Continuar con Google" (B32). El simulador no puede verificar la firma de
  // Google: solo lee el correo y el nombre del idToken. Mismas reglas que el
  // backend: entra o vincula por correo; una cuenta nueva pide los Términos.
  [`POST ${RUTAS_AUTH.google}`]: ({ idToken, aceptaTerminos }) => {
    const carga = leerCarga(texto(idToken));
    const correo = texto(carga?.email);
    if (!correo || carga?.email_verified !== true) {
      return fallar(401, 'GOOGLE_TOKEN_INVALIDO', 'No pudimos confirmar tu cuenta de Google. Inténtalo de nuevo.');
    }
    const existente = usuarios.get(correo);
    if (existente) {
      existente.correoVerificado = true;
      return responder(200, abrirSesion(existente));
    }
    if (aceptaTerminos !== true) {
      return fallar(
        422,
        'TERMINOS_REQUERIDOS',
        'Para crear tu cuenta con Google, acepta los Términos y la Política de privacidad.',
      );
    }
    const usuario: UsuarioSimulado = {
      id: `usr-${usuarios.size + 1}`,
      nombre: texto(carga?.name) || correo.split('@')[0],
      nombreVisible: null,
      nombreUsuario: null,
      correo,
      correoVerificado: true,
      onboardingCompleto: false,
      creadoEn: new Date().toISOString(),
      // Sin contraseña: el login con correo nunca coincide.
      contrasena: '',
    };
    usuarios.set(correo, usuario);
    return responder(200, abrirSesion(usuario));
  },

  [`POST ${RUTAS_AUTH.refresh}`]: ({ tokenRefresco }) => {
    recordarRefresco(texto(tokenRefresco));
    const refresco = refrescos.get(texto(tokenRefresco));
    const sesion = refresco && sesiones.get(refresco.sid);
    const usuario = sesion && usuarioPorId(sesion.usuarioId);
    if (!refresco || !sesion || !usuario) return refrescoInvalido();
    // Revocado al cambiar de espacio (contrato B45): 401 y nada más, no es robo.
    if (refresco.revocado) return sesionRevocada();
    // Reusar un refresco ya usado es señal de robo: se cierran todas las
    // sesiones de esa persona, como en el backend.
    if (refresco.usado) {
      for (const otra of sesiones.values()) if (otra.usuarioId === sesion.usuarioId) otra.revocada = true;
      return sesionRevocada();
    }
    if (sesion.revocada) return sesionRevocada();
    refresco.usado = true;
    // La empresa se conserva solo si sigue siendo miembro activo (contrato B03):
    // si la suspendieron o la sacaron, el token nuevo sale sin empresa.
    if (sesion.tid && !empresasDe(usuario.id).some((e) => e.id === sesion.tid && e.estadoMembresia === 'activa'))
      sesion.tid = undefined;
    return responder(200, respuestaSesion(usuario, refresco.sid));
  },

  // Revoca solo la sesión del token; las demás siguen abiertas. Es idempotente.
  [`POST ${RUTAS_AUTH.logout}`]: (_cuerpo, cabeceras) => {
    const token = leerToken(cabeceras);
    if (!token) return noAutenticado();
    const sesion = sesiones.get(token.sid);
    if (sesion) sesion.revocada = true;
    return responder(204);
  },
};

export const transporteSimulado: Transporte = async (url, init) => {
  // La primera petición espera a que se lea lo guardado (una sola vez, al abrir la app).
  await estadoCargado;
  const respuesta = await atender(url, init);
  // Solo lo que cambia datos: las consultas (GET) no escriben el archivo.
  if (init.method !== 'GET') programarGuardado();
  return respuesta;
};

const atender: Transporte = async (url, { method, headers, body, archivo }) => {
  await new Promise((resolver) => setTimeout(resolver, LATENCIA_MS));
  // Se quita el dominio (si lo hay); la consulta (?a=1) se suma al cuerpo.
  const [ruta, consulta = ''] = url.replace(/^https?:\/\/[^/]+/, '').split('?');
  const cuerpo: Cuerpo = { ...leerConsulta(consulta), ...(body ? (JSON.parse(body) as Cuerpo) : {}), ...(archivo && { archivo }) };
  let clave = `${method} ${ruta}`;
  // Rutas con un id (DELETE /join-requests/me/sol-1, POST /join-requests/sol-1/approve):
  // se busca la plantilla con ":id" en ese lugar y el id va al cuerpo.
  if (!rutasPrivadas[clave] && !rutas[clave]) {
    const partes = clave.split('/');
    for (let i = partes.length - 1; i > 0; i -= 1) {
      const plantilla = [...partes.slice(0, i), ':id', ...partes.slice(i + 1)].join('/');
      if (rutasPrivadas[plantilla]) {
        clave = plantilla;
        cuerpo.id = decodeURIComponent(partes[i]);
        break;
      }
    }
  }

  const privada = rutasPrivadas[clave];
  if (privada) {
    const token = leerToken(headers);
    if (!token) return noAutenticado();
    if (sesiones.get(token.sid)?.revocada) return sesionRevocada();
    const persona = usuarioPorId(token.usuarioId);
    return persona ? privada(cuerpo, persona, token.sid) : noAutenticado();
  }

  const manejar = rutas[clave];
  if (!manejar) return fallar(404, 'NO_ENCONTRADO', `La API simulada no tiene ${clave}.`);
  return manejar(cuerpo, headers);
};

/** "usuario=ana.ruiz&x=1" → { usuario: 'ana.ruiz', x: '1' }. */
function leerConsulta(consulta: string): Cuerpo {
  return Object.fromEntries(
    consulta
      .split('&')
      .filter(Boolean)
      .map((par) => par.split('=').map((parte) => decodeURIComponent(parte.replace(/\+/g, ' ')))),
  );
}
