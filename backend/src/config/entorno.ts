import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from '../comun/validacion/zod-es';

// Variables de entorno del backend. Se validan al arrancar para que un error
// de configuración tumbe el proceso de inmediato con un mensaje claro, y no a
// mitad de una petición. Toda variable nueva va aquí y en .env.example.
const esquemaEntorno = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  // Seguridad HTTP (B12). Orígenes web (Expo web, panel) que pueden llamar a
  // la API desde un navegador, separados por coma: https://app.leggal.ai.
  // Las apps de Android e iOS no pasan por CORS y no necesitan estar aquí.
  // En desarrollo, además, se aceptan localhost y las IP de la red local.
  CORS_ORIGENES: z
    .string()
    .optional()
    .transform((valor) =>
      (valor ?? '')
        .split(',')
        .map((origen) => origen.trim().replace(/\/$/, ''))
        .filter(Boolean),
    )
    .pipe(
      z.array(
        z
          .string()
          .regex(
            /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i,
            'cada origen es esquema://dominio[:puerto], sin ruta ni comodines',
          ),
      ),
    ),
  // Peticiones por minuto y por IP en toda la API. Los límites propios de
  // cada ruta (login, códigos, consultas) siguen aparte y son más estrictos.
  LIMITE_PETICIONES_POR_MINUTO: z.coerce.number().int().positive().default(300),
  // Cuántos proxies hay delante de la API (Caddy o Nginx en el VPS = 1). Sin
  // esto, req.ip sería la del proxy y todas las personas compartirían el límite.
  PROXIES_DE_CONFIANZA: z.coerce.number().int().min(0).max(5).default(0),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // Caché corta de permisos del guard (B43). Opcional: sin ella (o si Redis
  // se cae) el guard consulta la base en cada petición, que es correcto pero
  // más lento. En el servidor debe estar definida.
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),

  // Firma de los tokens de acceso. 32 caracteres como mínimo: un secreto
  // corto se puede adivinar por fuerza bruta y con él se falsifica cualquier sesión.
  JWT_SECRETO: z.string().min(32, 'debe tener al menos 32 caracteres'),
  // Duraciones del contrato de autenticación (docs/api/auth.md).
  JWT_ACCESO_SEGUNDOS: z.coerce.number().int().positive().default(900),
  REFRESCO_DIAS: z.coerce.number().int().positive().default(30),
  // Margen para reenviar un refresh recién rotado sin que cuente como robo
  // (la respuesta se puede perder en la red móvil).
  REFRESCO_GRACIA_SEGUNDOS: z.coerce.number().int().nonnegative().default(30),

  // Versión vigente de cada documento legal. La decide el servidor, nunca la
  // app, y se guarda en aceptaciones_legales al registrarse.
  VERSION_TERMINOS: z.string().trim().min(1).max(20),
  VERSION_PRIVACIDAD: z.string().trim().min(1).max(20),

  // Correos con códigos (B29). Cómo se envían:
  //   resend  → la API de Resend (necesita RESEND_API_KEY).
  //   smtp    → un servidor SMTP, como Brevo (necesita SMTP_HOST, SMTP_USUARIO
  //             y SMTP_CLAVE).
  //   consola → no se envía nada: el correo (con el código) sale en el log.
  //             Solo para desarrollo; en producción el backend no arranca.
  //   memoria → se guardan en memoria para que las pruebas los lean.
  // Sin definir: resend si hay RESEND_API_KEY, si no consola.
  CORREO_TRANSPORTE: z
    .enum(['resend', 'smtp', 'consola', 'memoria'])
    .optional(),
  RESEND_API_KEY: z.string().trim().min(1).optional(),
  SMTP_HOST: z.string().trim().min(1).optional(),
  // 587 = STARTTLS (Brevo); 465 = TLS desde el inicio.
  SMTP_PUERTO: z.coerce.number().int().min(1).max(65_535).default(587),
  SMTP_USUARIO: z.string().trim().min(1).optional(),
  SMTP_CLAVE: z.string().trim().min(1).optional(),
  // "Nombre <direccion>". La dirección tiene que estar verificada en el
  // proveedor (Resend o Brevo), si no el correo se rechaza o cae en spam.
  CORREO_REMITENTE: z
    .string()
    .trim()
    .min(3)
    .default('Leggal AI <no-responder@leggal.ai>'),

  // B32: ID del cliente **web** de Google Cloud (termina en
  // .apps.googleusercontent.com). Es el destinatario que se exige en el
  // idToken; la app lo usa como webClientId. Sin definir, POST /auth/google
  // responde 503 (en producción es obligatorio).
  GOOGLE_CLIENT_ID: z
    .string()
    .trim()
    .regex(
      /^[\w-]+\.apps\.googleusercontent\.com$/,
      'ID de cliente de Google no válido',
    )
    .optional(),

  // Dónde se guardan los archivos subidos (foto de perfil):
  //   local   → en ARCHIVOS_CARPETA, servidos por GET /archivos/... Para
  //             desarrollo o un servidor con disco persistente.
  //   memoria → solo pruebas: se pierden al reiniciar.
  // Cuando se agregue R2/S3, será otra opción aquí.
  ALMACENAMIENTO_TRANSPORTE: z.enum(['local', 'memoria']).default('local'),
  ARCHIVOS_CARPETA: z.string().trim().min(1).default('uploads'),

  // Avisos push (servicio de Expo):
  //   expo    → https://exp.host. La de producción.
  //   consola → no se envía nada: el aviso sale en el log (desarrollo).
  //   memoria → se guardan en memoria para que las pruebas los lean.
  // Sin definir: expo en producción, consola en lo demás.
  NOTIFICACIONES_TRANSPORTE: z.enum(['expo', 'consola', 'memoria']).optional(),
  // Solo si se activa "push security" en el proyecto de Expo.
  EXPO_ACCESS_TOKEN: z.string().trim().min(1).optional(),

  // Inteligencia artificial (src/ia, docs/api/ia.md). Cualquier proveedor
  // con la API de OpenAI: Google Gemini (por defecto, con capa gratuita),
  // Groq u OpenRouter. Sin IA_API_KEY, o con IA_MOCK=true, se usa un
  // proveedor simulado que responde siempre lo mismo: así las pruebas y el CI
  // corren sin red y sin gastar cuota.
  IA_API_KEY: z.string().trim().min(1).optional(),
  IA_MOCK: z.stringbool().default(false),
  IA_BASE_URL: z
    .url({ protocol: /^https?$/ })
    .default('https://generativelanguage.googleapis.com/v1beta/openai/'),
  // Versión fija y estable (no un alias como gemini-flash-latest): el
  // comportamiento no cambia solo. Google retira los modelos viejos (la
  // familia 2.5 ya responde 404 a claves nuevas): al pasar, se sube aquí.
  IA_MODELO: z.string().trim().min(1).max(100).default('gemini-3.5-flash'),
  // Voz del asistente (POST /ia/tts): modelo de Gemini con salida de audio.
  // Usa la misma IA_API_KEY; solo funciona si IA_BASE_URL es de Gemini.
  IA_MODELO_VOZ: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .default('gemini-2.5-flash-preview-tts'),
  // Cuánto se espera al proveedor antes de responder 503 IA_NO_DISPONIBLE.
  IA_TIEMPO_MAXIMO_MS: z.coerce
    .number()
    .int()
    .min(1_000)
    .max(300_000)
    .default(60_000),
  // Peticiones a la IA por minuto: cada persona y cada empresa (sumando a
  // todos sus miembros). Cuidan la cuota del proveedor y el gasto.
  IA_LIMITE_USUARIO_POR_MINUTO: z.coerce.number().int().positive().default(10),
  IA_LIMITE_EMPRESA_POR_MINUTO: z.coerce.number().int().positive().default(60),

  // Tareas programadas (src/tareas, docs/api/tareas.md): revisión del índice
  // del RAG a las 03:00 y limpieza de sesiones y códigos vencidos a las 04:00
  // (hora de Ecuador). Sin valor: encendidas solo en producción, para que las
  // pruebas y el desarrollo no borren nada sin que nadie lo pida.
  CRON_HABILITADO: z.stringbool().optional(),
});

