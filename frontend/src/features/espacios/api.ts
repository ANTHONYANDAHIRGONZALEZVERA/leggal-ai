import { api } from '@/services/api';
import { RUTAS_AUTH, type RespuestaSesionApi } from '@/services/api/contrato';

/**
 * Entra a otro espacio (B45, `POST /auth/switch-tenant`): el servidor responde
 * con tokens nuevos cuyo `tid` es ese espacio. La misma sesión, otra empresa.
 */
export function cambiarEspacio(empresaId: string) {
  return api.peticion<RespuestaSesionApi>(RUTAS_AUTH.cambiarEspacio, {
    metodo: 'POST',
    cuerpo: { empresaId },
    cambiaSesion: (sesion) => sesion as RespuestaSesionApi,
  });
}
