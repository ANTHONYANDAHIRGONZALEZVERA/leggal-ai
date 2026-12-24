import {
  Body,
  Controller,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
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
import { ESQUEMA_JWT } from '../swagger';
import { EmpresasService } from './empresas.service';
import {
  type DatosNuevaEmpresa,
  esquemaNuevaEmpresa,
  esquemaRespuestaEmpresaCreada,
  type RespuestaEmpresaCreada,
} from './esquemas';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

// Empresas (contrato: docs/api/empresas.md). Son rutas de la persona, no de
// una empresa: funcionan con el token sin tid (antes de tener empresa).
@ApiTags('Empresas')
@ApiBearerAuth(ESQUEMA_JWT)
@UseGuards(JwtAuthGuard)
@Controller('tenants')
export class EmpresasController {
  constructor(private readonly empresas: EmpresasService) {}

  @Post()
  @ApiOperation({
    summary: 'Crear una empresa o el espacio personal (B35)',
    description:
      'Devuelve la sesión ya dentro de la empresa (tid). Con tipo "personal" es idempotente: si ya existe responde 200 con el mismo espacio.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaNuevaEmpresa),
    examples: {
      empresa: {
        value: {
          tipo: 'empresa',
          razonSocial: 'Estudio Ruiz',
          ruc: '1790012345001',
          tamanoEquipo: '1-5',
        },
      },
      personal: { value: { tipo: 'personal' } },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Creada; la sesión ya está dentro',
    schema: esquemaOpenApi(esquemaRespuestaEmpresaCreada, 'salida'),
  })
  @ApiResponse({
    status: 200,
    description: 'El espacio personal ya existía: la sesión entra en él',
    schema: esquemaOpenApi(esquemaRespuestaEmpresaCreada, 'salida'),
  })
  @error(400, 'VALIDACION')
  @error(
    401,
    'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
  )
  @error(403, 'USUARIO_INACTIVO')
  @error(409, 'RUC_EN_USO')
  async crear(
    @Body(new ValidacionZodPipe(esquemaNuevaEmpresa)) datos: DatosNuevaEmpresa,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaEmpresaCreada> {
    const resultado = await this.empresas.crear(datos, sesion, contexto);
    respuesta.status(resultado.creada ? HttpStatus.CREATED : HttpStatus.OK);
    return resultado.respuesta;
  }
}