export type Entorno = z.infer<typeof esquemaEntorno>;

export type TransporteCorreo = NonNullable<Entorno['CORREO_TRANSPORTE']>;

/** El transporte que se usa de verdad, con los valores por defecto aplicados. */
export const transporteCorreo = (entorno: Entorno): TransporteCorreo =>
  entorno.CORREO_TRANSPORTE ?? (entorno.RESEND_API_KEY ? 'resend' : 'consola');

export type TransporteNotificaciones = NonNullable<
  Entorno['NOTIFICACIONES_TRANSPORTE']
>;

export const transporteNotificaciones = (
  entorno: Entorno,
): TransporteNotificaciones =>
  entorno.NOTIFICACIONES_TRANSPORTE ??
  (entorno.NODE_ENV === 'production' ? 'expo' : 'consola');

/** true si la IA responde con el proveedor simulado (sin red ni cuota). */
export const iaSimulada = (entorno: Entorno): boolean =>
  entorno.IA_MOCK || !entorno.IA_API_KEY;

/** true si las tareas programadas corren (ver CRON_HABILITADO). */
export const cronHabilitado = (entorno: Entorno): boolean =>
  entorno.CRON_HABILITADO ?? entorno.NODE_ENV === 'production';

/**
 * Reglas entre variables, que el esquema de cada una no puede ver. Se revisan
 * junto con las demás al arrancar.
 */
