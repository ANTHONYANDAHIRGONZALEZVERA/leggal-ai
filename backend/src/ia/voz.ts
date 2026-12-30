// Reglas puras de la voz del asistente (POST /ia/tts, docs/api/ia.md "Voz"):
// qué voces se aceptan, en qué rango va la velocidad y cómo se arma un WAV
// con el audio que devuelve Gemini.

/**
 * Voces prebuilt de Gemini TTS (speechConfig.voiceConfig.prebuiltVoiceConfig
 * .voiceName). Todas hablan español; cambian el timbre y el tono. Si Google
 * agrega voces, se suman aquí.
 */
export const VOCES_GEMINI = [
  'Achernar',
  'Achird',
  'Algenib',
  'Algieba',
  'Alnilam',
  'Aoede',
  'Autonoe',
  'Callirrhoe',
  'Charon',
  'Despina',
  'Enceladus',
  'Erinome',
  'Fenrir',
  'Gacrux',
  'Iapetus',
  'Kore',
  'Laomedeia',
  'Leda',
  'Orus',
  'Puck',
  'Pulcherrima',
  'Rasalgethi',
  'Sadachbia',
  'Sadaltager',
  'Schedar',
  'Sulafat',
  'Umbriel',
  'Vindemiatrix',
  'Zephyr',
  'Zubenelgenubi',
] as const;

export type VozGemini = (typeof VOCES_GEMINI)[number];

/** Voz si la persona no eligió ninguna: clara y neutra. */
export const VOZ_POR_DEFECTO: VozGemini = 'Kore';

/** Velocidad de reproducción: 1 es la normal. */
export const VELOCIDAD_VOZ = { minimo: 0.5, maximo: 2, porDefecto: 1 } as const;

/** Lo guardado en el perfil, con los valores por defecto si falta algo o ya no vale. */
export function preferenciasVoz(
  perfil: {
    vozAsistente: string | null;
    velocidadVoz: number | null;
  } | null,
): { voz: VozGemini; velocidad: number } {
  const voz = (VOCES_GEMINI as readonly string[]).includes(
    perfil?.vozAsistente ?? '',
  )
    ? (perfil!.vozAsistente as VozGemini)
    : VOZ_POR_DEFECTO;
  const v = perfil?.velocidadVoz;
  const velocidad =
    v != null &&
    Number.isFinite(v) &&
    v >= VELOCIDAD_VOZ.minimo &&
    v <= VELOCIDAD_VOZ.maximo
      ? v
      : VELOCIDAD_VOZ.porDefecto;
  return { voz, velocidad };
}

/** Frecuencia del PCM de Gemini TTS si el mimeType no la dice. */
export const FRECUENCIA_POR_DEFECTO = 24_000;

/**
 * Frecuencia a partir del mimeType de Gemini ("audio/L16;codec=pcm;rate=24000").
 * Si no viene o no se entiende, 24 kHz.
 */
export function frecuenciaDe(mimeType: string | undefined): number {
  const rate = /rate=(\d{4,6})/i.exec(mimeType ?? '')?.[1];
  const valor = rate ? Number(rate) : NaN;
  return Number.isInteger(valor) && valor >= 8_000 && valor <= 96_000
    ? valor
    : FRECUENCIA_POR_DEFECTO;
}

/**
 * Envuelve PCM lineal de 16 bits, mono y little-endian (lo que devuelve
 * Gemini TTS) en un WAV: lo reproducen el navegador, Android e iOS sin
 * convertir nada.
 */
export function pcmAWav(pcm: Buffer, frecuencia: number): Buffer {
  const canales = 1;
  const bits = 16;
  const bytesPorMuestra = (canales * bits) / 8;
  const cabecera = Buffer.alloc(44);
  cabecera.write('RIFF', 0, 'ascii');
  cabecera.writeUInt32LE(36 + pcm.length, 4);
  cabecera.write('WAVE', 8, 'ascii');
  cabecera.write('fmt ', 12, 'ascii');
  cabecera.writeUInt32LE(16, 16); // tamaño del bloque fmt
  cabecera.writeUInt16LE(1, 20); // PCM
  cabecera.writeUInt16LE(canales, 22);
  cabecera.writeUInt32LE(frecuencia, 24);
  cabecera.writeUInt32LE(frecuencia * bytesPorMuestra, 28);
  cabecera.writeUInt16LE(bytesPorMuestra, 32);
  cabecera.writeUInt16LE(bits, 34);
  cabecera.write('data', 36, 'ascii');
  cabecera.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([cabecera, pcm]);
}

/** Duración en milisegundos de un PCM de 16 bits mono. */
export const duracionPcmMs = (pcm: Buffer, frecuencia: number): number =>
  Math.round((pcm.length / 2 / frecuencia) * 1000);
