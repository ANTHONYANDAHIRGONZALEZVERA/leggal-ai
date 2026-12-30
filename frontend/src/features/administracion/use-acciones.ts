import { t } from '@lingui/core/macro';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { claveYo } from '@/features/inicio/espacio';
import { ErrorApi } from '@/services/api/errores';
import { avisar } from '@/services/avisos';

import { aprobarSolicitud, aprobarTodas, cambiarMiembro, CLAVES, quitarMiembro, rechazarSolicitud } from './api';
import type { CambioMiembro, Miembro, SolicitudRecibida } from './contrato';

/**
 * Avisa por qué falló una acción (por ejemplo, "La empresa necesita al menos
 * un Administrador activo"). Los 403 de permisos ya los maneja toda la app
 * (services/acceso.ts): no se avisan dos veces.
 */
export function avisarFallo(error: unknown) {
  if (error instanceof ErrorApi && error.estado === 403) return;
  avisar(error instanceof Error ? error.message : t`No se pudo completar. Inténtalo de nuevo.`, 'error');
}

/** Cambiar el rol o suspender: la lista se actualiza con lo que respondió el servidor. */
export function useCambiarMiembro() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: ({ id, cambio }: { id: string; cambio: CambioMiembro }) => cambiarMiembro(id, cambio),
    onSuccess: (miembro) => {
      cliente.setQueryData<Miembro[]>(CLAVES.miembros, (lista) => lista?.map((m) => (m.id === miembro.id ? miembro : m)));
      void cliente.invalidateQueries({ queryKey: CLAVES.resumen });
      // Si cambió su propio rol, también cambia lo que ve en Más y lo que puede hacer.
      if (miembro.esYo) {
        void cliente.invalidateQueries({ queryKey: claveYo });
        void cliente.invalidateQueries({ queryKey: CLAVES.misPermisos });
      }
    },
    onError: avisarFallo,
  });
}

export function useQuitarMiembro({ alQuitar }: { alQuitar: () => void }) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (miembro: Miembro) => quitarMiembro(miembro.id),
    onSuccess: (_vacio, miembro) => {
      cliente.setQueryData<Miembro[]>(CLAVES.miembros, (lista) => lista?.filter((m) => m.id !== miembro.id));
      void cliente.invalidateQueries({ queryKey: CLAVES.resumen });
      avisar(t`${miembro.nombre} ya no es parte de la empresa`, 'exito');
      alQuitar();
    },
    onError: avisarFallo,
  });
}

type Decision = { solicitud: SolicitudRecibida; aprobar: boolean; rolClave?: string };

/**
 * Aprobar (con el rol del código u otro) o rechazar una solicitud. La tarjeta
 * se queda con su sello ("Aprobado · ya tiene acceso") hasta salir de la
 * pantalla; el equipo y los contadores se vuelven a pedir.
 */
export function useDecidirSolicitud() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: ({ solicitud, aprobar, rolClave }: Decision) => (aprobar ? aprobarSolicitud(solicitud.id, rolClave) : rechazarSolicitud(solicitud.id)),
    onSuccess: () => {
      void cliente.invalidateQueries({ queryKey: CLAVES.miembros });
      void cliente.invalidateQueries({ queryKey: CLAVES.resumen });
    },
    onError: avisarFallo,
  });
}

export function useAprobarTodas() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: aprobarTodas,
    onSuccess: ({ aprobadas }) => {
      void cliente.invalidateQueries({ queryKey: CLAVES.miembros });
      void cliente.invalidateQueries({ queryKey: CLAVES.resumen });
      avisar(aprobadas === 1 ? t`Aprobaste 1 solicitud` : t`Aprobaste ${aprobadas} solicitudes`, 'exito');
    },
    onError: avisarFallo,
  });
}
