import type { RespuestaSesionApi } from '@/services/api/contrato';

// Empresas, códigos de invitación y solicitudes de acceso (B35 y B39), según
// el contrato del backend: docs/api/empresas.md.

export const RUTAS_EMPRESAS = {
  vistaPrevia: '/invitations/preview',
  canjear: '/invitations/redeem',
  misSolicitudes: '/join-requests/me',
  solicitud: (id: string) => `/join-requests/me/${encodeURIComponent(id)}`,
  crearEmpresa: '/tenants',
} as const;

export type EmpresaResumen = {
  id: string;
  nombre: string;
  verificada: boolean;
};
/** `codigo` es null en los roles que cree la empresa (no son de los cinco base). */
export type RolAsignado = { codigo: string | null; nombre: string };

/** POST /invitations/preview: qué empresa y rol hay detrás de un código, sin canjearlo. */
export type VistaPreviaCodigo = {
  empresa: EmpresaResumen;
  rol: RolAsignado;
  requiereAprobacion: boolean;
};

export type EstadoSolicitud = 'en_espera' | 'aprobada' | 'rechazada' | 'cancelada';

/**
 * Solicitud para unirse a una empresa con un código. No trae el código: el
 * servidor solo guarda su huella. La app recuerda el que escribió.
 */
export type SolicitudAcceso = {
  id: string;
  estado: EstadoSolicitud;
  empresa: EmpresaResumen;
  rol: RolAsignado;
  creadaEn: string;
};

/**
 * POST /invitations/redeem. Si la empresa no pide aprobación, la persona ya
 * es miembro y `sesion` trae tokens nuevos dentro de esa empresa; si la pide,
 * `sesion` es null y espera la aprobación.
 */
export type RespuestaCanje = { solicitud: SolicitudAcceso; sesion: RespuestaSesionApi | null };

export const TAMANOS_EQUIPO = ['1-5', '6-20', '21-50', '50+'] as const;
export type TamanoEquipo = (typeof TAMANOS_EQUIPO)[number];

/** POST /tenants con tipo "empresa": el creador queda como Administrador. */
export type NuevaEmpresa = {
  tipo: 'empresa';
  razonSocial: string;
  ruc: string;
  tamanoEquipo: TamanoEquipo;
};

/** Respuesta de POST /tenants: la empresa y una sesión nueva cuyo token ya trae su tid. */
export type RespuestaEmpresaCreada = RespuestaSesionApi & {
  empresa: EmpresaResumen & { tipo: 'empresa' | 'personal' };
};
