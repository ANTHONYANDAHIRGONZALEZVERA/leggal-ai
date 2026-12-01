import { Body, Controller, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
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
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { ESQUEMA_JWT } from '../swagger';
import {
  type DatosOnboarding,
  esquemaOnboarding,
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
