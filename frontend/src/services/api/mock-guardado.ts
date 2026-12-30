import type { StateStorage } from 'zustand/middleware';

// La API simulada guarda sus datos en memoria. Sin esto, al cerrar la app se
// perdía todo lo que la persona cambió (la voz de Ajustes, la foto, un caso
// nuevo) aunque la sesión siguiera abierta, y parecía que nada se guardaba.
// Cada archivo del mock registra aquí sus datos; después de cada cambio se
// escriben juntos en un archivo del teléfono y al abrir la app se recuperan.
// Con el servidor real esto no se usa: los datos ya quedan en su base.

type Parte = { leer: () => unknown; poner: (valor: never) => void };

/** Sube este número si cambian los datos iniciales o su forma: lo guardado antes se descarta. */
export const VERSION_GUARDADO = 2;
export const CLAVE_GUARDADO = 'leggal.api-simulada';
/** Varios cambios seguidos (escribir, tocar otra opción) se guardan en una sola escritura. */
export const ESPERA_GUARDADO_MS = 400;

const partes = new Map<string, Parte>();
let almacen: StateStorage | null = null;
let pendiente: ReturnType<typeof setTimeout> | null = null;
let ultimo = '';

/** Lo que una parte del mock quiere recordar al cerrar la app (las sesiones y los códigos no). */
export function registrarEstado<T>(nombre: string, leer: () => T, poner: (valor: T) => void) {
  partes.set(nombre, { leer, poner: poner as (valor: never) => void });
}

// JSON no sabe guardar Map ni Set: se escriben como listas marcadas. Se lee
// el valor original (this[clave]) y no el que llega: en el teléfono algo le da
// a Map su propio toJSON, que corre antes y lo dejaba como {} (se perdía todo).
function aJson(this: Record<string, unknown>, clave: string, valor: unknown) {
  const original = this[clave];
  if (original instanceof Map) return { __mapa: [...original.entries()] };
  if (original instanceof Set) return { __conjunto: [...original] };
  return valor;
}
function desdeJson(_clave: string, valor: unknown) {
  if (valor && typeof valor === 'object') {
    if ('__mapa' in valor) return new Map(valor.__mapa as [unknown, unknown][]);
    if ('__conjunto' in valor) return new Set(valor.__conjunto as unknown[]);
  }
  return valor;
}

export function serializarEstado() {
  const datos = Object.fromEntries([...partes].map(([nombre, parte]) => [nombre, parte.leer()]));
  return JSON.stringify({ version: VERSION_GUARDADO, datos }, aJson);
}

/** Devuelve false si no había nada útil (otra versión, archivo dañado): quedan los datos iniciales. */
export function restaurarEstado(texto: string | null) {
  if (!texto) return false;
  try {
    const { version, datos } = JSON.parse(texto, desdeJson) as { version: number; datos: Record<string, unknown> };
    if (version !== VERSION_GUARDADO || !datos) return false;
    for (const [nombre, parte] of partes) if (nombre in datos) parte.poner(datos[nombre] as never);
    ultimo = texto;
    return true;
  } catch {
    return false;
  }
}

/** Dónde guardar; null lo apaga (así arrancan las pruebas, cada una con datos limpios). */
export function usarAlmacen(nuevo: StateStorage | null) {
  almacen = nuevo;
  ultimo = '';
  if (pendiente) clearTimeout(pendiente);
  pendiente = null;
}

/** Lee lo guardado. La API simulada espera esto antes de su primera respuesta. */
export async function cargarEstado() {
  if (!almacen) return false;
  try {
    return restaurarEstado(await almacen.getItem(CLAVE_GUARDADO));
  } catch {
    return false;
  }
}

export async function guardarAhora() {
  pendiente = null;
  if (!almacen) return;
  const texto = serializarEstado();
  // Si nada cambió (una ruta que solo valida), no se escribe el archivo otra vez.
  if (texto === ultimo) return;
  ultimo = texto;
  try {
    await almacen.setItem(CLAVE_GUARDADO, texto);
  } catch {
    // Sin espacio o sin permiso: la app sigue con los datos en memoria.
    ultimo = '';
  }
}

export function programarGuardado() {
  if (!almacen || pendiente) return;
  pendiente = setTimeout(() => void guardarAhora(), ESPERA_GUARDADO_MS);
}
