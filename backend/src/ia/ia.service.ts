import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import { AlmacenLimites } from '../comun/limite/almacen-limites';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { type Entorno, ENTORNO } from '../config/entorno';
import type { OperacionIa } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import {
  type DatosAnalizarDocumento,
  type DatosConsultar,
  type DatosRedactar,
  esquemaAnalisisModelo,
  esquemaRedaccionModelo,
  type RespuestaAnalisis,
  type RespuestaConsulta,
  type RespuestaConsumo,
  type RespuestaRedaccion,
} from './esquemas';
import {
  ADVERTENCIA_LEGAL,
  extraerJson,
  mensajesAnalisis,
  mensajesConsulta,
  mensajesRedaccion,
} from './instrucciones';
import {
  FalloProveedorIa,
  type PeticionIa,
  PROVEEDOR_IA,
  type ProveedorIa,
  type RespuestaIa,
} from './proveedor-ia';
import { traducirError } from './proveedores';

const MINUTO_MS = 60_000;
const OPERACIONES: readonly OperacionIa[] = [
  'consultar',
  'analizar_documento',
  'redactar',
];

/** Tope de tokens de la respuesta: el chat es corto; análisis y escritos, largos. */
const MAX_TOKENS_SALIDA: Record<OperacionIa, number> = {
  consultar: 2_048,
  analizar_documento: 8_192,
  redactar: 8_192,
};

/**
 * Asistente legal (docs/api/ia.md). Cada petición:
 * 1. Cuenta contra el límite por minuto de la persona y de la empresa.
 * 2. Llama al proveedor (Gemini por defecto) con el tiempo máximo de IA_TIEMPO_MAXIMO_MS.
 * 3. Guarda en una transacción el consumo (consumos_ia) y el evento en la
 *    bitácora, sin el texto de la consulta ni la respuesta.
 * La empresa sale siempre del token (sesion.empresaId), nunca del cuerpo.
 */
