import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Put,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorApi } from '../comun/errores/error-api';
import { ESQUEMA_ERROR } from '../comun/validacion/openapi';
import { DocumentosService } from './documentos.service';
import { archivoMuyGrande } from './limites';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

/**
 * El cuerpo crudo de la petición, sin pasar de `maximo` bytes. Si se pasa,
 * deja de juntar y rechaza con 413 apenas llega el byte de más (no espera a
 * que termine de llegar el resto).
 */
export function leerCuerpo(peticion: Request, maximo: number): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    const partes: Buffer[] = [];
    let total = 0;
    let cortado = false;
    peticion.on('data', (parte: Buffer) => {
      if (cortado) return;
      total += parte.length;
      if (total > maximo) {
        cortado = true;
        partes.length = 0;
        rechazar(archivoMuyGrande());
        return;
      }
      partes.push(parte);
    });
    peticion.on('end', () => {
      if (!cortado) resolver(Buffer.concat(partes, total));
    });
    peticion.on('error', (fallo) => {
      if (!cortado) rechazar(fallo);
    });
  });
}

/**
 * PUT /documents/upload/:token: recibe el archivo con la URL firmada de POST
 * /documents/upload-url (docs/api/documentos.md). No lleva token de sesión,
 * como una URL prefirmada de R2: la autoriza la firma, que fija la clave, los
 * bytes máximos y el vencimiento. Con R2, la app subirá directo al bucket y
 * esta ruta dejará de usarse.
 */
@ApiTags('Documentos')
@Controller('documents')
export class SubidaController {
  constructor(private readonly documentos: DocumentosService) {}

  @Put('upload/:token')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Subir el archivo con la URL firmada (sin token de sesión)',
    description:
      'El archivo va tal cual en el cuerpo (no multipart), con el Content-Type de "cabeceras". Hasta los bytes declarados al pedir la URL (máximo 10 MB). La firma del archivo tiene que coincidir con el tipo. Una URL sirve una sola vez y dura 10 minutos.',
  })
  @ApiConsumes(
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
  )
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiResponse({ status: 204, description: 'Guardado' })
  @error(400, 'VALIDACION: archivo vacío o que no es del tipo declarado')
  @error(403, 'URL_SUBIDA_INVALIDA: vencida, alterada o ya usada')
  @error(413, 'ARCHIVO_MUY_GRANDE: más bytes que los declarados o más de 10 MB')
  async subir(
    @Param('token') token: string,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<void> {
    // La firma primero: sin una URL válida no se lee ni un byte.
    const permiso = this.documentos.permisoSubida(token);
    // Express ya leyó el cuerpo si llegó como JSON o formulario (deja
    // req.body y el flujo terminado): no es un archivo tal cual.
    if (peticion.readableEnded || peticion.body !== undefined) {
      throw ErrorApi.validacion({
        archivo: 'Envía el archivo tal cual, con su Content-Type',
      });
    }
    try {
      const declarado = Number(peticion.headers['content-length']);
      if (Number.isFinite(declarado) && declarado > permiso.tamano) {
        throw archivoMuyGrande();
      }
      const datos = await leerCuerpo(peticion, permiso.tamano);
      await this.documentos.guardarSubida(permiso, datos);
    } catch (fallo) {
      // Si quedó cuerpo sin leer, se cierra la conexión al responder en vez
      // de seguir recibiendo bytes que no se van a guardar.
      if (!peticion.readableEnded) respuesta.setHeader('Connection', 'close');
      throw fallo;
    }
  }
}
