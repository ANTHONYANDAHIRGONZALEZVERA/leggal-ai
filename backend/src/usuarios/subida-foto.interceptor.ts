import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Observable } from 'rxjs';
import { ErrorApi } from '../comun/errores/error-api';
import { fotoInvalida, MAXIMO_BYTES_FOTO } from './foto-perfil.service';

// multer en memoria con topes: corta la lectura apenas el archivo pasa de
// 5 MB (no lo recibe entero para después medirlo) y solo admite el campo foto.
const Multer = FileInterceptor('foto', {
  limits: { fileSize: MAXIMO_BYTES_FOTO, files: 1, fields: 0, parts: 1 },
});

/**
 * Lee el multipart de POST /users/me/avatar y traduce los errores de multer
 * al formato del contrato: 413 ARCHIVO_MUY_GRANDE y 400 VALIDACION en
 * campos.foto (campo con otro nombre, dos archivos, cuerpo mal formado).
 */
@Injectable()
export class SubidaFotoInterceptor implements NestInterceptor {
  private readonly multer = new Multer();

  async intercept(
    contexto: ExecutionContext,
    siguiente: CallHandler,
  ): Promise<Observable<unknown>> {
    try {
      return await this.multer.intercept(contexto, siguiente);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) {
        throw new ErrorApi(
          HttpStatus.PAYLOAD_TOO_LARGE,
          'ARCHIVO_MUY_GRANDE',
          'La foto pesa más de 5 MB.',
        );
      }
      if (error instanceof BadRequestException) {
        throw fotoInvalida('Envía una sola imagen en el campo "foto".');
      }
      throw error;
    }
  }
}
