import { api } from '@/services/api';

import { RUTA_BUSQUEDA, type RespuestaBusqueda } from './contrato';

export const claveBusqueda = (q: string) => ['busqueda', q] as const;

export const buscar = (q: string) => api.peticion<RespuestaBusqueda>(`${RUTA_BUSQUEDA}?q=${encodeURIComponent(q)}`);
