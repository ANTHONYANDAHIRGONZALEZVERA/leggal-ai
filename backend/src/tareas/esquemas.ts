import { z } from '../comun/validacion/zod-es';

// Cuerpo y respuestas de /tasks (contrato: docs/api/tareas.md).

export const ALCANCES_RAG = ['propio', 'empresa'] as const;
export type AlcanceRag = (typeof ALCANCES_RAG)[number];

// POST /tasks/rag/sincronizar. Sin cuerpo: "empresa" para quien tiene
// Administración en "editar" y "propio" para los demás. Quien no la tiene y
// pide "empresa" recibe "propio" (la respuesta dice cuál se usó).
export const esquemaSincronizarRag = z
  .strictObject({
    alcance: z
      .enum(ALCANCES_RAG, 'El alcance es "propio" o "empresa"')
      .optional()
      .meta({
        description:
          '"propio": los nodos que creó quien llama. "empresa": toda la empresa y la revisión global (solo Administración en "editar").',
      }),
  })
  .optional()
  .transform((datos) => ({ alcance: datos?.alcance }));

export type DatosSincronizarRag = z.output<typeof esquemaSincronizarRag>;

const tiposNodo = z.enum([
  'documento',
  'persona',
  'empresa',
  'clausula',
  'norma',
  'riesgo',
  'caso',
]);

export const esquemaRespuestaSincronizarRag = z.object({
  ejecutadoEn: z.iso.datetime(),
  duracionMs: z.number().int(),
  alcance: z.enum(ALCANCES_RAG).meta({
    description:
      'El que se usó: "propio" si quien llama no tiene Administración en "editar", aunque haya pedido "empresa"',
  }),
  estructura: z
    .object({
      trigger: z.boolean(),
      indice: z.boolean(),
      diccionario: z.boolean(),
    })
    .nullable()
    .meta({
      description:
        'Revisión global: trigger, índice y diccionario en español de PostgreSQL. null con alcance "propio"',
    }),
  empresa: z
    .object({
      nodos: z.number().int(),
      conDescripcion: z.number().int(),
      reindexados: z.number().int().meta({
        description:
          'Nodos sin texto de búsqueda que se rellenaron ahora (normalmente 0)',
      }),
      porTipo: z.array(z.object({ tipo: tiposNodo, nodos: z.number().int() })),
    })
    .meta({
      description:
        'Nodos del alcance, siempre de la empresa del token: todos ("empresa") o los que creó quien llama ("propio")',
    }),
});
export type RespuestaSincronizarRag = z.output<
  typeof esquemaRespuestaSincronizarRag
>;
