import { t } from '@lingui/core/macro';
import { api } from '@/services/api';

import {
  RUTAS_DOCUMENTOS,
  type Documento,
  type DocumentoResumen,
  type NuevoDocumento,
  type PedidoSubida,
  type Revision,
  type UrlSubida,
} from './contrato';
import { problemaArchivo, tipoDeArchivo } from './esquemas';

// Empiezan con "documentos" para vaciarlas juntas.
export const CLAVES_DOCUMENTOS = {
  lista: ['documentos', 'lista'],
  delCaso: (casoId: string) => ['documentos', 'caso', casoId],
  uno: (id: string) => ['documentos', 'uno', id],
} as const;

export const consultarDocumentos = async (casoId?: string) =>
  (
    await api.peticion<{ documentos: DocumentoResumen[] }>(
      casoId ? `${RUTAS_DOCUMENTOS.lista}?casoId=${encodeURIComponent(casoId)}` : RUTAS_DOCUMENTOS.lista,
    )
  ).documentos;
export const consultarDocumento = (id: string) => api.peticion<Documento>(RUTAS_DOCUMENTOS.uno(id));
export const analizarDocumento = (id: string) => api.peticion<Documento>(RUTAS_DOCUMENTOS.analizar(id), { metodo: 'POST' });
export const revisarDocumento = (id: string, revision: Revision) =>
  api.peticion<Documento>(RUTAS_DOCUMENTOS.revisar(id), { metodo: 'PATCH', cuerpo: revision });

const pedirUrlSubida = (pedido: PedidoSubida) =>
  api.peticion<UrlSubida>(RUTAS_DOCUMENTOS.urlSubida, { metodo: 'POST', cuerpo: pedido });
const registrarDocumento = (nuevo: NuevoDocumento) =>
  api.peticion<Documento>(RUTAS_DOCUMENTOS.lista, { metodo: 'POST', cuerpo: nuevo });

/** Un archivo elegido en el teléfono (lo que da expo-document-picker). */
export type ArchivoElegido = { uri: string; name: string; size?: number; mimeType?: string };

/**
 * Sube un archivo en tres pasos: pide dónde subirlo, lo sube directo al
 * almacenamiento (sin pasar por el servidor de la app) y lo registra. La API
 * simulada no guarda archivos: su URL empieza con "mock://" y se salta el envío.
 */
export async function subirDocumento(archivo: ArchivoElegido, casoId: string | null) {
  const problema = problemaArchivo(archivo.name, archivo.size);
  if (problema) throw new Error(problema);
  const pedido: PedidoSubida = { nombre: archivo.name, tipo: tipoDeArchivo(archivo.name)!, tamano: archivo.size ?? 0 };
  const { clave, url, cabeceras } = await pedirUrlSubida(pedido);
  if (!url.startsWith('mock://')) {
    const contenido = await (await fetch(archivo.uri)).blob();
    const r = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': archivo.mimeType ?? 'application/octet-stream', ...cabeceras },
      body: contenido,
    });
    if (!r.ok) throw new Error(t`No se pudo subir el archivo. Inténtalo de nuevo.`);
  }
  return registrarDocumento({ ...pedido, clave, casoId });
}
