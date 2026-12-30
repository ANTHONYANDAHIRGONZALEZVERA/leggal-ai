import { z } from '../comun/validacion/zod-es';
import { VELOCIDAD_VOZ, VOCES_GEMINI } from './voz';

// Cuerpos y respuestas de /ia (contrato: docs/api/ia.md). Los topes de
// tamaño cuidan la cuota y el tiempo de respuesta del proveedor; el cuerpo
// completo, además, no puede pasar de 100 KB (límite de Express).

/** Máximos en caracteres. También los usan las pruebas. */
export const MAXIMOS_IA = {
  consulta: 4_000,
  contexto: 20_000,
  mensajesHistorial: 20,
  mensajeHistorial: 4_000,
  documento: 50_000,
  instrucciones: 4_000,
  datosPartes: 20,
  valorParte: 500,
  tts: 2_000,
} as const;

const texto = (maximo: number) => z.string().trim().min(1).max(maximo);

export const esquemaConsultar = z.strictObject({
  consulta: texto(MAXIMOS_IA.consulta).meta({
    example: '¿Cuál es el plazo para apelar una sentencia civil en Ecuador?',
  }),
  contexto: texto(MAXIMOS_IA.contexto)
    .optional()
    .meta({ description: 'Datos del caso que ayudan a responder' }),
  historial: z
    .array(
      z.strictObject({
        rol: z.enum(['usuario', 'asistente']),
        contenido: texto(MAXIMOS_IA.mensajeHistorial),
      }),
    )
    .max(MAXIMOS_IA.mensajesHistorial)
    .optional()
    .meta({ description: 'Mensajes anteriores del chat, del más viejo al más nuevo' }),
  buscarActualizado: z.boolean().default(false).meta({
    description:
      'true: busca en internet (Google) en vez de en la base interna. Solo se manda la consulta: ni el contexto, ni el historial, ni datos de la empresa',
  }),
});
export type DatosConsultar = z.output<typeof esquemaConsultar>;

export const esquemaAnalizarDocumento = z.strictObject({
  titulo: texto(200).optional().meta({ example: 'Contrato de arrendamiento' }),
  tipoDocumento: texto(100).optional().meta({ example: 'contrato' }),
  contenido: texto(MAXIMOS_IA.documento).meta({
    description: 'Texto del documento (el PDF o la foto ya pasados a texto)',
  }),
});
export type DatosAnalizarDocumento = z.output<typeof esquemaAnalizarDocumento>;

export const esquemaRedactar = z.strictObject({
  tipoEscrito: texto(100).meta({ example: 'demanda de alimentos' }),
  jurisdiccion: texto(100).default('Ecuador'),
  instrucciones: texto(MAXIMOS_IA.instrucciones),
  datosPartes: z
    .record(texto(60), z.string().trim().max(MAXIMOS_IA.valorParte))
    .refine((d) => Object.keys(d).length <= MAXIMOS_IA.datosPartes, {
      error: `Máximo ${MAXIMOS_IA.datosPartes} datos`,
    })
    .optional()
    .meta({ example: { actora: 'María Pérez', demandado: 'Juan Torres' } }),
});
export type DatosRedactar = z.output<typeof esquemaRedactar>;

// --- Lo que devuelve el modelo (JSON). Se valida antes de responder: un
// campo que falte o venga mal queda vacío en vez de romper la respuesta; sin
// resumen o sin borrador, la respuesta no sirve (502).

const lista = <T extends z.ZodType>(elemento: T) =>
  z.array(z.unknown()).catch([]).transform((items) =>
    items.flatMap((item) => {
      const valido = elemento.safeParse(item);
      return valido.success ? [valido.data as z.output<T>] : [];
    }),
  );

export const esquemaAnalisisModelo = z.object({
  resumen: z.string().trim().min(1),
  partes: lista(z.object({ nombre: z.string(), rol: z.string() })),
  fechasClave: lista(z.object({ fecha: z.string(), descripcion: z.string() })),
  riesgos: lista(
    z.object({
      descripcion: z.string(),
      nivel: z.enum(['bajo', 'medio', 'alto']).catch('medio'),
    }),
  ),
  recomendaciones: lista(z.string()),
});

export const esquemaRedaccionModelo = z.object({
  borrador: z.string().trim().min(1),
  notasRevision: lista(z.string()),
});

// --- Respuestas de la API.

const tokensUsados = z
  .number()
  .int()
  .meta({ description: 'Tokens de entrada + salida de esta petición' });

export const esquemaFuente = z.object({
  titulo: z.string(),
  url: z.string().nullable(),
  origen: z.enum(['bd_interna', 'web']),
});
export type Fuente = z.output<typeof esquemaFuente>;

export const esquemaRespuestaConsulta = z.object({
  respuesta: z.string(),
  advertenciaLegal: z.string(),
  tokensUsados,
  modo: z.enum(['rag_interno', 'busqueda_actualizada']),
  fuentes: z.array(esquemaFuente).meta({
    description:
      'rag_interno: los nodos del grafo de la empresa que se le dieron al modelo (url null). busqueda_actualizada: las páginas que usó Google (url de Google que redirige a la página)',
  }),
  sugerirBusquedaActualizada: z.boolean().meta({
    description: 'true si la base interna no alcanzó para responder: la app puede ofrecer buscar en internet',
  }),
});
export type RespuestaConsulta = z.output<typeof esquemaRespuestaConsulta>;

