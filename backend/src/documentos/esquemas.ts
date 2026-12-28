import { z } from '../comun/validacion/zod-es';

// Cuerpos y respuestas de /documents (contrato: docs/api/documentos.md).

export const TIPOS_ARCHIVO = ['pdf', 'docx', 'imagen'] as const;
export const ESTADOS_DOCUMENTO = [
  'sin_analizar',
  'pendiente',
  'analizado',
] as const;

const nombre = z
  .string('Escribe el nombre del archivo')
  .trim()
  .min(1, 'Escribe el nombre del archivo')
  .max(255, 'El nombre puede tener hasta 255 caracteres')
  .meta({ example: 'Contrato de arrendamiento.pdf' });

const tipo = z
  .enum(TIPOS_ARCHIVO, 'Sube un PDF, un DOCX o una imagen JPG o PNG')
  .meta({ description: 'imagen: JPG o PNG (la extensión sale del nombre)' });

// El tope de 10 MB no va aquí: pasarse responde 413 ARCHIVO_MUY_GRANDE, no
// 400 VALIDACION (lo revisa el servicio con exigirTamano).
const tamano = z
  .number('Indica el tamaño del archivo en bytes')
  .int('El tamaño es un número entero de bytes')
  .positive('El archivo está vacío')
  .meta({ description: 'Bytes. Máximo 10 MB (10485760)', example: 245760 });

const casoId = z
  .uuid('Elige un caso de tu empresa')
  .nullable()
  .default(null)
  .meta({ description: 'Caso al que se vincula (opcional)' });

/** POST /documents/upload-url */
export const esquemaPedidoSubida = z.strictObject({ nombre, tipo, tamano });
export type DatosPedidoSubida = z.output<typeof esquemaPedidoSubida>;

/** POST /documents: registra el archivo ya subido con la URL firmada. */
export const esquemaNuevoDocumento = z.strictObject({
  nombre,
  tipo,
  tamano,
  clave: z
    .string('Sube el archivo antes de registrarlo')
    .min(1, 'Sube el archivo antes de registrarlo')
    .max(200)
    .meta({ description: 'La que devolvió POST /documents/upload-url' }),
  casoId,
});
export type DatosNuevoDocumento = z.output<typeof esquemaNuevoDocumento>;

/** GET /documents */
export const esquemaFiltroDocumentos = z.strictObject({
  casoId: z.uuid('Caso no válido').optional(),
  estado: z.enum(ESTADOS_DOCUMENTO, 'Estado no válido').optional(),
});
export type FiltroDocumentos = z.output<typeof esquemaFiltroDocumentos>;

/** Máximos de la revisión. */
export const MAXIMOS_REVISION = { datos: 50, valor: 2_000 } as const;

/** PATCH /documents/:id/review */
export const esquemaRevision = z.strictObject({
  datos: z
    .array(
      z.strictObject({
        clave: z.string().trim().min(1).max(60),
        valor: z
          .string('Escribe el valor')
          .trim()
          .min(1, 'Ningún dato puede quedar vacío')
          .max(MAXIMOS_REVISION.valor, 'Máximo 2000 caracteres'),
      }),
    )
    .max(MAXIMOS_REVISION.datos)
    .meta({
      description:
        'Los valores aprobados (o corregidos) de los datos que extrajo la IA. Solo claves que ya están en el documento; las que no se mandan quedan como estaban',
    }),
  // Sin mandar: el caso queda como estaba. null: lo desvincula.
  casoId: z
    .uuid('Elige un caso de tu empresa')
    .nullable()
    .optional()
    .meta({ description: 'Caso al que se vincula. Sin mandar, no cambia' }),
});
export type DatosRevision = z.output<typeof esquemaRevision>;

// --- Respuestas.

const personaRef = z
  .object({ id: z.uuid(), nombre: z.string() })
  .nullable()
  .meta({ description: 'null si la cuenta ya no existe' });

export const esquemaDatoExtraido = z.object({
  clave: z.string().meta({ example: 'parte_1' }),
  titulo: z.string().meta({ example: 'Arrendador' }),
  valor: z.string().meta({ example: 'María Pérez' }),
});
export type DatoExtraido = z.output<typeof esquemaDatoExtraido>;

export const esquemaDocumentoResumen = z.object({
  id: z.uuid(),
  nombre: z.string(),
  tipo: z.enum(TIPOS_ARCHIVO),
  tamano: z.number().int().meta({ description: 'Bytes reales del archivo' }),
  paginas: z.number().int().nullable(),
  casoId: z.uuid().nullable(),
  estado: z.enum(ESTADOS_DOCUMENTO),
  subidoPor: personaRef,
  subidoEn: z.iso.datetime(),
});
export type DocumentoResumen = z.output<typeof esquemaDocumentoResumen>;

export const esquemaDocumento = esquemaDocumentoResumen.extend({
  resumen: z.string().nullable(),
  datos: z.array(esquemaDatoExtraido),
  riesgos: z.array(
    z.object({
      descripcion: z.string(),
      nivel: z.enum(['bajo', 'medio', 'alto']),
    }),
  ),
  recomendaciones: z.array(z.string()),
  advertenciaLegal: z
    .string()
    .nullable()
    .meta({ description: 'Solo si la IA ya lo analizó' }),
  analizadoEn: z.iso.datetime().nullable(),
  revisadoPor: personaRef,
  revisadoEn: z.iso.datetime().nullable(),
});
export type Documento = z.output<typeof esquemaDocumento>;

export const esquemaRespuestaDocumento = z.object({
  documento: esquemaDocumento,
});
export const esquemaListaDocumentos = z.object({
  documentos: z.array(esquemaDocumentoResumen),
});

export const esquemaUrlSubida = z.object({
  clave: z.string().meta({ description: 'Se manda después a POST /documents' }),
  url: z.url().meta({
    description:
      'PUT con el archivo tal cual (sin multipart). Dura 10 minutos y sirve una sola vez',
  }),
  cabeceras: z
    .record(z.string(), z.string())
    .meta({ description: 'Cabeceras que hay que mandar en el PUT' }),
  venceEn: z.iso.datetime(),
  tamanoMaximo: z.number().int().meta({
    description: 'Bytes que acepta la URL: los declarados (hasta 10 MB)',
  }),
});
export type UrlSubida = z.output<typeof esquemaUrlSubida>;
