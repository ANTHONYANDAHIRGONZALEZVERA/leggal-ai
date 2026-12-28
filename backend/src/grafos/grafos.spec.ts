import { randomUUID } from 'node:crypto';
import type { AristaGrafo, NodoGrafo } from '../generated/prisma/client';
import {
  esquemaFiltroRed,
  esquemaGenerarDesdeAnalisis,
  esquemaNuevaArista,
  esquemaNuevoNodo,
  MAXIMOS_GRAFO,
} from './esquemas';
import { aristaRespuesta, nodoRespuesta } from './grafos.service';
import {
  limpiarEtiqueta,
  nivelDeRiesgo,
  normalizarEtiqueta,
  PESO_RIESGO,
  recortar,
  tipoDeParte,
} from './normalizar';

describe('Grafos: etiquetas', () => {
  it('limpiarEtiqueta deja un solo espacio y quita los bordes', () => {
    expect(limpiarEtiqueta('  María \n\t Pérez  ')).toBe('María Pérez');
  });

  it('normalizarEtiqueta ignora tildes, mayúsculas y espacios: misma clave', () => {
    expect(normalizarEtiqueta('  MARÍA   Pérez ')).toBe('maria perez');
    expect(normalizarEtiqueta('Cía. Ñandú')).toBe('cia. nandu');
    expect(normalizarEtiqueta('x'.repeat(250))).toHaveLength(200);
  });

  it('recortar no toca lo corto y corta lo largo en un espacio, con "…"', () => {
    expect(recortar('Riesgo corto')).toBe('Riesgo corto');
    const largo = `${'palabra '.repeat(40)}final`;
    const recortado = recortar(largo, 50);
    expect(recortado.length).toBeLessThanOrEqual(50);
    expect(recortado.endsWith('palabra…')).toBe(true);
    // Sin espacios razonables, corta igual sin pasarse del máximo.
    expect(recortar('x'.repeat(300))).toHaveLength(200);
  });
});

describe('Grafos: partes y riesgos del análisis', () => {
  it.each([
    ['Inmobiliaria Andes S.A.', 'empresa'],
    ['Constructora del Pacífico Cía. Ltda.', 'empresa'],
    ['Servicios Integrales SAS', 'empresa'],
    ['Banco del Austro', 'empresa'],
    ['GAD Municipal de Cuenca', 'empresa'],
    ['Cooperativa de Ahorro Jep', 'empresa'],
    ['María Pérez', 'persona'],
    ['Juan Sánchez Saavedra', 'persona'],
    ['Andrea Salas', 'persona'],
  ])('%s → %s', (nombre, tipo) => {
    expect(tipoDeParte(nombre)).toBe(tipo);
  });

  it('nivelDeRiesgo acepta bajo/alto con cualquier escritura; lo demás es medio', () => {
    expect(nivelDeRiesgo('ALTO')).toBe('alto');
    expect(nivelDeRiesgo(' bajo ')).toBe('bajo');
    expect(nivelDeRiesgo('crítico')).toBe('medio');
    expect(nivelDeRiesgo(undefined)).toBe('medio');
    expect(PESO_RIESGO).toEqual({ bajo: 1, medio: 2, alto: 3 });
  });
});

describe('Grafos: esquemas', () => {
  it('filtro de la red: valores por defecto y conversión desde la URL', () => {
    expect(esquemaFiltroRed.parse({})).toEqual({ profundidad: 2, limite: 100 });
    expect(
      esquemaFiltroRed.parse({
        profundidad: '3',
        limite: '20',
        tipos: 'persona, riesgo,,',
      }),
    ).toEqual({ profundidad: 3, limite: 20, tipos: ['persona', 'riesgo'] });
  });

  it.each([
    [{ profundidad: '0' }],
    [{ profundidad: '4' }],
    [{ profundidad: '1.5' }],
    [{ limite: String(MAXIMOS_GRAFO.limiteRed + 1) }],
    [{ tipos: 'persona,planeta' }],
    [{ tipos: ' , ' }],
    [{ nodoCentralId: 'abc' }],
    [{ clienteId: 'abc' }],
    [{ tenantId: randomUUID() }],
  ])('filtro inválido: %j', (consulta) => {
    expect(esquemaFiltroRed.safeParse(consulta).success).toBe(false);
  });

  it('nodo: estricto, con metadatos planos y limitados', () => {
    expect(
      esquemaNuevoNodo.safeParse({ tipo: 'norma', etiqueta: 'COIP art. 140' })
        .success,
    ).toBe(true);
    expect(
      esquemaNuevoNodo.safeParse({
        tipo: 'norma',
        etiqueta: 'X',
        tenantId: randomUUID(),
      }).success,
    ).toBe(false);
    expect(
      esquemaNuevoNodo.safeParse({
        tipo: 'norma',
        etiqueta: 'X',
        metadatos: { a: { b: 1 } },
      }).success,
    ).toBe(false);
    const muchos = Object.fromEntries(
      Array.from({ length: MAXIMOS_GRAFO.datosMetadatos + 1 }, (_, i) => [
        `k${i}`,
        i,
      ]),
    );
    expect(
      esquemaNuevoNodo.safeParse({
        tipo: 'norma',
        etiqueta: 'X',
        metadatos: muchos,
      }).success,
    ).toBe(false);
  });

  it('arista: peso 1 por defecto, sin bucles y con peso entre 0 y 1000', () => {
    const [origenId, destinoId] = [randomUUID(), randomUUID()];
    expect(
      esquemaNuevaArista.parse({ origenId, destinoId, relacion: 'CITA_NORMA' })
        .peso,
    ).toBe(1);
    const bucle = esquemaNuevaArista.safeParse({
      origenId,
      destinoId: origenId,
      relacion: 'FIRMA',
    });
    expect(bucle.success).toBe(false);
    expect(bucle.error?.issues[0].path).toEqual(['destinoId']);
    expect(
      esquemaNuevaArista.safeParse({
        origenId,
        destinoId,
        relacion: 'FIRMA',
        peso: -1,
      }).success,
    ).toBe(false);
  });

  it('análisis: acepta la respuesta de /ia/analizar-documento tal cual e ignora lo que no usa', () => {
    const datos = esquemaGenerarDesdeAnalisis.parse({
      tituloDocumento: 'Contrato',
      analisis: {
        resumen: 'Resumen',
        partes: [{ nombre: 'Ana', rol: 'arrendadora' }, 'Luis'],
        fechasClave: [{ fecha: '2027-01-01', descripcion: 'Inicio' }],
        riesgos: [{ descripcion: 'Sin garantía', nivel: 'alto' }],
        recomendaciones: ['x'],
        advertenciaLegal: 'y',
        tokensUsados: 10,
      },
    });
    expect(datos.analisis).toEqual({
      resumen: 'Resumen',
      partes: [{ nombre: 'Ana', rol: 'arrendadora' }, 'Luis'],
      fechasClave: [{ fecha: '2027-01-01', descripcion: 'Inicio' }],
      riesgos: [{ descripcion: 'Sin garantía', nivel: 'alto' }],
    });
  });

  it('análisis: listas vacías por defecto, topes y cuerpo estricto', () => {
    expect(
      esquemaGenerarDesdeAnalisis.parse({
        tituloDocumento: 'D',
        analisis: { resumen: 'R' },
      }).analisis,
    ).toEqual({ resumen: 'R', partes: [], fechasClave: [], riesgos: [] });
    const demasiadas = Array.from(
      { length: MAXIMOS_GRAFO.partes + 1 },
      (_, i) => `Parte ${i}`,
    );
    expect(
      esquemaGenerarDesdeAnalisis.safeParse({
        tituloDocumento: 'D',
        analisis: { resumen: 'R', partes: demasiadas },
      }).success,
    ).toBe(false);
    expect(
      esquemaGenerarDesdeAnalisis.safeParse({
        tituloDocumento: 'D',
        analisis: { resumen: 'R' },
        tenantId: randomUUID(),
      }).success,
    ).toBe(false);
  });
});

