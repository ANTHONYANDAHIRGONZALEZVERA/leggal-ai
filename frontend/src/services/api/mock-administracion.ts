import {
  alcanzaNivel,
  MODULOS,
  nivelesPermitidos,
  PERMISOS_BASE,
  puedeAprobarIa,
  ROLES,
  type ClaveModulo,
  type Nivel,
  type Permisos,
} from '@/features/administracion/catalogo';
import type {
  EstadoMiembro,
  Miembro,
  OrigenSolicitud,
  ResumenEmpresa,
  RolConPermisos,
  SolicitudRecibida,
} from '@/features/administracion/contrato';
import { quitarAcentos } from '@/utils/texto';

import type { RespuestaTransporte } from './cliente';
import type { EmpresaApi } from './contrato';
import { anotarAuditoria } from './mock-bitacora';
import { registrarEstado } from './mock-guardado';

// Administración de la empresa en la API simulada (B40-B44), según
// docs/api/administracion-borrador-frontend.md. Cada ruta revisa el permiso
// como el guard del backend (docs/api/permisos.md): token con empresa,
// membresía activa y nivel del rol en el módulo. La usa mock.ts.

type Cuerpo = Record<string, unknown>;
type Persona = { id: string; nombre: string; nombreVisible: string | null; nombreUsuario: string | null; correo: string };

/** Solicitud de una persona real de la API simulada (la guarda mock-empresas). */
export type SolicitudReal = { id: string; usuarioId: string; rol: { codigo: string | null }; codigo: string; creadaEn: string };

export type HerramientasAdministracion = {
  responder: (estado: number, cuerpo?: unknown) => RespuestaTransporte;
  fallar: (estado: number, codigo: string, mensaje: string, campos?: Record<string, string> | null) => RespuestaTransporte;
  /** Empresa (tid) de la sesión. */
  empresaDeSesion: (sid: string) => string | undefined;
  empresasDe: (usuarioId: string) => EmpresaApi[];
  usuarioPorId: (id: string) => Persona | undefined;
  /** Solicitudes pendientes que hicieron personas de verdad con un código. */
  pendientesReales: (empresaId: string) => SolicitudReal[];
  decidirReal: (id: string, estado: 'aprobada' | 'rechazada') => void;
  /** Razón social y RUC de una empresa creada en "Crear empresa". */
  datosCreada: (empresaId: string) => { razonSocial: string; ruc: string } | undefined;
};

type MiembroSimulado = Omit<Miembro, 'rol' | 'esYo'> & { usuarioId: string; rolClave: string };
type SolicitudSimulada = Omit<SolicitudRecibida, 'rol'> & { rolClave: string };

const ID_DEMO = 'usr-demo';
const ACCONS = 'emp-accons';
const MINUTO = 60_000;

const nombreRol = (clave: string) => ROLES.find((r) => r.clave === clave)?.nombre ?? clave;
const claveRol = (nombre: string) => ROLES.find((r) => r.nombre === nombre)?.clave;

let miembros = new Map<string, MiembroSimulado[]>();
/** Personas que el administrador quitó de cada empresa. */
let quitados = new Map<string, Set<string>>();
let roles = new Map<string, Map<string, Permisos>>();
let recibidas = new Map<string, SolicitudSimulada[]>();
let contador = 0;

/** El equipo de ACCONS S.A.S., donde la cuenta demo es la única Administradora. */
function equipoAccons(): MiembroSimulado[] {
  const persona = (id: string, nombre: string, nombreUsuario: string, rolClave: string, estado: EstadoMiembro = 'activa') => ({
    id,
    usuarioId: `usr-${nombreUsuario}`,
    nombre,
    nombreUsuario,
    correo: `${nombreUsuario}@accons.ec`,
    rolClave,
    estado,
  });
  return [
    {
      id: 'mie-demo',
      usuarioId: ID_DEMO,
      nombre: 'Usuario Demo',
      nombreUsuario: 'usuario.demo',
      correo: 'demo@leggal.ai',
      rolClave: 'administrador',
      estado: 'activa',
    },
    persona('mie-2', 'María Fernanda López', 'mflopez', 'abogado'),
    persona('mie-3', 'Carlos Andrade', 'candrade', 'abogado'),
    persona('mie-4', 'Daniela Torres', 'dtorres', 'asistente_legal'),
    persona('mie-5', 'Jorge Salazar', 'jsalazar', 'contador', 'suspendida'),
    persona('mie-6', 'Paula Méndez', 'pmendez', 'solo_lectura'),
  ];
}

