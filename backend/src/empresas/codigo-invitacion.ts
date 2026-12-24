import { createHmac, randomInt } from 'node:crypto';

/** Largo del código sin el guion: ACC-7K2 → ACC7K2. */
export const LARGO_CODIGO = 6;

/**
 * Deja el código en su forma única: mayúsculas, solo letras y números. Así
 * "acc-7k2", "ACC 7K2" y "ACC7K2" son el mismo código (la app lo envía con
 * guion, pero se acepta también sin él).
 */
export function normalizarCodigo(texto: string): string {
  return texto.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** "ACC7K2" → "ACC-7K2", como se muestra en la app. */
export const codigoConGuion = (codigo: string) =>
  `${codigo.slice(0, 3)}-${codigo.slice(3)}`;

/**
 * Huella del código que se guarda en `invitaciones.hash_codigo` (nunca el
 * código en claro). Es un HMAC y no un SHA-256 simple: un código de 6
 * caracteres tiene pocas combinaciones (unos 2 mil millones), y con solo el
 * hash, quien copiara la base podría probarlas todas en minutos. La clave
 * sale del secreto del servidor, con su propio propósito, así no se mezcla
 * con la firma de los JWT. Si ese secreto cambia, los códigos vigentes dejan
 * de servir y hay que generarlos de nuevo.
 */
export function hashCodigo(codigo: string, secretoServidor: string): string {
  const clave = createHmac('sha256', secretoServidor)
    .update('leggal:codigos-invitacion')
    .digest();
  return createHmac('sha256', clave)
    .update(normalizarCodigo(codigo))
    .digest('hex');
}

/**
 * Letras y números que se usan al generar un código. Sin 0/O, 1/I/L: la
 * persona lo copia a mano desde un mensaje y esos se confunden. Al canjear se
 * acepta cualquier letra o número (normalizarCodigo), así que esto no limita
 * lo que se puede escribir.
 */
export const ALFABETO_CODIGO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código nuevo al azar (criptográficamente seguro), ya con guion: "ACC-7K2". */
export function generarCodigo(): string {
  const caracteres = Array.from(
    { length: LARGO_CODIGO },
    () => ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)],
  );
  return codigoConGuion(caracteres.join(''));
}

export type EstadoCodigo = 'vigente' | 'revocado' | 'vencido' | 'agotado';

/**
 * Estado de un código en este momento. Lo usan el canje (B39, solo sirve si
 * está vigente) y la lista del administrador (B38). La revocación manda
 * sobre lo demás: es una decisión explícita del administrador.
 */
export function estadoCodigo(
  invitacion: {
    revocadoEn: Date | null;
    venceEn: Date | null;
    usos: number;
    usosMaximos: number | null;
  },
  ahora = new Date(),
): EstadoCodigo {
  if (invitacion.revocadoEn) return 'revocado';
  if (invitacion.venceEn && invitacion.venceEn <= ahora) return 'vencido';
  if (
    invitacion.usosMaximos !== null &&
    invitacion.usos >= invitacion.usosMaximos
  ) {
    return 'agotado';
  }
  return 'vigente';
}
