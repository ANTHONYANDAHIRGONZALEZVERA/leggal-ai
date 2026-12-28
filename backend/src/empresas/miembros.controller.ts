import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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
  type DatosCambioMiembro,
  type DatosSuspension,
  type DetalleMiembro,
  esquemaCambioMiembro,
  esquemaDetalleMiembro,
  esquemaFiltroMiembros,
  esquemaListaMiembros,
  esquemaSuspension,
  type FiltroMiembros,
  type Miembro,
} from './esquemas';
import { MiembrosService } from './miembros.service';

const ID_MIEMBRO = new IdPipe('No encontramos a esa persona en tu empresa.');
const DETALLE = esquemaOpenApi(esquemaDetalleMiembro, 'salida');
const ULTIMO_ADMIN =
  'ULTIMO_ADMINISTRADOR: es el único Administrador activo de la empresa';
const NO_ENCONTRADO =
  'NO_ENCONTRADO: no es miembro de esta empresa (o es una solicitud)';

// B41: "Miembros y roles" y "Detalle de miembro" (contrato:
// docs/api/empresas.md). La empresa sale del tid del token; el espacio
// personal responde 403 ESPACIO_PERSONAL.
@ApiTags('Administración: miembros')
@ERRORES_ADMINISTRACION()
@Controller('members')
export class MiembrosController {
  constructor(private readonly miembros: MiembrosService) {}

  @Get()
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({ summary: 'Miembros activos y suspendidos, por nombre' })
  @ApiQuery({
    name: 'q',
    required: false,
    description: 'Busca en nombre, @usuario y correo (con o sin @)',
  })
  @ApiQuery({ name: 'rolId', required: false, description: 'Solo ese rol' })
  @ApiQuery({ name: 'estado', required: false, enum: ['activa', 'suspendida'] })
  @ApiResponse({
    status: 200,
    description: 'Lista filtrada',
    schema: esquemaOpenApi(esquemaListaMiembros, 'salida'),
  })
  @errorAdministracion(400, 'VALIDACION: filtro con formato inválido')
  async listar(
    @Query(new ValidacionZodPipe(esquemaFiltroMiembros)) filtro: FiltroMiembros,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ miembros: Miembro[] }> {
    return { miembros: await this.miembros.listar(filtro, sesion) };
  }

  @Get(':id')
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({ summary: 'Detalle de un miembro' })
  @ApiResponse({ status: 200, description: 'Miembro', schema: DETALLE })
  @errorAdministracion(404, NO_ENCONTRADO)
  async detalle(
    @Param('id', ID_MIEMBRO) id: string,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ miembro: DetalleMiembro }> {
    return { miembro: await this.miembros.detalle(id, sesion) };
  }

  @Patch(':id')
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Cambiar el rol de un miembro',
    description:
      'Si ya tiene ese rol no cambia nada. No se le puede quitar el rol Administrador al último Administrador activo.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaCambioMiembro),
    examples: {
      cambiarRol: {
        value: { rolId: '00000000-0000-4000-8000-000000000000' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Con el rol nuevo',
    schema: DETALLE,
  })
  @errorAdministracion(400, 'VALIDACION: rolId de otra empresa o inválido')
  @errorAdministracion(404, NO_ENCONTRADO)
  @errorAdministracion(409, ULTIMO_ADMIN)
  async cambiarRol(
    @Param('id', ID_MIEMBRO) id: string,
    @Body(new ValidacionZodPipe(esquemaCambioMiembro))
    { rolId }: DatosCambioMiembro,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ miembro: DetalleMiembro }> {
    return {
      miembro: await this.miembros.cambiarRol(id, rolId, sesion, contexto),
    };
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Suspender el acceso (idempotente)',
    description:
      'Deja de entrar a la empresa en su siguiente petición; sus sesiones en esta empresa quedan sin empresa activa. Sus otras empresas no se tocan. El cuerpo es opcional: el motivo queda solo en la bitácora.',
  })
  @ApiBody({
    required: false,
    schema: esquemaOpenApi(esquemaSuspension),
    examples: {
      sinMotivo: { value: {} },
      conMotivo: { value: { motivo: 'Licencia sin goce de sueldo' } },
    },
  })
  @ApiResponse({ status: 200, description: 'Suspendido', schema: DETALLE })
  @errorAdministracion(400, 'VALIDACION: motivo de más de 500 caracteres')
  @errorAdministracion(404, NO_ENCONTRADO)
  @errorAdministracion(409, ULTIMO_ADMIN)
  async suspender(
    @Param('id', ID_MIEMBRO) id: string,
    @Body(new ValidacionZodPipe(esquemaSuspension)) { motivo }: DatosSuspension,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ miembro: DetalleMiembro }> {
    return {
      miembro: await this.miembros.suspender(id, motivo, sesion, contexto),
    };
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({ summary: 'Devolver el acceso (idempotente)' })
  @ApiResponse({ status: 200, description: 'Activo', schema: DETALLE })
  @errorAdministracion(404, NO_ENCONTRADO)
  async reactivar(
    @Param('id', ID_MIEMBRO) id: string,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ miembro: DetalleMiembro }> {
    return { miembro: await this.miembros.reactivar(id, sesion, contexto) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Quitar de la empresa',
    description:
      'Borra la membresía: después puede volver a pedir con un código. Queda en la bitácora.',
  })
  @ApiResponse({ status: 204, description: 'Quitado' })
  @errorAdministracion(404, NO_ENCONTRADO)
  @errorAdministracion(409, ULTIMO_ADMIN)
  async quitar(
    @Param('id', ID_MIEMBRO) id: string,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<void> {
    await this.miembros.quitar(id, sesion, contexto);
  }
}
