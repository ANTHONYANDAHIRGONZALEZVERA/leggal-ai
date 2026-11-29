import { createHmac } from 'node:crypto';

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
