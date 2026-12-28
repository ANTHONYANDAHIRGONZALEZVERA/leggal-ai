import {
  esquemaAprobarSolicitud,
  esquemaCambioMiembro,
  esquemaCambioPermisos,
  esquemaCodigo,
  esquemaEditarEmpresa,
  esquemaFiltroMiembros,
  esquemaNuevaEmpresa,
  esquemaNuevoCodigo,
  esquemaSuspension,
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

describe('GET /members (B41): filtros', () => {
  const rolId = '3c1d0e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';

  it('sin filtros', () => {
    expect(esquemaFiltroMiembros.parse({})).toEqual({});
  });

  it('recorta la búsqueda y quita la arroba del @usuario', () => {
    expect(esquemaFiltroMiembros.parse({ q: '  @andrea.r ' })).toEqual({
      q: 'andrea.r',
    });
  });

  it.each(['', '   ', '@'])('búsqueda vacía ("%s") no filtra', (q) => {
    expect(esquemaFiltroMiembros.parse({ q }).q).toBeUndefined();
  });

  it('rol y estado', () => {
    expect(
      esquemaFiltroMiembros.parse({ rolId, estado: 'suspendida' }),
    ).toEqual({ rolId, estado: 'suspendida' });
  });

  it.each([
    ['rol que no es uuid', { rolId: 'abogado' }],
    ['estado de solicitud', { estado: 'en_espera' }],
    ['búsqueda de más de 80', { q: 'a'.repeat(81) }],
    ['parámetro desconocido', { tenantId: rolId }],
  ])('rechaza: %s', (_caso, filtro) => {
    expect(esquemaFiltroMiembros.safeParse(filtro).success).toBe(false);
  });
});

describe('PATCH /members/:id (B41): esquema', () => {
  it('pide un rolId uuid y nada más', () => {
    const rolId = '3c1d0e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
    expect(esquemaCambioMiembro.parse({ rolId })).toEqual({ rolId });
    expect(esquemaCambioMiembro.safeParse({}).success).toBe(false);
    expect(
      esquemaCambioMiembro.safeParse({ rolId, estado: 'activa' }).success,
    ).toBe(false);
  });
});

describe('POST /members/:id/suspend (B41): esquema', () => {
  it('sin cuerpo o vacío: sin motivo', () => {
    expect(esquemaSuspension.parse(undefined)).toEqual({ motivo: undefined });
    expect(esquemaSuspension.parse({})).toEqual({ motivo: undefined });
  });

  it('recorta el motivo; vacío o solo espacios cuenta como ninguno', () => {
    expect(esquemaSuspension.parse({ motivo: '  Licencia  ' })).toEqual({
      motivo: 'Licencia',
    });
    expect(esquemaSuspension.parse({ motivo: '   ' })).toEqual({
      motivo: undefined,
    });
  });

  it('rechaza más de 500 caracteres, otro tipo y campos de más', () => {
    expect(
      esquemaSuspension.parse({ motivo: 'x'.repeat(500) }).motivo,
    ).toHaveLength(500);
    expect(
      esquemaSuspension.safeParse({ motivo: 'x'.repeat(501) }).success,
    ).toBe(false);
    expect(esquemaSuspension.safeParse({ motivo: 5 }).success).toBe(false);
    expect(esquemaSuspension.safeParse({ estado: 'activa' }).success).toBe(
      false,
    );
  });
});

describe('PATCH /tenants/:id (B42): esquema', () => {
  it('razón social sola (recortada), RUC solo o los dos', () => {
    expect(
      esquemaEditarEmpresa.parse({ razonSocial: '  Estudio Lex ' }),
    ).toEqual({ razonSocial: 'Estudio Lex' });
    expect(esquemaEditarEmpresa.parse({ ruc: '1790012345001' })).toEqual({
      ruc: '1790012345001',
    });
    expect(
      esquemaEditarEmpresa.parse({
        razonSocial: 'Estudio Lex',
        ruc: '1790012345001',
      }),
    ).toEqual({ razonSocial: 'Estudio Lex', ruc: '1790012345001' });
  });

  it.each([
    ['vacío', {}],
    ['razón social sin letras', { razonSocial: '---' }],
    ['RUC con cédula inválida', { ruc: '1710034064001' }],
    ['tamaño de equipo (no se edita aquí)', { tamanoEquipo: '1-5' }],
    ['tenantId', { razonSocial: 'Estudio Lex', tenantId: 'x' }],
  ])('rechaza: %s', (_caso, datos) => {
    expect(esquemaEditarEmpresa.safeParse(datos).success).toBe(false);
  });
});

describe('PATCH /roles/:id/permissions (B44): esquema', () => {
  it('uno o varios módulos con su nivel', () => {
    expect(
      esquemaCambioPermisos.parse({
        permisos: { casos: 'editar', auditoria: 'ninguno' },
      }),
    ).toEqual({ permisos: { casos: 'editar', auditoria: 'ninguno' } });
  });

  it.each([
    ['sin permisos', {}],
    ['permisos vacío', { permisos: {} }],
    ['módulo desconocido', { permisos: { facturacion: 'ver' } }],
    ['nivel desconocido', { permisos: { casos: 'todo' } }],
    ['campo de más', { permisos: { casos: 'ver' }, rolId: 'x' }],
  ])('rechaza: %s', (_caso, datos) => {
    expect(esquemaCambioPermisos.safeParse(datos).success).toBe(false);
  });
});
