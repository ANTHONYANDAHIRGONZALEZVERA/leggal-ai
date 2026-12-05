import { desactivarTokensPush } from './tokens-push';

describe('desactivarTokensPush', () => {
  const bdFalsa = () => {
    const updateMany = jest.fn().mockReturnValue(Promise.resolve({ count: 0 }));
    return { bd: { tokenPush: { updateMany } } as never, updateMany };
  };
  const where = (updateMany: jest.Mock) =>
    (updateMany.mock.calls[0][0] as { where: unknown }).where;

  it('todos los de la persona', () => {
    const { bd, updateMany } = bdFalsa();
    void desactivarTokensPush(bd, 'usr-1');
    expect(where(updateMany)).toEqual({ usuarioId: 'usr-1', activo: true });
  });

  it('los de una sesión (logout)', () => {
    const { bd, updateMany } = bdFalsa();
    void desactivarTokensPush(bd, 'usr-1', { sesionId: 'sid-1' });
    expect(where(updateMany)).toEqual({
      usuarioId: 'usr-1',
      activo: true,
      sesionId: 'sid-1',
    });
  });

  it('todos menos los de una sesión (logout-others)', () => {
    const { bd, updateMany } = bdFalsa();
    void desactivarTokensPush(bd, 'usr-1', { exceptoSesionId: 'sid-1' });
    expect(where(updateMany)).toEqual({
      usuarioId: 'usr-1',
      activo: true,
      sesionId: { not: 'sid-1' },
    });
  });
});