export function reiniciarAdministracion() {
  miembros = new Map([[ACCONS, equipoAccons()]]);
  quitados = new Map();
  roles = new Map();
  const hace = (min: number) => new Date(Date.now() - min * MINUTO).toISOString();
  recibidas = new Map([
    [
      ACCONS,
      [
        {
          id: 'rec-1',
          persona: { nombre: 'Sofía Herrera', correo: 'sherrera@accons.ec' },
          origen: { tipo: 'dominio', dominio: 'accons.ec' },
          rolClave: 'abogado',
          creadaEn: hace(5),
        },
        {
          id: 'rec-2',
          persona: { nombre: 'Andrés Villacís', correo: 'avillacis@gmail.com' },
          origen: { tipo: 'codigo', codigo: 'ACC-7K2' },
          rolClave: 'asistente_legal',
          creadaEn: hace(60),
        },
      ],
    ],
  ]);
  contador = 0;
}
reiniciarAdministracion();
registrarEstado('administracion', () => ({ miembros, quitados, roles, recibidas, contador }), (e) => {
  ({ miembros, quitados, roles, recibidas, contador } = e);
});

/**
 * Lo que la administración cambió de la membresía de una persona: su rol, si
 * está suspendida o si la quitaron. undefined si nadie la tocó. Lo usa
 * mock-empresas para que /auth/me diga lo mismo que "Miembros".
 */
export function membresiaGuardada(
  usuarioId: string,
  empresaId: string,
): { rol: string; estado: EstadoMiembro } | 'quitada' | undefined {
  if (quitados.get(empresaId)?.has(usuarioId)) return 'quitada';
  const miembro = miembros.get(empresaId)?.find((m) => m.usuarioId === usuarioId);
  return miembro && { rol: nombreRol(miembro.rolClave), estado: miembro.estado };
}

/** Saca a una persona de todos los equipos (el acceso rápido repite la cuenta nueva). */
export function olvidarMiembro(usuarioId: string) {
  for (const lista of miembros.values()) {
    const i = lista.findIndex((m) => m.usuarioId === usuarioId);
    if (i >= 0) lista.splice(i, 1);
  }
  for (const set of quitados.values()) set.delete(usuarioId);
}

function permisosDe(empresaId: string) {
  let mapa = roles.get(empresaId);
  if (!mapa) {
    mapa = new Map(ROLES.map((r) => [r.clave, { ...PERMISOS_BASE[r.clave] }]));
    roles.set(empresaId, mapa);
  }
  return mapa;
}

type HerramientasGuard = Pick<HerramientasAdministracion, 'fallar' | 'empresaDeSesion' | 'empresasDe'>;

/**
 * El guard (pasos 3 y 4 de docs/api/permisos.md): empresa en el token,
 * membresía activa y nivel suficiente. Devuelve la empresa y el rol, o el 403.
 * Lo usan también Casos y Clientes (mock-trabajo.ts).
 */
export function exigirPermiso(
  h: HerramientasGuard,
  persona: { id: string },
  sid: string,
  modulo: ClaveModulo,
  nivel: Exclude<Nivel, 'ninguno'>,
) {
  const empresaId = h.empresaDeSesion(sid);
  if (!empresaId) return h.fallar(403, 'EMPRESA_NO_ELEGIDA', 'Elige una empresa para continuar.');
  const membresia = h.empresasDe(persona.id).find((e) => e.id === empresaId && e.estadoMembresia === 'activa');
  const rolClave = membresia && claveRol(membresia.rol);
  if (!rolClave) return h.fallar(403, 'SIN_ACCESO_EMPRESA', 'No tienes acceso a esta empresa.');
  const tiene = permisosDe(empresaId).get(rolClave)?.[modulo] ?? 'ninguno';
  const bloqueado = modulo === 'aprobar_ia' && !puedeAprobarIa(rolClave);
  if (bloqueado || !alcanzaNivel(tiene, nivel)) return h.fallar(403, 'SIN_PERMISO', 'No tienes permiso para hacer esto.');
  return { empresaId, rolClave };
}
export const negado = (r: ReturnType<typeof exigirPermiso>): r is RespuestaTransporte => 'status' in r;

/**
 * Quienes pueden llevar un caso: el equipo activo de la empresa. Si nadie la
 * administró aún (empresa recién creada o espacio personal), solo esta persona.
 */
export function equipoActivo(empresaId: string, persona: { id: string; nombre: string; nombreVisible: string | null }) {
  const lista = miembros.get(empresaId);
  if (!lista) return [{ id: persona.id, nombre: persona.nombreVisible ?? persona.nombre }];
  return lista.filter((m) => m.estado === 'activa').map((m) => ({ id: m.usuarioId, nombre: m.nombre }));
}

