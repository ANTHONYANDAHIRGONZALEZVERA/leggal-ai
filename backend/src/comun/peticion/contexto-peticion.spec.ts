import type { Request } from 'express';
import { detalleConDispositivo, extraerContexto } from './contexto-peticion';
import { DISPOSITIVO_DESCONOCIDO } from './dispositivo';

function peticion(
  headers: Record<string, string | string[]>,
  ip = '192.168.1.20',
): Request {
  return { headers, ip } as unknown as Request;
}

describe('extraerContexto', () => {
  it('lee dispositivo, versión e IP', () => {
    expect(
      extraerContexto(
        peticion({
          'user-agent': 'okhttp/4.12.0',
          'x-dispositivo': 'android',
          'x-version-app': '1.0.0',
        }),
      ),
    ).toEqual({
      dispositivo: expect.objectContaining({
        plataforma: 'android',
        cliente: 'app',
        fuente: 'user-agent',
      }),
      versionApp: '1.0.0',
      ip: '192.168.1.20',
    });
  });

  it('sin cabeceras: dispositivo desconocido y versión nula, sin rechazar', () => {
    expect(extraerContexto(peticion({}))).toEqual({
      dispositivo: DISPOSITIVO_DESCONOCIDO,
      versionApp: null,
      ip: '192.168.1.20',
    });
  });

  it.each(['1.0', 'v1.0.0', '1.0.0-beta', '1.0.0; DROP TABLE'])(
    'ignora la versión mal formada "%s"',
    (version) => {
      expect(
        extraerContexto(peticion({ 'x-version-app': version })).versionApp,
      ).toBeNull();
    },
  );
});

describe('detalleConDispositivo', () => {
  const contexto = extraerContexto(peticion({ 'x-dispositivo': 'ios' }));

  it('agrega el dispositivo sin perder los datos de la acción', () => {
    expect(detalleConDispositivo(contexto, { rolId: 'r1' })).toEqual({
      rolId: 'r1',
      dispositivo: contexto.dispositivo,
    });
  });

  it('sin datos de la acción, solo el dispositivo', () => {
    expect(detalleConDispositivo(contexto)).toEqual({
      dispositivo: expect.objectContaining({ plataforma: 'ios' }),
    });
  });

  it('la clave dispositivo no se puede pisar desde los datos de la acción', () => {
    expect(
      detalleConDispositivo(contexto, { dispositivo: 'falso' }).dispositivo,
    ).toBe(contexto.dispositivo);
  });
});
