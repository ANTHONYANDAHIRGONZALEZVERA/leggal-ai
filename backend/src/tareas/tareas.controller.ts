import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type SesionActual,
  UsuarioActual,
} from '../auth/guardia/sesion-actual';
import {
  Contexto,
  type ContextoPeticion,
} from '../comun/peticion/contexto-peticion';
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { RequierePermiso } from '../permisos/permisos.guard';
import {
  esquemaRespuestaSincronizarRag,
  type RespuestaSincronizarRag,
} from './esquemas';
import { TareasProgramadasService } from './tareas-programadas.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

// Disparo manual de las tareas programadas (docs/api/tareas.md). Pide
// "Administración" en "editar": en los roles base, solo el Administrador.
@ApiTags('Tareas')
@Controller('tasks')
export class TareasController {
  constructor(private readonly tareas: TareasProgramadasService) {}

  @Post('rag/sincronizar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('administracion', 'editar')
  @ApiOperation({
    summary: 'Revisa el índice del RAG ahora (sin esperar a las 03:00)',
    description:
      'Revisa el trigger y el índice de búsqueda, y rellena el texto de búsqueda de los nodos de la empresa del token que no lo tengan. Nunca toca otras empresas.',
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaSincronizarRag, 'salida'),
  })
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(
    403,
    'USUARIO_INACTIVO, EMPRESA_NO_ELEGIDA, SIN_ACCESO_EMPRESA o SIN_PERMISO (Administración en "editar")',
  )
  @error(409, 'TAREA_EN_CURSO: ya se está sincronizando esta empresa')
  sincronizarRag(
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaSincronizarRag> {
    return this.tareas.sincronizarRag(sesion, contexto);
  }
}
