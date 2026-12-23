import { i18n } from '@lingui/core';
import { getLocales } from 'expo-localization';

import { messages as en } from '@/locales/en/messages';
import { messages as es } from '@/locales/es/messages';

import { type Idioma, usePreferencias } from './preferencias';

export type { Idioma };

const CATALOGOS = { es, en };

/** Inglés si el celular está en inglés; cualquier otro idioma, español (el original). */
export function idiomaDelTelefono(): Idioma {
  return getLocales()[0]?.languageCode === 'en' ? 'en' : 'es';
}

/** Solo español o inglés; otro valor guardado cuenta como "no eligió". */
export const idiomaGuardado = (idioma: unknown): Idioma | null => (idioma === 'en' || idioma === 'es' ? idioma : null);

/** El idioma de la app: el elegido en Ajustes o, si no eligió, el del celular. */
export function useIdioma(): Idioma {
  return idiomaGuardado(usePreferencias((p) => p.idioma)) ?? idiomaDelTelefono();
}

/**
 * Activa el idioma antes de dibujar. Los textos (t`...`) se leen al dibujar,
 * por eso la raíz vuelve a montar las pantallas al cambiarlo (app/_layout.tsx).
 */
export function aplicarIdioma(idioma: Idioma) {
  if (i18n.locale !== idioma) i18n.loadAndActivate({ locale: idioma, messages: CATALOGOS[idioma] });
}

// Español desde el arranque: lo que se lea antes de la raíz (y las pruebas) no queda sin idioma.
aplicarIdioma('es');

/** Cambia el idioma desde Ajustes. */
export function elegirIdioma(idioma: Idioma) {
  usePreferencias.getState().cambiarIdioma(idioma);
}
