import { RUTAS_AUTH, type RespuestaSesionApi } from './contrato';
import { ErrorApi } from './errores';
import { vencePronto } from './jwt';

/** Tokens guardados en el teléfono: acceso (JWT de 15 min) y refresco (rota en cada uso). */
export type Tokens = { acceso: string; renovacion: string };

/** Lo mínimo que el cliente usa de una respuesta (lo cumplen fetch y el mock). */
export type RespuestaTransporte = { ok: boolean; status: number; text: () => Promise<string> };

/** Archivo que va como multipart/form-data (la foto de perfil). */
export type ArchivoSubida = { campo: string; uri: string; nombre: string; tipo: string };

/**
 * Función que hace la petición: fetch de Expo en la app, el mock o un doble en
 * pruebas. Un archivo llega aparte, sin armar: el transporte real lo convierte
 * en FormData (services/api/subida.ts) y el mock lo lee tal cual.
 */
export type Transporte = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; archivo?: ArchivoSubida; signal?: AbortSignal },
) => Promise<RespuestaTransporte>;

type OpcionesCliente = {
  urlBase: string;
  transporte: Transporte;
  /** Cabeceras que van en todas las peticiones (por ejemplo, el dispositivo). */
  cabeceras?: Record<string, string>;
  obtenerTokens: () => Tokens | null;
  /** Guarda lo que devuelve el refresh: tokens nuevos y el usuario al día. */
  guardarSesion: (sesion: RespuestaSesionApi) => void;
  /** Se llama cuando el servidor ya no acepta la sesión (ni renovándola). */
  alExpirarSesion: () => void;
  limiteMs: number;
};

export type Peticion = {
  metodo?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  cuerpo?: unknown;
  /** Archivo a subir (multipart/form-data) en lugar de un cuerpo JSON. */
  archivo?: ArchivoSubida;
  /** Rutas sin sesión (login, registro): no llevan token ni intentan renovarlo. */
  publica?: boolean;
  /**
   * Envía el token tal como está: sin renovarlo antes ni reintentar tras un
   * 401. Para cerrar sesión, donde renovar solo para luego revocar no sirve.
   */
  sinRenovar?: boolean;
  /**
   * La ruta entrega una sesión nueva y revoca el refresh actual
   * (switch-tenant, POST /tenants, canjear un código). Va en la misma cola
   * que el refresh (contrato B03, "Rotación y robo"): espera al que esté en
   * curso, y un refresh que llegue mientras tanto la espera a ella y usa los
   * tokens nuevos. Si los mandara a la vez, el servidor revocaría la sesión.
   * Recibe la respuesta y devuelve la sesión que trae (o null); el cliente la
   * guarda antes de terminar.
   */
  cambiaSesion?: (datos: unknown) => RespuestaSesionApi | null;
  /** Espera máxima de esta petición, si no es la general (la IA tarda más). */
  limiteMs?: number;
};

export const RUTA_REFRESH = RUTAS_AUTH.refresh;

type Resultado = { ok: boolean; estado: number; datos: unknown };

