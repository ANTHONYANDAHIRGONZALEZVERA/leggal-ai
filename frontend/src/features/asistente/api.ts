import { api } from '@/services/api';

import {
  RUTAS_ASISTENTE,
  type Conversacion,
  type ConversacionResumen,
  type NuevaConversacion,
  type RespuestaMensajes,
} from './contrato';

export const CLAVES_ASISTENTE = {
  lista: ['asistente', 'lista'],
  una: (id: string) => ['asistente', 'una', id],
} as const;

export const consultarConversaciones = async () =>
  (await api.peticion<{ conversaciones: ConversacionResumen[] }>(RUTAS_ASISTENTE.conversaciones)).conversaciones;
export const consultarConversacion = (id: string) => api.peticion<Conversacion>(RUTAS_ASISTENTE.una(id));
export const crearConversacion = (nueva: NuevaConversacion) =>
  api.peticion<Conversacion>(RUTAS_ASISTENTE.conversaciones, { metodo: 'POST', cuerpo: nueva });
export const enviarMensaje = (id: string, texto: string) =>
  api.peticion<RespuestaMensajes>(RUTAS_ASISTENTE.mensajes(id), { metodo: 'POST', cuerpo: { texto } });
