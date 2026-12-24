import { ErrorApi } from '../comun/errores/error-api';
import { codificarCursor, leerCursor } from './cursor';

describe('Cursor de GET /audit', () => {
  const posicion = {
    creadoEn: new Date('2026-12-02T15:04:05.123Z'),
    id: '3c1d0e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f',
  };

  it('ida y vuelta: misma fecha (con milisegundos) y mismo id', () => {
    const cursor = codificarCursor(posicion);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(leerCursor(cursor)).toEqual(posicion);
  });

  it.each([
    ['texto cualquiera', 'no-es-un-cursor'],
    ['JSON que no es la pareja', Buffer.from('{"a":1}').toString('base64url')],
    [
      'fecha inválida',
      Buffer.from(JSON.stringify(['ayer', posicion.id])).toString('base64url'),
    ],
    [
      'id que no es uuid',
      Buffer.from(
        JSON.stringify([posicion.creadoEn.toISOString(), "1' OR '1'='1"]),
      ).toString('base64url'),
    ],
  ])('rechaza %s con 400 en "cursor"', (_caso, cursor) => {
    try {
      leerCursor(cursor);
      throw new Error('debió fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(ErrorApi);
      expect(error).toMatchObject({
        codigo: 'VALIDACION',
        campos: { cursor: expect.any(String) },
      });
    }
  });
});
