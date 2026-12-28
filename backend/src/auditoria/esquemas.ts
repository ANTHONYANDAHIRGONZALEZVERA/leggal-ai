import { z } from '../comun/validacion/zod-es';

// Esquemas de GET /audit (B46/B47, contrato: docs/api/auditoria.md).

export const LIMITE_MAXIMO = 100;

const plataformas = [
  'android',
  'ios',
  'windows',
  'macos',
  'linux',
  'chromeos',
  'desconocida',
] as const;

const fecha = z.iso
  .datetime({ offset: true, error: 'Fecha y hora ISO 8601' })
  .transform((texto) => new Date(texto));

export const esquemaFiltroAuditoria = z
  .strictObject({
    accion: z
      .string()
      .trim()
      // "membresia.suspender" (exacta), "membresia" o "membresia.*" (todas
      // las de esa entidad).
      .regex(/^[a-z_]+(\.([a-z_]+|\*))?$/, 'Acción no válida')
      .optional()
      .meta({
        description:
          'Exacta (membresia.suspender) o todas las de una entidad (membresia o membresia.*)',
      }),
    usuarioId: z
      .uuid('Usuario no válido')
      .optional()
      .meta({ description: 'Quién hizo la acción' }),
    desde: fecha.optional().meta({ description: 'Desde (incluida)' }),
    hasta: fecha.optional().meta({ description: 'Hasta (incluida)' }),
    plataforma: z
      .enum(plataformas)
      .optional()
      .meta({ description: 'detalle.dispositivo.plataforma' }),
    cliente: z
      .enum(['app', 'navegador', 'desconocido'])
      .optional()
      .meta({ description: 'detalle.dispositivo.cliente' }),
    limite: z.coerce
      .number()
      .int('Número entero')
      .min(1, 'Al menos 1')
      .max(LIMITE_MAXIMO, `Máximo ${LIMITE_MAXIMO}`)
      .default(50),
    cursor: z
      .string()
      .max(200)
      .optional()
      .meta({ description: 'El "siguiente" de la página anterior' }),
  })
  .refine((f) => !f.desde || !f.hasta || f.desde <= f.hasta, {
    error: 'La fecha final es anterior a la inicial',
    path: ['hasta'],
  });

export type FiltroAuditoria = z.output<typeof esquemaFiltroAuditoria>;

export const esquemaEvento = z.object({
  id: z.uuid(),
  accion: z.string().meta({ example: 'membresia.suspender' }),
  entidad: z
    .enum([
      'usuario',
      'empresa',
      'invitacion',
      'membresia',
      'rol',
      'consumo_ia',
      'nodo_grafo',
      'arista_grafo',
      'cliente',
    ])
    .nullable(),
  entidadId: z.uuid().nullable(),
  actor: z
    .object({ id: z.uuid(), nombre: z.string() })
    .nullable()
    .meta({ description: 'null si la persona ya no existe' }),
  dispositivo: z
    .record(z.string(), z.unknown())
    .nullable()
    .meta({ description: 'Ver docs/api/auth.md#objeto-dispositivo' }),
  detalle: z
    .record(z.string(), z.unknown())
    .meta({ description: 'Datos de la acción (sin el dispositivo)' }),
  ip: z.string().nullable(),
  creadoEn: z.iso.datetime(),
});

export const esquemaPaginaAuditoria = z.object({
  eventos: z.array(esquemaEvento),
  siguiente: z.string().nullable().meta({
    description: 'Cursor de la página siguiente; null si no hay más',
  }),
});

export type EventoApi = z.infer<typeof esquemaEvento>;
export type PaginaAuditoria = z.infer<typeof esquemaPaginaAuditoria>;
