// Configuración de la conexión con el backend. Las variables EXPO_PUBLIC_ se
// copian dentro de la app al compilar: nunca deben llevar secretos.
const urlBase = process.env.EXPO_PUBLIC_API_URL ?? '';
const usarMock = process.env.EXPO_PUBLIC_API_MOCK === 'true' || urlBase === '';

export const configApi = {
  urlBase,
  // Sin URL configurada se usa la API simulada: así la app funciona recién
  // clonada, sin backend ni archivo .env.
  usarMock,
  /**
   * "Revisa tu correo" (B27) antes del onboarding. Con la API simulada siempre;
   * con el backend real solo si EXPO_PUBLIC_VERIFICAR_CORREO=true, hasta que
   * Joel suba B27 (hoy correoVerificado llega siempre en false y
   * /auth/verify-email da 404: toda cuenta nueva quedaría atrapada ahí).
   */
  verificarCorreo: usarMock || process.env.EXPO_PUBLIC_VERIFICAR_CORREO === 'true',
  /** Tiempo máximo de espera de cada petición. */
  limiteMs: 15_000,
} as const;
