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
import {
  type DatosAprobarSolicitud,
  esquemaAprobarSolicitud,
  esquemaListaSolicitudesEmpresa,
  esquemaSolicitudDecidida,
  type SolicitudEmpresa,
} from './esquemas';
import { SolicitudesService } from './solicitudes.service';

const ID_SOLICITUD = new IdPipe('No encontramos esa solicitud.');
const NO_PENDIENTE =
  'SOLICITUD_NO_PENDIENTE: ya se decidió o la persona la canceló';

// B40: "Solicitudes de acceso" de la empresa activa (contrato:
// docs/api/empresas.md). Las rutas de la persona (/join-requests/me) están
// en InvitacionesController.
@ApiTags('Administración: solicitudes de acceso')
@ERRORES_ADMINISTRACION()
@Controller('join-requests')
export class SolicitudesController {
  constructor(private readonly solicitudes: SolicitudesService) {}

  @Get()
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({
    summary: 'Solicitudes pendientes, la más antigua primero',
  })
  @ApiResponse({
    status: 200,
    description: 'Solo las en espera de la empresa activa',
    schema: esquemaOpenApi(esquemaListaSolicitudesEmpresa, 'salida'),
  })
  async pendientes(
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ solicitudes: SolicitudEmpresa[] }> {
    return { solicitudes: await this.solicitudes.pendientes(sesion) };
  }

  // Antes que ':id/approve' solo por orden de lectura: no chocan (distinto
  // número de segmentos).
  @Post('approve-all')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Aprobar todas las pendientes (en una transacción)',
    description:
      'Cada una entra con el rol de su código. Sin pendientes responde la lista vacía.',
  })
  @ApiResponse({
    status: 200,
    description: 'Las que se aprobaron',
    schema: esquemaOpenApi(esquemaListaSolicitudesEmpresa, 'salida'),
  })
  async aprobarTodas(
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ solicitudes: SolicitudEmpresa[] }> {
    return {
      solicitudes: await this.solicitudes.aprobarTodas(sesion, contexto),
    };
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Aprobar una solicitud, pudiendo cambiar el rol',
    description:
      'Sin cuerpo entra con el rol del código. La persona entra a la empresa con POST /auth/switch-tenant.',
  })
  @ApiBody({
    required: false,
    schema: esquemaOpenApi(esquemaAprobarSolicitud),
    examples: {
      rolDelCodigo: { value: {} },
      cambiarRol: {
        value: { rolId: '00000000-0000-4000-8000-000000000000' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Aprobada',
    schema: esquemaOpenApi(esquemaSolicitudDecidida, 'salida'),
  })
  @errorAdministracion(400, 'VALIDACION: rolId de otra empresa o inválido')
  @errorAdministracion(404, 'NO_ENCONTRADO: no existe o es de otra empresa')
  @errorAdministracion(409, NO_PENDIENTE)
  async aprobar(
    @Param('id', ID_SOLICITUD) id: string,
    @Body(new ValidacionZodPipe(esquemaAprobarSolicitud))
    datos: DatosAprobarSolicitud,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ solicitud: SolicitudEmpresa }> {
    return {
      solicitud: await this.solicitudes.aprobar(
        id,
        datos?.rolId,
        sesion,
        contexto,
      ),
    };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Rechazar una solicitud',
    description:
      'La persona puede volver a pedir más adelante con un código (B39).',
  })
  @ApiResponse({
    status: 200,
    description: 'Rechazada',
    schema: esquemaOpenApi(esquemaSolicitudDecidida, 'salida'),
  })
  @errorAdministracion(404, 'NO_ENCONTRADO: no existe o es de otra empresa')
  @errorAdministracion(409, NO_PENDIENTE)
  async rechazar(
    @Param('id', ID_SOLICITUD) id: string,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ solicitud: SolicitudEmpresa }> {
    return {
      solicitud: await this.solicitudes.rechazar(id, sesion, contexto),
    };
  }
}
