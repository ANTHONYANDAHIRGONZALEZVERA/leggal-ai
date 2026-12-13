import { ErrorApi } from '../comun/errores/error-api';

/**
 * Cursor de GET /audit: la fecha y el id del último evento de la página. Va
 * en base64url para que la app lo trate como un texto opaco (no debe
 * armarlo ni leerlo).
 *
 * Se pagina por (creado_en, id) y no por número de página: si entran
 * eventos nuevos mientras alguien lee, no se repiten ni se saltan filas. Es
 * el orden del índice (tenant_id, creado_en DESC, id).
 */
export interface PosicionCursor {
  creadoEn: Date;
  id: string;
}

export function codificarCursor({ creadoEn, id }: PosicionCursor): string {
  return Buffer.from(JSON.stringify([creadoEn.toISOString(), id])).toString(
    'base64url',
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Un cursor alterado o de otra versión responde 400 en `cursor`. */
export function leerCursor(cursor: string): PosicionCursor {
  try {
    const [fecha, id] = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as unknown[];
    const creadoEn = new Date(String(fecha));
    if (
      typeof fecha === 'string' &&
      !Number.isNaN(creadoEn.getTime()) &&
      typeof id === 'string' &&
      UUID.test(id)
    ) {
      return { creadoEn, id };
    }
  } catch {
    // Cae al error de abajo.
  }
  throw ErrorApi.validacion({
    cursor: 'Cursor no válido. Vuelve a pedir la primera página.',
  });
}