// Las respuestas se escriben aparte (sin las transformaciones de arriba)
// porque Swagger no puede describir una transformación.
export const esquemaRespuestaAnalisis = z.object({
  resumen: z.string(),
  partes: z.array(z.object({ nombre: z.string(), rol: z.string() })),
  fechasClave: z.array(z.object({ fecha: z.string(), descripcion: z.string() })),
  riesgos: z.array(
    z.object({ descripcion: z.string(), nivel: z.enum(['bajo', 'medio', 'alto']) }),
  ),
  recomendaciones: z.array(z.string()),
  advertenciaLegal: z.string(),
  tokensUsados,
});
export type RespuestaAnalisis = z.output<typeof esquemaRespuestaAnalisis>;

export const esquemaRespuestaRedaccion = z.object({
  borrador: z.string(),
  notasRevision: z.array(z.string()),
  advertenciaLegal: z.string(),
  tokensUsados,
});
export type RespuestaRedaccion = z.output<typeof esquemaRespuestaRedaccion>;

const totales = {
  peticiones: z.number().int(),
  tokensEntrada: z.number().int(),
  tokensSalida: z.number().int(),
  tokensTotales: z.number().int(),
};

export const esquemaRespuestaConsumo = z.object({
  periodo: z.object({
    desde: z.iso.datetime({ offset: true }),
    hasta: z.iso.datetime({ offset: true }),
    zonaHoraria: z.literal('America/Guayaquil'),
  }),
  ...totales,
  porOperacion: z.array(
    z.object({
      operacion: z.enum([
        'consultar',
        'analizar_documento',
        'redactar',
        'sintetizar_voz',
      ]),
      ...totales,
    }),
  ),
});
export type RespuestaConsumo = z.output<typeof esquemaRespuestaConsumo>;

// Voz del asistente: POST /ia/tts y GET/PATCH /users/me/voice.

/** Voz prebuilt de Gemini (lista en src/ia/voz.ts). */
export const esquemaVoz = z.enum(VOCES_GEMINI, {
  error: `Voz no disponible. Elige una de: ${VOCES_GEMINI.join(', ')}`,
});

/** Velocidad de reproducción, con dos decimales como máximo. */
export const esquemaVelocidadVoz = z
  .number({ error: 'La velocidad es un número' })
  .min(
    VELOCIDAD_VOZ.minimo,
    `La velocidad va de ${VELOCIDAD_VOZ.minimo} a ${VELOCIDAD_VOZ.maximo}`,
  )
  .max(
    VELOCIDAD_VOZ.maximo,
    `La velocidad va de ${VELOCIDAD_VOZ.minimo} a ${VELOCIDAD_VOZ.maximo}`,
  )
  .transform((v) => Math.round(v * 100) / 100);

export const esquemaTts = z.strictObject({
  texto: texto(MAXIMOS_IA.tts).meta({
    description: `Lo que se lee en voz alta (hasta ${MAXIMOS_IA.tts} caracteres: cuida la cuota)`,
    example: 'El término para apelar es de diez días desde la notificación.',
  }),
  voz: esquemaVoz.optional().meta({
    description: 'Sin valor: la voz guardada en el perfil (o Kore)',
  }),
  velocidad: esquemaVelocidadVoz.optional().meta({
    description:
      'Sin valor: la del perfil (o 1). Se devuelve en X-Velocidad-Voz para que el reproductor la aplique',
  }),
});
export type DatosTts = z.output<typeof esquemaTts>;

export const esquemaPreferenciasVoz = z.object({
  vozAsistente: esquemaVoz,
  velocidadVoz: z.number(),
});
export type PreferenciasVoz = z.output<typeof esquemaPreferenciasVoz>;

export const esquemaRespuestaPreferenciasVoz = z.object({
  preferencias: esquemaPreferenciasVoz,
  /** Para armar el selector de la app sin copiar la lista. */
  opciones: z.object({
    voces: z.array(esquemaVoz),
    velocidad: z.object({
      minimo: z.number(),
      maximo: z.number(),
      porDefecto: z.number(),
    }),
    vozPorDefecto: esquemaVoz,
  }),
});
export type RespuestaPreferenciasVoz = z.output<
  typeof esquemaRespuestaPreferenciasVoz
>;

/** PATCH: uno o los dos campos; null vuelve al valor por defecto. */
export const esquemaCambioPreferenciasVoz = z
  .strictObject({
    vozAsistente: esquemaVoz.nullable().optional(),
    velocidadVoz: esquemaVelocidadVoz.nullable().optional(),
  })
  .refine(
    (d) => d.vozAsistente !== undefined || d.velocidadVoz !== undefined,
    { message: 'Envía vozAsistente, velocidadVoz o los dos' },
  );
export type CambioPreferenciasVoz = z.output<
  typeof esquemaCambioPreferenciasVoz
>;
