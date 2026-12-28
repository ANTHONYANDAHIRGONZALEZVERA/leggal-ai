import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type SesionActual,
  UsuarioActual,
} from '../auth/guardia/sesion-actual';
import {
  Contexto,
  type ContextoPeticion,
} from '../comun/peticion/contexto-peticion';
import { IdPipe } from '../comun/validacion/id.pipe';
import { ESQUEMA_ERROR, esquemaOpenApi } from '../comun/validacion/openapi';
import { ValidacionZodPipe } from '../comun/validacion/validacion-zod.pipe';
import { RequierePermiso } from '../permisos/permisos.guard';
import { ClientesService } from './clientes.service';
import {
  type ClienteRespuesta,
  type DatosNuevoCliente,
  esquemaFiltroClientes,
  esquemaListaClientes,
  esquemaNuevoCliente,
  esquemaRespuestaCliente,
  type FiltroClientes,
} from './esquemas';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });
const ID_CLIENTE = new IdPipe('No encontramos ese cliente en tu empresa.');
const CLIENTE = esquemaOpenApi(esquemaRespuestaCliente, 'salida');

// Clientes, versión mínima (contrato: docs/api/clientes.md). Módulo
// "clientes": "ver" para leer y "editar" para crear.
@ApiTags('Clientes')
@Controller('clients')
export class ClientesController {
  constructor(private readonly clientes: ClientesService) {}

  @Get()
  @RequierePermiso('clientes', 'ver')
  @ApiOperation({ summary: 'Clientes de la empresa, por nombre (hasta 200)' })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaListaClientes, 'salida'),
  })
  @error(400, 'VALIDACION: búsqueda de más de 80 o parámetros de más')
  async listar(
    @Query(new ValidacionZodPipe(esquemaFiltroClientes))
    filtro: FiltroClientes,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ clientes: ClienteRespuesta[] }> {
    return { clientes: await this.clientes.listar(filtro, sesion) };
  }

  @Get(':id')
  @RequierePermiso('clientes', 'ver')
  @ApiOperation({ summary: 'Un cliente' })
  @ApiResponse({ status: 200, schema: CLIENTE })
  @error(404, 'NO_ENCONTRADO: no existe o es de otra empresa')
  async detalle(
    @Param('id', ID_CLIENTE) id: string,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ cliente: ClienteRespuesta }> {
    return { cliente: await this.clientes.detalle(id, sesion) };
  }

  @Post()
  @RequierePermiso('clientes', 'editar')
  @ApiOperation({ summary: 'Registrar un cliente' })
  @ApiBody({
    schema: esquemaOpenApi(esquemaNuevoCliente),
    examples: {
      persona: {
        value: {
          tipo: 'persona',
          nombre: 'María Pérez Ruiz',
          identificacion: '1710034065',
        },
      },
    },
  })
  @ApiResponse({ status: 201, schema: CLIENTE })
  @error(400, 'VALIDACION: nombre, tipo, cédula o RUC no válidos')
  @error(409, 'CLIENTE_EXISTENTE: esa cédula o RUC ya es cliente de la empresa')
  async crear(
    @Body(new ValidacionZodPipe(esquemaNuevoCliente)) datos: DatosNuevoCliente,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ cliente: ClienteRespuesta }> {
    return { cliente: await this.clientes.crear(datos, sesion, contexto) };
  }
}
