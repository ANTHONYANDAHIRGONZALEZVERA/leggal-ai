import { Body, Controller, Get, Patch, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { UsuarioApi } from '../auth/esquemas';
import { JwtAuthGuard } from '../auth/guardia/jwt-auth.guard';
import {
  type SesionActual,
  UsuarioActual,
} from '../auth/guardia/sesion-actual';
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { ESQUEMA_JWT } from '../swagger';
import {
  type ConsultaDisponible,
  type ConsultaSugerencias,
  type DatosOnboarding,
  esquemaConsultaDisponible,
  esquemaConsultaSugerencias,
  esquemaOnboarding,
  esquemaRespuestaDisponible,
  esquemaRespuestaSugerencias,
  esquemaRespuestaUsuario,
} from './esquemas';
import { UsuariosService } from './usuarios.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

// Datos de la persona (contrato: docs/api/empresas.md, sección onboarding).
@ApiTags('Usuarios')
@ApiBearerAuth(ESQUEMA_JWT)
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Patch('me/onboarding')
  @ApiOperation({
    summary: 'Guardar el onboarding completo (B34) y marcarlo como terminado',
    description: 'Se puede repetir: actualiza los datos.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaOnboarding),
    examples: {
      abogada: {
        value: {
          nombreVisible: 'Andrea Ruiz',
          nombreUsuario: 'andrea.r',
          perfilProfesional: {
            rol: 'abogado',
            materias: ['laboral'],
            matricula: '17-2015-123',
          },
          modo: 'personal',
          preferencias: {
            usos: ['resumir_documentos'],
            canal: 'ambos',
            notificaciones: { plazos: true, resumenDiario: false },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Usuario con onboardingCompleto: true',
    schema: esquemaOpenApi(esquemaRespuestaUsuario, 'salida'),
  })
  @error(400, 'VALIDACION')
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(403, 'USUARIO_INACTIVO')
  @error(409, 'USUARIO_EN_USO')
  async completarOnboarding(
    @Body(new ValidacionZodPipe(esquemaOnboarding)) datos: DatosOnboarding,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ usuario: UsuarioApi }> {
    return {
      usuario: await this.usuarios.completarOnboarding(sesion.usuarioId, datos),
    };
  }
}

/**
 * B33: disponibilidad y sugerencias de @usuario (contrato: docs/api/empresas.md).
 * Van en /usuarios porque son las rutas que ya usa la app (F30).
 */
@ApiTags('Usuarios')
@ApiBearerAuth(ESQUEMA_JWT)
@UseGuards(JwtAuthGuard)
@Controller('usuarios')
export class ConsultasUsuarioController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get('disponible')
  @ApiOperation({
    summary: '¿Está libre este @usuario? (B33)',
    description:
      'Se normaliza como al guardarlo. Un nombre reservado aparece como no disponible; el @usuario propio, como disponible.',
  })
  @ApiQuery({ name: 'usuario', example: 'andrea.ruiz' })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaDisponible, 'salida'),
  })
  @error(400, 'VALIDACION (campos.usuario)')
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(403, 'USUARIO_INACTIVO')
  @error(429, 'DEMASIADOS_INTENTOS, con Retry-After')
  disponible(
    @Query(new ValidacionZodPipe(esquemaConsultaDisponible))
    { usuario }: ConsultaDisponible,
    @UsuarioActual() sesion: SesionActual,
  ) {
    return this.usuarios.disponible(sesion.usuarioId, usuario);
  }

  @Get('sugerencias')
  @ApiOperation({
    summary: 'Hasta 3 @usuarios libres armados con el nombre visible (B33)',
  })
  @ApiQuery({ name: 'nombre', example: 'Andrea Ruiz Mora' })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaSugerencias, 'salida'),
  })
  @error(400, 'VALIDACION (campos.nombre)')
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(403, 'USUARIO_INACTIVO')
  @error(429, 'DEMASIADOS_INTENTOS, con Retry-After')
  sugerencias(
    @Query(new ValidacionZodPipe(esquemaConsultaSugerencias))
    { nombre }: ConsultaSugerencias,
    @UsuarioActual() sesion: SesionActual,
  ) {
    return this.usuarios.sugerencias(sesion.usuarioId, nombre);
  }
}
