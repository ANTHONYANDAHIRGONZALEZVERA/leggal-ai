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
