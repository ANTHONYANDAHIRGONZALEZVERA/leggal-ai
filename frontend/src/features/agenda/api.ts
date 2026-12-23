import { api } from '@/services/api';

import { RUTAS_AGENDA, type Actividad, type ActividadResumen, type CambioActividad, type CambioRapido } from './contrato';

export const CLAVES_AGENDA = {
  lista: ['agenda', 'lista'],
  una: (id: string) => ['agenda', 'una', id],
} as const;

export const consultarActividades = async () =>
  (await api.peticion<{ actividades: ActividadResumen[] }>(RUTAS_AGENDA.lista)).actividades;
export const consultarActividad = (id: string) => api.peticion<Actividad>(RUTAS_AGENDA.una(id));
export const crearActividad = (cambio: CambioActividad) =>
  api.peticion<Actividad>(RUTAS_AGENDA.lista, { metodo: 'POST', cuerpo: cambio });
export const editarActividad = (id: string, cambio: CambioActividad | CambioRapido) =>
  api.peticion<Actividad>(RUTAS_AGENDA.una(id), { metodo: 'PATCH', cuerpo: cambio });
