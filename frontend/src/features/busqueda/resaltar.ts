import { quitarAcentos } from '@/utils/texto';

/** Parte el texto en antes / lo buscado / después, sin importar tildes ni mayúsculas. Sin coincidencia: todo en `antes`. */
export function resaltar(texto: string, buscado: string) {
  const normal = quitarAcentos(texto.normalize('NFC')).toLowerCase();
  const aguja = quitarAcentos(buscado.trim()).toLowerCase();
  const i = aguja ? normal.indexOf(aguja) : -1;
  if (i < 0) return { antes: texto, hallado: '', despues: '' };
  const original = texto.normalize('NFC');
  return { antes: original.slice(0, i), hallado: original.slice(i, i + aguja.length), despues: original.slice(i + aguja.length) };
}
