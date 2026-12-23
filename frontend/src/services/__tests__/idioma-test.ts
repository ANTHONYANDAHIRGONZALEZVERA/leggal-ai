/// <reference types="node" />
import { t } from '@lingui/core/macro';
import { getLocales } from 'expo-localization';
import { readFileSync } from 'fs';
import { join } from 'path';

import { aplicarIdioma, idiomaDelTelefono, idiomaGuardado } from '../idioma';

const celular = getLocales as jest.Mock;

afterEach(() => aplicarIdioma('es'));

describe('Idioma', () => {
  test('sigue al celular: inglés si está en inglés; cualquier otro idioma, español', () => {
    celular.mockReturnValueOnce([{ languageCode: 'en', languageTag: 'en-US' }]);
    expect(idiomaDelTelefono()).toBe('en');
    celular.mockReturnValueOnce([{ languageCode: 'pt', languageTag: 'pt-BR' }]);
    expect(idiomaDelTelefono()).toBe('es');
    celular.mockReturnValueOnce([]);
    expect(idiomaDelTelefono()).toBe('es');
  });

  test('solo cuenta un idioma guardado válido; otro valor es "no eligió"', () => {
    expect(idiomaGuardado('en')).toBe('en');
    expect(idiomaGuardado('es')).toBe('es');
    expect(idiomaGuardado('fr')).toBeNull();
    expect(idiomaGuardado(null)).toBeNull();
  });

  test('al activar el inglés, los textos salen traducidos; al volver, en español', () => {
    aplicarIdioma('en');
    expect(t`Cerrar sesión`).toBe('Sign out');
    aplicarIdioma('es');
    expect(t`Cerrar sesión`).toBe('Cerrar sesión');
  });

  test('cada texto de la app tiene su traducción al inglés (npm run idiomas)', () => {
    const po = readFileSync(join(__dirname, '../../locales/en/messages.po'), 'utf8');
    const faltan = [...po.matchAll(/msgid "(.+)"\nmsgstr ""/g)].map((m) => m[1]);
    expect(faltan).toEqual([]);
  });
});
