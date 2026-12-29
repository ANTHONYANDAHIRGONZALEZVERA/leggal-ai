// Errores de la API en un solo formato, con mensajes en español listos para
// mostrar. Las pantallas nunca leen respuestas crudas del servidor.

/** Cuerpo de error del backend (contrato B03: docs/api/auth.md). */
export type CuerpoError = {
  codigo?: string;
  mensaje?: string;
  /** Solo en errores de validación: campo → mensaje. En los demás llega null. */
  campos?: Record<string, string> | null;
};

export const MENSAJE_GENERICO = 'Algo salió mal. Inténtalo de nuevo.';

// Mensajes propios para los códigos conocidos: el texto que ve la persona no
// depende de cómo lo redacte el servidor.
// Los que llevan "app" los crea la propia app; los demás vienen del backend.
const mensajes: Record<string, string> = {
  SIN_CONEXION: 'No hay conexión. Revisa tu internet e inténtalo de nuevo.', // app
  TIEMPO_AGOTADO: 'El servidor tardó demasiado en responder. Inténtalo de nuevo.', // app
  SESION_EXPIRADA: 'Tu sesión expiró. Vuelve a iniciar sesión.', // app
  ERROR_SERVIDOR: 'El servidor tuvo un problema. Inténtalo en unos minutos.', // app: 5xx sin cuerpo
  CREDENCIALES_INVALIDAS: 'Correo o contraseña incorrectos.',
  CORREO_EN_USO: 'Ya existe una cuenta con este correo.',
  SESION_REVOCADA: 'Tu sesión se cerró por seguridad. Vuelve a iniciar sesión.',
  USUARIO_INACTIVO: 'Tu cuenta está suspendida. Escríbenos si crees que es un error.',
  DEMASIADOS_INTENTOS: 'Hiciste demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
  ERROR_INTERNO: 'El servidor tuvo un problema. Inténtalo en unos minutos.',
  // Empresas y códigos de invitación (B35 y B39).
  CODIGO_INVALIDO: 'Ese código no existe. Revisa que esté bien escrito.',
  CODIGO_VENCIDO: 'Ese código ya no sirve. Pide uno nuevo al administrador de tu empresa.',
  YA_ES_MIEMBRO: 'Ya eres parte de esa empresa.',
  SIN_ACCESO_EMPRESA: 'Ya no tienes acceso a ese espacio. Elige otro.',
  // Permisos por rol (docs/api/permisos.md) y administración (B40-B44).
  EMPRESA_NO_ELEGIDA: 'Elige una empresa para continuar.',
  SIN_PERMISO: 'Tu rol no tiene permiso para hacer esto.',
  ULTIMO_ADMINISTRADOR: 'La empresa necesita al menos un Administrador activo. Nombra a otro antes de hacer este cambio.',
  SOLICITUD_DECIDIDA: 'Otra persona ya respondió esa solicitud.',
  PERMISO_BLOQUEADO: 'Hay permisos que no se pueden dar a este rol.',
  SOLICITUD_EXISTENTE: 'Ya pediste unirte a esa empresa. Espera la respuesta del administrador.',
  RUC_EN_USO: 'Ya hay una empresa registrada con este RUC.',
  // Onboarding (B34): otra persona tomó el @usuario mientras se llenaban los pasos.
  USUARIO_EN_USO: 'Otra persona acaba de tomar tu nombre de usuario. Vuelve al paso 1 y elige otro.',
  // Códigos de 6 dígitos por correo (B27 y B28).
  CODIGO_INCORRECTO: 'El código no es correcto. Revísalo e inténtalo de nuevo.',
  CODIGO_EXPIRADO: 'El código venció. Pide uno nuevo.',
  ESPERA_REENVIO: 'Espera unos segundos antes de pedir otro código.',
  CORREO_YA_VERIFICADO: 'Tu correo ya está verificado.',
  // Asistente de IA (docs/api/ia.md).
  SIN_CONSENTIMIENTO_IA: 'Apagaste "IA con mis documentos". Enciéndelo en Privacidad para usar la IA con ellos.',
  IA_NO_DISPONIBLE: 'El asistente no está disponible en este momento. Inténtalo de nuevo.',
  IA_CUOTA_AGOTADA: 'El asistente llegó a su límite de uso. Inténtalo en un minuto.',
  IA_ERROR_PROVEEDOR: 'No se pudo generar la respuesta. Inténtalo de nuevo.',
  // Continuar con Google (B32).
  GOOGLE_TOKEN_INVALIDO: 'No pudimos confirmar tu cuenta de Google. Inténtalo de nuevo.',
  GOOGLE_CORREO_NO_VERIFICADO: 'Tu cuenta de Google no tiene el correo verificado. Verifícalo en Google o usa tu correo y contraseña.',
  GOOGLE_NO_DISPONIBLE: 'Entrar con Google no está disponible ahora. Usa tu correo o inténtalo más tarde.',
  TERMINOS_REQUERIDOS: 'Para crear tu cuenta con Google, acepta los Términos y la Política de privacidad.',
};

export class ErrorApi extends Error {
  readonly codigo: string;
  /** Estado HTTP; 0 si la petición ni siquiera llegó al servidor. */
  readonly estado: number;
  readonly campos?: Record<string, string>;

  constructor(codigo: string, estado: number, mensajeServidor?: string, campos?: Record<string, string> | null) {
    super(mensajes[codigo] ?? mensajeServidor ?? MENSAJE_GENERICO);
    this.name = 'ErrorApi';
    this.codigo = codigo;
    this.estado = estado;
    this.campos = campos ?? undefined;
  }

  static desdeRespuesta(estado: number, cuerpo: unknown): ErrorApi {
    const datos: CuerpoError = typeof cuerpo === 'object' && cuerpo !== null ? cuerpo : {};
    const codigo = datos.codigo ?? (estado >= 500 ? 'ERROR_SERVIDOR' : 'DESCONOCIDO');
    return new ErrorApi(codigo, estado, datos.mensaje, datos.campos);
  }
}
