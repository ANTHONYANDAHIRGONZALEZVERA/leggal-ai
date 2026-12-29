import { api } from '@/services/api';

import { RUTAS_CASOS, type CambioCaso, type Caso, type CasoResumen, type PersonaRef } from './contrato';

// Empiezan con "casos" para vaciarlas juntas (al cambiar de empresa se vacía todo).
export const CLAVES_CASOS = {
  lista: ['casos', 'lista'],
  uno: (id: string) => ['casos', 'uno', id],
  responsables: ['casos', 'responsables'],
} as const;

export const consultarCasos = async () => (await api.peticion<{ casos: CasoResumen[] }>(RUTAS_CASOS.lista)).casos;
export const consultarCaso = (id: string) => api.peticion<Caso>(RUTAS_CASOS.uno(id));
export const consultarResponsables = async () =>
  (await api.peticion<{ responsables: PersonaRef[] }>(RUTAS_CASOS.responsables)).responsables;
export const crearCaso = (cambio: CambioCaso) => api.peticion<Caso>(RUTAS_CASOS.lista, { metodo: 'POST', cuerpo: cambio });
export const editarCaso = (id: string, cambio: CambioCaso) =>
  api.peticion<Caso>(RUTAS_CASOS.uno(id), { metodo: 'PATCH', cuerpo: cambio });
