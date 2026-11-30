import {
  codigoConGuion,
  estadoCodigo,
  generarCodigo,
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

describe('Generar códigos (B38)', () => {
  it('formato ACC-7K2 con letras y números sin confusiones (0/O, 1/I/L)', () => {
    for (let i = 0; i < 200; i++) {
      const codigo = generarCodigo();
      expect(codigo).toMatch(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
      expect(codigo).not.toMatch(/[01OIL]/);
      // Lo que se genera se canjea tal cual: normalizado tiene 6 caracteres.
      expect(normalizarCodigo(codigo)).toHaveLength(6);
    }
  });

  it('al azar: 500 códigos seguidos no se repiten', () => {
    const codigos = new Set(Array.from({ length: 500 }, generarCodigo));
    expect(codigos.size).toBe(500);
  });
});

describe('Estado de un código', () => {
  const ahora = new Date('2026-11-29T12:00:00Z');
  const base = { revocadoEn: null, venceEn: null, usos: 0, usosMaximos: null };

  it.each([
    ['sin límites', {}, 'vigente'],
    ['vence después', { venceEn: new Date('2026-11-30T00:00:00Z') }, 'vigente'],
    ['venció justo ahora', { venceEn: ahora }, 'vencido'],
    ['le queda un uso', { usos: 4, usosMaximos: 5 }, 'vigente'],
    ['sin usos', { usos: 5, usosMaximos: 5 }, 'agotado'],
    [
      'revocado manda sobre vencido y agotado',
      {
        revocadoEn: ahora,
        venceEn: new Date('2026-01-01T00:00:00Z'),
        usos: 5,
        usosMaximos: 5,
      },
      'revocado',
    ],
  ] as const)('%s → %s', (_caso, cambio, esperado) => {
    expect(estadoCodigo({ ...base, ...cambio }, ahora)).toBe(esperado);
  });
});
