import { HttpStatus, PipeTransform } from '@nestjs/common';
import { ErrorApi } from '../errores/error-api';
import { z } from './zod-es';

const esquemaId = z.uuid();

/**
 * Valida el `:id` de la ruta. Un id con otro formato tampoco existe, así que
 * responde el mismo 404 NO_ENCONTRADO que un id ajeno: no hay un 400 que
 * distinga "mal escrito" de "de otra empresa". Además evita que PostgreSQL
 * reciba un texto que no es uuid (sería un 500).
 *
 * Uso: `@Param('id', new IdPipe('No encontramos esa solicitud.')) id: string`
 */
export class IdPipe implements PipeTransform<string, string> {
  constructor(private readonly mensaje = 'No encontramos lo que buscas.') {}

  transform(valor: string): string {
    if (!esquemaId.safeParse(valor).success) {
      throw new ErrorApi(HttpStatus.NOT_FOUND, 'NO_ENCONTRADO', this.mensaje);
    }
    return valor;
  }
}
