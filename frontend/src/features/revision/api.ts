import { api } from '@/services/api';

import {
  RUTAS_REVISION,
  type DecisionRevision,
  type PedidoEnviarRevision,
  type RespuestaRevisiones,
  type RevisionIa,
  type VistaRevision,
} from './contrato';

// Empiezan con "revision" para vaciarlas juntas al decidir (cambia lo que
// muestra cada pestaña y el contador de pendientes).
export const CLAVES_REVISION = {
  todas: ['revision'],
  vista: (vista: VistaRevision) => ['revision', vista],
} as const;

export const consultarRevisiones = (vista: VistaRevision) =>
  api.peticion<RespuestaRevisiones>(`${RUTAS_REVISION.lista}?vista=${vista}`);

export const enviarARevision = (pedido: PedidoEnviarRevision) =>
  api.peticion<RevisionIa>(RUTAS_REVISION.lista, { metodo: 'POST', cuerpo: pedido });

export const decidirRevision = (id: string, decision: DecisionRevision) =>
  api.peticion<RevisionIa>(RUTAS_REVISION.una(id), { metodo: 'PATCH', cuerpo: decision });
