import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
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
  type DatosCambioPermisos,
  esquemaCambioPermisos,
  esquemaListaRoles,
  esquemaRolRespuesta,
  type RolConPermisos,
} from './esquemas';
import { RolesService } from './roles.service';

const ID_ROL = new IdPipe('No encontramos ese rol en tu empresa.');
const ROL = esquemaOpenApi(esquemaRolRespuesta, 'salida');

// B44: "Permisos por rol" (contrato: docs/api/permisos.md). La empresa sale
// del tid del token; el espacio personal responde 403 ESPACIO_PERSONAL.
@ApiTags('Administración: permisos por rol')
@ERRORES_ADMINISTRACION()
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({
    summary: 'Roles de la empresa con su matriz de permisos',
    description:
      'Los cinco roles base primero. Cada módulo trae los niveles que se pueden elegir: si es uno solo, va bloqueado.',
  })
  @ApiResponse({
    status: 200,
    description: 'Roles',
    schema: esquemaOpenApi(esquemaListaRoles, 'salida'),
  })
  async listar(
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ roles: RolConPermisos[] }> {
    return { roles: await this.roles.listar(sesion) };
  }

  @Get(':id/permissions')
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({ summary: 'Matriz de permisos de un rol' })
  @ApiResponse({ status: 200, description: 'Rol', schema: ROL })
  @errorAdministracion(404, 'NO_ENCONTRADO: no existe o es de otra empresa')
  async detalle(
    @Param('id', ID_ROL) id: string,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ rol: RolConPermisos }> {
    return { rol: await this.roles.detalle(id, sesion) };
  }

  @Patch(':id/permissions')
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Cambiar niveles de la matriz de un rol',
    description:
      'Solo los módulos enviados. Aplica en la siguiente petición de cada miembro con ese rol.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaCambioPermisos),
    examples: {
      contadorEditaCasos: { value: { permisos: { casos: 'editar' } } },
    },
  })
  @ApiResponse({ status: 200, description: 'Con la matriz nueva', schema: ROL })
  @errorAdministracion(
    400,
    'VALIDACION en "permisos.<modulo>": nivel inválido o una regla fija (Administrador en Administración, Aprobar respuestas IA, Auditoría)',
  )
  @errorAdministracion(404, 'NO_ENCONTRADO: no existe o es de otra empresa')
  async cambiar(
    @Param('id', ID_ROL) id: string,
    @Body(new ValidacionZodPipe(esquemaCambioPermisos))
    datos: DatosCambioPermisos,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ rol: RolConPermisos }> {
    return { rol: await this.roles.cambiar(id, datos, sesion, contexto) };
  }
}