export function crearRutasAdministracion(h: HerramientasAdministracion) {
  const { responder, fallar } = h;

  /** Equipo de la empresa. La primera vez arranca con quien la administra. */
  function equipo(empresaId: string, quien: Persona, rolClave: string) {
    let lista = miembros.get(empresaId);
    if (!lista) {
      lista = [
        {
          id: `mie-${++contador}`,
          usuarioId: quien.id,
          nombre: quien.nombreVisible ?? quien.nombre,
          nombreUsuario: quien.nombreUsuario,
          correo: quien.correo,
          rolClave,
          estado: 'activa',
        },
      ];
      miembros.set(empresaId, lista);
    }
    return lista;
  }

  const exigir = (persona: Persona, sid: string, modulo: ClaveModulo, nivel: Exclude<Nivel, 'ninguno'>) =>
    exigirPermiso(h, persona, sid, modulo, nivel);

  /** Deja la fila en la bitácora (B46), como hace el backend en la misma transacción. */
  const anotar = (
    empresaId: string,
    quien: Persona,
    accion: string,
    entidad: 'membresia' | 'rol',
    entidadId: string,
    detalle: Record<string, unknown> = {},
  ) =>
    anotarAuditoria(empresaId, {
      accion,
      entidad,
      entidadId,
      actor: { id: quien.id, nombre: quien.nombreVisible ?? quien.nombre },
      detalle,
    });

  const publico = (m: MiembroSimulado, persona: Persona): Miembro => {
    const { usuarioId, rolClave, ...resto } = m;
    return { ...resto, rol: { clave: rolClave, nombre: nombreRol(rolClave) }, esYo: usuarioId === persona.id };
  };

  /** Pendientes de la empresa: las de prueba y las de personas reales con un código. */
  function pendientes(empresaId: string): SolicitudSimulada[] {
    const reales = h.pendientesReales(empresaId).map((s): SolicitudSimulada => {
      const quien = h.usuarioPorId(s.usuarioId);
      return {
        id: s.id,
        persona: { nombre: quien?.nombreVisible ?? quien?.nombre ?? 'Persona', correo: quien?.correo ?? '' },
        origen: { tipo: 'codigo', codigo: s.codigo },
        rolClave: s.rol.codigo ?? 'solo_lectura',
        creadaEn: s.creadaEn,
      };
    });
    return [...(recibidas.get(empresaId) ?? []), ...reales].sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
  }

  /** Aprueba o rechaza: la solicitud deja de estar pendiente y, si se aprueba, entra al equipo. */
  function decidir(
    empresaId: string,
    s: SolicitudSimulada,
    estado: 'aprobada' | 'rechazada',
    rolClave: string,
    admin: Persona,
    rolAdmin: string,
    enLote = false,
  ) {
    const propias = recibidas.get(empresaId);
    if (propias?.includes(s)) propias.splice(propias.indexOf(s), 1);
    const real = h.pendientesReales(empresaId).find((r) => r.id === s.id);
    if (real) h.decidirReal(s.id, estado);
    if (estado === 'rechazada') {
      anotar(empresaId, admin, 'membresia.rechazar', 'membresia', s.id);
      return;
    }
    const lista = equipo(empresaId, admin, rolAdmin);
    const quien = real && h.usuarioPorId(real.usuarioId);
    const usuarioId = real?.usuarioId ?? `usr-${s.id}`;
    quitados.get(empresaId)?.delete(usuarioId);
    const id = `mie-${++contador}`;
    anotar(empresaId, admin, 'membresia.aprobar', 'membresia', id, { rolId: rolClave, rolSolicitadoId: s.rolClave, enLote });
    lista.push({
      id,
      usuarioId,
      nombre: s.persona.nombre,
      nombreUsuario: quien?.nombreUsuario ?? null,
      correo: s.persona.correo,
      rolClave,
      estado: 'activa',
    });
  }

  const adminsActivos = (lista: MiembroSimulado[]) =>
    lista.filter((m) => m.rolClave === 'administrador' && m.estado === 'activa');

  return {
    'GET /tenants/current/admin-summary': (_c: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'ver');
      if (negado(acceso)) return acceso;
      const { empresaId, rolClave } = acceso;
      const lista = equipo(empresaId, persona, rolClave);
      const nombre = h.empresasDe(persona.id).find((e) => e.id === empresaId)?.nombre ?? '';
      const creada = h.datosCreada(empresaId);
      const resumen: ResumenEmpresa = {
        empresa: {
          id: empresaId,
          razonSocial: creada?.razonSocial ?? nombre,
          ruc: creada?.ruc ?? (empresaId === ACCONS ? '1790012345001' : ''),
          verificada: empresaId === ACCONS,
          plan: 'Prueba',
        },
        contadores: {
          miembros: lista.filter((m) => m.estado === 'activa').length,
          solicitudesPendientes: pendientes(empresaId).length,
        },
        invitacion:
          empresaId === ACCONS
            ? { codigo: 'ACC-7K2', rol: { clave: 'abogado', nombre: 'Abogado/a' }, requiereAprobacion: true }
            : null,
      };
      return responder(200, resumen);
    },

    'GET /members': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'ver');
      if (negado(acceso)) return acceso;
      const q = quitarAcentos(String(cuerpo.q ?? '')).toLowerCase();
      const lista = equipo(acceso.empresaId, persona, acceso.rolClave).filter(
        (m) =>
          (!cuerpo.rol || m.rolClave === cuerpo.rol) &&
          (!q ||
            quitarAcentos(`${m.nombre} ${m.nombreUsuario ?? ''}`)
              .toLowerCase()
              .includes(q)),
      );
      return responder(200, { miembros: lista.map((m) => publico(m, persona)) });
    },

    'PATCH /members/:id': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'editar');
      if (negado(acceso)) return acceso;
      const lista = equipo(acceso.empresaId, persona, acceso.rolClave);
      const miembro = lista.find((m) => m.id === cuerpo.id);
      if (!miembro) return fallar(404, 'NO_ENCONTRADO', 'Esa persona ya no es parte de la empresa.');
      const rolClave = cuerpo.rolClave === undefined ? miembro.rolClave : String(cuerpo.rolClave);
      const estado = cuerpo.estado === undefined ? miembro.estado : (cuerpo.estado as EstadoMiembro);
      if (!ROLES.some((r) => r.clave === rolClave) || (estado !== 'activa' && estado !== 'suspendida')) {
        return fallar(400, 'VALIDACION', 'Revisa los datos.', { rolClave: 'Rol inválido' });
      }
      // Siempre queda al menos un Administrador activo.
      const despues = adminsActivos(lista.map((m) => (m === miembro ? { ...m, rolClave, estado } : m)));
      if (despues.length === 0)
        return fallar(409, 'ULTIMO_ADMINISTRADOR', 'La empresa necesita al menos un Administrador activo.');
      // Lo que no cambia nada no deja fila.
      const base = { usuarioId: miembro.usuarioId, rolId: rolClave };
      if (rolClave !== miembro.rolClave)
        anotar(acceso.empresaId, persona, 'membresia.cambiar_rol', 'membresia', miembro.id, {
          ...base,
          rolAnteriorId: miembro.rolClave,
        });
      if (estado !== miembro.estado) {
        const accion = estado === 'activa' ? 'membresia.reactivar' : 'membresia.suspender';
        anotar(acceso.empresaId, persona, accion, 'membresia', miembro.id, base);
      }
      Object.assign(miembro, { rolClave, estado });
      return responder(200, { miembro: publico(miembro, persona) });
    },

    'DELETE /members/:id': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'editar');
      if (negado(acceso)) return acceso;
      const lista = equipo(acceso.empresaId, persona, acceso.rolClave);
      const miembro = lista.find((m) => m.id === cuerpo.id);
      if (!miembro) return responder(204);
      if (adminsActivos(lista.filter((m) => m !== miembro)).length === 0) {
        return fallar(409, 'ULTIMO_ADMINISTRADOR', 'La empresa necesita al menos un Administrador activo.');
      }
      lista.splice(lista.indexOf(miembro), 1);
      anotar(acceso.empresaId, persona, 'membresia.quitar', 'membresia', miembro.id, {
        usuarioId: miembro.usuarioId,
        rolId: miembro.rolClave,
        estado: miembro.estado,
      });
      if (!quitados.has(acceso.empresaId)) quitados.set(acceso.empresaId, new Set());
      quitados.get(acceso.empresaId)!.add(miembro.usuarioId);
      return responder(204);
    },

    'GET /join-requests': (_c: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'ver');
      if (negado(acceso)) return acceso;
      const solicitudes: SolicitudRecibida[] = pendientes(acceso.empresaId).map(({ rolClave, ...s }) => ({
        ...s,
        origen: s.origen as OrigenSolicitud,
        rol: { clave: rolClave, nombre: nombreRol(rolClave) },
      }));
      return responder(200, { solicitudes });
    },

    'POST /join-requests/approve-all': (_c: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'editar');
      if (negado(acceso)) return acceso;
      const todas = pendientes(acceso.empresaId);
      for (const s of todas) decidir(acceso.empresaId, s, 'aprobada', s.rolClave, persona, acceso.rolClave, true);
      return responder(200, { aprobadas: todas.length });
    },

    'POST /join-requests/:id/approve': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'editar');
      if (negado(acceso)) return acceso;
      const solicitud = pendientes(acceso.empresaId).find((s) => s.id === cuerpo.id);
      if (!solicitud) return fallar(409, 'SOLICITUD_DECIDIDA', 'Esa solicitud ya fue respondida.');
      const rolClave = cuerpo.rolClave === undefined ? solicitud.rolClave : String(cuerpo.rolClave);
      if (!ROLES.some((r) => r.clave === rolClave))
        return fallar(400, 'VALIDACION', 'Revisa los datos.', { rolClave: 'Rol inválido' });
      decidir(acceso.empresaId, solicitud, 'aprobada', rolClave, persona, acceso.rolClave);
      return responder(204);
    },

    'POST /join-requests/:id/reject': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'editar');
      if (negado(acceso)) return acceso;
      const solicitud = pendientes(acceso.empresaId).find((s) => s.id === cuerpo.id);
      if (!solicitud) return fallar(409, 'SOLICITUD_DECIDIDA', 'Esa solicitud ya fue respondida.');
      decidir(acceso.empresaId, solicitud, 'rechazada', solicitud.rolClave, persona, acceso.rolClave);
      return responder(204);
    },

    'GET /roles': (_c: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'ver');
      if (negado(acceso)) return acceso;
      const mapa = permisosDe(acceso.empresaId);
      const lista: RolConPermisos[] = ROLES.map((r) => ({ ...r, permisos: { ...mapa.get(r.clave)! } }));
      return responder(200, { roles: lista });
    },

    'PUT /roles/:id/permisos': (cuerpo: Cuerpo, persona: Persona, sid: string) => {
      const acceso = exigir(persona, sid, 'administracion', 'editar');
      if (negado(acceso)) return acceso;
      const clave = String(cuerpo.id);
      const mapa = permisosDe(acceso.empresaId);
      if (!mapa.has(clave)) return fallar(404, 'NO_ENCONTRADO', 'Ese rol no existe.');
      const nuevos = cuerpo.permisos as Partial<Permisos> | undefined;
      const campos: Record<string, string> = {};
      for (const { clave: modulo } of MODULOS) {
        const nivel = nuevos?.[modulo];
        if (!nivel || !nivelesPermitidos(clave, modulo).includes(nivel)) campos[modulo] = 'Nivel no permitido';
      }
      if (Object.keys(campos).length > 0) return fallar(400, 'PERMISO_BLOQUEADO', 'Hay permisos que no se pueden dar.', campos);
      const antes = mapa.get(clave)!;
      const cambios = Object.fromEntries(
        MODULOS.filter((m) => antes[m.clave] !== nuevos![m.clave]).map((m) => [
          m.clave,
          { antes: antes[m.clave], despues: nuevos![m.clave] },
        ]),
      );
      if (Object.keys(cambios).length > 0)
        anotar(acceso.empresaId, persona, 'rol.cambiar_permisos', 'rol', clave, { cambios });
      mapa.set(clave, { ...(nuevos as Permisos) });
      return responder(200, {
        rol: { clave, nombre: nombreRol(clave), permisos: { ...(nuevos as Permisos) } } satisfies RolConPermisos,
      });
    },

    // Cualquier miembro activo: lo usa "No tienes permiso" para decir qué sí puede hacer.
    'GET /me/permissions': (_c: Cuerpo, persona: Persona, sid: string) => {
      const empresaId = h.empresaDeSesion(sid);
      if (!empresaId) return fallar(403, 'EMPRESA_NO_ELEGIDA', 'Elige una empresa para continuar.');
      const membresia = h.empresasDe(persona.id).find((e) => e.id === empresaId && e.estadoMembresia === 'activa');
      const rolClave = membresia && claveRol(membresia.rol);
      if (!rolClave) return fallar(403, 'SIN_ACCESO_EMPRESA', 'No tienes acceso a esta empresa.');
      return responder(200, {
        rol: { clave: rolClave, nombre: nombreRol(rolClave) },
        permisos: { ...permisosDe(empresaId).get(rolClave)! },
      });
    },
  };
}

/** Otros Administradores activos de la empresa (eliminar cuenta no deja una empresa sin Administrador). */
export function otrosAdministradores(empresaId: string, usuarioId: string) {
  return (miembros.get(empresaId) ?? []).filter(
    (m) => m.usuarioId !== usuarioId && m.rolClave === 'administrador' && m.estado === 'activa',
  ).length;
}
