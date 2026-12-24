import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import type { CachePermisos } from './cache-permisos';
import { type PermisoRequerido, PermisosGuard } from './permisos.guard';

// El guard con una caché de permisos falsa, para que corra en CI sin
// PostgreSQL ni Redis. Qué membresías cuentan como activas lo prueba
// cache-permisos.spec.ts; las e2e (test/permisos.e2e-spec.ts) prueban todo
// junto con la base real.
const USUARIO = '8f1c2d7a-3b4e-4f6a-9c1d-2e3f4a5b6c7d';
const EMPRESA = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';

interface MembresiaFalsa {
  estado: string;
  clave: string | null;
  nivel?: string;
}

function armar(
  requerido: PermisoRequerido | undefined,
  membresia: MembresiaFalsa | null,
  sesion: Partial<SesionActual> | null = {},
) {
  // Como la caché real: solo devuelve algo si la membresía está activa.
  const obtener = jest.fn().mockResolvedValue(
    membresia?.estado === 'activa'
      ? {
          membresiaId: 'm-1',
          rolId: 'r-1',
          rolClave: membresia.clave,
          permisos:
            membresia.nivel && requerido
              ? { [requerido.modulo]: membresia.nivel }
              : {},
        }
      : null,
  );
  const cache = { obtener } as unknown as CachePermisos;
  const reflector = {
    getAllAndOverride: () => requerido,
  } as unknown as Reflector;
  const peticion = {
    sesionActual: sesion
      ? {
          usuarioId: USUARIO,
          sesionId: 's-1',
          empresaId: EMPRESA,
          usuario: { id: USUARIO },
          ...sesion,
        }
      : undefined,
  };
  const contexto = {
    switchToHttp: () => ({ getRequest: () => peticion }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
  return {
    pasa: () => new PermisosGuard(cache, reflector).canActivate(contexto),
    obtener,
    peticion,
  };
}

const resultado = (promesa: Promise<unknown>) =>
  promesa.then(
    () => 'pasa',
    (error: { codigo?: string; getStatus?: () => number }) =>
      `${error.getStatus?.()} ${error.codigo ?? ''}`.trim(),
  );

const casosEditar: PermisoRequerido = { modulo: 'casos', nivel: 'editar' };
const casosVer: PermisoRequerido = { modulo: 'casos', nivel: 'ver' };
const aprobarIa: PermisoRequerido = { modulo: 'aprobar_ia', nivel: 'editar' };

describe('PermisosGuard', () => {
  it('pasa con membresía activa y el nivel justo, y guarda la membresía', async () => {
    const { pasa, obtener, peticion } = armar(casosEditar, {
      estado: 'activa',
      clave: 'abogado',
      nivel: 'editar',
    });
    expect(await resultado(pasa())).toBe('pasa');
    expect(peticion.sesionActual?.membresia).toEqual({
      id: 'm-1',
      rolId: 'r-1',
      rolClave: 'abogado',
    });
    // Pide los permisos de la empresa del token y la persona del token.
    expect(obtener).toHaveBeenCalledWith(EMPRESA, USUARIO);
  });

  it('"editar" incluye "ver"', async () => {
    const { pasa } = armar(casosVer, {
      estado: 'activa',
      clave: 'abogado',
      nivel: 'editar',
    });
    expect(await resultado(pasa())).toBe('pasa');
  });

  it.each([
    ['"ver" no alcanza para "editar"', casosEditar, 'ver'],
    ['"ninguno" no alcanza para "ver"', casosVer, 'ninguno'],
    ['sin fila para el módulo cuenta como "ninguno"', casosVer, undefined],
  ])('403 SIN_PERMISO: %s', async (_caso, requerido, nivel) => {
    const { pasa } = armar(requerido, {
      estado: 'activa',
      clave: 'contador',
      nivel,
    });
    expect(await resultado(pasa())).toBe('403 SIN_PERMISO');
  });

  it.each(['en_espera', 'suspendida', 'rechazada'])(
    '403 SIN_ACCESO_EMPRESA con la membresía %s (la caché no la da por activa), aunque el rol tenga el permiso',
    async (estado) => {
      const { pasa } = armar(casosVer, {
        estado,
        clave: 'administrador',
        nivel: 'editar',
      });
      expect(await resultado(pasa())).toBe('403 SIN_ACCESO_EMPRESA');
    },
  );

  it('403 SIN_ACCESO_EMPRESA si no es miembro de la empresa del token', async () => {
    const { pasa } = armar(casosVer, null);
    expect(await resultado(pasa())).toBe('403 SIN_ACCESO_EMPRESA');
  });

  it('403 EMPRESA_NO_ELEGIDA si el token no trae empresa (tid null), sin consultar permisos', async () => {
    const { pasa, obtener } = armar(
      casosVer,
      { estado: 'activa', clave: 'administrador', nivel: 'editar' },
      { empresaId: null },
    );
    expect(await resultado(pasa())).toBe('403 EMPRESA_NO_ELEGIDA');
    expect(obtener).not.toHaveBeenCalled();
  });

  it.each([
    ['administrador', 'pasa'],
    ['abogado', 'pasa'],
    ['asistente_legal', '403 SIN_PERMISO'],
    ['contador', '403 SIN_PERMISO'],
    ['solo_lectura', '403 SIN_PERMISO'],
    [null, '403 SIN_PERMISO'],
  ])(
    'aprobar IA con nivel "editar" en la base: rol %s → %s',
    async (clave, esperado) => {
      // El nivel está en "editar" para todos a propósito: la regla de negocio
      // no depende solo de la matriz, que se puede editar.
      const { pasa } = armar(aprobarIa, {
        estado: 'activa',
        clave,
        nivel: 'editar',
      });
      expect(await resultado(pasa())).toBe(esperado);
    },
  );

  it('500 si se usa sin @RequierePermiso() o sin JwtAuthGuard delante', async () => {
    const membresia = { estado: 'activa', clave: 'abogado', nivel: 'editar' };
    expect(await resultado(armar(undefined, membresia).pasa())).toBe('500');
    expect(await resultado(armar(casosVer, membresia, null).pasa())).toBe(
      '500',
    );
  });
});
