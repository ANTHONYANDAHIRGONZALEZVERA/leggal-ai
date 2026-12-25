import { api } from '@/services/api';

import { RUTAS_PERFIL, type CambioPerfil, type RespuestaFoto, type RespuestaPerfil } from './contrato';

export const clavePerfil = ['perfil'] as const;

export const consultarPerfil = () => api.peticion<RespuestaPerfil>(RUTAS_PERFIL.perfil);

export const guardarPerfil = (cambio: CambioPerfil) => api.peticion<RespuestaPerfil>(RUTAS_PERFIL.perfil, { metodo: 'PATCH', cuerpo: cambio });

/** Cierra la sesión en todos los demás teléfonos; esta sigue abierta. */
export const cerrarOtrasSesiones = () => api.peticion<void>(RUTAS_PERFIL.cerrarOtrasSesiones, { metodo: 'POST' });

/**
 * Sube la foto ya preparada en el teléfono (cuadrada, 512 × 512, JPEG y sin
 * EXIF: features/perfil/foto.ts) en el campo "foto" que pide el servidor.
 */
export const subirFoto = (uri: string) =>
  api.peticion<RespuestaFoto>(RUTAS_PERFIL.foto, { metodo: 'POST', archivo: { campo: 'foto', uri, nombre: 'foto.jpg', tipo: 'image/jpeg' } });

/** Quita la foto: vuelven las iniciales. */
export const quitarFoto = () => api.peticion<void>(RUTAS_PERFIL.foto, { metodo: 'DELETE' });
