import { api } from '@/services/api';

import {
  LIMITE_IA_MS,
  RUTAS_IA,
  type PedidoAnalisis,
  type PedidoConsulta,
  type PedidoRedaccion,
  type PedidoTranscripcion,
  type RespuestaAnalisis,
  type RespuestaConsumo,
  type RespuestaConsulta,
  type RespuestaRedaccion,
  type RespuestaTranscripcion,
} from './contrato';

// Las tres operaciones de IA (docs/api/ia.md). Cada una cuenta para el límite
// por minuto y gasta cuota: nunca se reintentan solas.
const ia = <T>(ruta: string, cuerpo: unknown) => api.peticion<T>(ruta, { metodo: 'POST', cuerpo, limiteMs: LIMITE_IA_MS });

export const consultarIa = (pedido: PedidoConsulta) => ia<RespuestaConsulta>(RUTAS_IA.consultar, pedido);
export const analizarConIa = (pedido: PedidoAnalisis) => ia<RespuestaAnalisis>(RUTAS_IA.analizar, pedido);
export const redactarConIa = (pedido: PedidoRedaccion) => ia<RespuestaRedaccion>(RUTAS_IA.redactar, pedido);
export const transcribirConIa = (pedido: PedidoTranscripcion) =>
  ia<RespuestaTranscripcion>(RUTAS_IA.transcribir, pedido);

// Solo lectura y no gasta cuota: es una consulta normal (con caché).
export const CLAVE_CONSUMO = ['ia', 'consumo'] as const;
export const consultarConsumo = () => api.peticion<RespuestaConsumo>(RUTAS_IA.consumo);
