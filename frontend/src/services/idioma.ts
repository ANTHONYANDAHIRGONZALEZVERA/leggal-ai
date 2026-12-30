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
 * Activa el idioma. Los textos (t`...`) se leen al dibujar, por eso la raíz
 * vuelve a montar las pantallas al cambiarlo (app/_layout.tsx).
 */
export function aplicarIdioma(idioma: Idioma) {
  if (i18n.locale !== idioma) i18n.loadAndActivate({ locale: idioma, messages: CATALOGOS[idioma] });
}

const idiomaElegido = () => idiomaGuardado(usePreferencias.getState().idioma) ?? idiomaDelTelefono();

// Se activa apenas cambia la preferencia (al elegirla en Ajustes o al leer la
// guardada), antes de que React vuelva a dibujar. Antes se activaba mientras
// se dibujaba la raíz: Lingui avisa del cambio a su proveedor y React mostraba
// "Cannot update a component while rendering a different component" al pasar
// a inglés.
aplicarIdioma(idiomaElegido());
usePreferencias.subscribe((actual, anterior) => {
  if (actual.idioma !== anterior.idioma) aplicarIdioma(idiomaElegido());
});

/** Cambia el idioma desde Ajustes. */
export function elegirIdioma(idioma: Idioma) {
  usePreferencias.getState().cambiarIdioma(idioma);
}
