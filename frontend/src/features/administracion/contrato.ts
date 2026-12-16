import type { Permisos, Rol } from './catalogo';

// Administración de la empresa (F35-F37, F39 y F40) contra B40-B44. Propuesta
// del frontend hasta el contrato del backend:
// docs/api/administracion-borrador-frontend.md. La empresa sale siempre del
// tid del token (docs/api/permisos.md), por eso ninguna ruta lleva su id.

export const RUTAS_ADMINISTRACION = {
  resumen: '/tenants/current/admin-summary',
  miembros: '/members',
  miembro: (id: string) => `/members/${encodeURIComponent(id)}`,
  solicitudes: '/join-requests',
  aprobar: (id: string) => `/join-requests/${encodeURIComponent(id)}/approve`,
  rechazar: (id: string) => `/join-requests/${encodeURIComponent(id)}/reject`,
  aprobarTodas: '/join-requests/approve-all',
  roles: '/roles',
  permisosDeRol: (clave: string) => `/roles/${encodeURIComponent(clave)}/permisos`,
  misPermisos: '/me/permissions',
} as const;

/** GET /tenants/current/admin-summary: "Administrar empresa". */
export type ResumenEmpresa = {
  empresa: { id: string; razonSocial: string; ruc: string; verificada: boolean; plan: string };
  contadores: { miembros: number; solicitudesPendientes: number };
  /** Código para invitar a otras personas; null si la empresa aún no tiene uno. */
  invitacion: { codigo: string; rol: Rol; requiereAprobacion: boolean } | null;
};

export type EstadoMiembro = 'activa' | 'suspendida';

export type Miembro = {
  /** Id de la membresía (no del usuario). */
  id: string;
  nombre: string;
  nombreUsuario: string | null;
  correo: string;
  rol: Rol;
  estado: EstadoMiembro;
  /** true si es la persona que está usando la app. */
  esYo: boolean;
};

/** PATCH /members/:id: cambiar el rol, suspender o devolver el acceso. */
export type CambioMiembro = { rolClave?: string; estado?: EstadoMiembro };

export type OrigenSolicitud = { tipo: 'codigo'; codigo: string } | { tipo: 'dominio'; dominio: string };

/** GET /join-requests: las que esperan respuesta del administrador. */
export type SolicitudRecibida = {
  id: string;
  persona: { nombre: string; correo: string };
  origen: OrigenSolicitud;
  /** El del código; el administrador lo puede cambiar al aprobar. */
  rol: Rol;
  creadaEn: string;
};

export type RolConPermisos = Rol & { permisos: Permisos };

/** GET /me/permissions: el rol y los permisos de quien usa la app en la empresa activa. */
export type MisPermisos = { rol: Rol; permisos: Permisos };
