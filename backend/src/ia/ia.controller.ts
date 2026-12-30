import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBody,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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
import { RequierePermiso } from '../permisos/permisos.guard';
import {
  type DatosAnalizarDocumento,
  type DatosConsultar,
  type DatosRedactar,
  type DatosTts,
  esquemaAnalizarDocumento,
  esquemaConsultar,
  esquemaRedactar,
  esquemaTts,
  esquemaRespuestaAnalisis,
  esquemaRespuestaConsulta,
  esquemaRespuestaConsumo,
  esquemaRespuestaRedaccion,
  type RespuestaAnalisis,
  type RespuestaConsulta,
  type RespuestaConsumo,
  type RespuestaRedaccion,
} from './esquemas';
import { IaService } from './ia.service';

const error = (status: number, description: string) =>
  ApiResponse({ status, description, schema: ESQUEMA_ERROR });

/** Errores comunes de las tres operaciones del asistente. */
const ERRORES_OPERACION = [
  error(400, 'VALIDACION: campos faltantes, de más o demasiado largos'),
  error(401, 'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA'),
  error(
    403,
    'USUARIO_INACTIVO, EMPRESA_NO_ELEGIDA, SIN_ACCESO_EMPRESA o SIN_PERMISO (Asistente IA en "editar")',
  ),
  error(429, 'DEMASIADOS_INTENTOS: límite por minuto de la persona o de la empresa (Retry-After)'),
  error(502, 'IA_ERROR_PROVEEDOR: el proveedor falló o respondió algo inservible'),
  error(
    503,
    'IA_NO_DISPONIBLE (no respondió a tiempo o está saturado), IA_CUOTA_AGOTADA (Retry-After) o, en /ia/consultar con buscarActualizado, IA_BUSQUEDA_NO_DISPONIBLE (el proveedor no busca en internet)',
  ),
];
const conErrores = (...decoradores: MethodDecorator[]): MethodDecorator => (
  objetivo,
  clave,
  descriptor,
) => {
  for (const decorador of [...decoradores, ...ERRORES_OPERACION]) {
    decorador(objetivo, clave, descriptor);
  }
};

// Asistente legal con IA (contrato: docs/api/ia.md). Las tres operaciones
// piden el módulo "Asistente IA" en "editar" (Administrador, Abogado/a y
// Asistente legal en los roles base); el consumo del mes, "Administración"
// en "ver". POST responde 200 y no 201: no se crea nada que la app vaya a pedir después.
@ApiTags('IA')
@Controller('ia')
export class IaController {
  constructor(private readonly ia: IaService) {}

  @Post('consultar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('asistente_ia', 'editar')
  @conErrores(
    ApiOperation({
      summary: 'Pregunta al asistente legal (chat)',
      description:
        'Por defecto responde solo con el grafo de conocimiento de la empresa (modo rag_interno). Con buscarActualizado busca en Google (modo busqueda_actualizada) y solo manda la consulta.',
    }),
    ApiBody({ schema: esquemaOpenApi(esquemaConsultar) }),
    ApiResponse({
      status: 200,
      schema: esquemaOpenApi(esquemaRespuestaConsulta, 'salida'),
    }),
  )
  consultar(
    @Body(new ValidacionZodPipe(esquemaConsultar)) datos: DatosConsultar,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaConsulta> {
    return this.ia.consultar(datos, sesion, contexto);
  }

  @Post('analizar-documento')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('asistente_ia', 'editar')
  @conErrores(
    ApiOperation({
      summary: 'Analiza el texto de un documento: resumen, partes, fechas, riesgos y recomendaciones',
    }),
    ApiBody({ schema: esquemaOpenApi(esquemaAnalizarDocumento) }),
    ApiResponse({
      status: 200,
      schema: esquemaOpenApi(esquemaRespuestaAnalisis, 'salida'),
    }),
  )
  analizarDocumento(
    @Body(new ValidacionZodPipe(esquemaAnalizarDocumento))
    datos: DatosAnalizarDocumento,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaAnalisis> {
    return this.ia.analizarDocumento(datos, sesion, contexto);
  }

  @Post('redactar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('asistente_ia', 'editar')
  @conErrores(
    ApiOperation({ summary: 'Borrador de un escrito legal para revisar' }),
    ApiBody({ schema: esquemaOpenApi(esquemaRedactar) }),
    ApiResponse({
      status: 200,
      schema: esquemaOpenApi(esquemaRespuestaRedaccion, 'salida'),
    }),
  )
  redactar(
    @Body(new ValidacionZodPipe(esquemaRedactar)) datos: DatosRedactar,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
  ): Promise<RespuestaRedaccion> {
    return this.ia.redactar(datos, sesion, contexto);
  }

  @Post('tts')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('asistente_ia', 'editar')
  @conErrores(
    ApiOperation({
      summary: 'Lee un texto en voz alta con Gemini (audio WAV)',
      description:
        'Sin voz ni velocidad en el cuerpo usa las del perfil (GET /users/me/voice). Devuelve audio/wav; la velocidad no va en el audio: viene en X-Velocidad-Voz para que el reproductor la aplique. 503 IA_VOZ_NO_DISPONIBLE si el servidor no tiene una clave de Gemini.',
    }),
    ApiBody({ schema: esquemaOpenApi(esquemaTts) }),
    ApiProduces('audio/wav'),
    ApiResponse({
      status: 200,
      description:
        'Audio WAV (PCM 16 bits mono). Cabeceras: X-Voz, X-Velocidad-Voz, X-Duracion-Audio-Ms y X-Tokens-Usados',
      content: {
        'audio/wav': { schema: { type: 'string', format: 'binary' } },
      },
    }),
  )
  async tts(
    @Body(new ValidacionZodPipe(esquemaTts)) datos: DatosTts,
    @UsuarioActual() sesion: SesionActual,
    @Contexto() contexto: ContextoPeticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile> {
    const audio = await this.ia.sintetizarVoz(datos, sesion, contexto);
    respuesta.set({
      'X-Voz': audio.voz,
      'X-Velocidad-Voz': String(audio.velocidad),
      'X-Duracion-Audio-Ms': String(audio.duracionAudioMs),
      'X-Tokens-Usados': String(audio.tokensUsados),
      // Audio de una respuesta con datos del cliente: que nadie lo guarde.
      'Cache-Control': 'no-store',
    });
    return new StreamableFile(audio.wav, {
      type: 'audio/wav',
      length: audio.wav.length,
      disposition: 'inline; filename="respuesta.wav"',
    });
  }

  @Get('consumo')
  @RequierePermiso('administracion', 'ver')
  @ApiOperation({
    summary: 'Tokens usados por la empresa activa en el mes en curso (hora de Ecuador)',
  })
  @ApiResponse({
    status: 200,
    schema: esquemaOpenApi(esquemaRespuestaConsumo, 'salida'),
  })
  @error(401, 'NO_AUTENTICADO, TOKEN_INVALIDO, TOKEN_EXPIRADO o SESION_REVOCADA')
  @error(
    403,
    'USUARIO_INACTIVO, EMPRESA_NO_ELEGIDA, SIN_ACCESO_EMPRESA o SIN_PERMISO (Administración en "ver")',
  )
  consumo(@UsuarioActual() sesion: SesionActual): Promise<RespuestaConsumo> {
    return this.ia.consumo(sesion);
  }
}
