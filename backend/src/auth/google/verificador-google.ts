import { OAuth2Client } from 'google-auth-library';

/** Lo que el backend usa de una cuenta de Google ya verificada. */
export interface CuentaGoogle {
  /** Id estable de la cuenta en Google ("sub"). El correo puede cambiar; esto no. */
  sub: string;
  correo: string;
  correoVerificado: boolean;
  nombre: string | null;
}

/**
 * Comprueba un idToken de Google. Interfaz propia para que las pruebas usen
 * uno falso sin red (dentro de test/google.e2e-spec.ts).
 */
export interface VerificadorGoogle {
  /**
   * La cuenta, o null si el token no sirve (firma, vencimiento, emisor o
   * destinatario). Lanza GoogleNoDisponible si no se pudo consultar a Google.
   */
  verificar(idToken: string): Promise<CuentaGoogle | null>;
}

/** null cuando GOOGLE_CLIENT_ID no está definido: la ruta responde 503. */
export const VERIFICADOR_GOOGLE = Symbol('VERIFICADOR_GOOGLE');

/** No se pudieron bajar las llaves públicas de Google (red o Google caído). */
export class GoogleNoDisponible extends Error {}

/**
 * Cuánto se espera cada intento al bajar las llaves públicas de Google. La
 * librería reintenta sola, así que si Google no responde se corta en unos 10 s.
 */
export const ESPERA_GOOGLE_MS = 3_000;

/** Verificación real con google-auth-library. */
export class VerificadorGoogleOficial implements VerificadorGoogle {
  // Sin tope, si Google acepta la conexión pero no responde, la petición
  // queda colgada: OAuth2Client no trae timeout propio.
  private readonly cliente = new OAuth2Client({
    transporterOptions: { timeout: ESPERA_GOOGLE_MS },
  });

  constructor(private readonly idCliente: string) {}

  async verificar(idToken: string): Promise<CuentaGoogle | null> {
    // Las llaves se piden aparte (la librería las guarda en caché): así una
    // caída de la red no se confunde con un token falso.
    try {
      await this.cliente.getFederatedSignonCertsAsync();
    } catch {
      throw new GoogleNoDisponible();
    }
    let datos;
    try {
      // Revisa la firma con las llaves de Google, el vencimiento, el emisor
      // (accounts.google.com) y que el token sea para nuestra app: un token
      // emitido para otra app no sirve aquí.
      const ticket = await this.cliente.verifyIdToken({
        idToken,
        audience: this.idCliente,
      });
      datos = ticket.getPayload();
    } catch {
      return null;
    }
    if (!datos?.sub || !datos.email) {
      return null;
    }
    return {
      sub: datos.sub,
      correo: datos.email,
      correoVerificado: datos.email_verified === true,
      nombre: datos.name?.trim() || null,
    };
  }
}
