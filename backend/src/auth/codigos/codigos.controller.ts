import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Patch,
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
import {
  Contexto,
  type ContextoPeticion,
} from '../../comun/peticion/contexto-peticion';
import { ESQUEMA_ERROR, esquemaOpenApi } from '../../comun/validacion/openapi';
import { ValidacionZodPipe } from '../../comun/validacion/validacion-zod.pipe';
import { z } from '../../comun/validacion/zod-es';
import { ESQUEMA_JWT } from '../../swagger';
import {
  type DatosCambiarCorreo,
  type DatosOlvideContrasena,
  type DatosRestablecerContrasena,
  type DatosVerificarCorreo,
  esquemaCambiarCorreo,
  esquemaOlvideContrasena,
  esquemaRestablecerContrasena,
  esquemaUsuarioApi,
  esquemaVerificarCorreo,
  type UsuarioApi,
} from '../esquemas';
import { JwtAuthGuard } from '../guardia/jwt-auth.guard';
import { type SesionActual, UsuarioActual } from '../guardia/sesion-actual';
import { RecuperacionService } from './recuperacion.service';
import { VerificacionCorreoService } from './verificacion.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });
const USUARIO = esquemaOpenApi(
  z.object({ usuario: esquemaUsuarioApi }),
  'salida',
);
const CODIGO = { codigo: { value: { codigo: '123456' } } };
const SESION_401 =
  'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA';

// Códigos de 6 dígitos por correo (B27 y B28, contrato: docs/api/auth.md).
@ApiTags('Autenticación: códigos por correo')
@Controller('auth')
export class CodigosController {
  constructor(
    private readonly verificacion: VerificacionCorreoService,
    private readonly recuperacion: RecuperacionService,
  ) {}

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(ESQUEMA_JWT)
  @ApiOperation({
    summary: 'Confirmar el correo con el código (B27)',
    description: 'Idempotente: si ya estaba verificado responde 200.',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaVerificarCorreo), examples: CODIGO })
  @ApiResponse({
    status: 200,
    description: 'Correo verificado',
    schema: USUARIO,
  })
  @error(400, 'VALIDACION o CODIGO_INCORRECTO (cuenta un intento)')
  @error(401, SESION_401)
  @error(403, 'USUARIO_INACTIVO')
  @error(410, 'CODIGO_EXPIRADO: venció, ya se usó o se pidió otro')
  @error(429, 'DEMASIADOS_INTENTOS: 5 intentos fallidos con este código')
  async verificar(
    @Body(new ValidacionZodPipe(esquemaVerificarCorreo))
    { codigo }: DatosVerificarCorreo,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ usuario: UsuarioApi }> {
    return {
      usuario: await this.verificacion.verificar(sesion, codigo, contexto),
    };
  }

  @Post('verify-email/resend')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(ESQUEMA_JWT)
  @ApiOperation({
    summary: 'Pedir otro código (B27)',
    description:
      'El anterior deja de servir. Si ya está verificado no envía nada.',
  })
  @ApiResponse({ status: 204, description: 'Enviado (o ya verificado)' })
  @error(401, SESION_401)
  @error(403, 'USUARIO_INACTIVO')
  @error(
    429,
    'ESPERA_REENVIO: menos de 45 s desde el último o 5 en la hora. Trae Retry-After.',
  )
  async reenviar(@UsuarioActual() sesion: SesionActual): Promise<void> {
    await this.verificacion.reenviar(sesion);
  }

  @Patch('email')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(ESQUEMA_JWT)
  @ApiOperation({
    summary: 'Corregir el correo antes de verificarlo (B27)',
    description:
      'Envía un código al correo nuevo; el del anterior deja de servir.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaCambiarCorreo),
    examples: { correo: { value: { correo: 'andrea.ruiz@estudio.ec' } } },
  })
  @ApiResponse({ status: 200, description: 'Correo cambiado', schema: USUARIO })
  @error(400, 'VALIDACION')
  @error(401, SESION_401)
  @error(403, 'USUARIO_INACTIVO')
  @error(409, 'CORREO_EN_USO o CORREO_YA_VERIFICADO')
  @error(429, 'ESPERA_REENVIO. Trae Retry-After.')
  async cambiarCorreo(
    @Body(new ValidacionZodPipe(esquemaCambiarCorreo))
    { correo }: DatosCambiarCorreo,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ usuario: UsuarioApi }> {
    return {
      usuario: await this.verificacion.cambiarCorreo(sesion, correo, contexto),
    };
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Pedir un código para cambiar la contraseña (B28)',
    description:
      'Responde siempre 204, exista o no la cuenta: no revela qué correos están registrados.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaOlvideContrasena),
    examples: { correo: { value: { correo: 'andrea.ruiz@estudio.ec' } } },
  })
  @ApiResponse({ status: 204, description: 'Siempre (si el correo es válido)' })
  @error(400, 'VALIDACION')
  @error(429, 'DEMASIADOS_INTENTOS: límite por IP. Trae Retry-After.')
  async olvide(
    @Body(new ValidacionZodPipe(esquemaOlvideContrasena))
    { correo }: DatosOlvideContrasena,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<void> {
    await this.recuperacion.olvide(correo, contexto);
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Crear una contraseña nueva con el código (B28)',
    description:
      'Cierra todas las sesiones de la cuenta. Con o sin cuenta, las mismas respuestas de error.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaRestablecerContrasena),
    examples: {
      reset: {
        value: {
          correo: 'andrea.ruiz@estudio.ec',
          codigo: '123456',
          contrasena: 'Lunes.Claro.2026',
        },
      },
    },
  })
  @ApiResponse({ status: 204, description: 'Contraseña cambiada' })
  @error(400, 'VALIDACION o CODIGO_INCORRECTO (cuenta un intento)')
  @error(410, 'CODIGO_EXPIRADO: venció o nunca se pidió')
  @error(
    429,
    'DEMASIADOS_INTENTOS: 5 intentos con este código, o límite por IP (con Retry-After)',
  )
  async restablecer(
    @Body(new ValidacionZodPipe(esquemaRestablecerContrasena))
    datos: DatosRestablecerContrasena,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<void> {
    await this.recuperacion.restablecer(datos, contexto);
  }
}
