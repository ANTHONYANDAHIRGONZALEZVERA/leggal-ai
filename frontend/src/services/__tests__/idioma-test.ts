/// <reference types="node" />
import { t } from '@lingui/core/macro';
import { getLocales } from 'expo-localization';
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import ts from 'typescript';

import { MODULOS } from '@/features/administracion/catalogo';
import { cuando } from '@/features/asistente/historial';
import { esquemaInicioSesion } from '@/features/auth/esquemas';
import { ErrorApi } from '@/services/api/errores';
import { diaCorto, inicialesSemana, nombreMes } from '@/utils/calendario';

import { i18n } from '@lingui/core';

import { aplicarIdioma, elegirIdioma, idiomaDelTelefono, idiomaGuardado } from '../idioma';
import { usePreferencias } from '../preferencias';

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

describe('Textos en inglés fuera de un componente', () => {
  test('meses, días e iniciales de la semana siguen al idioma', () => {
    expect([nombreMes(11), diaCorto(1), inicialesSemana()[2]]).toEqual(['diciembre', 'Lun', 'M']);
    aplicarIdioma('en');
    expect([nombreMes(11), diaCorto(1), inicialesSemana()[2]]).toEqual(['December', 'Mon', 'W']);
  });

  test('el historial decide "esta semana" por los días, no por el texto (que cambia con el idioma)', () => {
    aplicarIdioma('en');
    const lunes = new Date(2026, 11, 21, 10);
    expect(cuando(lunes.toISOString(), new Date(2026, 11, 23, 12))).toBe('Mon');
  });

  test('errores, mensajes de formulario y constantes con get se leen en el idioma activo', () => {
    aplicarIdioma('en');
    expect(new ErrorApi('SIN_CONEXION', 0).message).toBe('No connection. Check your internet and try again.');
    const r = esquemaInicioSesion.safeParse({ correo: 'no-es-correo', contrasena: '' });
    expect(r.success || r.error.issues.map((i) => i.message)).toEqual(['Enter a valid email', 'Enter your password']);
    expect(MODULOS[0].nombre).toBe('Cases');
    aplicarIdioma('es');
    expect(MODULOS[0].nombre).toBe('Casos');
  });
});

describe('Guardia del idioma', () => {
  const raiz = join(__dirname, '..', '..');
  const archivos = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e): string[] => {
      const p = join(d, e.name);
      if (e.isDirectory()) return e.name === '__tests__' || e.name === 'locales' ? [] : archivos(p);
      return /\.tsx?$/.test(e.name) ? [p] : [];
    });

  test('ningún t`...` se lee fuera de una función o un get (quedaría en el idioma de al abrir la app)', () => {
    const fijos: string[] = [];
    for (const f of archivos(raiz)) {
      const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true);
      const visitar = (n: ts.Node) => {
        if (ts.isTaggedTemplateExpression(n) && n.tag.getText(src) === 't') {
          let p: ts.Node | undefined = n.parent;
          while (p && !ts.isFunctionLike(p)) p = p.parent;
          if (!p) fijos.push(`${relative(raiz, f)}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
        }
        ts.forEachChild(n, visitar);
      };
      visitar(src);
    }
    expect(fijos).toEqual([]);
  });

  test('nadie usa plural de Lingui: necesita Intl.PluralRules y Hermes no lo trae (la app se cae)', () => {
    const conPlural = archivos(raiz).filter((f) => /import \{[^}]*\bplural\b[^}]*\} from '@lingui/.test(readFileSync(f, 'utf8')));
    expect(conPlural.map((f) => relative(raiz, f))).toEqual([]);
  });

  // "I'm listening, pregunta": un lado del `? :` traducido y el otro no. En
  // inglés se ve una palabra suelta en español. Siglas como 'RUC' sí valen.
  test('en un `? :` con un t`...` de un lado, el otro también se traduce', () => {
    const sueltos: string[] = [];
    const esT = (n: ts.Node) => ts.isTaggedTemplateExpression(n) && n.tag.getText() === 't';
    const enEspanol = (n: ts.Node) =>
      (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && /[a-záéíóúñ]{2}/.test(n.text);
    for (const f of archivos(raiz)) {
      const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true);
      const visitar = (n: ts.Node) => {
        if (ts.isConditionalExpression(n)) {
          const [si, no] = [n.whenTrue, n.whenFalse];
          if ((esT(si) && enEspanol(no)) || (esT(no) && enEspanol(si)))
            sueltos.push(`${relative(raiz, f)}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText(src)}`);
        }
        ts.forEachChild(n, visitar);
      };
      visitar(src);
    }
    expect(sueltos).toEqual([]);
  });
  // "Your casos", "Choose your espacio": la palabra destacada de los títulos
  // quedó escrita fija. Lo que se ve (títulos, textos, ayudas de un campo) se traduce.
  test('los textos visibles de un componente no se escriben fijos en español', () => {
    const VISIBLES = new Set(['destacado', 'texto', 'titulo', 'subtitulo', 'descripcion', 'detalle', 'placeholder', 'accessibilityLabel', 'accessibilityHint']);
    const fijos: string[] = [];
    for (const f of archivos(raiz).filter((a) => a.endsWith('.tsx'))) {
      const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const visitar = (n: ts.Node) => {
        const nombre =
          ts.isJsxAttribute(n) ? n.name.getText(src) : ts.isPropertyAssignment(n) ? n.name.getText(src) : undefined;
        const valor = ts.isJsxAttribute(n) ? n.initializer : ts.isPropertyAssignment(n) ? n.initializer : undefined;
        if (nombre && VISIBLES.has(nombre) && valor && ts.isStringLiteral(valor) && /[a-záéíóúñ]{2}/.test(valor.text))
          fijos.push(`${relative(raiz, f)}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${nombre}="${valor.text}"`);
        ts.forEachChild(n, visitar);
      };
      visitar(src);
    }
    expect(fijos).toEqual([]);
  });
});

describe('Activar el idioma fuera del dibujo', () => {
  afterEach(() => usePreferencias.setState({ idioma: null }));

  test('elegir inglés en Ajustes lo activa en ese momento, antes de que la raíz vuelva a dibujar', () => {
    elegirIdioma('en');
    expect(i18n.locale).toBe('en');
    expect(t`Cerrar sesión`).toBe('Sign out');

    elegirIdioma('es');
    expect(i18n.locale).toBe('es');
  });

  test('al leer el idioma guardado (al abrir la app) también se activa', () => {
    usePreferencias.setState({ idioma: 'en' });
    expect(i18n.locale).toBe('en');
  });

  test('guardia: la raíz no activa el idioma mientras dibuja', () => {
    // Activarlo al dibujar hace que Lingui actualice su proveedor en medio del
    // dibujo de RootLayout: React mostraba "Cannot update a component while
    // rendering a different component" al pasar a inglés (visto en Expo Go).
    const raiz = readFileSync(join(__dirname, '../../app/_layout.tsx'), 'utf8');
    expect(raiz).not.toMatch(/aplicarIdioma\(|loadAndActivate\(|i18n\.activate\(/);
  });
});
