// Esta prueba corre en Node (Jest) y lee los archivos de la app: usa sus tipos.
/// <reference types="node" />
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import ts from 'typescript';

import { temaGuardado } from '@/services/tema';

import { aplicarTema, colors, destacado, gradients, temaActual, type, vivo } from '..';

// Lo que hace React Native en desarrollo con el `style` de cada vista al dibujarla.
const congelar: (o: object) => void = require('react-native/Libraries/Utilities/deepFreezeAndThrowOnMutationInDev').default;

afterEach(() => aplicarTema('claro'));

describe('Tema claro y oscuro', () => {
  test('cambia colores, degradados y estilos de texto; al volver queda igual que antes', () => {
    const claros = JSON.stringify({ colors, gradients, type, destacado });
    const violeta = colors.tonos.violeta;

    aplicarTema('oscuro');
    expect(temaActual()).toBe('oscuro');
    expect(colors.fondo).toBe('#0F0C1F');
    expect(type.titulo.color).toBe(colors.texto);
    expect(type.enlace.color).toBe(colors.acento);
    expect(destacado.color).toBe(colors.acento);
    expect(gradients.desvanecer).toContain('#0F0C1F');
    // Los objetos anidados son los mismos: quien guardó `colors.tonos.violeta` ve el color nuevo.
    expect(colors.tonos.violeta).toBe(violeta);
    expect(violeta.fondo).toBe('#2A2160');

    aplicarTema('claro');
    expect(JSON.stringify({ colors, gradients, type, destacado })).toBe(claros);
  });

  test('en desarrollo React Native congela los estilos dibujados: igual cambian de color', () => {
    // Antes, al pasar a oscuro en Expo Go, cambiar el color de un estilo congelado
    // lanzaba un error y los textos quedaban con la tinta del tema claro.
    const boton = vivo({ alto: 50, contenedor: { get backgroundColor() { return colors.superficie; } } });
    congelar([type.cuerpo, destacado, type.titulo]);
    congelar(boton.contenedor);

    expect(() => aplicarTema('oscuro')).not.toThrow();
    expect(type.cuerpo.color).toBe(colors.texto);
    expect(type.titulo.color).toBe(colors.texto);
    expect(destacado.color).toBe(colors.acento);
    expect(boton.contenedor.backgroundColor).toBe(colors.superficie);
    expect(colors.texto).not.toBe('#17142E');
  });

  test('las dos paletas tienen los mismos colores (ninguno queda sin su versión oscura)', () => {
    const claves = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? claves(v).map((c) => `${k}.${c}`) : [k]));
    const claro = claves(colors);
    aplicarTema('oscuro');
    expect(claves(colors)).toEqual(claro);
  });

  test('solo hay Claro y Oscuro: lo guardado por una versión anterior ("sistema") queda en Claro', () => {
    expect(temaGuardado('oscuro')).toBe('oscuro');
    expect(temaGuardado('claro')).toBe('claro');
    expect(temaGuardado('sistema')).toBe('claro');
    expect(temaGuardado(undefined)).toBe('claro');
  });
});

