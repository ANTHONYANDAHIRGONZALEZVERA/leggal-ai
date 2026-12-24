import { esquemaUsuarioApi } from '../auth/esquemas';
import { z } from '../comun/validacion/zod-es';

// B34, PATCH /users/me/onboarding (contrato: docs/api/empresas.md). Mismas
// reglas que los formularios de la app (frontend/src/features/onboarding),
// porque el servidor no puede confiar en lo que valida el teléfono.

export const ROLES_PROFESIONALES = [
  'abogado',
  'asistente_legal',
  'contador',
  'gerente',
  'estudiante',
  'otro',
] as const;

export const MATERIAS = [
  'laboral',
  'civil',
  'penal',
  'tributario',
  'societario',
  'familia',
  'administrativo',
  'constitucional',
  'propiedad_intelectual',
] as const;

export const USOS = [
  'resumir_documentos',
  'controlar_plazos',
  'organizar_casos',
  'consultar_normativa',
  'redactar_escritos',
  'informes_clientes',
] as const;

/**
 * @usuarios que no puede tomar nadie: se confunden con el equipo o con la
 * marca. Los mismos que reserva la API simulada de la app.
 */
export const USUARIOS_RESERVADOS = new Set([
  'admin',
  'administrador',
  'soporte',
  'ayuda',
  'leggal',
  'leggalai',
  'accons',
  'root',
  'sistema',
]);

/** Sin tildes, recortado, en minúsculas, sin "@" ni espacios: la forma que se guarda. */
export function normalizarUsuario(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\s+/g, '');
}

/**
 * Formato del @usuario, sin mirar los reservados: lo comparten el onboarding
 * y B33. En la disponibilidad, un reservado no es un error de formato sino un
 * nombre ocupado (la app no conoce la lista).
 */
export const formatoUsuario = z
  .string()
  .max(60, 'Máximo 30 caracteres')
  .transform(normalizarUsuario)
  .pipe(
    z
      .string()
      .min(3, 'Mínimo 3 caracteres')
      .max(30, 'Máximo 30 caracteres')
      .regex(/^[a-z]/, 'Debe empezar con una letra')
      .regex(/^[a-z0-9._]+$/, 'Solo letras, números, punto y guion bajo')
      .refine((u) => !/[._]{2}/.test(u), 'No uses dos símbolos seguidos')
      .refine(
        (u) => !/[._]$/.test(u),
        'No puede terminar en punto ni guion bajo',
      ),
  );

const nombreUsuario = formatoUsuario.refine(
  (u) => !USUARIOS_RESERVADOS.has(u),
  'Ese nombre de usuario no está disponible',
);

/**
 * Matrícula del Foro de Abogados. El formato varía por provincia y año, así
 * que no se exige uno exacto: letras, números, espacios, puntos, guiones o
 * barras, al menos 3 caracteres y un número.
 */
const matricula = z
  .string()
  .trim()
  .max(30, 'Máximo 30 caracteres')
  .regex(
    /^[A-Za-z0-9 ./-]+$/,
    'Usa solo letras, números, puntos, guiones o barras',
  )
  .refine(
    (m) => m.length >= 3 && /[0-9]/.test(m),
    'Revisa tu matrícula: debe tener al menos 3 caracteres y un número',
  )
  .transform((m) => m.toUpperCase());

/** Sin repetidos y en el orden de la lista, igual que la app. */
const enOrden =
  <T extends string>(lista: readonly T[]) =>
  (elegidos: T[]) =>
    lista.filter((valor) => elegidos.includes(valor));

const perfilProfesional = z
  .strictObject({
    rol: z.enum(ROLES_PROFESIONALES, { error: 'Elige tu rol' }),
    materias: z
      .array(z.enum(MATERIAS))
      .max(MATERIAS.length)
      .transform(enOrden(MATERIAS)),
    matricula: z.string().nullable(),
  })
  .superRefine(({ rol, matricula: valor }, ctx) => {
    // Solo se revisa si es abogado: si la escribió y cambió de rol, no la bloquea.
    if (rol !== 'abogado' || !valor?.trim()) return;
    const resultado = matricula.safeParse(valor);
    if (!resultado.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['matricula'],
        message: resultado.error.issues[0].message,
      });
    }
  })
  .transform(({ rol, materias, matricula: valor }) => ({
    rol,
    materias,
    matricula:
      rol === 'abogado' && valor?.trim() ? matricula.parse(valor) : null,
  }));

export const esquemaOnboarding = z.strictObject({
  nombreVisible: z
    .string()
    .trim()
    .min(3, 'Ingresa tu nombre')
    .max(80, 'Máximo 80 caracteres'),
  nombreUsuario,
  perfilProfesional,
  modo: z.enum(['personal', 'colaborativo'], {
    error: 'Elige cómo vas a trabajar',
  }),
  preferencias: z.strictObject({
    usos: z
      .array(z.enum(USOS))
      .min(1, 'Elige al menos un uso')
      .max(USOS.length)
      .transform(enOrden(USOS)),
    canal: z.enum(['texto', 'voz', 'ambos'], {
      error: 'Elige cómo hablarás con el asistente',
    }),
    notificaciones: z.strictObject({
      plazos: z.boolean(),
      resumenDiario: z.boolean(),
    }),
  }),
});

export type DatosOnboarding = z.output<typeof esquemaOnboarding>;

export const esquemaRespuestaUsuario = z.object({ usuario: esquemaUsuarioApi });

// B33, GET /usuarios/disponible y GET /usuarios/sugerencias.

export const esquemaConsultaDisponible = z.object({ usuario: formatoUsuario });
export type ConsultaDisponible = z.output<typeof esquemaConsultaDisponible>;

export const esquemaConsultaSugerencias = z.object({
  nombre: z
    .string()
    .trim()
    .min(2, 'Mínimo 2 caracteres')
    .max(80, 'Máximo 80 caracteres'),
});
export type ConsultaSugerencias = z.output<typeof esquemaConsultaSugerencias>;

export const esquemaRespuestaDisponible = z.object({
  usuario: z.string(),
  disponible: z.boolean(),
});
export const esquemaRespuestaSugerencias = z.object({
  sugerencias: z.array(z.string()).max(3),
});

// POST /users/me/push-tokens. El formato de Expo es ExponentPushToken[...] (o
// ExpoPushToken[...] en versiones más nuevas); el contenido entre corchetes
// son letras, números, "-" y "_". Cualquier otra cosa se rechaza antes de
// llegar a la base o a Expo.
export const formatoTokenPush = z
  .string()
  .trim()
  .max(255)
  .regex(
    /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{1,200}\]$/,
    'No es un token push de Expo.',
  );

export const esquemaTokenPush = z.strictObject({
  token: formatoTokenPush.meta({
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
  }),
  plataforma: z.enum(['android', 'ios']),
});
export type DatosTokenPush = z.output<typeof esquemaTokenPush>;
