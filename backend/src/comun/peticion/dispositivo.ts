import type { IncomingHttpHeaders } from 'node:http';

// Qué dispositivo hizo la petición, sacado de las cabeceras que envía el
// propio cliente: Client Hints (navegadores Chromium), User-Agent (todos) y,
// solo si con eso no alcanza, X-Dispositivo (la app lo envía desde B03).
//
// Se guarda como objeto en jsonb (sesiones.dispositivo y
// auditoria.detalle.dispositivo) y no como un enum cerrado: un enum de
// android/ios/web no distingue Chrome de Safari, ni la app nativa del
// navegador del teléfono, y cada valor nuevo exigía una migración.
//
// Sin librería externa: la bitácora necesita la plataforma, si es la app o
// un navegador, y cuál; unas pocas expresiones bastan. No es identificación
// confiable (cualquiera puede escribir estas cabeceras): es contexto para
// leer la bitácora, nunca una regla de seguridad.

export type Plataforma =
  | 'android'
  | 'ios'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'chromeos'
  | 'desconocida';

/** app = la app nativa (React Native/Expo); navegador = web o navegador del teléfono. */
export type Cliente = 'app' | 'navegador' | 'desconocido';

/** De qué cabecera salió la plataforma. */
export type FuenteDispositivo =
  'client-hints' | 'user-agent' | 'x-dispositivo' | 'ninguna';

// `type` y no `interface`: así Prisma lo acepta como valor Json sin conversiones.
export type DispositivoDetectado = {
  plataforma: Plataforma;
  cliente: Cliente;
  /** null si ninguna cabecera lo dice. */
  movil: boolean | null;
  /** "Chrome 131", "Safari 18"...; null en la app nativa o si no se reconoce. */
  navegador: string | null;
  fuente: FuenteDispositivo;
  /** Recortado: algunos clientes mandan textos enormes. */
  userAgent: string | null;
};

export const LARGO_MAXIMO_USER_AGENT = 256;
/**
 * "Samsung Internet 131" tiene 20. Sec-CH-UA la escribe el cliente: una marca
 * o una versión de miles de caracteres no debe llegar entera a la base.
 */
export const LARGO_MAXIMO_NAVEGADOR = 40;

/** Lo que se guarda cuando no llega ninguna cabecera útil. */
export const DISPOSITIVO_DESCONOCIDO: DispositivoDetectado = {
  plataforma: 'desconocida',
  cliente: 'desconocido',
  movil: null,
  navegador: null,
  fuente: 'ninguna',
  userAgent: null,
};

function cabecera(headers: IncomingHttpHeaders, nombre: string): string {
  const valor = headers[nombre];
  return (Array.isArray(valor) ? valor[0] : valor)?.trim() ?? '';
}

/** Las Client Hints vienen entre comillas: "Android" → Android. */
const sinComillas = (texto: string) => texto.replace(/^"(.*)"$/, '$1');

const PLATAFORMA_CLIENT_HINTS: Record<string, Plataforma> = {
  android: 'android',
  ios: 'ios',
  windows: 'windows',
  macos: 'macos',
  linux: 'linux',
  'chrome os': 'chromeos',
  chromeos: 'chromeos',
};

// El orden importa: Android antes que Linux (su UA dice "Linux; Android") e
// iOS antes que macOS (el UA del iPhone dice "like Mac OS X").
const PLATAFORMA_USER_AGENT: [RegExp, Plataforma][] = [
  [/Android|okhttp|Dalvik/i, 'android'],
  [/iPhone|iPad|iPod|CFNetwork|Darwin/i, 'ios'],
  [/Windows NT/i, 'windows'],
  [/CrOS/i, 'chromeos'],
  [/Macintosh|Mac OS X/i, 'macos'],
  [/Linux/i, 'linux'],
];

// Clientes HTTP de la app nativa: okhttp (Android), CFNetwork (iOS) y Expo.
const APP_NATIVA = /okhttp|Dalvik|CFNetwork|Expo(nent)?\//i;