describe('Grafos: por cliente', () => {
  const clienteId = randomUUID();

  it('filtro de la red: clienteId opcional para la vista local', () => {
    expect(esquemaFiltroRed.parse({ clienteId })).toEqual({
      clienteId,
      profundidad: 2,
      limite: 100,
    });
  });

  it('nodo y análisis aceptan clienteId (uuid) y rechazan uno mal formado', () => {
    expect(
      esquemaNuevoNodo.parse({ tipo: 'persona', etiqueta: 'Ana', clienteId }),
    ).toMatchObject({ clienteId });
    expect(
      esquemaNuevoNodo.safeParse({
        tipo: 'persona',
        etiqueta: 'Ana',
        clienteId: 'abc',
      }).success,
    ).toBe(false);
    expect(
      esquemaGenerarDesdeAnalisis.parse({
        tituloDocumento: 'D',
        clienteId,
        analisis: { resumen: 'R' },
      }),
    ).toMatchObject({ clienteId });
  });

  it('nodoRespuesta devuelve el clienteId del nodo', () => {
    const fecha = new Date('2026-12-13T10:00:00.000Z');
    const fila: NodoGrafo = {
      id: randomUUID(),
      tenantId: randomUUID(),
      tipo: 'documento',
      etiqueta: 'Contrato',
      etiquetaNormalizada: 'contrato',
      descripcion: null,
      metadatos: null,
      referenciaId: null,
      creadoPorId: null,
      clienteId,
      creadoEn: fecha,
      actualizadoEn: fecha,
    };
    expect(nodoRespuesta(fila).clienteId).toBe(clienteId);
  });
});

describe('Grafos: respuestas', () => {
  const fecha = new Date('2026-12-13T10:00:00.000Z');

  it('nodoRespuesta: fechas ISO, sin tenantId ni etiqueta normalizada', () => {
    const fila: NodoGrafo = {
      id: randomUUID(),
      tenantId: randomUUID(),
      tipo: 'persona',
      etiqueta: 'María Pérez',
      etiquetaNormalizada: 'maria perez',
      descripcion: null,
      metadatos: null,
      referenciaId: null,
      creadoPorId: null,
      clienteId: null,
      creadoEn: fecha,
      actualizadoEn: fecha,
    };
    const respuesta = nodoRespuesta(fila);
    expect(respuesta).toEqual({
      id: fila.id,
      tipo: 'persona',
      etiqueta: 'María Pérez',
      descripcion: null,
      metadatos: null,
      referenciaId: null,
      clienteId: null,
      creadoEn: '2026-12-13T10:00:00.000Z',
      actualizadoEn: '2026-12-13T10:00:00.000Z',
    });
    expect(respuesta).not.toHaveProperty('tenantId');
  });

  it('aristaRespuesta: lo que necesita la app para dibujar, sin tenantId', () => {
    const fila: AristaGrafo = {
      id: randomUUID(),
      tenantId: randomUUID(),
      origenId: randomUUID(),
      destinoId: randomUUID(),
      relacion: 'TIENE_RIESGO',
      peso: 3,
      metadatos: { nivel: 'alto' },
      creadoEn: fecha,
    };
    expect(aristaRespuesta(fila)).toEqual({
      id: fila.id,
      origenId: fila.origenId,
      destinoId: fila.destinoId,
      relacion: 'TIENE_RIESGO',
      peso: 3,
      metadatos: { nivel: 'alto' },
      creadoEn: '2026-12-13T10:00:00.000Z',
    });
  });
});
