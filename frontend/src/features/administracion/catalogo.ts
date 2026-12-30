// Módulos, niveles y roles base de "Permisos por rol". Copia del catálogo del
// backend (backend/src/permisos/catalogo.ts, contrato docs/api/permisos.md):
// mismas claves, mismos nombres y las mismas dos reglas que no se pueden
// cambiar. Si el backend cambia, se cambia allá primero y después aquí.
// Los nombres de los módulos se traducen; los de los roles vienen del servidor
// y quedan en español.
import { t } from '@lingui/core/macro';

export const MODULOS = [
  { clave: 'casos', get nombre() { return t`Casos`; } },
  { clave: 'clientes', get nombre() { return t`Clientes`; } },
  { clave: 'documentos', get nombre() { return t`Documentos`; } },
  { clave: 'actividades', get nombre() { return t`Actividades`; } },
  { clave: 'asistente_ia', get nombre() { return t`Asistente IA`; } },
  { clave: 'aprobar_ia', get nombre() { return t`Aprobar respuestas IA`; } },
  { clave: 'administracion', get nombre() { return t`Administración`; } },
  { clave: 'auditoria', get nombre() { return t`Auditoría`; } },
] as const;

export type ClaveModulo = (typeof MODULOS)[number]['clave'];
export type Nivel = 'ninguno' | 'ver' | 'editar';
export type Permisos = Record<ClaveModulo, Nivel>;

export const ROLES = [
  { clave: 'administrador', nombre: 'Administrador' },
  { clave: 'abogado', nombre: 'Abogado/a' },
  { clave: 'asistente_legal', nombre: 'Asistente legal' },
  { clave: 'contador', nombre: 'Contador/a' },
  { clave: 'solo_lectura', nombre: 'Solo lectura' },
] as const;

export type ClaveRol = (typeof ROLES)[number]['clave'];
export type Rol = { clave: string; nombre: string };

const nivelesBase = (casos: Nivel, ia: Nivel, aprobar: Nivel, admin: Nivel, auditoria: Nivel): Permisos => ({
  casos,
  clientes: casos,
  documentos: casos,
  actividades: casos,
  asistente_ia: ia,
  aprobar_ia: aprobar,
  administracion: admin,
  auditoria,
});

/** Niveles con los que nace cada rol al crearse la empresa (tabla de docs/api/permisos.md). */
export const PERMISOS_BASE: Record<ClaveRol, Permisos> = {
  administrador: nivelesBase('editar', 'editar', 'editar', 'editar', 'ver'),
  abogado: nivelesBase('editar', 'editar', 'editar', 'ninguno', 'ninguno'),
  asistente_legal: nivelesBase('editar', 'editar', 'ninguno', 'ninguno', 'ninguno'),
  contador: nivelesBase('ver', 'ninguno', 'ninguno', 'ninguno', 'ninguno'),
  solo_lectura: nivelesBase('ver', 'ninguno', 'ninguno', 'ninguno', 'ninguno'),
};

/** Regla 1: solo un abogado o un administrador aprueba lo que responde la IA. */
export const puedeAprobarIa = (claveRol: string) => claveRol === 'administrador' || claveRol === 'abogado';

const RANGO: Record<Nivel, number> = { ninguno: 0, ver: 1, editar: 2 };

/** "editar" incluye "ver"; "ninguno" no alcanza para nada. */
export const alcanzaNivel = (tiene: Nivel, exige: Exclude<Nivel, 'ninguno'>) => RANGO[tiene] >= RANGO[exige];

/**
 * Qué niveles se pueden elegir para un rol en un módulo, en el orden del
 * diseño (Ver, Editar, Ninguno). Lo que no se puede queda bloqueado:
 * - "Aprobar respuestas IA" solo para Administrador y Abogado/a (regla 1).
 * - Administrador nunca baja de "Editar" en Administración (regla 2).
 * - Auditoría es de solo lectura: no tiene "Editar".
 */
export function nivelesPermitidos(claveRol: string, modulo: ClaveModulo): Nivel[] {
  if (modulo === 'aprobar_ia' && !puedeAprobarIa(claveRol)) return ['ninguno'];
  if (modulo === 'administracion' && claveRol === 'administrador') return ['editar'];
  if (modulo === 'auditoria') return ['ver', 'ninguno'];
  return ['ver', 'editar', 'ninguno'];
}

/** Lo que la persona puede hacer en cada módulo, en palabras ("No tienes permiso"). */
export function resumenPermisos(permisos: Permisos) {
  return MODULOS.map(({ clave, nombre }) => {
    const nivel = permisos[clave];
    return { clave, texto: nivel === 'ninguno' ? nombre : (ACCIONES[clave]?.[nivel] ?? `${nivel === 'editar' ? t`Ver y editar` : t`Ver`} ${nombre.toLowerCase()}`), puede: nivel !== 'ninguno' };
  });
}

// Donde "Editar" no significa editar (contrato docs/api/permisos.md).
const ACCIONES: Partial<Record<ClaveModulo, Partial<Record<Nivel, string>>>> = {
  asistente_ia: { get ver() { return t`Ver el asistente IA`; }, get editar() { return t`Usar el asistente IA`; } },
  aprobar_ia: {
    get ver() { return t`Ver respuestas de la IA por aprobar`; },
    get editar() { return t`Aprobar respuestas de la IA`; },
  },
  auditoria: { get ver() { return t`Ver la bitácora de auditoría`; } },
};
