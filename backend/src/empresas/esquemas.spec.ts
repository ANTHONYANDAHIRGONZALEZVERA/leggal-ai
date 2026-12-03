import {
  esquemaAprobarSolicitud,
  esquemaCodigo,
  esquemaNuevaEmpresa,
  esquemaNuevoCodigo,
} from './esquemas';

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

describe('POST /invitations (B38): esquema', () => {
  const rolId = '3c1d0e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
  const manana = () => new Date(Date.now() + 86_400_000).toISOString();

  it('solo el rol: pide aprobación, sin límite de usos y sin vencimiento', () => {
    expect(esquemaNuevoCodigo.parse({ rolId })).toEqual({
      rolId,
      requiereAprobacion: true,
      usosMaximos: null,
      venceEn: null,
    });
  });

  it('con todo: convierte la fecha (con zona horaria) a Date', () => {
    const venceEn = manana();
    expect(
      esquemaNuevoCodigo.parse({
        rolId,
        requiereAprobacion: false,
        usosMaximos: 10,
        venceEn,
      }),
    ).toEqual({
      rolId,
      requiereAprobacion: false,
      usosMaximos: 10,
      venceEn: new Date(venceEn),
    });
    expect(
      esquemaNuevoCodigo.parse({ rolId, venceEn: '2099-01-01T00:00:00-05:00' })
        .venceEn,
    ).toEqual(new Date('2099-01-01T05:00:00Z'));
  });

  it.each([
    ['sin rol', {}, 'rolId'],
    ['rol que no es uuid', { rolId: 'abogado' }, 'rolId'],
    ['0 usos', { rolId, usosMaximos: 0 }, 'usosMaximos'],
    ['usos con decimales', { rolId, usosMaximos: 2.5 }, 'usosMaximos'],
    ['más de 1000 usos', { rolId, usosMaximos: 1001 }, 'usosMaximos'],
    ['fecha pasada', { rolId, venceEn: '2020-01-01T00:00:00Z' }, 'venceEn'],
    ['fecha sin formato ISO', { rolId, venceEn: '31/12/2026' }, 'venceEn'],
    ['tenantId en el cuerpo', { rolId, tenantId: rolId }, null],
  ])('rechaza: %s', (_caso, datos, campo) => {
    const resultado = esquemaNuevoCodigo.safeParse(datos);
    expect(resultado.success).toBe(false);
    if (campo) {
      expect(resultado.error?.issues[0].path).toEqual([campo]);
    }
  });
});

describe('POST /join-requests/:id/approve (B40): esquema', () => {
  it('sin cuerpo, vacío o con rolId', () => {
    const rolId = '3c1d0e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
    expect(esquemaAprobarSolicitud.parse(undefined)).toBeUndefined();
    expect(esquemaAprobarSolicitud.parse({})).toEqual({});
    expect(esquemaAprobarSolicitud.parse({ rolId })).toEqual({ rolId });
  });

  it.each([
    ['rolId inválido', { rolId: 'admin' }],
    ['campo de más', { estado: 'activa' }],
  ])('rechaza: %s', (_caso, datos) => {
    expect(esquemaAprobarSolicitud.safeParse(datos).success).toBe(false);
  });
});
