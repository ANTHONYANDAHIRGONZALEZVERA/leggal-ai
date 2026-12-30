import { api } from '@/services/api';

import { EVENTOS_POR_PAGINA, RUTA_AUDITORIA, type FiltroAuditoria, type PaginaAuditoria } from './contrato';

export const CLAVES_AUDITORIA = {
  todas: ['auditoria'],
  lista: (filtro: FiltroAuditoria) => ['auditoria', filtro],
} as const;

export function consultarAuditoria(filtro: FiltroAuditoria, cursor: string | null = null) {
  const parametros = { ...filtro, limite: EVENTOS_POR_PAGINA, cursor: cursor ?? undefined };
  const consulta = Object.entries(parametros)
    .filter(([, valor]) => valor !== undefined)
    .map(([clave, valor]) => `${clave}=${encodeURIComponent(String(valor))}`)
    .join('&');
  return api.peticion<PaginaAuditoria>(`${RUTA_AUDITORIA}?${consulta}`);
}
