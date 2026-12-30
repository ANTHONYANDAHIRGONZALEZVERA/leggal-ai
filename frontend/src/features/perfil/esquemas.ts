import { t } from '@lingui/core/macro';
import { z } from 'zod';

import { MATERIAS, problemaMatricula, ROLES } from '@/features/onboarding/esquemas';
import { esquemaUsuario } from '@/features/onboarding/usuario';

import type { CambioPerfil } from './contrato';

const valores = <T extends readonly { valor: string }[]>(lista: T) =>
  lista.map(({ valor }) => valor) as [T[number]['valor'], ...T[number]['valor'][]];

/** Teléfono opcional: dígitos con +, espacios o guiones; de 7 a 15 dígitos. */
export function problemaTelefono(telefono: string): string | null {
  if (!telefono) return null;
  if (!/^\+?[0-9 -]+$/.test(telefono)) return t`Usa solo números, espacios o guiones`;
  const digitos = telefono.replace(/\D/g, '').length;
  return digitos < 7 || digitos > 15 ? t`Revisa tu teléfono: entre 7 y 15 dígitos` : null;
}

// "Editar perfil": las mismas reglas que el onboarding (1/5 y 2/5) más el
// teléfono. La matrícula solo cuenta si el cargo es Abogado/a.
export const esquemaEditarPerfil = z
  .object({
    nombre: z.string().trim().min(3, { error: () => t`Ingresa tu nombre` }).max(80, { error: () => t`Máximo 80 caracteres` }),
    usuario: esquemaUsuario,
    telefono: z.string().trim(),
    rol: z.enum(valores(ROLES), { error: () => t`Elige tu cargo` }),
    materias: z.array(z.enum(valores(MATERIAS))),
    matricula: z.string().trim(),
  })
  .superRefine(({ telefono, rol, matricula }, ctx) => {
    const tel = problemaTelefono(telefono);
    if (tel) ctx.addIssue({ code: 'custom', path: ['telefono'], message: tel });
    const mat = rol === 'abogado' ? problemaMatricula(matricula) : null;
    if (mat) ctx.addIssue({ code: 'custom', path: ['matricula'], message: mat });
  })
  .transform(
    ({ nombre, usuario, telefono, rol, materias, matricula }): CambioPerfil => ({
      nombreVisible: nombre,
      nombreUsuario: usuario,
      telefono: telefono || null,
      perfilProfesional: {
        rol,
        materias: MATERIAS.map(({ valor }) => valor).filter((v) => materias.includes(v)),
        matricula: rol === 'abogado' && matricula ? matricula.toUpperCase() : null,
      },
    }),
  );

export type DatosEditarPerfil = z.input<typeof esquemaEditarPerfil>;