// Cliente único de la API: todas las peticiones pasan por aquí, así el token,
// los errores y la renovación de la sesión se resuelven en un solo lugar.
export function crearClienteApi(o: OpcionesCliente) {
  // Si varias peticiones encuentran el token vencido a la vez, comparten una
  // sola renovación en vez de pedir varios tokens nuevos.
  let renovacionEnCurso: Promise<boolean> | null = null;
  /** Petición en curso que cambia la sesión (ver `cambiaSesion`). */
  let cambioEnCurso: Promise<unknown> | null = null;

  async function enviar(ruta: string, { metodo = 'GET', cuerpo, archivo, limiteMs }: Peticion, token?: string): Promise<Resultado> {
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), limiteMs ?? o.limiteMs);
    try {
      const respuesta = await o.transporte(o.urlBase + ruta, {
        method: metodo,
        headers: {
          Accept: 'application/json',
          // Con un archivo, el Content-Type (con su boundary) lo pone fetch.
          ...(cuerpo !== undefined && !archivo && { 'Content-Type': 'application/json' }),
          ...o.cabeceras,
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: cuerpo === undefined || archivo ? undefined : JSON.stringify(cuerpo),
        ...(archivo && { archivo }),
        signal: control.signal,
      });
      return { ok: respuesta.ok, estado: respuesta.status, datos: await leerJson(respuesta) };
    } catch {
      // No hubo respuesta: o se agotó el tiempo, o no hay red.
      throw new ErrorApi(control.signal.aborted ? 'TIEMPO_AGOTADO' : 'SIN_CONEXION', 0);
    } finally {
      clearTimeout(reloj);
    }
  }

  /**
   * true si se obtuvo un token nuevo; false si el servidor rechazó la sesión.
   * Solo un 401 cuenta como rechazo (contrato B03): sin red, 5xx o 429 lanzan
   * el error y la sesión se conserva, porque no dicen nada sobre si sigue válida.
   */
  function renovar(): Promise<boolean> {
    if (!o.obtenerTokens()) return Promise.resolve(false);
    if (!renovacionEnCurso) {
      const esta = (async () => {
        // Si se está cambiando la sesión, su refresh ya no sirve: se espera y se usa el nuevo.
        while (cambioEnCurso) await cambioEnCurso.catch(() => undefined);
        const tokens = o.obtenerTokens();
        if (!tokens) return false;
        const r = await enviar(RUTA_REFRESH, { metodo: 'POST', cuerpo: { tokenRefresco: tokens.renovacion } });
        if (r.estado === 401) return false;
        if (!r.ok) throw ErrorApi.desdeRespuesta(r.estado, r.datos);
        o.guardarSesion(r.datos as RespuestaSesionApi);
        return true;
      })();
      // Se limpia después de guardarla (si terminara de inmediato, limpiarla
      // adentro dejaría una promesa vieja "en curso" para siempre).
      renovacionEnCurso = esta;
      esta.then(
        () => (renovacionEnCurso === esta ? (renovacionEnCurso = null) : undefined),
        () => (renovacionEnCurso === esta ? (renovacionEnCurso = null) : undefined),
      );
    }
    return renovacionEnCurso;
  }

  /** Renueva el token o, si el servidor ya no acepta la sesión, la cierra. */
  async function renovarOExpirar(): Promise<string | undefined> {
    if (!(await renovar())) {
      o.alExpirarSesion();
      throw new ErrorApi('SESION_EXPIRADA', 401);
    }
    return o.obtenerTokens()?.acceso;
  }

  /**
   * Al abrir la app con una sesión guardada (contrato B03, "Flujo esperado en
   * la app"): se pide un refresh para saber si la sesión sigue viva y traer el
   * usuario al día.
   * - renovada: tokens y usuario nuevos guardados.
   * - cerrada: el servidor la rechazó (401) y se cerró: va al Login.
   * - pendiente: sin red, 5xx o 429; se conserva la sesión y se vuelve a
   *   intentar sola en la próxima petición privada.
   */
  async function renovarAlAbrir(): Promise<'sin-sesion' | 'renovada' | 'cerrada' | 'pendiente'> {
    if (!o.obtenerTokens()) return 'sin-sesion';
    try {
      if (await renovar()) return 'renovada';
      o.alExpirarSesion();
      return 'cerrada';
    } catch {
      return 'pendiente';
    }
  }

  async function peticion<T>(ruta: string, opciones: Peticion = {}): Promise<T> {
    if (!opciones.cambiaSesion) return enviarConSesion<T>(ruta, opciones);
    // El token se renueva antes, fuera de la cola: adentro no se renueva
    // (un refresh esperaría a este mismo cambio y ninguno terminaría).
    const actual = o.obtenerTokens()?.acceso;
    if (actual && vencePronto(actual)) await renovarOExpirar();
    // En la cola: después del refresh o del cambio que esté en curso. Desde
    // que sale del bucle hasta marcarse en curso no hay ningún await.
    while (renovacionEnCurso || cambioEnCurso) await (renovacionEnCurso ?? cambioEnCurso)?.catch(() => undefined);
    const cambio = (async () => {
      const datos = await enviarConSesion<T>(ruta, { ...opciones, sinRenovar: true });
      const sesion = opciones.cambiaSesion!(datos);
      if (sesion) o.guardarSesion(sesion);
      return datos;
    })();
    cambioEnCurso = cambio;
    try {
      return await cambio;
    } finally {
      if (cambioEnCurso === cambio) cambioEnCurso = null;
    }
  }

  async function enviarConSesion<T>(ruta: string, opciones: Peticion): Promise<T> {
    let token = opciones.publica ? undefined : o.obtenerTokens()?.acceso;
    // Si al token le queda menos de un minuto, se renueva antes de usarlo:
    // así la petición no falla a mitad de camino.
    if (token && !opciones.sinRenovar && vencePronto(token)) token = await renovarOExpirar();

    let resultado = await enviar(ruta, opciones, token);

    if (resultado.estado === 401 && token) {
      // La sesión fue cerrada (otro dispositivo, robo): renovar no sirve.
      if (codigoDe(resultado.datos) === 'SESION_REVOCADA') {
        o.alExpirarSesion();
      } else if (!opciones.sinRenovar) {
        // El token venció: se renueva una sola vez y se repite la petición.
        resultado = await enviar(ruta, opciones, await renovarOExpirar());
      }
    }

    if (!resultado.ok) throw ErrorApi.desdeRespuesta(resultado.estado, resultado.datos);
    return resultado.datos as T;
  }

  return { peticion, renovarAlAbrir };
}

function codigoDe(datos: unknown) {
  return typeof datos === 'object' && datos !== null && 'codigo' in datos ? datos.codigo : undefined;
}

// Respuestas vacías (204) o que no son JSON no rompen la petición.
async function leerJson(respuesta: RespuestaTransporte): Promise<unknown> {
  const texto = await respuesta.text();
  if (!texto) return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}
