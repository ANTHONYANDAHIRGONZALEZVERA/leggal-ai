import { z } from '../comun/validacion/zod-es';

// Respuestas de /tasks (contrato: docs/api/tareas.md). Solo para Swagger y
// para tipar: estas rutas no reciben cuerpo.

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
  estructura: z
    .object({
      trigger: z.boolean(),
      indice: z.boolean(),
      diccionario: z.boolean(),
    })
    .meta({
      description:
        'Revisión global: trigger, índice y diccionario en español de PostgreSQL',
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
    .meta({ description: 'Solo la empresa del token' }),
});
export type RespuestaSincronizarRag = z.output<
  typeof esquemaRespuestaSincronizarRag
>;
