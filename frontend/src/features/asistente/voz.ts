import { t } from '@lingui/core/macro';
// Consulta por voz: la persona habla, el servidor pasa el audio a texto
// (/ia/transcribir, propuesto), se pregunta como en el chat y la respuesta se
// lee en voz alta en el propio teléfono (expo-speech, sin servidor).

import * as Speech from 'expo-speech';
import { Platform } from 'react-native';

import type { AjustesApi } from '@/features/cuenta/contrato';
import type { Idioma } from '@/services/preferencias';

export type EstadoVoz = 'preparando' | 'escuchando' | 'pensando' | 'respondiendo' | 'listo';

export const ETIQUETA_ESTADO: Record<EstadoVoz, string> = {
  get preparando() { return t`Preparando…`; },
  get escuchando() { return t`Escuchando`; },
  get pensando() { return t`Pensando`; },
  get respondiendo() { return t`Respondiendo`; },
  get listo() { return t`Listo`; },
};

/** Menos de medio segundo no alcanza para una pregunta: se pide repetir. */
export const AUDIO_MINIMO_MS = 500;

/**
 * Nivel de la voz entre 0 y 1 a partir del medidor del micrófono (dBFS, de
 * -160 en silencio a 0 en el máximo). Por debajo de -50 dB es ruido de fondo.
 */
export function nivelDesdeDb(db: number | undefined) {
  if (db === undefined || !Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db + 50) / 45));
}

/**
 * La pregunta en dos partes, como en el diseño: la primera mitad en negrita y
 * el resto en serif cursiva. Frases muy cortas van enteras.
 */
export function partirPregunta(texto: string): [string, string] {
  const palabras = texto.trim().split(/\s+/).filter(Boolean);
  if (palabras.length <= 3) return [palabras.join(' '), ''];
  const corte = Math.ceil(palabras.length / 2);
  return [palabras.slice(0, corte).join(' '), palabras.slice(corte).join(' ')];
}

