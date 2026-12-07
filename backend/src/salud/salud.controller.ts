import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import {
  type RespuestaListo,
  type RespuestaSalud,
  SaludService,
} from './salud.service';

const COMPONENTE = { type: 'string', enum: ['ok', 'error', 'no_configurado'] };
const ESQUEMA_LISTO = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['ok', 'error'] },
    timestamp: { type: 'string', format: 'date-time' },
    componentes: {
      type: 'object',
      properties: { baseDatos: COMPONENTE, redis: COMPONENTE },
    },
  },
};

/**
 * B21 (contrato: docs/api/salud.md). Públicas, sin token ni empresa: las
 * consultan Docker, el monitor externo y el despliegue. No se guardan en
 * caché, para que cada consulta diga el estado de ese momento.
 */
@ApiTags('Salud')
@Controller('health')
export class SaludController {
  constructor(private readonly salud: SaludService) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  // Docker la consulta cada pocos segundos: nunca debe recibir un 429 y
  // reiniciar un contenedor sano. /ready sí cuenta (consulta la base).
  @SkipThrottle()
  @ApiOperation({
    summary: '¿El proceso responde? No consulta la base ni Redis.',
    description:
      'Docker la usa para reiniciar el contenedor si se cuelga. Una base caída no la afecta: reiniciar la API no arreglaría la base.',
  })
  @ApiResponse({ status: 200, description: '{ status: "ok", timestamp }' })
  vivo(): RespuestaSalud {
    return this.salud.vivo();
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: '¿Puede atender pedidos? PostgreSQL (SELECT 1) y Redis (PING).',
    description:
      'Cada uno con 2 s como máximo. 503 si alguno falla; Redis sin configurar no cuenta como falla.',
  })
  @ApiResponse({ status: 200, schema: ESQUEMA_LISTO })
  @ApiResponse({ status: 503, schema: ESQUEMA_LISTO })
  async listo(
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaListo> {
    const estado = await this.salud.listo();
    respuesta.status(
      estado.status === 'ok' ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE,
    );
    return estado;
  }
}
