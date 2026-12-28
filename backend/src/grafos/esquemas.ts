import { z } from '../comun/validacion/zod-es';
import { LARGO_ETIQUETA } from './normalizar';

// Contrato del grafo de conocimiento (docs/api/grafos.md). Los cuerpos son
// estrictos: un campo desconocido (también tenantId) responde 400.

export const TIPOS_NODO = [
  'documento',
  'persona',
  'empresa',
  'clausula',
  'norma',
  'riesgo',
  'caso',
] as const;

export const RELACIONES = [
  'FIRMA',
  'REPRESENTA_A',
  'CONTIENE_CLAUSULA',
  'CITA_NORMA',
  'TIENE_RIESGO',
  'VENCE_EN',
  'RELACIONADO_CON',
] as const;

/** Topes del contrato. También los usan las pruebas. */
export const MAXIMOS_GRAFO = {
  descripcion: 5_000,
  datosMetadatos: 20,
  claveMetadatos: 60,
  valorMetadatos: 500,
  profundidad: 3,
  limiteRed: 500,
  partes: 50,
  riesgos: 50,
  fechasClave: 50,
  textoAnalisis: 500,
} as const;

const texto = (maximo: number) => z.string().trim().min(1).max(maximo);

/**
 * Datos extra de un nodo o una arista. Planos (sin objetos adentro) y
 * pequeños: el grafo no es un depósito de documentos.
 */
const metadatos = z
  .record(
    z.string().trim().min(1).max(MAXIMOS_GRAFO.claveMetadatos),
    z.union([
      z.string().max(MAXIMOS_GRAFO.valorMetadatos),
      z.number(),
      z.boolean(),
      z.null(),
    ]),
  )
  .refine((m) => Object.keys(m).length <= MAXIMOS_GRAFO.datosMetadatos, {
    error: `Máximo ${MAXIMOS_GRAFO.datosMetadatos} datos`,
  })
  .meta({ example: { fuente: 'manual' } });

export type Metadatos = z.output<typeof metadatos>;

/**
 * Cliente de la empresa al que pertenece el grafo (GET /clients). Sin él,
 * el nodo es de la empresa entera (normas, plantillas...). Que exista en la
 * empresa del token lo revisa el servicio.
 */
const clienteId = z.uuid('Cliente no válido').optional();

// --- GET /grafos/red --------------------------------------------------------

export const esquemaFiltroRed = z.strictObject({
  clienteId: clienteId.meta({
    description:
      'Vista local: solo los nodos de ese cliente (sin él, toda la empresa)',
  }),
  nodoCentralId: z.uuid('Nodo no válido').optional(),
  profundidad: z.coerce
    .number()
    .int('Número entero')
    .min(1, 'Al menos 1')
    .max(MAXIMOS_GRAFO.profundidad, `Máximo ${MAXIMOS_GRAFO.profundidad}`)
    .default(2),
  // "persona,riesgo": se aceptan espacios y se ignoran las comas de más.
  tipos: z
    .string()
    .transform((valor) =>
      valor
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    )
    .pipe(
      z
        .array(z.enum(TIPOS_NODO, 'Tipo no válido'))
        .min(1, 'Elige al menos un tipo'),
    )
    .optional(),
  limite: z.coerce
    .number()
    .int('Número entero')
    .min(1, 'Al menos 1')
    .max(MAXIMOS_GRAFO.limiteRed, `Máximo ${MAXIMOS_GRAFO.limiteRed}`)
    .default(100),
});
export type FiltroRed = z.output<typeof esquemaFiltroRed>;

// --- POST /grafos/nodos -----------------------------------------------------

export const esquemaNuevoNodo = z.strictObject({
  tipo: z.enum(TIPOS_NODO),
  etiqueta: texto(LARGO_ETIQUETA).meta({ example: 'María Pérez' }),
  descripcion: texto(MAXIMOS_GRAFO.descripcion).optional(),
  metadatos: metadatos.optional(),
  referenciaId: z
    .uuid('Referencia no válida')
    .optional()
    .meta({ description: 'Documento o caso al que corresponde el nodo' }),
  clienteId: clienteId.meta({
    description: 'Cliente dueño del nodo; sin él, el nodo es de la empresa',
  }),
});
export type DatosNuevoNodo = z.output<typeof esquemaNuevoNodo>;

// --- POST /grafos/aristas ---------------------------------------------------

export const esquemaNuevaArista = z
  .strictObject({
    origenId: z.uuid('Nodo no válido'),
    destinoId: z.uuid('Nodo no válido'),
    relacion: z.enum(RELACIONES),
    peso: z.number().min(0).max(1_000).default(1),
    metadatos: metadatos.optional(),
  })
  .refine((a) => a.origenId !== a.destinoId, {
    error: 'Un nodo no se relaciona consigo mismo',
    path: ['destinoId'],
  });
