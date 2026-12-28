import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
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
import {
  type AristaRespuesta,
  type DatosGenerarDesdeAnalisis,
  type DatosNuevaArista,
  type DatosNuevoNodo,
  esquemaFiltroRed,
  esquemaGenerarDesdeAnalisis,
  esquemaNuevaArista,
  esquemaNuevoNodo,
  esquemaRespuestaArista,
  esquemaRespuestaEliminar,
  esquemaRespuestaGenerar,
  esquemaRespuestaNodo,
  esquemaRespuestaRed,
  type FiltroRed,
  MAXIMOS_GRAFO,
  type NodoRespuesta,
  type RespuestaEliminar,
  type RespuestaGenerar,
  type RespuestaRed,
  TIPOS_NODO,
} from './esquemas';
import { GrafosService } from './grafos.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

const ERROR_401 = error(
  401,
  'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA',
);
const error403 = (nivel: 'ver' | 'editar') =>
  error(
    403,
    `USUARIO_INACTIVO, EMPRESA_NO_ELEGIDA, SIN_ACCESO_EMPRESA o SIN_PERMISO (Documentos en "${nivel}")`,
  );

// Grafo de conocimiento jurídico (contrato: docs/api/grafos.md). Usa el
// módulo "Documentos" de la matriz de permisos: el grafo se arma con los
// documentos de la empresa. Leer la red pide "ver" (también Contador/a y
// Solo lectura); crear, generar y borrar piden "editar".
@ApiTags('Grafos')
@Controller('grafos')
export class GrafosController {
  constructor(private readonly grafos: GrafosService) {}

  @Get('red')
  @RequierePermiso('documentos', 'ver')
  @ApiOperation({
    summary: 'Red de nodos y aristas para dibujar (d3-force)',
    description:
      'Con nodoCentralId recorre el grafo hasta "profundidad" saltos en los dos sentidos; sin él, devuelve los nodos más conectados. Con clienteId, solo los nodos de ese cliente (vista local).',
  })
  @ApiQuery({
    name: 'clienteId',
    required: false,
    description: 'Vista local del cliente; sin él, toda la empresa',
  })
  @ApiQuery({ name: 'nodoCentralId', required: false })
  @ApiQuery({
    name: 'profundidad',
    required: false,
    description: `1 a ${MAXIMOS_GRAFO.profundidad}; 2 por defecto`,
  })
  @ApiQuery({
    name: 'tipos',
    required: false,
    description: `Separados por coma: ${TIPOS_NODO.join(', ')}`,
    example: 'persona,riesgo',
  })
  @ApiQuery({
    name: 'limite',
    required: false,
    description: `Máximo de nodos, 1 a ${MAXIMOS_GRAFO.limiteRed}; 100 por defecto`,
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaRed, 'salida'),
  })
  @error(
    400,
    'VALIDACION: parámetro desconocido, fuera de rango o cliente que no es de la empresa',
  )
  @ERROR_401
  @error403('ver')
  @error(
    404,
    'NO_ENCONTRADO: el nodo central no existe en esta empresa (o, con clienteId, no es de ese cliente)',
  )
  red(
    @Query(new ValidacionZodPipe(esquemaFiltroRed)) filtro: FiltroRed,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<RespuestaRed> {
    return this.grafos.red(filtro, sesion);
  }

  @Post('nodos')
  @RequierePermiso('documentos', 'editar')
  @ApiOperation({
    summary:
      'Crea un nodo, o devuelve el que ya existe con el mismo tipo y etiqueta',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaNuevoNodo) })
  @ApiResponse({
    status: 201,
    description: 'Creado',
    schema: esquemaOpenApi(esquemaRespuestaNodo, 'salida'),
  })
  @ApiResponse({
    status: 200,
    description: 'Ya existía: se devuelve sin cambios',
  })
  @error(400, 'VALIDACION (también clienteId que no es de la empresa)')
  @ERROR_401
  @error403('editar')
  async crearNodo(
    @Body(new ValidacionZodPipe(esquemaNuevoNodo)) datos: DatosNuevoNodo,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<{ nodo: NodoRespuesta; creado: boolean }> {
    const resultado = await this.grafos.crearNodo(datos, sesion, contexto);
    respuesta.status(resultado.creado ? HttpStatus.CREATED : HttpStatus.OK);
    return resultado;
  }

  @Post('aristas')
  @RequierePermiso('documentos', 'editar')
  @ApiOperation({
    summary:
      'Relaciona dos nodos de la empresa, o devuelve la relación si ya existía',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaNuevaArista) })
  @ApiResponse({
    status: 201,
    description: 'Creada',
    schema: esquemaOpenApi(esquemaRespuestaArista, 'salida'),
  })
  @ApiResponse({
    status: 200,
    description: 'Ya existía: se devuelve sin cambios',
  })
  @error(
    400,
    'VALIDACION (también origen igual a destino o nodos de clientes distintos)',
  )
  @ERROR_401
  @error403('editar')
  @error(404, 'NO_ENCONTRADO: uno de los nodos no existe en esta empresa')
  async crearArista(
    @Body(new ValidacionZodPipe(esquemaNuevaArista)) datos: DatosNuevaArista,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<{ arista: AristaRespuesta; creada: boolean }> {
    const resultado = await this.grafos.crearArista(datos, sesion, contexto);
    respuesta.status(resultado.creada ? HttpStatus.CREATED : HttpStatus.OK);
    return resultado;
  }

  @Delete('nodos/:id')
  @RequierePermiso('documentos', 'editar')
  @ApiOperation({ summary: 'Borra un nodo y todas sus aristas' })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaEliminar, 'salida'),
  })
  @ERROR_401
  @error403('editar')
  @error(404, 'NO_ENCONTRADO')
  eliminarNodo(
    @Param('id', new IdPipe('No encontramos ese nodo.')) id: string,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaEliminar> {
    return this.grafos.eliminarNodo(id, sesion, contexto);
  }

  @Post('generar-desde-analisis')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('documentos', 'editar')
  @ApiOperation({
    summary:
      'Arma el subgrafo de un documento con la salida de POST /ia/analizar-documento',
    description:
      'Idempotente: los nodos se reutilizan por (tipo, etiqueta) y las aristas por (origen, destino, relación).',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaGenerarDesdeAnalisis) })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaGenerar, 'salida'),
  })
  @error(400, 'VALIDACION (también clienteId que no es de la empresa)')
  @ERROR_401
  @error403('editar')
  generarDesdeAnalisis(
    @Body(new ValidacionZodPipe(esquemaGenerarDesdeAnalisis))
    datos: DatosGenerarDesdeAnalisis,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaGenerar> {
    return this.grafos.generarDesdeAnalisis(datos, sesion, contexto);
  }
}
