import { randomUUID } from 'node:crypto';
import type { TipoImagen } from './firma-imagen';

// Las claves las arma siempre el servidor: carpeta, el id de la persona y un
// UUID nuevo. El nombre que manda la app nunca llega al disco, así que no hay
// forma de escribir fuera de la carpeta ("../") ni de pisar otro archivo.

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** Lo único que se acepta como clave, al guardar, leer o borrar. */
export const CLAVE_VALIDA = new RegExp(
  `^avatares/${UUID}/${UUID}\\.(jpg|png|webp)$`,
);

/** Clave nueva para una foto de perfil. Cambia en cada subida. */
export const claveAvatar = (usuarioId: string, tipo: TipoImagen): string =>
  `avatares/${usuarioId}/${randomUUID()}.${tipo.extension}`;

/**
 * URL de un archivo. Con almacenamiento local es relativa a la API (la sirve
 * ArchivosController); con R2/S3 será la URL pública del bucket.
 */
export const rutaPublica = (clave: string): string => `/archivos/${clave}`;
