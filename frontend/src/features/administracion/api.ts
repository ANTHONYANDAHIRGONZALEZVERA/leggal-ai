import { api } from '@/services/api';

import type { Permisos } from './catalogo';
import {
  RUTAS_ADMINISTRACION as RUTAS,
  type CambioMiembro,
  type Miembro,
  type MisPermisos,
  type ResumenEmpresa,
  type RolConPermisos,
  type SolicitudRecibida,
} from './contrato';

export const consultarResumen = () => api.peticion<ResumenEmpresa>(RUTAS.resumen);

export async function consultarMiembros() {
  const { miembros } = await api.peticion<{ miembros: Miembro[] }>(RUTAS.miembros);
  return miembros;
}

export async function cambiarMiembro(id: string, cambio: CambioMiembro) {
  const { miembro } = await api.peticion<{ miembro: Miembro }>(RUTAS.miembro(id), { metodo: 'PATCH', cuerpo: cambio });
  return miembro;
}

export const quitarMiembro = (id: string) => api.peticion<void>(RUTAS.miembro(id), { metodo: 'DELETE' });

export async function consultarSolicitudes() {
  const { solicitudes } = await api.peticion<{ solicitudes: SolicitudRecibida[] }>(RUTAS.solicitudes);
  return solicitudes;
}

/** Aprueba con el rol del código, o con otro si el administrador lo cambió. */
export const aprobarSolicitud = (id: string, rolClave?: string) =>
  api.peticion<void>(RUTAS.aprobar(id), { metodo: 'POST', cuerpo: rolClave ? { rolClave } : {} });

export const rechazarSolicitud = (id: string) => api.peticion<void>(RUTAS.rechazar(id), { metodo: 'POST' });

export const aprobarTodas = () => api.peticion<{ aprobadas: number }>(RUTAS.aprobarTodas, { metodo: 'POST' });

export async function consultarRoles() {
  const { roles } = await api.peticion<{ roles: RolConPermisos[] }>(RUTAS.roles);
  return roles;
}

export async function guardarPermisos(clave: string, permisos: Permisos) {
  const { rol } = await api.peticion<{ rol: RolConPermisos }>(RUTAS.permisosDeRol(clave), { metodo: 'PUT', cuerpo: { permisos } });
  return rol;
}

export const consultarMisPermisos = () => api.peticion<MisPermisos>(RUTAS.misPermisos);

// Todas empiezan con "administracion" para vaciarlas juntas al cambiar de empresa
// (use-cambiar-espacio ya vacía todo menos /auth/me).
export const CLAVES = {
  resumen: ['administracion', 'resumen'],
  miembros: ['administracion', 'miembros'],
  solicitudes: ['administracion', 'solicitudes'],
  roles: ['administracion', 'roles'],
  misPermisos: ['administracion', 'mis-permisos'],
} as const;
