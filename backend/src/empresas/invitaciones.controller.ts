import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guardia/jwt-auth.guard';
import {
  type SesionActual,
  UsuarioActual,
} from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import {
  Contexto,
  type ContextoPeticion,
} from '../comun/peticion/contexto-peticion';
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { z } from '../comun/validacion/zod-es';
import { ESQUEMA_JWT } from '../swagger';
import {
  type DatosCodigo,
  esquemaCodigo,
  esquemaMisSolicitudes,
  esquemaRespuestaCanje,
  esquemaVistaPrevia,
  type RespuestaCanje,
  type Solicitud,
  type VistaPrevia,
} from './esquemas';
import { INTENTOS_POR_HORA, InvitacionesService } from './invitaciones.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });
const LIMITE = `DEMASIADOS_INTENTOS: más de ${INTENTOS_POR_HORA} intentos por hora entre vista previa y canje. Trae Retry-After.`;
const EJEMPLO_CODIGO = { codigo: { value: { codigo: 'ACC-7K2' } } };

// Unirse a una empresa con un código (B39, contrato: docs/api/empresas.md).
// Rutas de la persona: funcionan antes de tener empresa (token sin tid).
@ApiTags('Invitaciones y solicitudes')
@ApiBearerAuth(ESQUEMA_JWT)
@UseGuards(JwtAuthGuard)
@Controller()
export class InvitacionesController {
  constructor(private readonly invitaciones: InvitacionesService) {}

  @Post('invitations/preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Ver la empresa y el rol de un código, sin canjearlo',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaCodigo), examples: EJEMPLO_CODIGO })
  @ApiResponse({
    status: 200,
    description: 'Código vigente',
    schema: esquemaOpenApi(esquemaVistaPrevia, 'salida'),
  })
  @error(400, 'VALIDACION')
  @error(403, 'SIN_ACCESO_EMPRESA (membresía suspendida) o USUARIO_INACTIVO')
  @error(404, 'CODIGO_INVALIDO')
  @error(409, 'YA_ES_MIEMBRO o SOLICITUD_EXISTENTE')
  @error(410, 'CODIGO_VENCIDO')
  @error(429, LIMITE)
  vistaPrevia(
    @Body(new ValidacionZodPipe(esquemaCodigo)) { codigo }: DatosCodigo,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<VistaPrevia> {
    return this.invitaciones.vistaPrevia(codigo, sesion, contexto);
  }

  @Post('invitations/redeem')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Canjear un código: solicitud en espera o acceso inmediato',
    description:
      'Con acceso inmediato la respuesta trae "sesion" con el tid de la empresa; si pide aprobación, "sesion" es null.',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaCodigo), examples: EJEMPLO_CODIGO })
  @ApiResponse({
    status: 201,
    description: 'Solicitud creada (o acceso inmediato)',
    schema: esquemaOpenApi(esquemaRespuestaCanje, 'salida'),
  })
  @error(400, 'VALIDACION')
  @error(403, 'SIN_ACCESO_EMPRESA (membresía suspendida) o USUARIO_INACTIVO')
  @error(404, 'CODIGO_INVALIDO')
  @error(409, 'YA_ES_MIEMBRO o SOLICITUD_EXISTENTE')
  @error(410, 'CODIGO_VENCIDO')
  @error(429, LIMITE)
  canjear(
    @Body(new ValidacionZodPipe(esquemaCodigo)) { codigo }: DatosCodigo,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaCanje> {
    return this.invitaciones.canjear(codigo, sesion, contexto);
  }

  @Get('join-requests/me')
  @ApiOperation({
    summary: 'Mis solicitudes para unirme a empresas, con su estado',
  })
  @ApiResponse({
    status: 200,
    description: 'La más nueva primero',
    schema: esquemaOpenApi(esquemaMisSolicitudes, 'salida'),
  })
  async misSolicitudes(
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ solicitudes: Solicitud[] }> {
    return {
      solicitudes: await this.invitaciones.misSolicitudes(sesion.usuarioId),
    };
  }

  @Delete('join-requests/me/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Cancelar una solicitud en espera (idempotente)',
    description:
      'Si ya no está en espera, no cambia nada y responde 204. Después se puede volver a pedir con un código.',
  })
  @ApiResponse({
    status: 204,
    description: 'Cancelada (o ya no estaba en espera)',
  })
  @error(404, 'NO_ENCONTRADO: no existe o es de otra persona')
  async cancelar(
    @Param('id') id: string,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<void> {
    // Un id con otro formato tampoco existe: mismo 404 que uno ajeno.
    if (!z.uuid().safeParse(id).success) {
      throw new ErrorApi(
        HttpStatus.NOT_FOUND,
        'NO_ENCONTRADO',
        'No encontramos esa solicitud.',
      );
    }
    await this.invitaciones.cancelar(id, sesion.usuarioId);
  }
}
