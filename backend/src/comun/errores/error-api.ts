import { HttpException, HttpStatus } from '@nestjs/common';

// Códigos estables del contrato (docs/api/auth.md). La app decide qué hacer
// según el código, nunca según el texto del mensaje: por eso son una lista
// cerrada y no texto libre.
export type CodigoError =
  | 'VALIDACION'
  | 'NO_AUTENTICADO'
  | 'TOKEN_INVALIDO'
  | 'TOKEN_EXPIRADO'
  | 'CREDENCIALES_INVALIDAS'
  | 'REFRESCO_INVALIDO'
  | 'SESION_REVOCADA'
  | 'USUARIO_INACTIVO'
  | 'EMPRESA_NO_ELEGIDA'
  | 'SIN_ACCESO_EMPRESA'
  | 'SIN_PERMISO'
  | 'NO_ENCONTRADO'
  | 'CORREO_EN_USO'
  | 'USUARIO_EN_USO'
  | 'RUC_EN_USO'
  | 'CODIGO_INVALIDO'
  | 'CODIGO_VENCIDO'
  | 'YA_ES_MIEMBRO'
  | 'SOLICITUD_EXISTENTE'
  | 'SOLICITUD_NO_PENDIENTE'
  | 'ESPACIO_PERSONAL'
  | 'ULTIMO_ADMINISTRADOR'
  | 'DEMASIADOS_INTENTOS'
  | 'CODIGO_INCORRECTO'
  | 'CODIGO_EXPIRADO'
  | 'ESPERA_REENVIO'
  | 'CORREO_YA_VERIFICADO'
  | 'ARCHIVO_MUY_GRANDE'
  | 'SOLICITUD_INVALIDA'
  | 'GOOGLE_TOKEN_INVALIDO'
  | 'GOOGLE_CORREO_NO_VERIFICADO'
  | 'GOOGLE_NO_DISPONIBLE'
  | 'TERMINOS_REQUERIDOS'
  // IA (docs/api/ia.md): el proveedor no respondió a tiempo o no está (503),
  // se le acabó la cuota (503) o respondió algo inservible (502).
  | 'IA_NO_DISPONIBLE'
  | 'IA_CUOTA_AGOTADA'
  | 'IA_ERROR_PROVEEDOR'
  // Documentos (docs/api/documentos.md): URL de subida vencida, alterada o ya
  // usada (403); el análisis ya se hizo (409) o falta (409); el archivo no se
  // puede leer (422) o es de un tipo que todavía no se analiza (422).
  | 'URL_SUBIDA_INVALIDA'
  | 'YA_ANALIZADO'
  | 'SIN_ANALIZAR'
  | 'ARCHIVO_ILEGIBLE'
  | 'TIPO_NO_ANALIZABLE'
  | 'ERROR_INTERNO';

/** Errores por campo del formulario: nombre del campo → mensaje. */
export type CamposConError = Record<string, string>;

/** Cuerpo de toda respuesta con error, igual en todas las rutas. */
export interface CuerpoError {
  codigo: CodigoError;
  mensaje: string;
  campos: CamposConError | null;
}

/**
 * Error con el formato del contrato. Los servicios lanzan este error y el
 * filtro global lo convierte en la respuesta { codigo, mensaje, campos }.
 */
export class ErrorApi extends HttpException {
  constructor(
    estado: HttpStatus,
    readonly codigo: CodigoError,
    mensaje: string,
    readonly campos: CamposConError | null = null,
    /** Segundos para la cabecera Retry-After (429 DEMASIADOS_INTENTOS). */
    readonly reintentarEnSegundos?: number,
  ) {
    super(mensaje, estado);
  }

  static validacion(campos: CamposConError): ErrorApi {
    return new ErrorApi(
      HttpStatus.BAD_REQUEST,
      'VALIDACION',
      'Revisa los datos marcados.',
      campos,
    );
  }
}
