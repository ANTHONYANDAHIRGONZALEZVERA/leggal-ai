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

/**
 * La voz instalada en el teléfono para ese idioma. Se evitan las voces "por
 * internet" de Android: tardan en arrancar y sin señal no suenan.
 */
export function elegirVoz(voces: Speech.Voice[], idioma: Idioma): Speech.Voice | undefined {
  const delIdioma = voces.filter((v) => normalizar(v.language).startsWith(idioma));
  const locales = delIdioma.filter((v) => !/network/i.test(v.identifier));
  const candidatas = locales.length ? locales : delIdioma;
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

/**
 * Opciones para leer en voz alta en ese idioma, con la voz y el ritmo de Ajustes.
 * Android solo acepta el código del idioma ("es"); con "es-ES" lo descarta y
 * usa la voz por defecto del celular (en inglés se leía con la voz en español).
 */
export function opcionesDeHabla(idioma: Idioma, asistente: AjustesApi['asistente'] | undefined) {
  const voz = elegirVoz(vocesDelTelefono, idioma);
  const language = Platform.OS === 'android' ? idioma : (voz?.language ?? (idioma === 'en' ? 'en-US' : 'es-ES'));
  return { language, ...(voz && { voice: voz.identifier }), ...opcionesDeVoz(asistente) };
}
