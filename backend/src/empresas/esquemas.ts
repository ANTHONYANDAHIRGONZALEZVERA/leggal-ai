import { esquemaRespuestaSesion } from '../auth/esquemas';
import type { TamanoEquipo } from '../generated/prisma/enums';
import { z } from '../comun/validacion/zod-es';
import { LARGO_CODIGO, normalizarCodigo } from './codigo-invitacion';
import { problemaRuc } from './ruc';

// Esquemas del contrato de empresas (docs/api/empresas.md). Son estrictos: un
// campo de más (por ejemplo un tenantId) responde 400 VALIDACION.

/** Cómo viaja el tamaño en la API ↔ cómo se guarda (Prisma no acepta "1-5"). */
export const TAMANOS_EQUIPO = {
  '1-5': 'de_1_a_5',
  '6-20': 'de_6_a_20',
  '21-50': 'de_21_a_50',
  '50+': 'mas_de_50',
} as const satisfies Record<string, TamanoEquipo>;

const tamanos = Object.keys(TAMANOS_EQUIPO) as [
  keyof typeof TAMANOS_EQUIPO,
  ...(keyof typeof TAMANOS_EQUIPO)[],
];

// B35, POST /tenants: una empresa o el espacio personal, según "tipo".
export const esquemaNuevaEmpresa = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('empresa'),
    razonSocial: z
      .string()
      .trim()
      .min(3, 'Ingresa la razón social')
      .max(120, 'Máximo 120 caracteres')
      .regex(/[\p{L}\d]/u, 'Ingresa la razón social'),
    ruc: z
      .string()
      .trim()
      .superRefine((ruc, ctx) => {
        const problema = problemaRuc(ruc);
        if (problema) ctx.addIssue({ code: 'custom', message: problema });
      }),
    tamanoEquipo: z
      .enum(tamanos, { error: 'Elige el tamaño de tu equipo' })
      .transform((t) => TAMANOS_EQUIPO[t]),
  }),
  z.strictObject({ tipo: z.literal('personal') }),
]);

export type DatosNuevaEmpresa = z.output<typeof esquemaNuevaEmpresa>;

// B39: el código como lo escriba la persona; se normaliza aquí.
export const esquemaCodigo = z.strictObject({
  codigo: z
    .string()
    .max(20, 'Revisa el código')
    .transform(normalizarCodigo)
    .pipe(
      z.string().length(LARGO_CODIGO, 'El código tiene 6 letras o números'),
    ),
});

export type DatosCodigo = z.output<typeof esquemaCodigo>;

// Respuestas: sirven de tipo y de documentación en Swagger.

export const esquemaEmpresaResumen = z.object({
  id: z.uuid(),
  nombre: z.string(),
  verificada: z.boolean().meta({
    description: 'RUC confirmado contra el SRI (por ahora siempre false)',
  }),
});

export const esquemaRolAsignado = z.object({
  codigo: z.string().nullable().meta({
    description:
      'Clave del rol base (abogado, ...); null si lo creó la empresa',
    example: 'abogado',
  }),
  nombre: z.string().meta({ example: 'Abogado/a' }),
});

export const esquemaRespuestaEmpresaCreada = esquemaRespuestaSesion.extend({
  empresa: esquemaEmpresaResumen.extend({
    tipo: z.enum(['empresa', 'personal']),
  }),
});

export const esquemaVistaPrevia = z.object({
  empresa: esquemaEmpresaResumen,
  rol: esquemaRolAsignado,
  requiereAprobacion: z.boolean(),
});

export const esquemaSolicitud = z.object({
  id: z.uuid(),
  estado: z.enum(['en_espera', 'aprobada', 'rechazada', 'cancelada']),
  empresa: esquemaEmpresaResumen,
  rol: esquemaRolAsignado,
  creadaEn: z.iso.datetime(),
});

export const esquemaRespuestaCanje = z.object({
  solicitud: esquemaSolicitud,
  sesion: esquemaRespuestaSesion.nullable().meta({
    description:
      'Solo con acceso inmediato: la sesión nueva, con el tid de la empresa. null si espera aprobación.',
  }),
});

export const esquemaMisSolicitudes = z.object({
  solicitudes: z.array(esquemaSolicitud),
});

export type EmpresaResumen = z.infer<typeof esquemaEmpresaResumen>;
export type RolAsignado = z.infer<typeof esquemaRolAsignado>;
export type RespuestaEmpresaCreada = z.infer<
  typeof esquemaRespuestaEmpresaCreada
>;
export type VistaPrevia = z.infer<typeof esquemaVistaPrevia>;
export type Solicitud = z.infer<typeof esquemaSolicitud>;
export type RespuestaCanje = z.infer<typeof esquemaRespuestaCanje>;

