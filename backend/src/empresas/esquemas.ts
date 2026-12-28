import { esquemaRespuestaSesion } from '../auth/esquemas';
import type { TamanoEquipo } from '../generated/prisma/enums';
import { MODULOS, type ModuloClave } from '../permisos/catalogo';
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

// Reglas compartidas por POST /tenants (B35) y PATCH /tenants/:id (B42).
const razonSocial = z
  .string()
  .trim()
  .min(3, 'Ingresa la razón social')
  .max(120, 'Máximo 120 caracteres')
  .regex(/[\p{L}\d]/u, 'Ingresa la razón social');

const ruc = z
  .string()
  .trim()
  .superRefine((ruc, ctx) => {
    const problema = problemaRuc(ruc);
    if (problema) ctx.addIssue({ code: 'custom', message: problema });
  });

// B35, POST /tenants: una empresa o el espacio personal, según "tipo".
export const esquemaNuevaEmpresa = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('empresa'),
    razonSocial,
    ruc,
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

// ---------------------------------------------------------------------------
// Miembros (B41) y datos de la empresa (B42).
// ---------------------------------------------------------------------------

// B41, GET /members: filtros de la lista. Todos opcionales.
export const esquemaFiltroMiembros = z.strictObject({
  q: z
    .string()
    .trim()
    .max(80, 'Máximo 80 caracteres')
    // "@andrea" busca el @usuario: la arroba no forma parte de lo guardado.
    .transform((texto) => texto.replace(/^@/, '').trim() || undefined)
    .optional()
    .meta({ description: 'Busca en el nombre, el @usuario y el correo' }),
  rolId: z.uuid('Elige un rol de tu empresa').optional(),
  estado: z.enum(['activa', 'suspendida']).optional(),
});

export type FiltroMiembros = z.output<typeof esquemaFiltroMiembros>;

// B41, PATCH /members/:id: por ahora solo el rol.
export const esquemaCambioMiembro = z.strictObject({
  rolId: z.uuid('Elige un rol de tu empresa'),
});

export type DatosCambioMiembro = z.output<typeof esquemaCambioMiembro>;

// B41, POST /members/:id/suspend: el motivo es opcional y también se puede
// llamar sin cuerpo. Un motivo vacío o solo con espacios cuenta como ninguno.
export const esquemaSuspension = z
  .strictObject({
    motivo: z
      .string('Escribe el motivo como texto')
      .trim()
      .max(500, 'El motivo puede tener hasta 500 caracteres')
      .transform((motivo) => motivo || undefined)
      .optional()
      .meta({
        description:
          'Por qué se suspende. Queda solo en la bitácora (membresia.suspender), no se le muestra a la persona.',
        example: 'Licencia sin goce de sueldo',
      }),
  })
  .optional()
  .transform((datos) => ({ motivo: datos?.motivo }));

export type DatosSuspension = z.output<typeof esquemaSuspension>;

// B42, PATCH /tenants/:id: al menos uno de los dos.
export const esquemaEditarEmpresa = z
  .strictObject({ razonSocial: razonSocial.optional(), ruc: ruc.optional() })
  .refine(
    (datos) => datos.razonSocial !== undefined || datos.ruc !== undefined,
    {
      error: 'Envía la razón social o el RUC',
    },
  );

export type DatosEditarEmpresa = z.output<typeof esquemaEditarEmpresa>;

export const esquemaMiembro = z.object({
  id: z.uuid().meta({ description: 'id de la membresía' }),
  usuario: z.object({
    id: z.uuid(),
    nombre: z.string(),
    nombreVisible: z.string().nullable(),
    nombreUsuario: z.string().nullable(),
    correo: z.string(),
  }),
  rol: esquemaRolEmpresa,
  estado: z.enum(['activa', 'suspendida']),
  origen: z.enum(['creador', 'codigo', 'dominio']),
  esYo: z.boolean().meta({ description: 'true si es quien hace la petición' }),
  miembroDesde: z.iso.datetime().meta({
    description: 'Cuándo entró (aprobación, acceso inmediato o creación)',
  }),
});

export const esquemaDetalleMiembro = z.object({
  miembro: esquemaMiembro.extend({
    aprobadoPor: z
      .object({ id: z.uuid(), nombre: z.string() })
      .nullable()
      .meta({ description: 'null si la creó o entró con acceso inmediato' }),
    actualizadoEn: z.iso.datetime(),
  }),
});

export const esquemaListaMiembros = z.object({
  miembros: z.array(esquemaMiembro),
});

export const esquemaDatosEmpresa = z.object({
  empresa: esquemaEmpresaResumen.extend({
    nombre: z.string().meta({ description: 'La razón social' }),
    tipo: z.enum(['empresa', 'personal']),
    ruc: z.string().nullable(),
    tamanoEquipo: z.enum(['1-5', '6-20', '21-50', '50+']).nullable(),
    plan: z.string(),
    creadaEn: z.iso.datetime(),
  }),
});

export const esquemaResumenAdministracion = z.object({
  resumen: z.object({
    miembrosActivos: z.int(),
    miembrosSuspendidos: z.int(),
    solicitudesPendientes: z.int(),
    codigosVigentes: z.int(),
  }),
});

export type Miembro = z.infer<typeof esquemaMiembro>;
export type DetalleMiembro = z.infer<typeof esquemaDetalleMiembro>['miembro'];
export type DatosEmpresa = z.infer<typeof esquemaDatosEmpresa>['empresa'];
export type ResumenAdministracion = z.infer<
  typeof esquemaResumenAdministracion
>['resumen'];

// ---------------------------------------------------------------------------
// Permisos por rol (B44).
// ---------------------------------------------------------------------------

const esquemaNivel = z.enum(['ninguno', 'ver', 'editar'], {
  error: 'Elige Ninguno, Ver o Editar',
});

// PATCH /roles/:id/permissions: solo los módulos que cambian. Un módulo que
// no existe responde 400 en su nombre.
export const esquemaCambioPermisos = z.strictObject({
  permisos: z
    .strictObject(
      Object.fromEntries(
        MODULOS.map(({ clave }) => [clave, esquemaNivel.optional()]),
      ) as Record<ModuloClave, z.ZodOptional<typeof esquemaNivel>>,
    )
    .refine((permisos) => Object.keys(permisos).length > 0, {
      error: 'Cambia al menos un módulo',
    }),
});

export type DatosCambioPermisos = z.output<typeof esquemaCambioPermisos>;

export const esquemaPermisoModulo = z.object({
  modulo: z.enum(
    MODULOS.map((m) => m.clave) as [ModuloClave, ...ModuloClave[]],
  ),
  nombre: z.string().meta({ example: 'Casos' }),
  nivel: esquemaNivel,
  niveles: z.array(esquemaNivel).meta({
    description:
      'Niveles que se pueden elegir. Si es uno solo, la app lo muestra bloqueado.',
  }),
});

export const esquemaRolConPermisos = esquemaRolEmpresa.extend({
  esSistema: z.boolean().meta({
    description: 'Uno de los cinco roles base (no se puede borrar)',
  }),
  miembros: z.int().meta({ description: 'Miembros activos y suspendidos' }),
  permisos: z.array(esquemaPermisoModulo).meta({
    description: 'Los 8 módulos, en el orden de la pantalla',
  }),
});

export const esquemaListaRoles = z.object({
  roles: z.array(esquemaRolConPermisos),
});

export const esquemaRolRespuesta = z.object({ rol: esquemaRolConPermisos });

export type RolConPermisos = z.infer<typeof esquemaRolConPermisos>;