function problemasDelEntorno(entorno: Entorno): string[] {
  const problemas: string[] = [];
  const transporte = transporteCorreo(entorno);
  if (transporte === 'resend' && !entorno.RESEND_API_KEY) {
    problemas.push('RESEND_API_KEY: hace falta con CORREO_TRANSPORTE=resend');
  }
  if (transporte === 'smtp') {
    for (const nombre of ['SMTP_HOST', 'SMTP_USUARIO', 'SMTP_CLAVE'] as const) {
      if (!entorno[nombre]) {
        problemas.push(`${nombre}: hace falta con CORREO_TRANSPORTE=smtp`);
      }
    }
  }
  // Con consola o memoria los códigos quedarían en el log o sin enviar.
  if (
    entorno.NODE_ENV === 'production' &&
    transporte !== 'resend' &&
    transporte !== 'smtp'
  ) {
    problemas.push(
      `CORREO_TRANSPORTE: en producción tiene que ser resend o smtp (no ${transporte})`,
    );
  }
  if (entorno.NODE_ENV === 'production') {
    const inseguros = entorno.CORS_ORIGENES.filter(
      (o) => !o.startsWith('https://'),
    );
    if (inseguros.length > 0) {
      problemas.push('CORS_ORIGENES: en producción solo orígenes https://');
    }
  }
  const avisos = transporteNotificaciones(entorno);
  if (entorno.NODE_ENV === 'production' && avisos !== 'expo') {
    problemas.push(
      `NOTIFICACIONES_TRANSPORTE: en producción tiene que ser expo (no ${avisos})`,
    );
  }
  // En producción, respuestas simuladas se tomarían por consejo legal real.
  if (entorno.NODE_ENV === 'production' && iaSimulada(entorno)) {
    problemas.push(
      'IA_API_KEY: hace falta en producción, y IA_MOCK no puede ser true',
    );
  }
  if (entorno.NODE_ENV === 'production' && !entorno.GOOGLE_CLIENT_ID) {
    problemas.push('GOOGLE_CLIENT_ID: hace falta en producción (B32)');
  }
  // En memoria las fotos se perderían en cada reinicio.
  if (
    entorno.NODE_ENV === 'production' &&
    entorno.ALMACENAMIENTO_TRANSPORTE === 'memoria'
  ) {
    problemas.push('ALMACENAMIENTO_TRANSPORTE: memoria no sirve en producción');
  }
  return problemas;
}

/** Token de inyección para recibir el entorno validado en los servicios. */
export const ENTORNO = Symbol('ENTORNO');

/**
 * Valida las variables y devuelve el entorno tipado. Lanza un error que lista
 * todas las variables con problemas a la vez, sin mostrar sus valores (pueden
 * ser secretos).
 */
export function validarEntorno(
  variables: Record<string, string | undefined>,
): Entorno {
  // Vacía = no definida. Docker Compose pasa "" cuando la variable no está en
  // .env.prod (EXPO_ACCESS_TOKEN: ${EXPO_ACCESS_TOKEN:-}), y una opcional
  // vacía no debe tumbar el arranque. Las obligatorias siguen fallando.
  const definidas = Object.fromEntries(
    Object.entries(variables).filter(([, valor]) => valor !== ''),
  );
  const resultado = esquemaEntorno.safeParse(definidas);
  const lineas = resultado.success
    ? problemasDelEntorno(resultado.data)
    : resultado.error.issues.map(
        (problema) => `${problema.path.join('.')}: ${problema.message}`,
      );
  if (resultado.success && lineas.length === 0) {
    return resultado.data;
  }
  const problemas = lineas.map((linea) => `  - ${linea}`).join('\n');
  throw new Error(
    `Variables de entorno inválidas o faltantes:\n${problemas}\n` +
      'Revisa tu .env usando .env.example como guía.',
  );
}

/**
 * Carga el archivo .env si existe. En el servidor no hay archivo: las
 * variables vienen del entorno del contenedor. Nunca pisa una variable que ya
 * esté definida.
 */
export function cargarArchivoEnv(ruta = '.env'): void {
  if (!existsSync(ruta)) {
    return;
  }
  // Se copia variable por variable en lugar de usar process.loadEnvFile():
  // Jest le da a cada prueba una copia de process.env, y loadEnvFile escribe
  // en el original, así que las pruebas no verían el .env.
  const variables = parseEnv(readFileSync(ruta, 'utf8'));
  for (const [nombre, valor] of Object.entries(variables)) {
    process.env[nombre] ??= valor;
  }
}