// ---------------------------------------------------------------------------
// Administración de la empresa activa: códigos (B38) y solicitudes (B40).
// ---------------------------------------------------------------------------

const MAX_USOS = 1000;

// B38, POST /invitations. El tenant sale del token: el cuerpo no lo trae.
export const esquemaNuevoCodigo = z.strictObject({
  rolId: z.uuid('Elige un rol de tu empresa').meta({
    description: 'Rol que recibe quien entra con el código (de esta empresa)',
  }),
  requiereAprobacion: z.boolean().default(true).meta({
    description:
      'true: queda en "Solicitudes de acceso" hasta que un administrador la apruebe. false: entra en el momento.',
  }),
  usosMaximos: z
    .int('Ingresa un número entero')
    .min(1, 'Al menos 1 uso')
    .max(MAX_USOS, `Máximo ${MAX_USOS} usos`)
    .nullable()
    .default(null)
    .meta({ description: 'null o ausente = sin límite de usos' }),
  venceEn: z.iso
    .datetime({ offset: true, error: 'Fecha y hora ISO 8601' })
    .nullable()
    .default(null)
    .refine((fecha) => fecha === null || new Date(fecha) > new Date(), {
      error: 'La fecha de vencimiento ya pasó',
    })
    .transform((fecha) => (fecha === null ? null : new Date(fecha)))
    .meta({ description: 'null o ausente = no vence' }),
});

export type DatosNuevoCodigo = z.output<typeof esquemaNuevoCodigo>;

// B40, POST /join-requests/:id/approve. Sin cuerpo (o sin rolId) se aprueba
// con el rol del código que usó la persona.
export const esquemaAprobarSolicitud = z
  .strictObject({
    rolId: z.uuid('Elige un rol de tu empresa').optional().meta({
      description: 'Cambia el rol al aprobar. Ausente = el rol del código.',
    }),
  })
  .optional();

export type DatosAprobarSolicitud = z.output<typeof esquemaAprobarSolicitud>;

/** Un rol de la empresa como lo ve el administrador: con su id para elegirlo. */
export const esquemaRolEmpresa = esquemaRolAsignado.extend({ id: z.uuid() });

export const esquemaCodigoInvitacion = z.object({
  id: z.uuid(),
  rol: esquemaRolEmpresa,
  requiereAprobacion: z.boolean(),
  usosMaximos: z.int().nullable().meta({ description: 'null = sin límite' }),
  usos: z.int(),
  venceEn: z.iso.datetime().nullable().meta({ description: 'null = no vence' }),
  estado: z.enum(['vigente', 'revocado', 'vencido', 'agotado']),
  revocadoEn: z.iso.datetime().nullable(),
  creadoPor: z
    .object({ id: z.uuid(), nombre: z.string() })
    .nullable()
    .meta({ description: 'null si esa persona ya no existe' }),
  creadoEn: z.iso.datetime(),
});

export const esquemaCodigoCreado = z.object({
  invitacion: esquemaCodigoInvitacion.extend({
    codigo: z.string().meta({
      example: 'ACC-7K2',
      description:
        'El código en claro. Solo viene en esta respuesta: el servidor guarda su huella y no lo puede volver a mostrar.',
    }),
  }),
});

export const esquemaListaCodigos = z.object({
  invitaciones: z.array(esquemaCodigoInvitacion),
});

export const esquemaCodigoRevocado = z.object({
  invitacion: esquemaCodigoInvitacion,
});

export const esquemaSolicitudEmpresa = z.object({
  id: z.uuid().meta({ description: 'id de la membresía' }),
  estado: esquemaSolicitud.shape.estado,
  solicitante: z.object({
    id: z.uuid(),
    nombre: z.string(),
    nombreUsuario: z.string().nullable(),
    correo: z.string(),
  }),
  rol: esquemaRolEmpresa,
  origen: z.enum(['creador', 'codigo', 'dominio']).meta({
    description: 'Cómo pidió entrar (por ahora siempre "codigo")',
  }),
  creadaEn: z.iso.datetime(),
});

export const esquemaListaSolicitudesEmpresa = z.object({
  solicitudes: z.array(esquemaSolicitudEmpresa),
});

export const esquemaSolicitudDecidida = z.object({
  solicitud: esquemaSolicitudEmpresa,
});

export type RolEmpresa = z.infer<typeof esquemaRolEmpresa>;
export type CodigoInvitacion = z.infer<typeof esquemaCodigoInvitacion>;
export type CodigoCreado = z.infer<typeof esquemaCodigoCreado>;
export type SolicitudEmpresa = z.infer<typeof esquemaSolicitudEmpresa>;
