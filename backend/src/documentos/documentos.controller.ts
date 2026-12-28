import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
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
import { DocumentosService } from './documentos.service';
import {
  type DatosNuevoDocumento,
  type DatosPedidoSubida,
  type DatosRevision,
  type Documento,
  type DocumentoResumen,
  esquemaFiltroDocumentos,
  esquemaListaDocumentos,
  esquemaNuevoDocumento,
  esquemaPedidoSubida,
  esquemaRespuestaDocumento,
  esquemaRevision,
  esquemaUrlSubida,
  type FiltroDocumentos,
  type UrlSubida,
} from './esquemas';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

const ID_DOCUMENTO = new IdPipe('No encontramos ese documento en tu empresa.');
const DOCUMENTO = esquemaOpenApi(esquemaRespuestaDocumento, 'salida');
const MUY_GRANDE =
  'ARCHIVO_MUY_GRANDE: más de 10 MB (campos.tamano: "Máximo 10 MB")';

/** Origen público de la API para armar la URL de subida (detrás de Caddy, con trust proxy). */
const origen = (peticion: Request) =>
  `${peticion.protocol}://${peticion.get('host')}`;

// Documentos de la empresa (contrato: docs/api/documentos.md). Leer pide
// Documentos en "ver"; subir, registrar y analizar, en "editar". Analizar,
// además, Asistente IA en "editar" (usa la cuota de IA) y revisar, "Aprobar
// respuestas IA" (solo Administrador y Abogado/a).
@ApiTags('Documentos')
@Controller('documents')
export class DocumentosController {
  constructor(private readonly documentos: DocumentosService) {}

  @Get()
  @RequierePermiso('documentos', 'ver')
  @ApiOperation({
    summary: 'Documentos de la empresa, lo más nuevo primero (hasta 100)',
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaListaDocumentos, 'salida'),
  })
  @error(400, 'VALIDACION: casoId o estado no válidos, o parámetros de más')
  async listar(
    @Query(new ValidacionZodPipe(esquemaFiltroDocumentos))
    filtro: FiltroDocumentos,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ documentos: DocumentoResumen[] }> {
    return { documentos: await this.documentos.listar(filtro, sesion) };
  }

  @Post('upload-url')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('documentos', 'editar')
  @ApiOperation({
    summary: 'Pedir una URL firmada para subir un archivo (paso 1 de 3)',
    description:
      'Revisa el tipo (PDF, DOCX, JPG o PNG) y el tamaño declarado: hasta 10 MB. Después: PUT url con el archivo y las cabeceras (paso 2) y POST /documents (paso 3).',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaPedidoSubida),
    examples: {
      pdf: {
        value: { nombre: 'Contrato.pdf', tipo: 'pdf', tamano: 245760 },
      },
    },
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaUrlSubida, 'salida'),
  })
  @error(400, 'VALIDACION: nombre, tipo o tamaño no válidos')
  @error(413, MUY_GRANDE)
  urlSubida(
    @Body(new ValidacionZodPipe(esquemaPedidoSubida)) datos: DatosPedidoSubida,
    @UsuarioActual() sesion: SesionActual,
    @Req() peticion: Request,
  ): UrlSubida {
    return this.documentos.urlSubida(datos, sesion, origen(peticion));
  }

  @Post()
  @RequierePermiso('documentos', 'editar')
  @ApiOperation({
    summary: 'Registrar el archivo ya subido (paso 3 de 3)',
    description:
      'Queda sin_analizar. El tamaño que se guarda es el del archivo subido, no el declarado.',
  })
  @ApiBody({ schema: esquemaOpenApi(esquemaNuevoDocumento) })
  @ApiResponse({ status: 201, schema: DOCUMENTO })
  @error(
    400,
    'VALIDACION: clave que no emitió el servidor para esta empresa, archivo sin subir, tipo que no coincide o ya registrado',
  )
  @error(413, MUY_GRANDE)
  async registrar(
    @Body(new ValidacionZodPipe(esquemaNuevoDocumento))
    datos: DatosNuevoDocumento,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ documento: Documento }> {
    return {
      documento: await this.documentos.registrar(datos, sesion, contexto),
    };
  }

  @Get(':id')
  @RequierePermiso('documentos', 'ver')
  @ApiOperation({ summary: 'Un documento, con lo que extrajo la IA' })
  @ApiResponse({ status: 200, schema: DOCUMENTO })
  @error(404, 'NO_ENCONTRADO: no existe o es de otra empresa')
  async detalle(
    @Param('id', ID_DOCUMENTO) id: string,
    @UsuarioActual() sesion: SesionActual,
  ): Promise<{ documento: Documento }> {
    return { documento: await this.documentos.detalle(id, sesion) };
  }

  @Post(':id/analyze')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('documentos', 'editar')
  @ApiOperation({
    summary: 'Analizar el archivo guardado con la IA (PDF con texto o DOCX)',
    description:
      'Lee el archivo, saca el texto y lo manda a la IA con las reglas de /ia (límites, consumo y bitácora). Queda pendiente de revisión. Antes de llamar a la IA revisa el tamaño real del archivo guardado: más de 10 MB responde 413 sin gastar cuota. Pide también Asistente IA en "editar".',
  })
  @ApiResponse({ status: 200, schema: DOCUMENTO })
  @error(403, 'SIN_PERMISO: Documentos o Asistente IA sin "editar"')
  @error(404, 'NO_ENCONTRADO')
  @error(409, 'YA_ANALIZADO: no estaba sin_analizar')
  @error(413, MUY_GRANDE)
  @error(
    422,
    'ARCHIVO_ILEGIBLE (con contraseña, dañado, vacío, escaneado o sin archivo guardado) o TIPO_NO_ANALIZABLE (fotos: OCR pendiente)',
  )
  @error(429, 'DEMASIADOS_INTENTOS: límite por minuto de IA (Retry-After)')
  @error(502, 'IA_ERROR_PROVEEDOR')
  @error(503, 'IA_NO_DISPONIBLE o IA_CUOTA_AGOTADA')
  async analizar(
    @Param('id', ID_DOCUMENTO) id: string,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ documento: Documento }> {
    return { documento: await this.documentos.analizar(id, sesion, contexto) };
  }

  @Patch(':id/review')
  @RequierePermiso('aprobar_ia', 'editar')
  @ApiOperation({
    summary: 'Aprobar o corregir lo que extrajo la IA',
    description:
      'Pide "Aprobar respuestas IA" (solo Administrador y Abogado/a) y Documentos en "editar". Deja el documento analizado, con revisadoPor y revisadoEn. Se puede volver a revisar.',
  })
  @ApiBody({
    schema: esquemaOpenApi(esquemaRevision),
    examples: {
      aprobar: {
        value: { datos: [{ clave: 'parte_1', valor: 'María Pérez Ruiz' }] },
      },
    },
  })
  @ApiResponse({ status: 200, schema: DOCUMENTO })
  @error(400, 'VALIDACION: valor vacío o clave que no está en el documento')
  @error(
    403,
    'SIN_PERMISO: sin Aprobar respuestas IA o sin Documentos en "editar"',
  )
  @error(404, 'NO_ENCONTRADO')
  @error(409, 'SIN_ANALIZAR: la IA todavía no lo analizó')
  async revisar(
    @Param('id', ID_DOCUMENTO) id: string,
    @Body(new ValidacionZodPipe(esquemaRevision)) datos: DatosRevision,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<{ documento: Documento }> {
    return {
      documento: await this.documentos.revisar(id, datos, sesion, contexto),
    };
  }
}
