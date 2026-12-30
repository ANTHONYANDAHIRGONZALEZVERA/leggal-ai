import { msg } from '@lingui/core/macro';

// "Ajustes" y "Privacidad y datos". Propuesta del frontend hasta el contrato
// del backend: docs/api/ajustes-privacidad-borrador-frontend.md. Son rutas de
// la persona (no de una empresa): no exigen empresa en el token.

export const RUTAS_CUENTA = {
  ajustes: '/users/me/ajustes',
  consentimientos: '/users/me/consentimientos',
  exportarDatos: '/users/me/exportar-datos',
  cuenta: '/users/me',
} as const;

// Los títulos son textos por traducir (msg): se leen con i18n._ al dibujar.
export const VOCES = [
  { valor: 'femenina', titulo: msg`Femenina` },
  { valor: 'masculina', titulo: msg`Masculina` },
  { valor: 'neutra', titulo: msg`Neutra` },
] as const;
export type VozAsistente = (typeof VOCES)[number]['valor'];

/** Velocidad de la voz: 0 (muy lenta) a 4 (muy rápida); 2 es la normal. */
export const VELOCIDADES = [msg`Muy lenta`, msg`Lenta`, msg`Normal`, msg`Rápida`, msg`Muy rápida`] as const;

/** GET y PATCH /users/me/ajustes. Se guardan en la cuenta: valen en todos sus teléfonos. */
export type AjustesApi = {
  asistente: { voz: VozAsistente; velocidad: number; citarSiempre: boolean };
  notificaciones: { plazos: boolean; asignaciones: boolean; resumenDiario: boolean };
};

/** PATCH parcial: solo lo que cambió. Responde los ajustes completos. */
export type CambioAjustes = {
  asistente?: Partial<AjustesApi['asistente']>;
  notificaciones?: Partial<AjustesApi['notificaciones']>;
};

/** GET y PATCH /users/me/consentimientos (LOPDP: la persona decide y puede retirarlos). */
export type ConsentimientosApi = { iaConDocumentos: boolean; novedadesCorreo: boolean };

/** POST /users/me/exportar-datos → 202: el enlace llega al correo de la cuenta. */
export type RespuestaExportar = { correo: string };

/** Lo que hay que escribir para eliminar la cuenta. */
export const PALABRA_ELIMINAR = 'ELIMINAR';

/** Claves de caché (TanStack Query) de lo que es de la persona. */
export const CLAVES_CUENTA = {
  ajustes: ['cuenta', 'ajustes'],
  consentimientos: ['cuenta', 'consentimientos'],
} as const;
