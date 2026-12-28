import { randomUUID } from 'node:crypto';
import { esquemaFiltroClientes, esquemaNuevoCliente } from './esquemas';

// Clientes (docs/api/clientes.md): lo que se valida antes de tocar la base.

const persona = {
  tipo: 'persona',
  nombre: 'María Pérez Ruiz',
  identificacion: '1710034065',
};

describe('Clientes: esquemas', () => {
  it('persona con cédula válida y empresa con RUC; recorta los espacios', () => {
    expect(
      esquemaNuevoCliente.parse({
        ...persona,
        nombre: '  María Pérez Ruiz ',
        identificacion: ' 1710034065 ',
      }),
    ).toEqual(persona);
    expect(
      esquemaNuevoCliente.parse({
        tipo: 'empresa',
        nombre: 'Constructora Andina S.A.',
        identificacion: '1790012345001',
      }),
    ).toMatchObject({ identificacion: '1790012345001' });
  });

  it.each([
    ['cédula con verificador incorrecto', { identificacion: '1710034064' }],
    ['persona con un RUC', { identificacion: '1790012345001' }],
    [
      'empresa con una cédula',
      { tipo: 'empresa', identificacion: '1710034065' },
    ],
    [
      'RUC de persona natural con cédula inválida',
      { tipo: 'empresa', identificacion: '1710034064001' },
    ],
    ['identificación con letras', { identificacion: '17100340AB' }],
  ])('identificación no válida: %s', (_caso, cambio) => {
    const resultado = esquemaNuevoCliente.safeParse({ ...persona, ...cambio });
    expect(resultado.success).toBe(false);
    expect(resultado.error?.issues[0].path).toEqual(['identificacion']);
  });

  it.each([
    ['nombre de una letra', { nombre: 'A' }],
    ['nombre sin letras', { nombre: '12345' }],
    ['nombre de más de 120', { nombre: 'a'.repeat(121) }],
    ['tipo desconocido', { tipo: 'otro' }],
    ['campo de más (tenantId)', { tenantId: randomUUID() }],
  ])('cuerpo no válido: %s', (_caso, cambio) => {
    expect(
      esquemaNuevoCliente.safeParse({ ...persona, ...cambio }).success,
    ).toBe(false);
  });

  it('filtro: búsqueda opcional de hasta 80 y sin parámetros de más', () => {
    expect(esquemaFiltroClientes.parse({})).toEqual({});
    expect(esquemaFiltroClientes.parse({ q: ' pérez ' })).toEqual({
      q: 'pérez',
    });
    expect(esquemaFiltroClientes.safeParse({ q: 'x'.repeat(81) }).success).toBe(
      false,
    );
    expect(esquemaFiltroClientes.safeParse({ otro: '1' }).success).toBe(false);
  });
});
