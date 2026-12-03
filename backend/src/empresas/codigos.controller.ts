import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type SesionActual,
  UsuarioActual,
} from '../auth/guardia/sesion-actual';
import {
  Contexto,
  type ContextoPeticion,
} from '../comun/peticion/contexto-peticion';
import { IdPipe } from '../comun/validacion/id.pipe';
import { esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { RequierePermiso } from '../permisos/permisos.guard';
import { errorAdministracion, ERRORES_ADMINISTRACION } from './documentacion';
import { CodigosService } from './codigos.service';
import {
  type CodigoCreado,
  type CodigoInvitacion,
  type DatosNuevoCodigo,
  esquemaCodigoCreado,
  esquemaCodigoRevocado,
  esquemaListaCodigos,
  esquemaNuevoCodigo,
} from './esquemas';

// B38: códigos de invitación de la empresa activa (contrato:
// docs/api/empresas.md). La empresa sale del tid del token; el espacio
// personal responde 403 ESPACIO_PERSONAL.
@ApiTags('Administración: códigos de invitación')
@ERRORES_ADMINISTRACION()
@Controller('invitations')
export class CodigosController {
  constructor(private readonly codigos: CodigosService) {}

  @Post()
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Generar un código de invitación (ACC-7K2)',
    description:
      'El código en claro viene solo en esta respuesta: el servidor guarda su huella y no lo puede volver a mostrar.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaNuevoCodigo),
    examples: {
      conAprobacion: {
        summary: 'Pide aprobación, 10 usos, vence a fin de año',
        value: {
          rolId: '00000000-0000-4000-8000-000000000000',
          usosMaximos: 10,
          venceEn: '2026-12-31T23:59:59-05:00',
        },
      },
      inmediato: {
        summary: 'Acceso inmediato, sin límite',
        value: {
          rolId: '00000000-0000-4000-8000-000000000000',
          requiereAprobacion: false,
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Creado',
    schema: esquemaOpenApi(esquemaCodigoCreado, 'salida'),
  })
  @errorAdministracion(
    400,
    'VALIDACION (por ejemplo rolId de otra empresa, fecha pasada o tenantId en el cuerpo)',
  )
  crear(
    @Body(new ValidacionZodPipe(esquemaNuevoCodigo)) datos: DatosNuevoCodigo,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<CodigoCreado> {
    return this.codigos.crear(datos, sesion, contexto);
  }

  @Get()
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({
    summary: 'Códigos de la empresa, el más nuevo primero (sin el texto)',
  })
  @ApiResponse({
    status: 200,
    description: 'Con estado, usos, vencimiento y rol',
    schema: esquemaOpenApi(esquemaListaCodigos, 'salida'),
  })
  async listar(
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ invitaciones: CodigoInvitacion[] }> {
    return { invitaciones: await this.codigos.listar(sesion) };
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Revocar un código (idempotente)',
    description:
      'Deja de servir para canjes nuevos. Las solicitudes que ya llegaron con él siguen pendientes.',
  })
  @ApiResponse({
    status: 200,
    description: 'Revocado (o ya lo estaba)',
    schema: esquemaOpenApi(esquemaCodigoRevocado, 'salida'),
  })
  @errorAdministracion(404, 'NO_ENCONTRADO: no existe o es de otra empresa')
  async revocar(
    @Param('id', new IdPipe('No encontramos ese código.')) id: string,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ invitacion: CodigoInvitacion }> {
    return { invitacion: await this.codigos.revocar(id, sesion, contexto) };
  }
}
