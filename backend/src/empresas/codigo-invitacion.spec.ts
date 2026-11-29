import {
  codigoConGuion,
  hashCodigo,
  normalizarCodigo,
} from './codigo-invitacion';

const SECRETO = 'x'.repeat(32);

describe('Códigos de invitación', () => {
  it('normaliza: mayúsculas, sin guion ni espacios', () => {
    expect(normalizarCodigo('acc-7k2')).toBe('ACC7K2');
    expect(normalizarCodigo(' ACC 7K2 ')).toBe('ACC7K2');
    expect(codigoConGuion('ACC7K2')).toBe('ACC-7K2');
  });

  it('la huella es la misma se escriba como se escriba', () => {
    const base = hashCodigo('ACC-7K2', SECRETO);
    expect(hashCodigo('acc7k2', SECRETO)).toBe(base);
    expect(hashCodigo('ACC 7K2', SECRETO)).toBe(base);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
  });

  it('nunca guarda el código y depende del secreto del servidor (HMAC)', () => {
    const base = hashCodigo('ACC7K2', SECRETO);
    expect(base).not.toContain('ACC7K2');
    expect(hashCodigo('ACC7K2', 'y'.repeat(32))).not.toBe(base);
    expect(hashCodigo('ACC7K3', SECRETO)).not.toBe(base);
  });
});
