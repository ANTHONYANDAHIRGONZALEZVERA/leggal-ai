import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type SesionActual,
  UsuarioActual,
} from '../auth/guardia/sesion-actual';
import { esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import {
  errorAdministracion,
  ERRORES_ADMINISTRACION,
} from '../empresas/documentacion';
import { RequierePermiso } from '../permisos/permisos.guard';
import { AuditoriaService } from './auditoria.service';
import {
  esquemaFiltroAuditoria,
  esquemaPaginaAuditoria,
  type FiltroAuditoria,
  LIMITE_MAXIMO,
  type PaginaAuditoria,
} from './esquemas';

// "Bitácora de auditoría" (contrato: docs/api/auditoria.md). Pide el módulo
// Auditoría en "ver" (de los roles base, solo el Administrador).
@ApiTags('Auditoría')
@ERRORES_ADMINISTRACION()
@Controller('audit')
export class AuditoriaController {
  constructor(private readonly auditoria: AuditoriaService) {}

  @Get()
  @RequierePermiso('auditoria', 'ver')
  @ApiOperation({
    summary: 'Bitácora de la empresa activa, la más nueva primero',
    description:
      'Paginada por cursor: pide la siguiente página con el "siguiente" de la anterior. Los filtros se combinan.',
  })
  @ApiQuery({ name: 'accion', required: false, example: 'membresia.*' })
  @ApiQuery({ name: 'usuarioId', required: false })
  @ApiQuery({
    name: 'desde',
    required: false,
    example: '2026-12-01T00:00:00-05:00',
  })
  @ApiQuery({ name: 'hasta', required: false })
  @ApiQuery({ name: 'plataforma', required: false, example: 'android' })
  @ApiQuery({
    name: 'cliente',
    required: false,
    enum: ['app', 'navegador', 'desconocido'],
  })
  @ApiQuery({
    name: 'limite',
    required: false,
    description: `1 a ${LIMITE_MAXIMO}; 50 por defecto`,
  })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiResponse({
    status: 200,
    description: 'Una página',
    schema: esquemaOpenApi(esquemaPaginaAuditoria, 'salida'),
  })
  @errorAdministracion(400, 'VALIDACION: filtro o cursor inválido')
  listar(
    @Query(new ValidacionZodPipe(esquemaFiltroAuditoria))
    filtro: FiltroAuditoria,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<PaginaAuditoria> {
    return this.auditoria.listar(filtro, sesion);
  }
}
