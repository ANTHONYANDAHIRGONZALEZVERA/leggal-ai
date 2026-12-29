import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { UsuarioApi } from '../auth/esquemas';
import { JwtAuthGuard } from '../auth/guardia/jwt-auth.guard';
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
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { ESQUEMA_JWT } from '../swagger';
import {
  type DatosTokenPush,
  esquemaRespuestaUsuario,
  esquemaTokenPush,
} from './esquemas';
import { type ArchivoSubido, FotoPerfilService } from './foto-perfil.service';
import { SubidaFotoInterceptor } from './subida-foto.interceptor';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });
const ERRORES_SESION =
  'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA';

/**
 * Foto de perfil y tokens push: datos de la persona y de sus teléfonos, sin
 * empresa (contrato: docs/api/usuarios.md). Todo sale del sub y el sid del
 * token; ninguna ruta recibe un id de usuario.
 */
@ApiTags('Usuarios')
@ApiBearerAuth(ESQUEMA_JWT)
@UseGuards(JwtAuthGuard)
@Controller('users/me')
export class DispositivoPerfilController {
  constructor(
    private readonly fotos: FotoPerfilService,
    private readonly notificaciones: NotificacionesService,
  ) {}

  @Post('avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(SubidaFotoInterceptor)
  @ApiOperation({
    summary: 'Subir o reemplazar la foto de perfil',
    description:
      'multipart/form-data con un solo campo "foto". JPEG, PNG o WEBP (por su firma, no por el nombre) de hasta 5 MB. Borra la foto anterior.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['foto'],
      properties: { foto: { type: 'string', format: 'binary' } },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Usuario con fotoUrl nueva',
    schema: esquemaOpenApi(esquemaRespuestaUsuario, 'salida'),
  })
  @error(
    400,
    'VALIDACION (campos.foto): falta, no es JPEG/PNG/WEBP o va en otro campo',
  )
  @error(401, ERRORES_SESION)
  @error(403, 'USUARIO_INACTIVO')
  @error(413, 'ARCHIVO_MUY_GRANDE: más de 5 MB')
  @error(429, 'DEMASIADOS_INTENTOS (10 por hora), con Retry-After')
  async subirFoto(
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ usuario: UsuarioApi }> {
    return { usuario: await this.fotos.subir(sesion, archivo, contexto) };
  }

  @Delete('avatar')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Quitar la foto de perfil (vuelven las iniciales)',
    description: 'Idempotente.',
  })
  @ApiResponse({ status: 204 })
  @error(401, ERRORES_SESION)
  @error(403, 'USUARIO_INACTIVO')
  async quitarFoto(
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<void> {
    await this.fotos.quitar(sesion, contexto);
  }

  @Post('push-tokens')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Registrar o reactivar el token push de este teléfono',
    description:
      'Idempotente. Queda ligado a esta sesión; si era de otra cuenta, pasa a esta.',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaTokenPush) })
  @ApiResponse({ status: 204 })
  @error(400, 'VALIDACION (campos.token o campos.plataforma)')
  @error(401, ERRORES_SESION)
  @error(403, 'USUARIO_INACTIVO')
  async registrarTokenPush(
    @Body(new ValidacionZodPipe(esquemaTokenPush)) datos: DatosTokenPush,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<void> {
    await this.notificaciones.registrar(sesion, datos.token, datos.plataforma);
  }

  @Delete('push-tokens')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Dejar de recibir avisos en este teléfono (los de esta sesión)',
    description: 'Idempotente. POST /auth/logout hace lo mismo.',
  })
  @ApiResponse({ status: 204 })
  @error(401, ERRORES_SESION)
  @error(403, 'USUARIO_INACTIVO')
  async quitarTokenPush(@UsuarioActual() sesion: SesionActual): Promise<void> {
    await this.notificaciones.desactivarDeSesion(sesion);
  }
}
