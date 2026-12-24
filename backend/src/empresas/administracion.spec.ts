import { InternalServerErrorException } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { Prisma } from '../generated/prisma/client';
import { empresaDeEquipo, rolDeLaEmpresa } from './administracion';

// Base de datos falsa: solo lo que usan estas funciones.
function bdCon(datos: { tipo?: 'empresa' | 'personal'; rol?: object | null }) {
  const bd = {
    empresa: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({ tipo: datos.tipo }),
    },
    rol: { findFirst: jest.fn().mockResolvedValue(datos.rol ?? null) },
  };
  return { bd, tx: bd as unknown as Prisma.TransactionClient };
}

const sesion: SesionActual = {
  usuarioId: 'u1',
  sesionId: 's1',
  empresaId: 'e1',
  membresia: { id: 'm1', rolId: 'r1', rolClave: 'administrador' },
};

describe('Administración: piezas comunes (B38 y B40)', () => {
  it('empresa de equipo: devuelve el tenant del token', async () => {
    const { bd, tx } = bdCon({ tipo: 'empresa' });
    await expect(empresaDeEquipo(tx, sesion)).resolves.toBe('e1');
    expect(bd.empresa.findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'e1' } }),
    );
  });

  it('espacio personal: 403 ESPACIO_PERSONAL aunque sea Administrador', async () => {
    const { tx } = bdCon({ tipo: 'personal' });
    await expect(empresaDeEquipo(tx, sesion)).rejects.toMatchObject({
      codigo: 'ESPACIO_PERSONAL',
      status: 403,
    });
  });

  it('sin @RequierePermiso() (sin membresía en la sesión) es un 500', async () => {
    const { tx } = bdCon({ tipo: 'empresa' });
    await expect(
      empresaDeEquipo(tx, { ...sesion, membresia: undefined }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
  });

  it('rol de la empresa: se busca filtrando por el tenant', async () => {
    const rol = { id: 'r2', tenantId: 'e1' };
    const { bd, tx } = bdCon({ rol });
    await expect(rolDeLaEmpresa(tx, 'e1', 'r2')).resolves.toBe(rol);
    expect(bd.rol.findFirst).toHaveBeenCalledWith({
      where: { id: 'r2', tenantId: 'e1' },
    });
  });

  it('rol de otra empresa: 400 VALIDACION en rolId', async () => {
    const { tx } = bdCon({ rol: null });
    const error = await rolDeLaEmpresa(tx, 'e1', 'ajeno').catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ErrorApi);
    expect(error).toMatchObject({
      codigo: 'VALIDACION',
      campos: { rolId: 'Elige un rol de tu empresa' },
    });
  });
});