export type DatosNuevaArista = z.output<typeof esquemaNuevaArista>;

// --- POST /grafos/generar-desde-analisis ------------------------------------

const parte = z.union([
  texto(LARGO_ETIQUETA),
  // Lo que devuelve POST /ia/analizar-documento: { nombre, rol }.
  z.object({
    nombre: texto(LARGO_ETIQUETA),
    rol: z.string().trim().max(100).optional(),
  }),
]);

export const esquemaGenerarDesdeAnalisis = z.strictObject({
  tituloDocumento: texto(LARGO_ETIQUETA).meta({
    example: 'Contrato de arrendamiento — Quito 2027',
  }),
  documentoId: z.uuid('Documento no válido').optional(),
  clienteId: clienteId.meta({
    description: 'Cliente del documento: todo el subgrafo queda a su nombre',
  }),
  // No estricto: se puede mandar la respuesta de /ia/analizar-documento tal
  // cual; lo que no se usa (recomendaciones, advertenciaLegal,
  // tokensUsados) se ignora.
  analisis: z.object({
    resumen: texto(MAXIMOS_GRAFO.descripcion),
    partes: z.array(parte).max(MAXIMOS_GRAFO.partes).default([]),
    fechasClave: z
      .array(
        z.object({
          fecha: texto(100),
          descripcion: texto(MAXIMOS_GRAFO.textoAnalisis),
        }),
      )
      .max(MAXIMOS_GRAFO.fechasClave)
      .default([]),
    riesgos: z
      .array(
        z.object({
          nivel: z.string().trim().max(20).optional(),
          descripcion: texto(MAXIMOS_GRAFO.textoAnalisis),
        }),
      )
      .max(MAXIMOS_GRAFO.riesgos)
      .default([]),
  }),
});
export type DatosGenerarDesdeAnalisis = z.output<
  typeof esquemaGenerarDesdeAnalisis
>;

// --- Respuestas -------------------------------------------------------------

const fecha = z.iso.datetime();

export const esquemaNodo = z.object({
  id: z.uuid(),
  tipo: z.enum(TIPOS_NODO),
  etiqueta: z.string(),
  descripcion: z.string().nullable(),
  metadatos: z.record(z.string(), z.unknown()).nullable(),
  referenciaId: z.uuid().nullable(),
  clienteId: z
    .uuid()
    .nullable()
    .meta({ description: 'null si el nodo es de la empresa entera' }),
  creadoEn: fecha,
  actualizadoEn: fecha,
});
export type NodoRespuesta = z.output<typeof esquemaNodo>;

export const esquemaArista = z.object({
  id: z.uuid(),
  origenId: z.uuid(),
  destinoId: z.uuid(),
  relacion: z.enum(RELACIONES),
  peso: z.number(),
  metadatos: z.record(z.string(), z.unknown()).nullable(),
  creadoEn: fecha,
});
export type AristaRespuesta = z.output<typeof esquemaArista>;

export const esquemaRespuestaRed = z.object({
  nodos: z.array(
    esquemaNodo.extend({
      nivel: z.number().int().nullable().meta({
        description:
          'Saltos desde el nodo central (0 = el central); null sin nodo central',
      }),
    }),
  ),
  aristas: z.array(esquemaArista),
  totalNodos: z.number().int(),
  totalAristas: z.number().int(),
  truncado: z.boolean().meta({
    description: 'true si había más nodos que el límite pedido',
  }),
});
export type RespuestaRed = z.output<typeof esquemaRespuestaRed>;

export const esquemaRespuestaNodo = z.object({
  nodo: esquemaNodo,
  creado: z.boolean().meta({ description: 'false si ya existía (200)' }),
});

export const esquemaRespuestaArista = z.object({
  arista: esquemaArista,
  creada: z.boolean().meta({ description: 'false si ya existía (200)' }),
});

export const esquemaRespuestaEliminar = z.object({
  id: z.uuid(),
  eliminado: z.literal(true),
  aristasEliminadas: z.number().int(),
});
export type RespuestaEliminar = z.output<typeof esquemaRespuestaEliminar>;

export const esquemaRespuestaGenerar = z.object({
  documento: esquemaNodo,
  nodos: z.array(esquemaNodo),
  aristas: z.array(esquemaArista),
  totalNodos: z.number().int(),
  totalAristas: z.number().int(),
  nodosCreados: z.number().int(),
  aristasCreadas: z.number().int(),
});
export type RespuestaGenerar = z.output<typeof esquemaRespuestaGenerar>;
