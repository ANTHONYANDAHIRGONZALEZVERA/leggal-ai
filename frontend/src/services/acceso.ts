import type { QueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

import { CLAVES_CUENTA } from '@/features/cuenta/contrato';

import { ErrorApi } from './api/errores';
import { avisar } from './avisos';

// Qué hace la app con los 403 del guard de permisos (F40, docs/api/permisos.md),
// venga de donde venga la petición. Los 401 ya los resuelve el cliente de la
// API (renovar el token o volver al login).

/** Varias consultas pueden fallar a la vez: se reacciona una sola vez. */
const PAUSA_MS = 1000;
let ultima = 0;

/**
 * - EMPRESA_NO_ELEGIDA: lleva a "Elige tu espacio".
 * - SIN_ACCESO_EMPRESA: su lista de empresas cambió (la quitaron o la
 *   suspendieron): se vuelve a pedir /auth/me y elige otra.
 * - USUARIO_INACTIVO: avisa que la cuenta está suspendida.
 * - SIN_CONSENTIMIENTO_IA: apagó "IA con mis documentos" en otro teléfono: se
 *   vuelve a pedir el permiso, para que la pantalla lo explique, y avisa.
 * - SIN_PERMISO de una acción: "No tienes permiso". El de una consulta lo
 *   muestra la propia pantalla en su lugar (usePantallaDeEstado).
 */
export function reaccionarAlAcceso(error: unknown, cliente: QueryClient, { esAccion }: { esAccion: boolean }) {
  if (!(error instanceof ErrorApi) || error.estado !== 403) return;
  const ahora = Date.now();
  if (ahora - ultima < PAUSA_MS) return;

  switch (error.codigo) {
    case 'EMPRESA_NO_ELEGIDA':
      router.push('/espacios');
      break;
    case 'SIN_ACCESO_EMPRESA':
      void cliente.invalidateQueries({ queryKey: ['yo'] });
      avisar(error.message, 'error');
      router.push('/espacios');
      break;
    case 'USUARIO_INACTIVO':
      avisar(error.message, 'error');
      break;
    case 'SIN_CONSENTIMIENTO_IA':
      void cliente.invalidateQueries({ queryKey: CLAVES_CUENTA.consentimientos });
      avisar(error.message, 'error');
      break;
    case 'SIN_PERMISO':
      if (!esAccion) return;
      router.push('/sin-permiso');
      break;
    default:
      return;
  }
  ultima = ahora;
}

/** Solo pruebas: olvida la última reacción. */
export function reiniciarAcceso() {
  ultima = 0;
}

/** Un 4xx no se arregla reintentando: la misma petición volvería a fallar igual. */
export const valeReintentar = (intentos: number, error: unknown) =>
  intentos < 2 && !(error instanceof ErrorApi && error.estado >= 400 && error.estado < 500);
