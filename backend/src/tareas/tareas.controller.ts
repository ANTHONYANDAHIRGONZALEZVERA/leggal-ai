import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type SesionActual,
  UsuarioActual,
} from '../auth/guardia/sesion-actual';
import {
  Contexto,
  type ContextoPeticion,
} from '../comun/peticion/contexto-peticion';
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { RequierePermiso } from '../permisos/permisos.guard';
import {
  type DatosSincronizarRag,
  esquemaRespuestaSincronizarRag,
  esquemaSincronizarRag,
  type RespuestaSincronizarRag,
} from './esquemas';
import { TareasProgramadasService } from './tareas-programadas.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

// Disparo manual de las tareas programadas (docs/api/tareas.md). La ruta
// pide "Documentos" en "ver" (quien puede ver el grafo); el alcance
// "empresa" y la revisión global, además, Administración en "editar" (en los
// roles base, solo el Administrador). Lo decide el servicio.
@ApiTags('Tareas')
@Controller('tasks')
export class TareasController {
  constructor(private readonly tareas: TareasProgramadasService) {}

  @Post('rag/sincronizar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('documentos', 'ver')
  @ApiOperation({
    summary: 'Revisa el índice del RAG ahora (sin esperar a las 03:00)',
    description:
      'Rellena el texto de búsqueda de los nodos que no lo tengan, siempre en la empresa del token. Alcance "empresa" (solo Administración en "editar", el de siempre para ellos): todos los nodos y la revisión global del trigger y el índice. Alcance "propio" (el único para los demás, aunque pidan "empresa"): solo los nodos que creó quien llama, con una espera de 5 minutos entre llamadas. Nunca toca otras empresas.',
  })
  @ApiBody({
    required: false,
    schema: esquemaOpenApi(esquemaSincronizarRag),
    examples: {
      porDefecto: { value: {} },
      propio: { value: { alcance: 'propio' } },
      empresa: { value: { alcance: 'empresa' } },
    },
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaSincronizarRag, 'salida'),
  })
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(400, 'VALIDACION: alcance distinto de "propio" o "empresa"')
  @error(
    403,
    'USUARIO_INACTIVO, EMPRESA_NO_ELEGIDA, SIN_ACCESO_EMPRESA o SIN_PERMISO (Documentos en "ver")',
  )
  @error(
    409,
    'TAREA_EN_CURSO: ya se está sincronizando esta empresa (o lo propio de quien llama)',
  )
  @error(
    429,
    'SINCRONIZACION_RECIENTE: alcance "propio" antes de 5 minutos desde la anterior. Trae Retry-After.',
  )
  sincronizarRag(
    @Body(new ValidacionZodPipe(esquemaSincronizarRag))
    { alcance }: DatosSincronizarRag,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaSincronizarRag> {
    return this.tareas.sincronizarRag(sesion, contexto, alcance);
  }
}
