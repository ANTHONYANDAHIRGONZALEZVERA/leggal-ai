import { api } from '@/services/api';

import { AVISOS_POR_PAGINA, RUTA_NOTIFICACIONES, type FiltroAvisos, type PaginaAvisos } from './contrato';

export const CLAVES_AVISOS = {
  todas: ['avisos'],
  lista: (filtro: FiltroAvisos) => ['avisos', 'lista', filtro],
  noLeidas: ['avisos', 'no-leidas'],
} as const;

export function consultarAvisos(filtro: FiltroAvisos, cursor: string | null = null) {
  const parametros = { ...filtro, limite: AVISOS_POR_PAGINA, cursor: cursor ?? undefined };
  const consulta = Object.entries(parametros)
    .filter(([, valor]) => valor !== undefined)
    .map(([clave, valor]) => `${clave}=${encodeURIComponent(String(valor))}`)
    .join('&');
  return api.peticion<PaginaAvisos>(`${RUTA_NOTIFICACIONES}?${consulta}`);
}

export const consultarNoLeidas = () => api.peticion<{ noLeidas: number }>(`${RUTA_NOTIFICACIONES}/unread-count`);

export const marcarLeida = (id: string) =>
  api.peticion<void>(`${RUTA_NOTIFICACIONES}/${encodeURIComponent(id)}/read`, { metodo: 'POST' });

export const marcarTodasLeidas = () => api.peticion<void>(`${RUTA_NOTIFICACIONES}/read-all`, { metodo: 'POST' });
