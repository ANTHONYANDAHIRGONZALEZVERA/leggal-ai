import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  Contexto,
  type ContextoPeticion,
} from '../comun/peticion/contexto-peticion';
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { ESQUEMA_JWT } from '../swagger';
import { AuthService } from './auth.service';
import {
  type DatosCambiarEmpresa,
  type DatosGoogle,
  type DatosLogin,
  type DatosRefresco,
  type DatosRegistro,
  esquemaCambiarEmpresa,
  esquemaGoogle,
  esquemaLogin,
  esquemaRefresco,
  esquemaRegistro,
  esquemaRespuestaCerrarOtras,
  esquemaRespuestaSesion,
  esquemaRespuestaYo,
  type RespuestaSesion,
  type RespuestaYo,
} from './esquemas';
import { GoogleService } from './google/google.service';
import { JwtAuthGuard, PermitirSesionCerrada } from './guardia/jwt-auth.guard';
import { type SesionActual, UsuarioActual } from './guardia/sesion-actual';

const SESION = esquemaOpenApi(esquemaRespuestaSesion, 'salida');
const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

// Rutas de autenticación (contrato: docs/api/auth.md). register, login,
// google y refresh son públicas; me, logout y logout-others exigen el token de acceso
// (JwtAuthGuard).
@ApiTags('Autenticación')
@ApiHeader({
  name: 'X-Dispositivo',
  required: false,
  description:
    'Respaldo opcional (android, ios o web). El dispositivo se detecta con User-Agent y Client Hints; esta cabecera solo se usa si no dicen la plataforma.',
})
@ApiHeader({
  name: 'X-Version-App',
  required: false,
  description: 'Versión de la app, por ejemplo 1.0.0.',
})
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleService,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Crear la cuenta y abrir la primera sesión' })
  @ApiBody({ schema: esquemaOpenApi(esquemaRegistro) })
  @ApiResponse({ status: 201, description: 'Cuenta creada', schema: SESION })
  @error(400, 'VALIDACION')
  @error(409, 'CORREO_EN_USO')
  registrar(
    @Body(new ValidacionZodPipe(esquemaRegistro)) datos: DatosRegistro,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    return this.auth.registrar(datos, contexto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión con correo y contraseña' })
  @ApiBody({ schema: esquemaOpenApi(esquemaLogin) })
  @ApiResponse({ status: 200, description: 'Sesión abierta', schema: SESION })
  @error(400, 'VALIDACION')
  @error(401, 'CREDENCIALES_INVALIDAS')
  @error(403, 'USUARIO_INACTIVO')
  iniciarSesion(
    @Body(new ValidacionZodPipe(esquemaLogin)) datos: DatosLogin,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    return this.auth.iniciarSesion(datos, contexto);
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Entrar con Google: verifica el idToken y entra, vincula o crea la cuenta',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaGoogle) })
  @ApiResponse({ status: 200, description: 'Sesión abierta', schema: SESION })
  @error(400, 'VALIDACION')
  @error(401, 'GOOGLE_TOKEN_INVALIDO')
  @error(403, 'GOOGLE_CORREO_NO_VERIFICADO o USUARIO_INACTIVO')
  @error(422, 'TERMINOS_REQUERIDOS (cuenta nueva sin aceptaTerminos)')
  @error(503, 'GOOGLE_NO_DISPONIBLE')
  entrarConGoogle(
    @Body(new ValidacionZodPipe(esquemaGoogle)) datos: DatosGoogle,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    return this.google.entrar(datos, contexto);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renovar los tokens (el refresh anterior deja de servir)',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaRefresco) })
  @ApiResponse({ status: 200, description: 'Par nuevo', schema: SESION })
  @error(400, 'VALIDACION')
  @error(401, 'REFRESCO_INVALIDO o SESION_REVOCADA')
  renovar(
    @Body(new ValidacionZodPipe(esquemaRefresco)) datos: DatosRefresco,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    return this.auth.renovar(datos, contexto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(ESQUEMA_JWT)
  @ApiOperation({ summary: 'Datos de la persona y sus empresas' })
  @ApiResponse({
    status: 200,
    description: 'Sesión vigente',
    schema: esquemaOpenApi(esquemaRespuestaYo, 'salida'),
  })
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(403, 'USUARIO_INACTIVO')
  obtenerYo(@UsuarioActual() sesion: SesionActual): Promise<RespuestaYo> {
    return this.auth.obtenerYo(sesion);
  }

  @Post('switch-tenant')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(ESQUEMA_JWT)
  @ApiOperation({
    summary: 'Cambiar de empresa en la misma sesión (tokens nuevos con su tid)',
    description:
      'Exige membresía activa. El refresh anterior deja de servir: no enviar a la vez que un refresh.',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaCambiarEmpresa) })
  @ApiResponse({
    status: 200,
    description: 'Sesión en la empresa',
    schema: SESION,
  })
  @error(400, 'VALIDACION')
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(403, 'USUARIO_INACTIVO o SIN_ACCESO_EMPRESA')
  cambiarEmpresa(
    @Body(new ValidacionZodPipe(esquemaCambiarEmpresa))
    { empresaId }: DatosCambiarEmpresa,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaSesion> {
    return this.auth.cambiarEmpresa(sesion, empresaId, contexto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  @PermitirSesionCerrada()
  @ApiBearerAuth(ESQUEMA_JWT)
  @ApiOperation({
    summary: 'Cerrar esta sesión (las demás siguen abiertas). Idempotente.',
  })
  @ApiResponse({ status: 204, description: 'Sesión cerrada' })
  @error(401, 'NO_AUTENTICADO, TOKEN_INVALIDO o TOKEN_EXPIRADO')
  async cerrarSesion(@UsuarioActual() sesion: SesionActual): Promise<void> {
    await this.auth.cerrarSesion(sesion);
  }

  @Post('logout-others')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(ESQUEMA_JWT)
  @ApiOperation({
    summary: 'Cerrar sesión en los otros dispositivos (B30)',
    description:
      'Revoca todas las sesiones de la persona menos esta, y sus teléfonos dejan de recibir avisos push. Se puede repetir.',
  })
  @ApiResponse({
    status: 200,
    description: 'Cuántas sesiones abiertas se cerraron',
    schema: esquemaOpenApi(esquemaRespuestaCerrarOtras, 'salida'),
  })
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(403, 'USUARIO_INACTIVO')
  cerrarOtrasSesiones(
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ sesionesCerradas: number }> {
    return this.auth.cerrarOtrasSesiones(sesion, contexto);
  }
}
