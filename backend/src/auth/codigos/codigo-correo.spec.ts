import {
  coincide,
  generarCodigo,
  hashCodigo,
  huellaCorreo,
} from './codigo-correo';

const SECRETO = 'x'.repeat(32);

describe('Códigos de 6 dígitos por correo (B27 y B28)', () => {
  it('6 dígitos, con ceros a la izquierda, al azar', () => {
    const codigos = Array.from({ length: 2000 }, generarCodigo);
    for (const codigo of codigos) expect(codigo).toMatch(/^\d{6}$/);
    // Un millón de combinaciones: 2000 seguidos casi no se repiten.
    expect(new Set(codigos).size).toBeGreaterThan(1990);
  });

  it('el hash no contiene el código y depende del dueño y del secreto', () => {
    const base = hashCodigo('123456', 'persona-1', SECRETO);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(base).not.toContain('123456');
    expect(hashCodigo('123456', 'persona-2', SECRETO)).not.toBe(base);
    expect(hashCodigo('123456', 'persona-1', 'y'.repeat(32))).not.toBe(base);
    expect(hashCodigo('123457', 'persona-1', SECRETO)).not.toBe(base);
  });

  it('coincide solo con el código y el dueño correctos', () => {
    const guardado = hashCodigo('004817', 'persona-1', SECRETO);
    expect(coincide('004817', 'persona-1', guardado, SECRETO)).toBe(true);
    expect(coincide('004818', 'persona-1', guardado, SECRETO)).toBe(false);
    expect(coincide('004817', 'persona-2', guardado, SECRETO)).toBe(false);
    // Un valor guardado raro no lanza: simplemente no coincide.
    expect(coincide('004817', 'persona-1', 'abc', SECRETO)).toBe(false);
  });

  it('la huella del correo no depende de mayúsculas ni espacios, y no lo contiene', () => {
    const huella = huellaCorreo('ana@estudio.ec', SECRETO);
    expect(huellaCorreo('  ANA@Estudio.EC ', SECRETO)).toBe(huella);
    expect(huella).not.toContain('ana');
    expect(huellaCorreo('ana@estudio.ec', 'y'.repeat(32))).not.toBe(huella);
    // Distinta del hash de un código con el mismo texto: otro propósito.
    expect(hashCodigo('ana@estudio.ec', '', SECRETO)).not.toBe(huella);
  });
});
