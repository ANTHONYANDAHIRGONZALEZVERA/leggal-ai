import { HttpStatus } from '@nestjs/common';
import { ErrorApi } from '../errores/error-api';
import { IdPipe } from './id.pipe';

describe('IdPipe', () => {
  const pipe = new IdPipe('No encontramos esa solicitud.');

  it('deja pasar un uuid', () => {
    const id = '3c1d0e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f';
    expect(pipe.transform(id)).toBe(id);
  });

  it.each(['123', 'me', "1' OR '1'='1", ''])(
    '"%s" responde 404 NO_ENCONTRADO con el mensaje de la ruta',
    (id) => {
      try {
        pipe.transform(id);
        throw new Error('debió fallar');
      } catch (error) {
        expect(error).toBeInstanceOf(ErrorApi);
        expect(error).toMatchObject({
          codigo: 'NO_ENCONTRADO',
          message: 'No encontramos esa solicitud.',
        });
        expect((error as ErrorApi).getStatus()).toBe(HttpStatus.NOT_FOUND);
      }
    },
  );
});
