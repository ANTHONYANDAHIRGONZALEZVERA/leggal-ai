import type { Transporte } from './cliente';

/**
 * Envía un archivo como multipart/form-data. Usa el `fetch` de React Native
 * (no el de `expo/fetch`): es el que entiende la forma `{ uri, name, type }`
 * de un archivo del teléfono dentro de un FormData, la misma del contrato
 * (docs/api/usuarios.md). Sin Content-Type: fetch lo pone con su boundary.
 */
export const transporteConArchivo: Transporte = (url, { method, headers, archivo, signal }) => {
  const datos = new FormData();
  if (archivo) datos.append(archivo.campo, { uri: archivo.uri, name: archivo.nombre, type: archivo.tipo } as never);
  return globalThis.fetch(url, { method, headers, body: datos, signal });
};

/**
 * Dirección para mostrar la foto de perfil. Con el almacenamiento local la API
 * la da relativa (/archivos/avatares/...), y se cuelga del dominio de la API;
 * con R2/S3 (o una foto local en la API simulada) ya viene completa.
 */
export function urlDeFoto(fotoUrl: string | null | undefined, urlBase: string): string | null {
  if (!fotoUrl) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(fotoUrl)) return fotoUrl;
  const dominio = /^[a-z][a-z0-9+.-]*:\/\/[^/]+/i.exec(urlBase)?.[0] ?? '';
  return dominio + (fotoUrl.startsWith('/') ? fotoUrl : `/${fotoUrl}`);
}
