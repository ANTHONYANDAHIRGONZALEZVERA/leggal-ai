import {
  aplicarContextoBd,
  conContextoBd,
  contextoBd,
  fijarContextoBd,
  usarEmpresaEnTransaccion,
} from './contexto-bd';

const espera = () => new Promise((r) => setTimeout(r, 5));

describe('Contexto de RLS por petición (B36)', () => {
  it('cada petición empieza vacía y no ve el contexto de otra', async () => {
    const vistas = await Promise.all(
      ['empresa-1', 'empresa-2'].map((tenantId) =>
        conContextoBd(async () => {
          expect(contextoBd()).toEqual({
            tenantId: null,
            usuarioId: null,
            hashInvitacion: null,
          });
          fijarContextoBd({ tenantId });
          await espera();
          return contextoBd()?.tenantId;
        }),
      ),
    );
    expect(vistas).toEqual(['empresa-1', 'empresa-2']);
  });

  it('fijar completa el contexto sin borrar lo anterior', async () => {
    await conContextoBd(async () => {
      fijarContextoBd({ usuarioId: 'persona' });
      fijarContextoBd({ hashInvitacion: 'hash' });
      await espera();
      expect(contextoBd()).toEqual({
        tenantId: null,
        usuarioId: 'persona',
        hashInvitacion: 'hash',
      });
    });
  });

  it('copia los tres valores a la transacción; sin valor va vacío', async () => {
    const executeRaw = jest.fn().mockResolvedValue(1);
    await conContextoBd(async () => {
      fijarContextoBd({ tenantId: 'empresa' });
      await aplicarContextoBd({ $executeRaw: executeRaw });
    });
    const [sql, ...valores] = executeRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(sql.join('?')).toContain("set_config('app.tenant_id', ?, true)");
    expect(valores).toEqual(['empresa', '', '']);
  });

  it('el cruce de empresa cambia solo la transacción, no la petición', async () => {
    const executeRaw = jest.fn().mockResolvedValue(1);
    await conContextoBd(async () => {
      fijarContextoBd({ tenantId: 'propia' });
      await usarEmpresaEnTransaccion(
        { $executeRaw: executeRaw },
        'nueva',
        'crear_empresa',
      );
      expect(contextoBd()?.tenantId).toBe('propia');
    });
    expect(executeRaw.mock.calls[0].slice(1)).toEqual(['nueva']);
  });
});