@Injectable()
export class IaService {
  private readonly logger = new Logger('IA');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PROVEEDOR_IA) private readonly proveedor: ProveedorIa,
    @Inject(ENTORNO) private readonly entorno: Entorno,
    private readonly limites: AlmacenLimites,
  ) {}

  async consultar(
    datos: DatosConsultar,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaConsulta> {
    const { texto, tokensUsados } = await this.ejecutar(
      {
        operacion: 'consultar',
        mensajes: mensajesConsulta(datos),
        formato: 'texto',
        maxTokensSalida: MAX_TOKENS_SALIDA.consultar,
      },
      sesion,
      contexto,
    );
    return { respuesta: texto, advertenciaLegal: ADVERTENCIA_LEGAL, tokensUsados };
  }

  async analizarDocumento(
    datos: DatosAnalizarDocumento,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaAnalisis> {
    const { texto, tokensUsados } = await this.ejecutar(
      {
        operacion: 'analizar_documento',
        mensajes: mensajesAnalisis(datos),
        formato: 'json',
        maxTokensSalida: MAX_TOKENS_SALIDA.analizar_documento,
      },
      sesion,
      contexto,
    );
    const analisis = esquemaAnalisisModelo.safeParse(extraerJson(texto));
    if (!analisis.success) throw this.respuestaInservible('analizar_documento');
    return { ...analisis.data, advertenciaLegal: ADVERTENCIA_LEGAL, tokensUsados };
  }

  async redactar(
    datos: DatosRedactar,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaRedaccion> {
    const { texto, tokensUsados } = await this.ejecutar(
      {
        operacion: 'redactar',
        mensajes: mensajesRedaccion(datos),
        formato: 'json',
        maxTokensSalida: MAX_TOKENS_SALIDA.redactar,
      },
      sesion,
      contexto,
    );
    const redaccion = esquemaRedaccionModelo.safeParse(extraerJson(texto));
    if (!redaccion.success) throw this.respuestaInservible('redactar');
    return { ...redaccion.data, advertenciaLegal: ADVERTENCIA_LEGAL, tokensUsados };
  }

  /** GET /ia/consumo: lo gastado por la empresa activa en el mes en curso (hora de Ecuador). */
  async consumo(sesion: SesionActual, ahora = new Date()): Promise<RespuestaConsumo> {
    const tenantId = empresaDe(sesion);
    const mes = mesEnEcuador(ahora);
    const grupos = await this.prisma.consumoIa.groupBy({
      by: ['operacion'],
      where: { tenantId, creadoEn: { gte: mes.desde, lt: mes.hasta } },
      _count: { _all: true },
      _sum: { tokensEntrada: true, tokensSalida: true },
    });
    const porOperacion = OPERACIONES.map((operacion) => {
      const grupo = grupos.find((g) => g.operacion === operacion);
      return {
        operacion,
        ...totales(
          grupo?._count._all ?? 0,
          grupo?._sum.tokensEntrada ?? 0,
          grupo?._sum.tokensSalida ?? 0,
        ),
      };
    });
    const suma = (campo: 'peticiones' | 'tokensEntrada' | 'tokensSalida') =>
      porOperacion.reduce((total, o) => total + o[campo], 0);
    return {
      periodo: {
        desde: mes.desdeTexto,
        hasta: mes.hastaTexto,
        zonaHoraria: 'America/Guayaquil',
      },
      ...totales(suma('peticiones'), suma('tokensEntrada'), suma('tokensSalida')),
      porOperacion,
    };
  }

  private async ejecutar(
    peticion: PeticionIa,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<{ texto: string; tokensUsados: number }> {
    const tenantId = empresaDe(sesion);
    await this.limitar(sesion.usuarioId, tenantId);

    const inicio = performance.now();
    let respuesta: RespuestaIa;
    try {
      respuesta = await this.proveedor.completar(peticion);
    } catch (error) {
      throw this.errorProveedor(peticion.operacion, traducirError(error));
    }
    const duracionMs = Math.round(performance.now() - inicio);

    // Se registra aunque después la respuesta no sirva: los tokens se gastaron.
    await this.prisma.$transaction(async (tx) => {
      const consumo = await tx.consumoIa.create({
        data: {
          tenantId,
          usuarioId: sesion.usuarioId,
          operacion: peticion.operacion,
          proveedor: this.proveedor.nombre,
          modelo: this.proveedor.modelo,
          tokensEntrada: respuesta.tokensEntrada,
          tokensSalida: respuesta.tokensSalida,
          duracionMs,
        },
        select: { id: true },
      });
      await tx.auditoria.createMany({
        data: [
          filaAuditoria({
            tenantId,
            actorId: sesion.usuarioId,
            accion: `ia.${peticion.operacion}`,
            entidad: { tipo: 'consumo_ia', id: consumo.id },
            contexto,
            // Solo cifras: ni la consulta ni la respuesta (datos de clientes).
            detalle: {
              proveedor: this.proveedor.nombre,
              modelo: this.proveedor.modelo,
              tokensEntrada: respuesta.tokensEntrada,
              tokensSalida: respuesta.tokensSalida,
              duracionMs,
              caracteresEntrada: peticion.mensajes.reduce(
                (total, m) => total + m.contenido.length,
                0,
              ),
            },
          }),
        ],
      });
    });

    return {
      texto: respuesta.texto,
      tokensUsados: respuesta.tokensEntrada + respuesta.tokensSalida,
    };
  }

  /**
   * Primero la persona y después la empresa: quien se pasa no le gasta el
   * cupo al resto de su equipo. En Redis, para que cuente igual con varias
   * instancias de la API.
   */
  private async limitar(usuarioId: string, tenantId: string): Promise<void> {
    const reglas = [
      [`ia:usuario:${usuarioId}`, this.entorno.IA_LIMITE_USUARIO_POR_MINUTO],
      [`ia:empresa:${tenantId}`, this.entorno.IA_LIMITE_EMPRESA_POR_MINUTO],
    ] as const;
    for (const [clave, limite] of reglas) {
      const { isBlocked, timeToBlockExpire } = await this.limites.increment(
        clave,
        MINUTO_MS,
        limite,
        MINUTO_MS,
        'ia',
      );
      if (isBlocked) {
        throw new ErrorApi(
          HttpStatus.TOO_MANY_REQUESTS,
          'DEMASIADOS_INTENTOS',
          'Hiciste demasiadas consultas al asistente. Espera un momento.',
          null,
          timeToBlockExpire,
        );
      }
    }
  }

  private errorProveedor(operacion: OperacionIa, fallo: FalloProveedorIa): ErrorApi {
    // Solo el motivo y el código HTTP: nunca la clave ni el texto consultado.
    this.logger.warn(`${operacion}: ${fallo.motivo} (${fallo.detalle})`);
    switch (fallo.motivo) {
      case 'tiempo':
        return new ErrorApi(
          HttpStatus.SERVICE_UNAVAILABLE,
          'IA_NO_DISPONIBLE',
          'El asistente no respondió a tiempo. Intenta de nuevo en un momento.',
        );
      case 'cuota':
        return new ErrorApi(
          HttpStatus.SERVICE_UNAVAILABLE,
          'IA_CUOTA_AGOTADA',
          'El asistente alcanzó su límite de uso. Intenta de nuevo más tarde.',
          null,
          fallo.reintentarEnSegundos ?? 60,
        );
      case 'externo':
        return new ErrorApi(
          HttpStatus.BAD_GATEWAY,
          'IA_ERROR_PROVEEDOR',
          'El asistente tuvo un problema. Intenta de nuevo.',
        );
    }
  }

  private respuestaInservible(operacion: OperacionIa): ErrorApi {
    return this.errorProveedor(
      operacion,
      new FalloProveedorIa('externo', 'JSON inválido o sin los campos pedidos'),
    );
  }
}

/** El guard ya exigió empresa (403 EMPRESA_NO_ELEGIDA); esto solo lo asegura para TypeScript. */
function empresaDe(sesion: SesionActual): string {
  if (!sesion.empresaId) throw new Error('IA: ruta sin empresa en el token');
  return sesion.empresaId;
}

const totales = (peticiones: number, tokensEntrada: number, tokensSalida: number) => ({
  peticiones,
  tokensEntrada,
  tokensSalida,
  tokensTotales: tokensEntrada + tokensSalida,
});

/**
 * Mes en curso en Ecuador continental (UTC-5 todo el año, sin horario de
 * verano): del día 1 a las 00:00 hasta el día 1 del mes siguiente.
 */
export function mesEnEcuador(ahora: Date) {
  const local = new Date(ahora.getTime() - 5 * 60 * MINUTO_MS);
  const anio = local.getUTCFullYear();
  const mes = local.getUTCMonth();
  const inicio = (a: number, m: number) => {
    const fecha = new Date(Date.UTC(a, m, 1, 5));
    const y = fecha.getUTCFullYear();
    const mm = String(fecha.getUTCMonth() + 1).padStart(2, '0');
    return { fecha, texto: `${y}-${mm}-01T00:00:00-05:00` };
  };
  const desde = inicio(anio, mes);
  const hasta = inicio(anio, mes + 1);
  return {
    desde: desde.fecha,
    hasta: hasta.fecha,
    desdeTexto: desde.texto,
    hastaTexto: hasta.texto,
  };
}
