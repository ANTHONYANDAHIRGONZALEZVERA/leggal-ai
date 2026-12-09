import { z } from '../comun/validacion/zod-es';

// Esquemas del contrato de autenticación (docs/api/auth.md). Son estrictos:
// un campo de más (por ejemplo un tenantId) responde 400 VALIDACION, porque
// la empresa activa sale siempre del token y nunca del cuerpo.

/** Igual que el formulario de la app: recortado y en minúsculas. */
const correo = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Ingresa un correo válido').max(254));

/** Mismas reglas al registrarse y al crear una contraseña nueva (B28). */
const contrasenaNueva = z
  .string()
  .min(8, 'Mínimo 8 caracteres')
  .max(72, 'Máximo 72 caracteres');

/** El código de 6 dígitos del correo (B27 y B28). Se aceptan espacios al pegar. */
const codigoCorreo = z
  .string()
  .max(20, 'Escribe los 6 dígitos del código')
  .transform((texto) => texto.replace(/\s/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'Escribe los 6 dígitos del código'));

export const esquemaRegistro = z.strictObject({
  nombre: z
    .string()
    .trim()
    .min(3, 'Ingresa tu nombre completo')
    .max(80, 'Máximo 80 caracteres'),
  correo,
  contrasena: contrasenaNueva,
  aceptaTerminos: z.literal(true, {
    error: 'Debes aceptar los Términos y la Política para continuar',
  }),
});

export const esquemaLogin = z.strictObject({
  correo,
  // Sin mínimo propio: una contraseña corta simplemente no coincide. El
  // máximo evita gastar el cifrado en textos enormes.
  contrasena: z
    .string()
    .min(1, 'Ingresa tu contraseña')
    .max(72, 'Máximo 72 caracteres'),
});

/**
 * B32: el idToken que Google le dio a la app. aceptaTerminos solo hace falta
 * si con ese correo todavía no hay cuenta (si falta: 422 TERMINOS_REQUERIDOS).
 */
export const esquemaGoogle = z.strictObject({
  // Un idToken de Google ronda los 1200 caracteres; el tope evita textos enormes.
  idToken: z.string().min(1, 'Falta el token de Google').max(4096),
  aceptaTerminos: z
    .literal(true, {
      error: 'Debes aceptar los Términos y la Política para continuar',
    })
    .optional(),
});

export const esquemaRefresco = z.strictObject({
  tokenRefresco: z.string().min(1).max(128),
});

/** B45: la empresa a la que pasa la sesión. Solo el id: el resto lo valida el servidor. */
export const esquemaCambiarEmpresa = z.strictObject({
  empresaId: z.uuid('Elige un espacio'),
});

// B27: verificar el correo y corregirlo antes de verificarlo.
export const esquemaVerificarCorreo = z.strictObject({ codigo: codigoCorreo });
export const esquemaCambiarCorreo = z.strictObject({ correo });

// B28: recuperar la contraseña.
export const esquemaOlvideContrasena = z.strictObject({ correo });
export const esquemaRestablecerContrasena = z.strictObject({
  correo,
  codigo: codigoCorreo,
  contrasena: contrasenaNueva,
});

export type DatosVerificarCorreo = z.output<typeof esquemaVerificarCorreo>;
export type DatosCambiarCorreo = z.output<typeof esquemaCambiarCorreo>;
export type DatosOlvideContrasena = z.output<typeof esquemaOlvideContrasena>;
export type DatosRestablecerContrasena = z.output<
  typeof esquemaRestablecerContrasena
>;

export type DatosRegistro = z.output<typeof esquemaRegistro>;
export type DatosCambiarEmpresa = z.output<typeof esquemaCambiarEmpresa>;
export type DatosLogin = z.output<typeof esquemaLogin>;
export type DatosGoogle = z.output<typeof esquemaGoogle>;
export type DatosRefresco = z.output<typeof esquemaRefresco>;

// Respuestas: sirven de tipo y de documentación en Swagger.

/** Objeto usuario: igual en register, login, refresh y me. */
export const esquemaUsuarioApi = z.object({
  id: z.uuid(),
  nombre: z.string(),
  nombreVisible: z.string().nullable(),
  nombreUsuario: z.string().nullable(),
  correo: z.email(),
  correoVerificado: z.boolean(),
  onboardingCompleto: z.boolean(),
  fotoUrl: z.string().nullable().meta({
    description:
      'Foto de perfil; null = iniciales. Con almacenamiento local es relativa a la API (/archivos/...): resolver con new URL(fotoUrl, URL_API).',
    example: '/archivos/avatares/3f0c…/9f2c….jpg',
  }),
  creadoEn: z.iso.datetime(),
});

export const esquemaRespuestaSesion = z.object({
  tokenAcceso: z.string().meta({ description: 'JWT de 15 minutos' }),
  tokenRefresco: z
    .string()
    .meta({ description: 'Cadena opaca de 30 días; rota en cada uso' }),
  venceEn: z.number().meta({
    description: 'Segundos de vida del token de acceso',
    example: 900,
  }),
  usuario: esquemaUsuarioApi,
});

export type UsuarioApi = z.infer<typeof esquemaUsuarioApi>;

/** B30, POST /auth/logout-others. */
export const esquemaRespuestaCerrarOtras = z.object({
  sesionesCerradas: z.number().int().nonnegative().meta({ example: 2 }),
});
export type RespuestaSesion = z.infer<typeof esquemaRespuestaSesion>;

/** Empresa de la persona en GET /auth/me (membresías activas o en espera). */
export const esquemaEmpresaYo = z.object({
  id: z.uuid(),
  nombre: z.string(),
  tipo: z.enum(['empresa', 'personal']),
  rol: z.string().meta({ example: 'Administrador' }),
  estadoMembresia: z.enum(['activa', 'en_espera']),
});

export const esquemaRespuestaYo = z.object({
  usuario: esquemaUsuarioApi,
  empresaActivaId: z
    .uuid()
    .nullable()
    .meta({ description: 'Igual al tid del token' }),
  empresas: z.array(esquemaEmpresaYo),
});

export type RespuestaYo = z.infer<typeof esquemaRespuestaYo>;
