import { t } from '@lingui/core/macro';
import { z } from 'zod';

import { esquemaUsuario } from './usuario';

// Paso 1/5 "¿Cómo te llamamos?".
export const esquemaPerfil = z.object({
  nombre: z.string().trim().min(3, { error: () => t`Ingresa tu nombre` }).max(80, { error: () => t`Máximo 80 caracteres` }),
  usuario: esquemaUsuario,
});

export type DatosPerfil = z.input<typeof esquemaPerfil>;
export type PerfilValidado = z.output<typeof esquemaPerfil>;

// Paso 2/5 "¿En qué área te desempeñas?". Los valores son los que se envían
// al servidor al final del onboarding (F31); los títulos son lo que se ve.
export const ROLES = [
  { valor: 'abogado', get titulo() { return t`Abogado/a`; } },
  { valor: 'asistente_legal', get titulo() { return t`Asistente legal`; } },
  { valor: 'contador', get titulo() { return t`Contador/a`; } },
  { valor: 'gerente', get titulo() { return t`Gerente / Admin.`; } },
  { valor: 'estudiante', get titulo() { return t`Estudiante`; } },
  { valor: 'otro', get titulo() { return t`Otro`; } },
] as const;

export const MATERIAS = [
  { valor: 'laboral', get titulo() { return t`Laboral`; } },
  { valor: 'civil', get titulo() { return t`Civil`; } },
  { valor: 'penal', get titulo() { return t`Penal`; } },
  { valor: 'tributario', get titulo() { return t`Tributario`; } },
  { valor: 'societario', get titulo() { return t`Societario`; } },
  { valor: 'familia', get titulo() { return t`Familia`; } },
  { valor: 'administrativo', get titulo() { return t`Administrativo`; } },
  { valor: 'constitucional', get titulo() { return t`Constitucional`; } },
  { valor: 'propiedad_intelectual', get titulo() { return t`Propiedad intelectual`; } },
] as const;

export type Rol = (typeof ROLES)[number]['valor'];
export type Materia = (typeof MATERIAS)[number]['valor'];

const valores = <T extends readonly { valor: string }[]>(lista: T) =>
  lista.map(({ valor }) => valor) as [T[number]['valor'], ...T[number]['valor'][]];

/** Largo máximo de la matrícula (también limita lo que se puede escribir). */
export const LARGO_MAX_MATRICULA = 30;

/**
 * Revisa la matrícula escrita. Vacía es válida (es opcional). El formato del
 * Foro de Abogados varía por provincia y año, así que no se exige uno exacto:
 * letras, números, espacios, puntos, guiones o barras, y al menos un número.
 */
export function problemaMatricula(matricula: string): string | null {
  if (!matricula) return null;
  if (matricula.length > LARGO_MAX_MATRICULA) return t`Máximo ${LARGO_MAX_MATRICULA} caracteres`;
  if (!/^[A-Za-z0-9 ./-]+$/.test(matricula)) return t`Usa solo letras, números, puntos, guiones o barras`;
  if (matricula.length < 3 || !/[0-9]/.test(matricula)) return t`Revisa tu matrícula: debe tener al menos 3 caracteres y un número`;
  return null;
}

// El rol es obligatorio; las materias no (un estudiante puede no tener). La
// matrícula solo se revisa y se guarda si el rol es abogado: si la persona la
// escribió y luego cambió de rol, el campo se oculta y no debe bloquearla.
export const esquemaArea = z
  .object({
    rol: z.enum(valores(ROLES), { error: () => t`Elige tu rol` }),
    materias: z.array(z.enum(valores(MATERIAS))),
    matricula: z.string().trim(),
  })
  .superRefine(({ rol, matricula }, ctx) => {
    const problema = rol === 'abogado' ? problemaMatricula(matricula) : null;
    if (problema) ctx.addIssue({ code: 'custom', path: ['matricula'], message: problema });
  })
  .transform(({ rol, materias, matricula }) => ({
    rol,
    // Sin repetidas y en el orden de la lista, para enviar siempre lo mismo.
    materias: MATERIAS.map(({ valor }) => valor).filter((valor) => materias.includes(valor)),
    matricula: rol === 'abogado' && matricula ? matricula.toUpperCase() : null,
  }));

export type DatosArea = z.input<typeof esquemaArea>;
export type AreaValidada = z.output<typeof esquemaArea>;

// Paso 3/5 "¿Cómo vas a trabajar?". El valor se envía al final (B34). Con
// "personal" el backend crea una empresa de un solo miembro (B35) y se salta
// el 4/5; con "colaborativo" sigue al 4/5 para unirse o crear una empresa.
export const MODOS = ['personal', 'colaborativo'] as const;
export type Modo = (typeof MODOS)[number];

export const esquemaModo = z.object({
  modo: z.enum(MODOS, { error: () => t`Elige cómo vas a trabajar` }),
});

export type DatosModo = z.input<typeof esquemaModo>;
export type ModoValidado = z.output<typeof esquemaModo>;

// Paso 5/5 "¿Para qué usarás Leggal AI?". Se envía al final con todo (B34).
export const USOS = [
  { valor: 'resumir_documentos', get titulo() { return t`Resumir documentos`; } },
  { valor: 'controlar_plazos', get titulo() { return t`Controlar plazos`; } },
  { valor: 'organizar_casos', get titulo() { return t`Organizar casos`; } },
  { valor: 'consultar_normativa', get titulo() { return t`Consultar normativa`; } },
  { valor: 'redactar_escritos', get titulo() { return t`Redactar escritos`; } },
  { valor: 'informes_clientes', get titulo() { return t`Informes a clientes`; } },
] as const;
export type Uso = (typeof USOS)[number]['valor'];

export const CANALES = [
  { valor: 'texto', get titulo() { return t`Texto`; } },
  { valor: 'voz', get titulo() { return t`Voz`; } },
  { valor: 'ambos', get titulo() { return t`Ambos`; } },
] as const;
export type Canal = (typeof CANALES)[number]['valor'];

// Al menos un uso: así el asistente sabe por dónde empezar. Las notificaciones
// son preferencias: si están activas, la app ya pidió el permiso del sistema.
export const esquemaPreferencias = z
  .object({
    usos: z.array(z.enum(valores(USOS))).min(1, { error: () => t`Elige al menos un uso` }),
    canal: z.enum(valores(CANALES), { error: () => t`Elige cómo hablarás con el asistente` }),
    notificaciones: z.object({ plazos: z.boolean(), resumenDiario: z.boolean() }),
  })
  .transform(({ usos, ...resto }) => ({
    ...resto,
    // Sin repetidos y en el orden de la lista, para enviar siempre lo mismo.
    usos: USOS.map(({ valor }) => valor).filter((valor) => usos.includes(valor)),
  }));

export type DatosPreferencias = z.input<typeof esquemaPreferencias>;
export type PreferenciasValidadas = z.output<typeof esquemaPreferencias>;
