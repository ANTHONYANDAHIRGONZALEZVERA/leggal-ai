import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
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
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import {
  type CambioPreferenciasVoz,
  esquemaCambioPreferenciasVoz,
  esquemaRespuestaPreferenciasVoz,
  type RespuestaPreferenciasVoz,
} from '../ia/esquemas';
import { ESQUEMA_JWT } from '../swagger';
import { PreferenciasVozService } from './preferencias-voz.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });
const ERRORES_SESION =
  'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA';

/**
 * Voz con la que el asistente lee sus respuestas (POST /ia/tts). Datos de la
 * persona: no piden empresa ni permiso, solo sesión (docs/api/usuarios.md).
 */
@ApiTags('Usuarios')
@ApiBearerAuth(ESQUEMA_JWT)
@UseGuards(JwtAuthGuard)
@Controller('users/me/voice')
export class PreferenciasVozController {
  constructor(private readonly voz: PreferenciasVozService) {}

  @Get()
  @ApiOperation({
    summary: 'Voz y velocidad del asistente, con las opciones para elegir',
    description:
      'Si la persona no eligió, devuelve las de por defecto (Kore, 1).',
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaPreferenciasVoz, 'salida'),
  })
  @error(401, ERRORES_SESION)
  @error(403, 'USUARIO_INACTIVO')
  ver(
    @UsuarioActual() sesion: SesionActual,
  ): Promise<RespuestaPreferenciasVoz> {
    return this.voz.ver(sesion);
  }

  @Patch()
  @ApiOperation({
    summary: 'Cambiar la voz o la velocidad del asistente',
    description:
      'Uno o los dos campos. null vuelve al valor por defecto. Idempotente.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaCambioPreferenciasVoz),
    examples: {
      ambos: { value: { vozAsistente: 'Puck', velocidadVoz: 1.25 } },
      restablecer: { value: { vozAsistente: null, velocidadVoz: null } },
    },
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaPreferenciasVoz, 'salida'),
  })
  @error(
    400,
    'VALIDACION: voz fuera de la lista, velocidad fuera de 0.5–2, campo desconocido o cuerpo vacío',
  )
  @error(401, ERRORES_SESION)
  @error(403, 'USUARIO_INACTIVO')
  cambiar(
    @Body(new ValidacionZodPipe(esquemaCambioPreferenciasVoz))
    cambio: CambioPreferenciasVoz,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<RespuestaPreferenciasVoz> {
    return this.voz.cambiar(sesion, cambio);
  }
}
