import { api } from '@/services/api';

import { RUTAS_PERFIL, type CambioPerfil, type RespuestaPerfil } from './contrato';

export const clavePerfil = ['perfil'] as const;

export const consultarPerfil = () => api.peticion<RespuestaPerfil>(RUTAS_PERFIL.perfil);

export const guardarPerfil = (cambio: CambioPerfil) => api.peticion<RespuestaPerfil>(RUTAS_PERFIL.perfil, { metodo: 'PATCH', cuerpo: cambio });

/** Cierra la sesión en todos los demás teléfonos; esta sigue abierta. */
export const cerrarOtrasSesiones = () => api.peticion<void>(RUTAS_PERFIL.cerrarOtrasSesiones, { metodo: 'POST' });
