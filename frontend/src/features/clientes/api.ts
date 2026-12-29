import { api } from '@/services/api';

import { RUTAS_CLIENTES, type CambioCliente, type Cliente, type ClienteResumen } from './contrato';

export const CLAVES_CLIENTES = {
  lista: ['clientes', 'lista'],
  uno: (id: string) => ['clientes', 'uno', id],
} as const;

export const consultarClientes = async () => (await api.peticion<{ clientes: ClienteResumen[] }>(RUTAS_CLIENTES.lista)).clientes;
export const consultarCliente = (id: string) => api.peticion<Cliente>(RUTAS_CLIENTES.uno(id));
export const crearCliente = (cambio: CambioCliente) =>
  api.peticion<Cliente>(RUTAS_CLIENTES.lista, { metodo: 'POST', cuerpo: cambio });
export const editarCliente = (id: string, cambio: CambioCliente) =>
  api.peticion<Cliente>(RUTAS_CLIENTES.uno(id), { metodo: 'PATCH', cuerpo: cambio });
