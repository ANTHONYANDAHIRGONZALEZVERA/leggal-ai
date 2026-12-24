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
import { esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { RequierePermiso } from '../permisos/permisos.guard';
import { DatosEmpresaService } from './datos-empresa.service';
import { errorAdministracion, ERRORES_ADMINISTRACION } from './documentacion';
import {
  type DatosEditarEmpresa,
  type DatosEmpresa,
  esquemaDatosEmpresa,
  esquemaEditarEmpresa,
  esquemaResumenAdministracion,
  type ResumenAdministracion,
} from './esquemas';

const DATOS = esquemaOpenApi(esquemaDatosEmpresa, 'salida');
const OTRA_EMPRESA =
  'Además de los de siempre: SIN_ACCESO_EMPRESA si :id no es la empresa del token';

// B42: "Administrar empresa" (contrato: docs/api/empresas.md). Va aparte de
// EmpresasController (POST /tenants), que es de la persona y no pide permiso.
@ApiTags('Administración: datos de la empresa')
@ERRORES_ADMINISTRACION()
@Controller('tenants/:id')
export class DatosEmpresaController {
  constructor(private readonly empresas: DatosEmpresaService) {}

  @Get()
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({ summary: 'Datos de la empresa activa' })
  @ApiResponse({ status: 200, description: 'Datos', schema: DATOS })
  @errorAdministracion(403, OTRA_EMPRESA)
  async datos(
    @Param('id') id: string,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ empresa: DatosEmpresa }> {
    return { empresa: await this.empresas.datos(id, sesion) };
  }

  @Patch()
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Editar razón social y RUC',
    description:
      'Las mismas reglas que al crearla. Un RUC nuevo vuelve a "verificada: false".',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaEditarEmpresa),
    examples: {
      razonSocial: { value: { razonSocial: 'Estudio Ruiz & Asociados' } },
      ambos: {
        value: { razonSocial: 'Estudio Ruiz', ruc: '1790012345001' },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Actualizada', schema: DATOS })
  @errorAdministracion(400, 'VALIDACION (razonSocial, ruc o un campo de más)')
  @errorAdministracion(403, OTRA_EMPRESA)
  @errorAdministracion(409, 'RUC_EN_USO: otra empresa tiene ese RUC')
  async actualizar(
    @Param('id') id: string,
    @Body(new ValidacionZodPipe(esquemaEditarEmpresa))
    datos: DatosEditarEmpresa,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ empresa: DatosEmpresa }> {
    return {
      empresa: await this.empresas.actualizar(id, datos, sesion, contexto),
    };
  }

  @Get('admin-summary')
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({ summary: 'Contadores de "Administrar empresa"' })
  @ApiResponse({
    status: 200,
    description: 'Contadores al momento',
    schema: esquemaOpenApi(esquemaResumenAdministracion, 'salida'),
  })
  @errorAdministracion(403, OTRA_EMPRESA)
  async resumen(
    @Param('id') id: string,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ resumen: ResumenAdministracion }> {
    return { resumen: await this.empresas.resumen(id, sesion) };
  }
}
