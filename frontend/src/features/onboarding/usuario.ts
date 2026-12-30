import { t } from '@lingui/core/macro';
import { z } from 'zod';

import { quitarAcentos } from '@/utils/texto';

// Reglas del nombre de usuario (@usuario). Identifica a la persona dentro de
// cada empresa y en la trazabilidad de los casos, por eso es corto, sin
// espacios ni tildes, y no se confunde con otro.
export const MINIMO_USUARIO = 3;
export const MAXIMO_USUARIO = 30;

/** Lo que escribe la persona, en la forma que se guarda: minúsculas y sin "@" ni espacios. */
export function normalizarUsuario(texto: string) {
  return quitarAcentos(texto).trim().toLowerCase().replace(/^@+/, '').replace(/\s+/g, '');
}

export const esquemaUsuario = z
  .string()
  .transform(normalizarUsuario)
  .pipe(
    z
      .string()
      .min(MINIMO_USUARIO, { error: () => t`Mínimo ${MINIMO_USUARIO} caracteres` })
      .max(MAXIMO_USUARIO, { error: () => t`Máximo ${MAXIMO_USUARIO} caracteres` })
      .regex(/^[a-z]/, { error: () => t`Debe empezar con una letra` })
      .regex(/^[a-z0-9._]+$/, { error: () => t`Solo letras, números, punto y guion bajo` })
      .refine((u) => !/[._]{2}/.test(u), { error: () => t`No uses dos símbolos seguidos` })
      .refine((u) => !/[._]$/.test(u), { error: () => t`No puede terminar en punto ni guion bajo` }),
  );