/** El sintetizador lee los símbolos: se quitan las marcas de formato. */
export function textoParaLeer(respuesta: string, maximo = 3_900) {
  return respuesta
    .replace(/[*_#`>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximo);
}

/**
 * Cómo se mueve la esfera en cada estado. Deformarla en cada cuadro es lo más
 * caro de la pantalla (UI bajó a 45 cuadros por segundo en un celular de gama
 * baja; al responder, 50). Mientras escucha o responde queda quieta y solo crece
 * con la voz (la tuya o la de la IA), como un latido: escalar una vista ya
 * dibujada casi no cuesta. Al prepararse, pensar o esperar vuelve a flotar y
 * deformarse, y crece menos porque ya se está moviendo.
 */
export function movimientoEsfera(estado: EstadoVoz) {
  const quieta = estado === 'escuchando' || estado === 'respondiendo';
  return { quieta, crece: quieta ? 0.12 : 0.06 };
}

// Velocidad de lectura para cada paso de Ajustes (0 muy lenta … 4 muy rápida).
// 1 es la normal del teléfono; más de 1,4 ya cuesta entender un texto legal.
const RITMOS = [0.7, 0.85, 1, 1.2, 1.4];
// El sintetizador no dice qué voz es femenina o masculina (cambia según la
// marca del celular): se aproxima con el tono sobre la voz en español.
const TONOS: Record<AjustesApi['asistente']['voz'], number> = { femenina: 1.1, masculina: 0.75, neutra: 0.95 };

/** Cómo lee el asistente según Ajustes. Sin ajustes cargados, la voz del teléfono tal cual. */
export function opcionesDeVoz(asistente: AjustesApi['asistente'] | undefined) {
  if (!asistente) return { rate: 1, pitch: 1 };
  return { rate: RITMOS[asistente.velocidad] ?? 1, pitch: TONOS[asistente.voz] ?? 1 };
}

// Acento preferido de cada idioma, en orden. El español latino suena más
// cercano en Ecuador; si el celular no lo tiene, cualquier otro.
const ACENTOS: Record<Idioma, string[]> = { es: ['es-us', 'es-419', 'es-mx', 'es-es'], en: ['en-us', 'en-gb'] };

const normalizar = (idioma: string) => idioma.toLowerCase().replace('_', '-');

type Genero = 'mujer' | 'hombre';

// Android no dice si una voz es de hombre o de mujer. Las voces de Google (el
// motor de casi todos los Android) se llaman "es-us-x-esd-local": el código
// del medio ("esd") identifica la voz. Géneros según los datos de voces del
// proyecto Readium (github.com/readium/speech, json/es.json y json/en.json).
const VOCES_GOOGLE: Record<string, Genero> = {
  // Español latino (Estados Unidos) y de España.
  esc: 'mujer', sfb: 'mujer', esd: 'hombre', esf: 'hombre',
  eea: 'mujer', eec: 'mujer', eee: 'mujer', eed: 'hombre', eef: 'hombre',
  // Inglés de Estados Unidos.
  iob: 'mujer', iog: 'mujer', tpc: 'mujer', tpf: 'mujer', sfg: 'mujer', iol: 'hombre', iom: 'hombre', tpd: 'hombre',
};

/** Si la voz es de hombre o de mujer: por su nombre (otros motores lo dicen) o por la lista de Google. */
export function generoDeVoz(voz: Speech.Voice): Genero | undefined {
  const nombre = voz.identifier.toLowerCase();
  if (/female|mujer|femenin/.test(nombre)) return 'mujer';
  if (/male|hombre|masculin/.test(nombre)) return 'hombre';
  const codigo = /-x-([a-z]{3})/.exec(nombre)?.[1];
  return codigo ? VOCES_GOOGLE[codigo] : undefined;
}

const GENERO_DE: Record<AjustesApi['asistente']['voz'], Genero | undefined> = {
  femenina: 'mujer',
  masculina: 'hombre',
  neutra: undefined,
};

/**
 * La voz instalada en el teléfono para ese idioma y, si se pide, de hombre o
 * de mujer. Se evitan las voces "por internet" de Android: tardan en arrancar
 * y sin señal no suenan.
 */
export function elegirVoz(voces: Speech.Voice[], idioma: Idioma, genero?: Genero): Speech.Voice | undefined {
  const delIdioma = voces.filter((v) => normalizar(v.language).startsWith(idioma));
  const locales = delIdioma.filter((v) => !/network/i.test(v.identifier));
  const instaladas = locales.length ? locales : delIdioma;
  const delGenero = genero ? instaladas.filter((v) => generoDeVoz(v) === genero) : [];
  const candidatas = delGenero.length ? delGenero : instaladas;
  for (const acento of ACENTOS[idioma]) {
    const voz = candidatas.find((v) => normalizar(v.language) === acento);
    if (voz) return voz;
  }
  return candidatas[0];
}

let vocesDelTelefono: Speech.Voice[] = [];
let preparando: Promise<void> | null = null;

/**
 * Enciende el motor de voz del teléfono antes de necesitarlo. Android lo
 * enciende recién al primer uso y tarda (en un celular lento, segundos): así
 * el primer ejemplo o la primera respuesta no se demoran. De paso lee las voces
 * instaladas. Si el teléfono no tiene voces, se vuelve a intentar la próxima vez.
 */
export function prepararVoz() {
  preparando ??= Speech.getAvailableVoicesAsync()
    .then((voces) => {
      vocesDelTelefono = voces;
      if (!voces.length) preparando = null;
    })
    .catch(() => {
      preparando = null;
    });
  return preparando;
}

/** Para las pruebas: olvida las voces leídas (cada prueba prepara las suyas). */
export function olvidarVoces() {
  vocesDelTelefono = [];
  preparando = null;
}

/**
 * Opciones para leer en voz alta en ese idioma, con la voz y el ritmo de Ajustes.
 * Android solo acepta el código del idioma ("es"); con "es-ES" lo descarta y
 * usa la voz por defecto del celular (en inglés se leía con la voz en español).
 */
export function opcionesDeHabla(idioma: Idioma, asistente: AjustesApi['asistente'] | undefined) {
  const genero = asistente ? GENERO_DE[asistente.voz] : undefined;
  const voz = elegirVoz(vocesDelTelefono, idioma, genero);
  const language = Platform.OS === 'android' ? idioma : (voz?.language ?? (idioma === 'en' ? 'en-US' : 'es-ES'));
  const opciones = opcionesDeVoz(asistente);
  // Con una voz real de hombre o de mujer, su tono natural. Cambiar el tono
  // queda solo para cuando el celular no la tiene (una voz de mujer grave
  // sigue sonando a mujer).
  const vozReal = genero !== undefined && voz !== undefined && generoDeVoz(voz) === genero;
  return { language, ...(voz && { voice: voz.identifier }), ...opciones, ...(vozReal && { pitch: 1 }) };
}
