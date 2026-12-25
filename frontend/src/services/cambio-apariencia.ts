import { create } from 'zustand';

import { type ModoTema } from '@/theme';

import { elegirIdioma } from './idioma';
import type { Idioma } from './preferencias';
import { elegirTema } from './tema';

export type CambioApariencia = { tipo: 'tema'; valor: ModoTema } | { tipo: 'idioma'; valor: Idioma };

/** El cambio que se está aplicando; la capa "Aplicando…" (components/capa-cambio-apariencia.tsx) lo muestra. */
export const useCambioApariencia = create<{ aplicando: CambioApariencia | null }>(() => ({ aplicando: null }));

/**
 * Lo mínimo que se ve la capa. Más corto parece un parpadeo, no una carga:
 * en un celular rápido el cambio termina en pocos cuadros.
 */
export const MINIMO_CAPA_MS = 400;

const cuadro = () => new Promise<void>((listo) => requestAnimationFrame(() => listo()));

let enCurso = false;

/**
 * Cambia el tema o el idioma detrás de la capa "Aplicando…".
 * Cambiar cualquiera de los dos vuelve a montar todas las pantallas
 * (app/_layout.tsx). En un celular de gama baja eso tarda, y sin aviso parece
 * que la app se trabó. Por eso primero se dibuja la capa (dos cuadros), luego
 * se aplica el cambio, y la capa se quita cuando las pantallas nuevas ya
 * están dibujadas.
 */
export async function aplicarCambioApariencia(cambio: CambioApariencia) {
  // Un segundo toque mientras se aplica el primero no hace nada.
  if (enCurso) return;
  enCurso = true;
  const inicio = Date.now();
  try {
    useCambioApariencia.setState({ aplicando: cambio });
    await cuadro();
    await cuadro();
    if (cambio.tipo === 'tema') elegirTema(cambio.valor);
    else elegirIdioma(cambio.valor);
    // El nuevo montaje ocupa el hilo de JS: estos cuadros llegan cuando ya terminó.
    await cuadro();
    await cuadro();
    const falta = MINIMO_CAPA_MS - (Date.now() - inicio);
    if (falta > 0) await new Promise((listo) => setTimeout(listo, falta));
  } finally {
    useCambioApariencia.setState({ aplicando: null });
    enCurso = false;
  }
}
