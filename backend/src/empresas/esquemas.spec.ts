import { esquemaCodigo, esquemaNuevaEmpresa } from './esquemas';

const empresa = {
  tipo: 'empresa',
  razonSocial: '  Estudio Ruiz  ',
  ruc: '1790012345001',
  tamanoEquipo: '6-20',
};

describe('POST /tenants: esquema', () => {
  it('empresa válida: recorta la razón social y traduce el tamaño a la base', () => {
    expect(esquemaNuevaEmpresa.parse(empresa)).toEqual({
      tipo: 'empresa',
      razonSocial: 'Estudio Ruiz',
      ruc: '1790012345001',
      tamanoEquipo: 'de_6_a_20',
    });
  });

  it.each([
    ['1-5', 'de_1_a_5'],
    ['21-50', 'de_21_a_50'],
    ['50+', 'mas_de_50'],
  ])('tamaño %s → %s', (tamano, guardado) => {
    expect(
      esquemaNuevaEmpresa.parse({ ...empresa, tamanoEquipo: tamano }),
    ).toMatchObject({ tamanoEquipo: guardado });
  });

  it('espacio personal: solo el tipo', () => {
    expect(esquemaNuevaEmpresa.parse({ tipo: 'personal' })).toEqual({
      tipo: 'personal',
    });
  });

  it.each([
    ['RUC con cédula inválida', { ruc: '1710034064001' }],
    ['tamaño desconocido', { tamanoEquipo: '100' }],
    ['razón social sin letras', { razonSocial: '---' }],
    ['tenantId en el cuerpo', { tenantId: 'x' }],
  ])('rechaza: %s', (_caso, cambio) => {
    expect(
      esquemaNuevaEmpresa.safeParse({ ...empresa, ...cambio }).success,
    ).toBe(false);
  });

  it('el espacio personal no acepta datos de empresa', () => {
    expect(
      esquemaNuevaEmpresa.safeParse({ tipo: 'personal', ruc: '1790012345001' })
        .success,
    ).toBe(false);
  });
});

describe('Código de invitación: esquema', () => {
  it('acepta con o sin guion y lo deja normalizado', () => {
    expect(esquemaCodigo.parse({ codigo: 'acc-7k2' })).toEqual({
      codigo: 'ACC7K2',
    });
  });

  it.each(['ACC-7K', 'ACC-7K22', '', '------'])('rechaza "%s"', (codigo) => {
    expect(esquemaCodigo.safeParse({ codigo }).success).toBe(false);
  });
});