// Un color leído fuera de una función (constante del módulo) se copia al abrir
// la app y no cambia con el tema. Solo se permiten objetos (`colors.tonos.x`),
// que se actualizan solos, o leerlo con un `get`.
describe('Guardia del tema', () => {
  test('ningún archivo lee un color del tema fuera de un componente o función', () => {
    const raiz = join(__dirname, '..', '..');
    const archivos = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e): string[] => {
        const p = join(d, e.name);
        if (e.isDirectory()) return e.name === '__tests__' || e.name === 'theme' ? [] : archivos(p);
        return /\.tsx?$/.test(e.name) ? [p] : [];
      });
    const objetos = /^(colors\.tonos(\.\w+)?|colors\.splash|colors|gradients)$/;
    const enFuncion = (n: ts.Node) => {
      for (let p = n.parent; p; p = p.parent) if (ts.isFunctionLike(p)) return true;
      return false;
    };
    const fijos: string[] = [];
    for (const f of archivos(raiz)) {
      const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true);
      const visitar = (n: ts.Node) => {
        if (ts.isPropertyAccessExpression(n) && !ts.isPropertyAccessExpression(n.parent)) {
          const t = n.getText(src);
          if (/^(colors|gradients)\./.test(t) && !objetos.test(t) && !enFuncion(n)) {
            fijos.push(`${relative(raiz, f)}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${t}`);
          }
        }
        ts.forEachChild(n, visitar);
      };
      visitar(src);
    }
    expect(fijos).toEqual([]);
  });

  // Lo que la raíz dibuja sin `key` no se vuelve a montar al cambiar el tema, y
  // el compilador de React guardaría sus estilos con los colores de la primera
  // vez (la capa "Aplicando…" se vio clara en oscuro). En Jest el compilador no
  // corre, por eso se revisa el código.
  // En desarrollo React Native congela los estilos al dibujarlos (theme/vivo.ts):
  // una constante con un `get` de color queda fija si no está sellada con `vivo`,
  // y una copia de `type.x` hecha al cargar el archivo se queda con su color.
  test('las constantes del módulo con colores del tema van en vivo() y no copian type', () => {
    const raiz = join(__dirname, '..', '..');
    const archivos = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e): string[] => {
        const p = join(d, e.name);
        if (e.isDirectory()) return e.name === '__tests__' || e.name === 'theme' ? [] : archivos(p);
        return /\.tsx?$/.test(e.name) ? [p] : [];
      });
    const malas: string[] = [];
    for (const f of archivos(raiz)) {
      const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true);
      const donde = (n: ts.Node) => `${relative(raiz, f)}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
      for (const st of src.statements) {
        if (!ts.isVariableStatement(st)) continue;
        for (const d of st.declarationList.declarations) {
          const init = d.initializer;
          if (!init || ts.isArrowFunction(init) || ts.isFunctionExpression(init)) continue;
          const envuelta = ts.isCallExpression(init) && init.expression.getText(src) === 'vivo';
          const visitar = (n: ts.Node) => {
            if (ts.isGetAccessor(n) && /\b(colors|gradients)\./.test(n.getText(src)) && !envuelta) malas.push(`${donde(n)} get sin vivo()`);
            if (ts.isSpreadAssignment(n) && /^(type\.\w+|destacado)$/.test(n.expression.getText(src))) malas.push(`${donde(n)} copia ${n.expression.getText(src)}`);
            if (!ts.isArrowFunction(n) && !ts.isFunctionExpression(n) && !ts.isGetAccessor(n)) ts.forEachChild(n, visitar);
          };
          visitar(init);
        }
      }
    }
    expect(malas).toEqual([]);
  });

  test('los componentes de la raíz que no se vuelven a montar y usan colores no se memorizan', () => {
    const raiz = join(__dirname, '..', '..');
    const layout = readFileSync(join(raiz, 'app', '_layout.tsx'), 'utf8');
    const importados = new Map(
      [...layout.matchAll(/import \{ ([\w, ]+) \} from '@\/components\/([\w-]+)'/g)].flatMap(([, nombres, archivo]) =>
        nombres.split(',').map((n) => [n.trim(), archivo] as const),
      ),
    );
    const sinClave = [...layout.matchAll(/<(\w+)(?![^>]*\bkey=)[^>]*\/>/g)].map(([, nombre]) => nombre);
    const revisados = sinClave.filter((n) => importados.has(n));
    expect(revisados).toContain('CapaCambioApariencia');
    const conMemo = revisados.filter((n) => {
      const codigo = readFileSync(join(raiz, 'components', `${importados.get(n)}.tsx`), 'utf8');
      return /\bcolors\./.test(codigo) && !codigo.includes("'use no memo'");
    });
    expect(conMemo).toEqual([]);
  });
});