// El orden importa: Edge, Opera y Samsung también dicen "Chrome", y Chrome
// también dice "Safari".
const NAVEGADORES: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
  [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'],
  [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/Version\/(\d+)[^ ]* (?:Mobile\/\S+ )?Safari\//, 'Safari'],
];

/** "Chromium";v="131", "Google Chrome";v="131", "Not_A Brand";v="24" → Chrome 131. */
function navegadorClientHints(secChUa: string): string | null {
  const marcas = [...secChUa.matchAll(/"([^"]+)";\s*v="(\d+)"/g)]
    .map(([, nombre, version]) => ({ nombre, version }))
    // Las marcas de relleno ("Not A Brand") existen para que nadie dependa
    // del orden; Chromium solo cuenta si no hay otra más concreta.
    .filter(({ nombre }) => !/not.?a.?brand/i.test(nombre));
  const marca = marcas.find(({ nombre }) => nombre !== 'Chromium') ?? marcas[0];
  if (!marca) return null;
  const nombre = marca.nombre.replace(/^Google |^Microsoft /, '');
  return `${nombre} ${marca.version}`.slice(0, LARGO_MAXIMO_NAVEGADOR);
}

function navegadorUserAgent(userAgent: string): string | null {
  for (const [patron, nombre] of NAVEGADORES) {
    const coincide = patron.exec(userAgent);
    if (coincide) return `${nombre} ${coincide[1]}`;
  }
  return null;
}

/** Respaldo: X-Dispositivo (android, ios o web) que envía la app. */
function desdeXDispositivo(
  valor: string,
): Pick<DispositivoDetectado, 'plataforma' | 'cliente'> | null {
  switch (valor.toLowerCase()) {
    case 'android':
      return { plataforma: 'android', cliente: 'app' };
    case 'ios':
      return { plataforma: 'ios', cliente: 'app' };
    case 'web':
      return { plataforma: 'desconocida', cliente: 'navegador' };
    default:
      return null;
  }
}

/**
 * Arma el objeto del dispositivo con las cabeceras de la petición. Nunca
 * falla ni rechaza: lo que no se reconoce queda como desconocido.
 */
export function detectarDispositivo(
  headers: IncomingHttpHeaders,
): DispositivoDetectado {
  // Se recorta antes de evaluar las expresiones: con un User-Agent de 16 KB
  // hecho a propósito, algunas tardarían mucho más de lo necesario.
  const userAgent = cabecera(headers, 'user-agent').slice(
    0,
    LARGO_MAXIMO_USER_AGENT,
  );
  const chPlataforma = sinComillas(cabecera(headers, 'sec-ch-ua-platform'));
  const chMovil = cabecera(headers, 'sec-ch-ua-mobile');
  const chMarcas = cabecera(headers, 'sec-ch-ua');

  const resultado: DispositivoDetectado = {
    ...DISPOSITIVO_DESCONOCIDO,
    userAgent: userAgent || null,
  };

  // 1. Client Hints: más precisas que el User-Agent, que los navegadores
  //    están congelando (Chrome ya manda "Android 10; K" para todos).
  const plataformaCh = PLATAFORMA_CLIENT_HINTS[chPlataforma.toLowerCase()];
  if (plataformaCh) {
    resultado.plataforma = plataformaCh;
    resultado.fuente = 'client-hints';
  }
  if (chMovil === '?1' || chMovil === '?0') resultado.movil = chMovil === '?1';
  if (chMarcas) resultado.navegador = navegadorClientHints(chMarcas);
  // Solo un navegador manda Client Hints.
  if (plataformaCh || chMarcas) resultado.cliente = 'navegador';

  // 2. User-Agent: completa lo que las Client Hints no dijeron.
  if (userAgent) {
    if (resultado.plataforma === 'desconocida') {
      const plataforma = PLATAFORMA_USER_AGENT.find(([patron]) =>
        patron.test(userAgent),
      )?.[1];
      if (plataforma) {
        resultado.plataforma = plataforma;
        resultado.fuente = 'user-agent';
      }
    }
    if (resultado.cliente === 'desconocido') {
      if (APP_NATIVA.test(userAgent)) resultado.cliente = 'app';
      else if (userAgent.startsWith('Mozilla/'))
        resultado.cliente = 'navegador';
    }
    if (resultado.cliente === 'navegador') {
      resultado.navegador ??= navegadorUserAgent(userAgent);
    }
    resultado.movil ??= /Mobile|iPhone|iPod|Android|okhttp|CFNetwork/i.test(
      userAgent,
    )
      ? true
      : resultado.cliente === 'navegador'
        ? false
        : null;
  }

  // 3. X-Dispositivo: solo si las cabeceras nativas no dijeron nada.
  const respaldo = desdeXDispositivo(cabecera(headers, 'x-dispositivo'));
  if (respaldo && resultado.plataforma === 'desconocida') {
    if (respaldo.plataforma !== 'desconocida') {
      resultado.plataforma = respaldo.plataforma;
      resultado.fuente = 'x-dispositivo';
    }
    if (resultado.cliente === 'desconocido')
      resultado.cliente = respaldo.cliente;
    if (respaldo.cliente === 'app') resultado.movil ??= true;
  }

  return resultado;
}
