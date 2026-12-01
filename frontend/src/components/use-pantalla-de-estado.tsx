import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { SinPermiso } from '@/features/administracion/sin-permiso';
import { reportarProblema } from '@/features/ayuda/soporte';
import { ErrorApi } from '@/services/api/errores';
import { esErrorDeRed, useSinConexion } from '@/services/conexion';

import { PantallaError, PantallaSinConexion } from './pantallas-estado';

type Consulta = {
  data: unknown;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  refetch: () => unknown;
};

const volverAlInicio = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));

/**
 * Para una pantalla que no puede mostrar nada sin sus datos: si no llegaron,
 * devuelve "Sin conexión" (sin red, o el servidor no respondió a tiempo),
 * "No tienes permiso" (su rol no alcanza, F40) o "Algo salió mal" (con el
 * código para soporte). Si ya hay datos, null: lo que ya cargó se sigue
 * viendo aunque se corte la red.
 */
export function usePantallaDeEstado(consulta: Consulta, { onVolver }: { onVolver?: () => void } = {}): ReactNode | null {
  const sinConexion = useSinConexion();
  if (consulta.data !== undefined) return null;

  const reintentar = () => void consulta.refetch();
  if (sinConexion || esErrorDeRed(consulta.error)) {
    return <PantallaSinConexion onReintentar={reintentar} reintentando={consulta.isFetching} onVolver={onVolver} />;
  }
  if (consulta.error instanceof ErrorApi && consulta.error.codigo === 'SIN_PERMISO') {
    return <SinPermiso onVolver={onVolver ?? volverAlInicio} />;
  }
  if (consulta.isError) {
    return (
      <PantallaError
        codigo={consulta.error instanceof ErrorApi ? consulta.error.codigo : undefined}
        onReintentar={reintentar}
        reintentando={consulta.isFetching}
        onReportar={() => void reportarProblema(consulta.error instanceof ErrorApi ? consulta.error.codigo : undefined)}
        onIrAlInicio={() => router.navigate('/inicio')}
        onVolver={onVolver}
      />
    );
  }
  return null;
}
