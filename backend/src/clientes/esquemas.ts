import { z } from '../comun/validacion/zod-es';
import { cedulaValida, problemaRuc } from '../empresas/ruc';

// Clientes, versión mínima (contrato: docs/api/clientes.md): lo que hace
// falta para separar el grafo por cliente. Los cuerpos son estrictos.

export const TIPOS_CLIENTE = ['persona', 'empresa'] as const;

const nombre = z
  .string('Escribe el nombre del cliente')
  .trim()
  .min(2, 'Escribe el nombre del cliente')
  .max(120, 'Máximo 120 caracteres')
  .regex(/\p{L}/u, 'Escribe el nombre del cliente')
  .meta({ example: 'María Pérez Ruiz' });

const identificacion = z
  .string('Escribe la cédula o el RUC')
  .trim()
  .meta({ description: 'Cédula (persona, 10 dígitos) o RUC (empresa, 13)' });

/** POST /clients. Persona: cédula con su dígito verificador; empresa: RUC. */
export const esquemaNuevoCliente = z
  .strictObject({
    tipo: z.enum(TIPOS_CLIENTE, 'Elige persona o empresa'),
    nombre,
    identificacion,
  })
  .superRefine((datos, ctx) => {
    const problema =
      datos.tipo === 'persona'
        ? cedulaValida(datos.identificacion)
          ? null
          : 'La cédula no es válida'
        : problemaRuc(datos.identificacion);
    if (problema) {
      ctx.addIssue({
        code: 'custom',
        message: problema,
        path: ['identificacion'],
      });
    }
  });
export type DatosNuevoCliente = z.output<typeof esquemaNuevoCliente>;

/** GET /clients */
export const esquemaFiltroClientes = z.strictObject({
  q: z
    .string()
    .trim()
    .max(80, 'Máximo 80 caracteres')
    .optional()
    .meta({ description: 'Busca en el nombre o la identificación' }),
});
export type FiltroClientes = z.output<typeof esquemaFiltroClientes>;

export const esquemaCliente = z.object({
  id: z.uuid(),
  tipo: z.enum(TIPOS_CLIENTE),
  nombre: z.string(),
  identificacion: z.string(),
  creadoPor: z
    .object({ id: z.uuid(), nombre: z.string() })
    .nullable()
    .meta({ description: 'null si la cuenta ya no existe' }),
  creadoEn: z.iso.datetime(),
});
export type ClienteRespuesta = z.output<typeof esquemaCliente>;

export const esquemaRespuestaCliente = z.object({ cliente: esquemaCliente });
export const esquemaListaClientes = z.object({
  clientes: z.array(esquemaCliente),
});
