import { api } from '@/services/api';

import {
  PALABRA_ELIMINAR,
  RUTAS_CUENTA,
  type AjustesApi,
  type CambioAjustes,
  type ConsentimientosApi,
  type RespuestaExportar,
} from './contrato';

export const CLAVES_CUENTA = {
  ajustes: ['cuenta', 'ajustes'],
  consentimientos: ['cuenta', 'consentimientos'],
} as const;

export const consultarAjustes = () => api.peticion<AjustesApi>(RUTAS_CUENTA.ajustes);
export const guardarAjustes = (cambio: CambioAjustes) =>
  api.peticion<AjustesApi>(RUTAS_CUENTA.ajustes, { metodo: 'PATCH', cuerpo: cambio });

export const consultarConsentimientos = () => api.peticion<ConsentimientosApi>(RUTAS_CUENTA.consentimientos);
export const guardarConsentimientos = (cambio: Partial<ConsentimientosApi>) =>
  api.peticion<ConsentimientosApi>(RUTAS_CUENTA.consentimientos, { metodo: 'PATCH', cuerpo: cambio });

export const exportarDatos = () => api.peticion<RespuestaExportar>(RUTAS_CUENTA.exportarDatos, { metodo: 'POST' });

/** Elimina la cuenta. El servidor exige la palabra escrita, igual que la pantalla. */
export const eliminarCuenta = () =>
  api.peticion<void>(RUTAS_CUENTA.cuenta, { metodo: 'DELETE', cuerpo: { confirmacion: PALABRA_ELIMINAR } });
