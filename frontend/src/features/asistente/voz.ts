// Consulta por voz: la persona habla, el servidor pasa el audio a texto
// (/ia/transcribir, propuesto), se pregunta como en el chat y la respuesta se
// lee en voz alta en el propio teléfono (expo-speech, sin servidor).

export type EstadoVoz = 'preparando' | 'escuchando' | 'pensando' | 'respondiendo' | 'listo';

export const ETIQUETA_ESTADO: Record<EstadoVoz, string> = {
  preparando: 'Preparando…',
  escuchando: 'Escuchando',
  pensando: 'Pensando',
  respondiendo: 'Respondiendo',
  listo: 'Listo',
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
