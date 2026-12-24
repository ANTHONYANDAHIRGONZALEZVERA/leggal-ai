import { esquemaFiltroAuditoria } from './esquemas';

describe('GET /audit: filtros', () => {
  it('sin nada: 50 por página', () => {
    expect(esquemaFiltroAuditoria.parse({})).toEqual({ limite: 50 });
  });

  it('convierte límite y fechas (con zona horaria)', () => {
    expect(
      esquemaFiltroAuditoria.parse({
        limite: '10',
        desde: '2026-12-01T00:00:00-05:00',
        hasta: '2026-12-02T00:00:00Z',
        plataforma: 'android',
        cliente: 'app',
        accion: 'membresia.*',
      }),
    ).toEqual({
      limite: 10,
      desde: new Date('2026-12-01T05:00:00Z'),
      hasta: new Date('2026-12-02T00:00:00Z'),
      plataforma: 'android',
      cliente: 'app',
      accion: 'membresia.*',
    });
  });

  it.each([
    'membresia',
    'membresia.*',
    'membresia.suspender',
    'auth.login_fallido',
  ])('acción válida: %s', (accion) => {
    expect(esquemaFiltroAuditoria.safeParse({ accion }).success).toBe(true);
  });

  it.each([
    ['acción con mayúsculas o espacios', { accion: 'DROP TABLE' }],
    ['acción con dos niveles', { accion: 'a.b.c' }],
    ['límite 0', { limite: '0' }],
    ['límite 101', { limite: '101' }],
    ['límite con decimales', { limite: '2.5' }],
    ['fecha sin formato ISO', { desde: '01/12/2026' }],
    ['plataforma desconocida', { plataforma: 'symbian' }],
    ['parámetro desconocido', { tenantId: 'x' }],
  ])('rechaza: %s', (_caso, filtro) => {
    expect(esquemaFiltroAuditoria.safeParse(filtro).success).toBe(false);
  });

  it('rechaza "hasta" anterior a "desde", marcando "hasta"', () => {
    const resultado = esquemaFiltroAuditoria.safeParse({
      desde: '2026-12-02T00:00:00Z',
      hasta: '2026-12-01T00:00:00Z',
    });
    expect(resultado.error?.issues[0].path).toEqual(['hasta']);
  });
});
