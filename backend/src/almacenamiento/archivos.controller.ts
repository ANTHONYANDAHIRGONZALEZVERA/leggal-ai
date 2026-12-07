import {
  Controller,
  Get,
  HttpStatus,
  Inject,
  Param,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ErrorApi } from '../comun/errores/error-api';
import { ALMACENAMIENTO, type Almacenamiento } from './almacenamientos';
import { CLAVE_VALIDA } from './claves';
import { tipoPorExtension } from './firma-imagen';

const noEncontrado = () =>
  new ErrorApi(
    HttpStatus.NOT_FOUND,
    'NO_ENCONTRADO',
    'No encontramos ese archivo.',
  );

/**
 * Sirve las fotos de perfil del almacenamiento local. Es pública, como lo
 * será un bucket de R2: la app las muestra con <Image>, que no manda el
 * token. Lo que las protege es el nombre: dos UUID aleatorios que cambian en
 * cada subida, imposibles de adivinar.
 */
@ApiTags('Archivos')
@Controller('archivos')
export class ArchivosController {
  constructor(
    @Inject(ALMACENAMIENTO) private readonly almacenamiento: Almacenamiento,
  ) {}

  @Get('avatares/:usuarioId/:archivo')
  @ApiOperation({ summary: 'Foto de perfil (pública, por su URL aleatoria)' })
  @ApiResponse({
    status: 200,
    description: 'image/jpeg, image/png o image/webp',
  })
  @ApiResponse({ status: 404, description: 'NO_ENCONTRADO' })
  async avatar(
    @Param('usuarioId') usuarioId: string,
    @Param('archivo') archivo: string,
    @Res() respuesta: Response,
  ): Promise<void> {
    const clave = `avatares/${usuarioId}/${archivo}`;
    const tipo = tipoPorExtension(clave);
    // Una clave mal formada (o con "../") ni siquiera llega al disco.
    if (!CLAVE_VALIDA.test(clave) || !tipo) throw noEncontrado();
    const datos = await this.almacenamiento.leer(clave);
    if (!datos) throw noEncontrado();
    respuesta
      // Fijo por el servidor y sin adivinar: un archivo con algo escondido
      // nunca se interpreta como HTML o script.
      .setHeader('Content-Type', tipo.mime)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Content-Security-Policy', "default-src 'none'")
      // Helmet pone same-origin en toda la API; la foto sí se muestra desde
      // otro origen (Expo web en :8081, más adelante el panel).
      .setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      // El nombre cambia en cada subida: el contenido de una URL nunca cambia.
      .setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      .send(datos);
  }
}
