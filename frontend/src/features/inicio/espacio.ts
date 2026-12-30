import { t } from '@lingui/core/macro';
import { useQuery } from '@tanstack/react-query';

import { consultarYo } from '@/features/auth/api';
import type { EmpresaApi, RespuestaYoApi } from '@/services/api/contrato';

export const claveYo = ['yo'] as const;

/**
 * Espacio en el que trabaja la persona ahora (encabezado de Inicio, F12): el
 * de la sesión (`empresaActivaId`, igual al `tid` del token), si sigue activo.
 * Si el token no trae empresa no se muestra ninguna: el servidor respondería
 * EMPRESA_NO_ELEGIDA a todo lo de esa empresa (revisión de Joel en la #34).
 * `useEmpresaEnElToken` la resuelve enseguida.
 */
export function espacioActivo({ empresaActivaId, empresas }: Pick<RespuestaYoApi, 'empresaActivaId' | 'empresas'>): EmpresaApi | null {
  return empresas.find((e) => e.id === empresaActivaId && e.estadoMembresia === 'activa') ?? null;
}

export type SinEmpresa = { accion: 'listo' } | { accion: 'entrar'; empresaId: string } | { accion: 'elegir' } | { accion: 'crearPersonal' };

/**
 * Qué hacer si el token no trae empresa (login sin última empresa, o lo
 * suspendieron en la que usaba): con una sola activa, entrar a esa; con
 * varias, que elija; con ninguna, su espacio personal (también es un tenant).
 */
export function queHacerSinEmpresa(yo: Pick<RespuestaYoApi, 'empresaActivaId' | 'empresas'>): SinEmpresa {
  if (espacioActivo(yo)) return { accion: 'listo' };
  const activas = yo.empresas.filter((e) => e.estadoMembresia === 'activa');
  if (activas.length === 1) return { accion: 'entrar', empresaId: activas[0].id };
  return activas.length > 1 ? { accion: 'elegir' } : { accion: 'crearPersonal' };
}

/** Datos de la persona y su espacio activo, desde GET /auth/me (B11). */
export function useEspacioActivo() {
  const consulta = useQuery({ queryKey: claveYo, queryFn: consultarYo, staleTime: 60_000 });
  const espacio = consulta.data ? espacioActivo(consulta.data) : null;
  return {
    espacio,
    // Mientras se resuelve la empresa del token también está "cargando": el
    // Inicio espera detrás de su pantalla de carga.
    cargando: consulta.isPending || !espacio,
  };
}
