import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';

// Errores de la API en un solo formato, con mensajes listos para mostrar en
// el idioma de la app. Las pantallas nunca leen respuestas crudas del servidor.

/** Cuerpo de error del backend (contrato B03: docs/api/auth.md). */
export type CuerpoError = {
  codigo?: string;
  mensaje?: string;
  /** Solo en errores de validación: campo → mensaje. En los demás llega null. */
  campos?: Record<string, string> | null;
};

/** Se lee al usarse: así sale en el idioma activo. */
export const mensajeGenerico = () => i18n._(msg`Algo salió mal. Inténtalo de nuevo.`);

// Mensajes propios para los códigos conocidos: el texto que ve la persona no
// depende de cómo lo redacte el servidor.
// Los que llevan "app" los crea la propia app; los demás vienen del backend.
const mensajes: Record<string, MessageDescriptor> = {
  SIN_CONEXION: msg`No hay conexión. Revisa tu internet e inténtalo de nuevo.`, // app
  TIEMPO_AGOTADO: msg`El servidor tardó demasiado en responder. Inténtalo de nuevo.`, // app
  SESION_EXPIRADA: msg`Tu sesión expiró. Vuelve a iniciar sesión.`, // app
  ERROR_SERVIDOR: msg`El servidor tuvo un problema. Inténtalo en unos minutos.`, // app: 5xx sin cuerpo
  CREDENCIALES_INVALIDAS: msg`Correo o contraseña incorrectos.`,
  CORREO_EN_USO: msg`Ya existe una cuenta con este correo.`,
  SESION_REVOCADA: msg`Tu sesión se cerró por seguridad. Vuelve a iniciar sesión.`,
  USUARIO_INACTIVO: msg`Tu cuenta está suspendida. Escríbenos si crees que es un error.`,
  DEMASIADOS_INTENTOS: msg`Hiciste demasiados intentos. Espera unos minutos e inténtalo de nuevo.`,
  ERROR_INTERNO: msg`El servidor tuvo un problema. Inténtalo en unos minutos.`,
  // Empresas y códigos de invitación (B35 y B39).
  CODIGO_INVALIDO: msg`Ese código no existe. Revisa que esté bien escrito.`,
  CODIGO_VENCIDO: msg`Ese código ya no sirve. Pide uno nuevo al administrador de tu empresa.`,
  YA_ES_MIEMBRO: msg`Ya eres parte de esa empresa.`,
  SIN_ACCESO_EMPRESA: msg`Ya no tienes acceso a ese espacio. Elige otro.`,
  // Permisos por rol (docs/api/permisos.md) y administración (B40-B44).
  EMPRESA_NO_ELEGIDA: msg`Elige una empresa para continuar.`,
  ESPACIO_PERSONAL: msg`Esto es de una empresa y estás en tu espacio personal. Cambia de espacio para verlo.`,
  SIN_PERMISO: msg`Tu rol no tiene permiso para hacer esto.`,
  ULTIMO_ADMINISTRADOR: msg`La empresa necesita al menos un Administrador activo. Nombra a otro antes de hacer este cambio.`,
  SOLICITUD_DECIDIDA: msg`Otra persona ya respondió esa solicitud.`,
  PERMISO_BLOQUEADO: msg`Hay permisos que no se pueden dar a este rol.`,
  SOLICITUD_EXISTENTE: msg`Ya pediste unirte a esa empresa. Espera la respuesta del administrador.`,
  RUC_EN_USO: msg`Ya hay una empresa registrada con este RUC.`,
  // Onboarding (B34): otra persona tomó el @usuario mientras se llenaban los pasos.
  USUARIO_EN_USO: msg`Otra persona acaba de tomar tu nombre de usuario. Vuelve al paso 1 y elige otro.`,
  // Códigos de 6 dígitos por correo (B27 y B28).
  CODIGO_INCORRECTO: msg`El código no es correcto. Revísalo e inténtalo de nuevo.`,
  CODIGO_EXPIRADO: msg`El código venció. Pide uno nuevo.`,
  ESPERA_REENVIO: msg`Espera unos segundos antes de pedir otro código.`,
  CORREO_YA_VERIFICADO: msg`Tu correo ya está verificado.`,
  // Foto de perfil (docs/api/usuarios.md).
  ARCHIVO_MUY_GRANDE: msg`La foto pesa más de 5 MB. Elige otra.`,
  // Asistente de IA (docs/api/ia.md).
  SIN_CONSENTIMIENTO_IA: msg`Apagaste "IA con mis documentos". Enciéndelo en Privacidad para usar la IA con ellos.`,
  IA_NO_DISPONIBLE: msg`El asistente no está disponible en este momento. Inténtalo de nuevo.`,
  IA_CUOTA_AGOTADA: msg`El asistente llegó a su límite de uso. Inténtalo en un minuto.`,
  IA_ERROR_PROVEEDOR: msg`No se pudo generar la respuesta. Inténtalo de nuevo.`,
  // Continuar con Google (B32).
  GOOGLE_TOKEN_INVALIDO: msg`No pudimos confirmar tu cuenta de Google. Inténtalo de nuevo.`,
  GOOGLE_CORREO_NO_VERIFICADO: msg`Tu cuenta de Google no tiene el correo verificado. Verifícalo en Google o usa tu correo y contraseña.`,
  GOOGLE_NO_DISPONIBLE: msg`Entrar con Google no está disponible ahora. Usa tu correo o inténtalo más tarde.`,
  TERMINOS_REQUERIDOS: msg`Para crear tu cuenta con Google, acepta los Términos y la Política de privacidad.`,
};

export class ErrorApi extends Error {
  readonly codigo: string;
  /** Estado HTTP; 0 si la petición ni siquiera llegó al servidor. */
  readonly estado: number;
  readonly campos?: Record<string, string>;

  constructor(codigo: string, estado: number, mensajeServidor?: string, campos?: Record<string, string> | null) {
    const propio = mensajes[codigo];
    // Los mensajes del servidor llegan en español; los propios, en el idioma de la app.
    super(propio ? i18n._(propio) : (mensajeServidor ?? mensajeGenerico()));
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
