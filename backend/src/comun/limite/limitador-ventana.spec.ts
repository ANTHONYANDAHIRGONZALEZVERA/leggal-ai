import { LimitadorVentana } from './limitador-ventana';

describe('LimitadorVentana', () => {
  it('deja pasar hasta el máximo y después dice cuánto esperar', () => {
    const limitador = new LimitadorVentana(3, 60_000);
    expect(limitador.registrar('ana', 0)).toBeNull();
    expect(limitador.registrar('ana', 10_000)).toBeNull();
    expect(limitador.registrar('ana', 20_000)).toBeNull();
    // Se libera cuando sale de la ventana el uso más viejo (el del segundo 0).
    expect(limitador.registrar('ana', 30_000)).toBe(30_000);
  });

  it('la ventana se desliza y los rechazos no cuentan como uso', () => {
    const limitador = new LimitadorVentana(2, 60_000);
    limitador.registrar('ana', 0);
    limitador.registrar('ana', 1_000);
    expect(limitador.registrar('ana', 2_000)).not.toBeNull();
    expect(limitador.registrar('ana', 60_001)).toBeNull();
  });

  it('cada clave cuenta por separado', () => {
    const limitador = new LimitadorVentana(1, 60_000);
    expect(limitador.registrar('ana', 0)).toBeNull();
    expect(limitador.registrar('luis', 0)).toBeNull();
    expect(limitador.registrar('ana', 0)).not.toBeNull();
  });

  it('limpia las claves sin usos recientes', () => {
    const limitador = new LimitadorVentana(1, 1_000, 2);
    limitador.registrar('a', 0);
    limitador.registrar('b', 0);
    limitador.registrar('c', 5_000); // supera el tope: borra a y b
    expect(limitador.registrar('a', 5_000)).toBeNull();
    expect(limitador.registrar('c', 5_000)).not.toBeNull();
  });
});
