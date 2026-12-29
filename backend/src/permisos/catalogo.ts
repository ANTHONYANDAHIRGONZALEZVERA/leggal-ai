import type { NivelPermiso } from '../generated/prisma/enums';

// Única fuente de los módulos y de los roles base: la usan el seed (B08), el
// guard de permisos (adelanto de B43) y las pruebas. Viene de la tabla "Roles y permisos"
// del plan de las semanas 1 y 2 y de la pantalla "Permisos por rol".

/** Los 8 módulos de "Permisos por rol", en el orden en que se muestran. */
export const MODULOS = [
  { clave: 'casos', nombre: 'Casos' },
  { clave: 'clientes', nombre: 'Clientes' },
  { clave: 'documentos', nombre: 'Documentos' },
  { clave: 'actividades', nombre: 'Actividades' },
  { clave: 'asistente_ia', nombre: 'Asistente IA' },
  { clave: 'aprobar_ia', nombre: 'Aprobar respuestas IA' },
  { clave: 'administracion', nombre: 'Administración' },
  { clave: 'auditoria', nombre: 'Auditoría' },
] as const;

export type ModuloClave = (typeof MODULOS)[number]['clave'];

export type ClaveRolBase =
  'administrador' | 'abogado' | 'asistente_legal' | 'contador' | 'solo_lectura';

export interface RolBase {
  clave: ClaveRolBase;
  nombre: string;
  permisos: Record<ModuloClave, NivelPermiso>;
}

/**
 * Los cinco roles que recibe cada empresa al crearse. Después el
 * administrador puede ajustar los niveles (B44), salvo las dos reglas duras
 * de abajo.
 */
export const ROLES_BASE: readonly RolBase[] = [
  {
    clave: 'administrador',
    nombre: 'Administrador',
    permisos: {
      casos: 'editar',
      clientes: 'editar',
      documentos: 'editar',
      actividades: 'editar',
      asistente_ia: 'editar',
      aprobar_ia: 'editar',
      administracion: 'editar',
      auditoria: 'ver',
    },
  },
  {
    clave: 'abogado',
    nombre: 'Abogado/a',
    permisos: {
      casos: 'editar',
      clientes: 'editar',
      documentos: 'editar',
      actividades: 'editar',
      asistente_ia: 'editar',
      aprobar_ia: 'editar',
      administracion: 'ninguno',
      auditoria: 'ninguno',
    },
  },
  {
    clave: 'asistente_legal',
    nombre: 'Asistente legal',
    permisos: {
      casos: 'editar',
      clientes: 'editar',
      documentos: 'editar',
      actividades: 'editar',
      asistente_ia: 'editar',
      aprobar_ia: 'ninguno',
      administracion: 'ninguno',
      auditoria: 'ninguno',
    },
  },
  {
    clave: 'contador',
    nombre: 'Contador/a',
    permisos: {
      casos: 'ver',
      clientes: 'ver',
      documentos: 'ver',
      actividades: 'ver',
      asistente_ia: 'ninguno',
      aprobar_ia: 'ninguno',
      administracion: 'ninguno',
      auditoria: 'ninguno',
    },
  },
  {
    clave: 'solo_lectura',
    nombre: 'Solo lectura',
    permisos: {
      casos: 'ver',
      clientes: 'ver',
      documentos: 'ver',
      actividades: 'ver',
      asistente_ia: 'ninguno',
      aprobar_ia: 'ninguno',
      administracion: 'ninguno',
      auditoria: 'ninguno',
    },
  },
];

/**
 * Regla de negocio: solo un abogado o un administrador revisa y aprueba lo
 * que responde la IA, porque firma con su responsabilidad profesional. Para
 * cualquier otro rol (también los que cree la empresa) queda bloqueado.
 */
export const ROLES_QUE_APRUEBAN_IA: readonly ClaveRolBase[] = [
  'administrador',
  'abogado',
];

export const puedeAprobarIa = (claveRol: string | null): boolean =>
  ROLES_QUE_APRUEBAN_IA.some((clave) => clave === claveRol);

/** "editar" incluye "ver"; "ninguno" no alcanza para nada. */
const RANGO: Record<NivelPermiso, number> = { ninguno: 0, ver: 1, editar: 2 };

export const alcanzaNivel = (
  tiene: NivelPermiso,
  exige: Exclude<NivelPermiso, 'ninguno'>,
): boolean => RANGO[tiene] >= RANGO[exige];

const TODOS_LOS_NIVELES: readonly NivelPermiso[] = ['ninguno', 'ver', 'editar'];

/**
 * Niveles que se pueden elegir para un rol en un módulo de "Permisos por rol"
 * (B44). Son las reglas que no se pueden romper desde la app:
 *
 * - Administrador siempre "editar" en Administración: si no, la empresa
 *   podría quedarse sin nadie que la administre.
 * - "Aprobar respuestas IA" solo para Administrador y Abogado/a (para los
 *   demás, incluidos los roles que cree la empresa, queda en "ninguno").
 * - Auditoría solo "ver" o "ninguno": la bitácora es de solo inserción.
 *
 * La app usa esta lista para mostrar las opciones bloqueadas, y el backend
 * para rechazar lo demás.
 */
export function nivelesPermitidos(
  claveRol: string | null,
  modulo: ModuloClave,
): readonly NivelPermiso[] {
  if (modulo === 'administracion' && claveRol === 'administrador') {
    return ['editar'];
  }
  if (modulo === 'aprobar_ia' && !puedeAprobarIa(claveRol)) {
    return ['ninguno'];
  }
  if (modulo === 'auditoria') return ['ninguno', 'ver'];
  return TODOS_LOS_NIVELES;
}

/** Por qué no se permite ese nivel, o null si se permite. */
export function problemaPermiso(
  claveRol: string | null,
  modulo: ModuloClave,
  nivel: NivelPermiso,
): string | null {
  if (nivelesPermitidos(claveRol, modulo).includes(nivel)) return null;
  if (modulo === 'administracion') {
    return 'El Administrador siempre puede editar la Administración';
  }
  if (modulo === 'aprobar_ia') {
    return 'Solo Abogado/a y Administrador pueden aprobar respuestas de la IA';
  }
  return 'La bitácora es de solo lectura: elige Ver o Ninguno';
}
