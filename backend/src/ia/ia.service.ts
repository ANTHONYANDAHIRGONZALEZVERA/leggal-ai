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
  type DatosTts,
  esquemaAnalisisModelo,
  type Fuente,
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
  mensajesBusquedaWeb,
  mensajesConsulta,
  mensajesRedaccion,
  separarMarcaSinContexto,
} from './instrucciones';
import {
  FalloProveedorIa,
  type FuenteWeb,
  type PeticionIa,
  PROVEEDOR_IA,
  type ProveedorIa,
  type RespuestaIa,
} from './proveedor-ia';
import { traducirError } from './proveedores';
import { type AudioIa, PROVEEDOR_VOZ, type ProveedorVoz } from './proveedor-voz';
import { RagService } from './rag.service';
import { duracionPcmMs, pcmAWav, preferenciasVoz, type VozGemini } from './voz';

const MINUTO_MS = 60_000;
const OPERACIONES: readonly OperacionIa[] = [
  'consultar',
  'analizar_documento',
  'redactar',
  'sintetizar_voz',
];

/** Tope de tokens de la respuesta: el chat es corto; análisis y escritos, largos. */
const MAX_TOKENS_SALIDA: Record<Exclude<OperacionIa, 'sintetizar_voz'>, number> = {
  consultar: 2_048,
  analizar_documento: 8_192,
  redactar: 8_192,
};

/** POST /ia/tts: el audio WAV y con qué voz y velocidad se pidió. */
export interface AudioSintetizado {
  wav: Buffer;
  voz: VozGemini;
  /** La aplica el reproductor de la app (Gemini no la recibe). */
  velocidad: number;
  duracionAudioMs: number;
  tokensUsados: number;
}

/**
 * Asistente legal (docs/api/ia.md). Cada petición:
 * 1. Cuenta contra el límite por minuto de la persona y de la empresa.
 *    (/ia/consultar, antes: busca contexto en el grafo de la empresa, RAG.)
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
    private readonly rag: RagService,
    /** null: no hay voz con esta configuración (503 IA_VOZ_NO_DISPONIBLE). */
    @Inject(PROVEEDOR_VOZ) private readonly proveedorVoz: ProveedorVoz | null,
  ) {}

  /**
   * Dos modos (docs/api/ia.md):
   * - rag_interno (por defecto): responde solo con los nodos del grafo de la
   *   empresa que tienen que ver con la consulta. Si no alcanzan, lo dice y
   *   marca sugerirBusquedaActualizada.
   * - busqueda_actualizada (buscarActualizado): busca en Google. Solo se
   *   manda la consulta, para que ningún dato del despacho llegue al buscador.
   */
  async consultar(
    datos: DatosConsultar,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaConsulta> {
    if (datos.buscarActualizado) {
      // Antes de contar el límite: no se gasta cupo en algo que no se puede hacer.
      if (!this.proveedor.buscaEnWeb) {
        throw new ErrorApi(
          HttpStatus.SERVICE_UNAVAILABLE,
          'IA_BUSQUEDA_NO_DISPONIBLE',
          'La búsqueda en internet no está disponible con el proveedor de IA configurado.',
        );
      }
      const { texto, tokensUsados, fuentesWeb } = await this.ejecutar(
        {
          operacion: 'consultar',
          mensajes: mensajesBusquedaWeb(datos.consulta),
          formato: 'texto',
          maxTokensSalida: MAX_TOKENS_SALIDA.consultar,
          buscarEnWeb: true,
        },
        sesion,
        contexto,
        { modo: 'busqueda_actualizada' },
      );
      return {
        respuesta: texto,
        advertenciaLegal: ADVERTENCIA_LEGAL,
        tokensUsados,
        modo: 'busqueda_actualizada',
        fuentes: (fuentesWeb ?? []).map((f) => ({ ...f, origen: 'web' as const })),
        sugerirBusquedaActualizada: false,
      };
    }

    const fragmentos = await this.rag.buscar(datos.consulta, empresaDe(sesion));
    const { texto, tokensUsados } = await this.ejecutar(
      {
        operacion: 'consultar',
        mensajes: mensajesConsulta(datos, fragmentos),
        formato: 'texto',
        maxTokensSalida: MAX_TOKENS_SALIDA.consultar,
      },
      sesion,
      contexto,
      // Solo cuántos nodos se usaron: sus etiquetas pueden ser nombres de clientes.
      { modo: 'rag_interno', fragmentos: fragmentos.length },
    );
    const { texto: respuesta, sinContexto } = separarMarcaSinContexto(texto);
    // Si el modelo dijo que no le alcanzaron, los nodos no respaldan la respuesta.
    const fuentes: Fuente[] = sinContexto
      ? []
      : fragmentos.map((f) => ({
          titulo: `${f.etiqueta} (${f.tipo})`,
          url: null,
          origen: 'bd_interna',
        }));
    return {
      respuesta,
      advertenciaLegal: ADVERTENCIA_LEGAL,
      tokensUsados,
      modo: 'rag_interno',
      fuentes,
      sugerirBusquedaActualizada: sinContexto || fragmentos.length === 0,
    };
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

  /**
   * POST /ia/tts: lee un texto en voz alta con Gemini. La voz y la velocidad
   * salen del cuerpo o, si no vienen, del perfil de la persona (o las de por
   * defecto). Mismo límite por minuto, consumo y bitácora que el chat.
   */
  async sintetizarVoz(
    datos: DatosTts,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<AudioSintetizado> {
    // Antes de contar el límite: no se gasta cupo en algo que no se puede hacer.
    const proveedor = this.proveedorVoz;
    if (!proveedor) {
      throw new ErrorApi(
        HttpStatus.SERVICE_UNAVAILABLE,
        'IA_VOZ_NO_DISPONIBLE',
        'La lectura en voz alta no está disponible en este momento.',
      );
    }
    const tenantId = empresaDe(sesion);
    const guardadas = preferenciasVoz(
      await this.prisma.perfil.findUnique({
        where: { usuarioId: sesion.usuarioId },
        select: { vozAsistente: true, velocidadVoz: true },
      }),
    );
    const voz = datos.voz ?? guardadas.voz;
    const velocidad = datos.velocidad ?? guardadas.velocidad;

    await this.limitar(sesion.usuarioId, tenantId);
    const inicio = performance.now();
    let audio: AudioIa;
    try {
      audio = await proveedor.sintetizar({ texto: datos.texto, voz });
    } catch (error) {
      throw this.errorProveedor('sintetizar_voz', traducirError(error));
    }
    const duracionMs = Math.round(performance.now() - inicio);
    const duracionAudioMs = duracionPcmMs(audio.pcm, audio.frecuencia);

    await this.registrar({
      tenantId,
      sesion,
      contexto,
      operacion: 'sintetizar_voz',
      proveedor,
      tokensEntrada: audio.tokensEntrada,
      tokensSalida: audio.tokensSalida,
      duracionMs,
      // Solo cifras y la voz elegida: nunca el texto leído.
      detalle: {
        caracteresEntrada: datos.texto.length,
        voz,
        velocidad,
        duracionAudioMs,
      },
    });

    return {
      wav: pcmAWav(audio.pcm, audio.frecuencia),
      voz,
      velocidad,
      duracionAudioMs,
      tokensUsados: audio.tokensEntrada + audio.tokensSalida,
    };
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
    /** Cifras o etiquetas fijas para la bitácora; nunca texto del usuario. */
    detalleExtra: Record<string, string | number> = {},
  ): Promise<{ texto: string; tokensUsados: number; fuentesWeb?: FuenteWeb[] }> {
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
    await this.registrar({
      tenantId,
      sesion,
      contexto,
      operacion: peticion.operacion,
      proveedor: this.proveedor,
      tokensEntrada: respuesta.tokensEntrada,
      tokensSalida: respuesta.tokensSalida,
      duracionMs,
      detalle: {
        caracteresEntrada: peticion.mensajes.reduce(
          (total, m) => total + m.contenido.length,
          0,
        ),
        ...detalleExtra,
      },
    });

    return {
      texto: respuesta.texto,
      tokensUsados: respuesta.tokensEntrada + respuesta.tokensSalida,
      fuentesWeb: respuesta.fuentesWeb,
    };
  }

  /**
   * Guarda en una transacción el consumo (consumos_ia) y el evento en la
   * bitácora. Solo cifras y etiquetas fijas: ni la consulta ni la respuesta
   * (datos de clientes).
   */
  private async registrar(r: {
    tenantId: string;
    sesion: SesionActual;
    contexto: ContextoPeticion;
    operacion: OperacionIa;
    proveedor: { nombre: string; modelo: string };
    tokensEntrada: number;
    tokensSalida: number;
    duracionMs: number;
    detalle: Record<string, string | number>;
  }): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const consumo = await tx.consumoIa.create({
        data: {
          tenantId: r.tenantId,
          usuarioId: r.sesion.usuarioId,
          operacion: r.operacion,
          proveedor: r.proveedor.nombre,
          modelo: r.proveedor.modelo,
          tokensEntrada: r.tokensEntrada,
          tokensSalida: r.tokensSalida,
          duracionMs: r.duracionMs,
        },
        select: { id: true },
      });
      await tx.auditoria.createMany({
        data: [
          filaAuditoria({
            tenantId: r.tenantId,
            actorId: r.sesion.usuarioId,
            accion: `ia.${r.operacion}`,
            entidad: { tipo: 'consumo_ia', id: consumo.id },
            contexto: r.contexto,
            detalle: {
              proveedor: r.proveedor.nombre,
              modelo: r.proveedor.modelo,
              tokensEntrada: r.tokensEntrada,
              tokensSalida: r.tokensSalida,
              duracionMs: r.duracionMs,
              ...r.detalle,
            },
          }),
        ],
      });
    });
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
      case 'saturado':
        return new ErrorApi(
          HttpStatus.SERVICE_UNAVAILABLE,
          'IA_NO_DISPONIBLE',
          'El asistente tiene mucha demanda en este momento. Intenta de nuevo en unos segundos.',
          null,
          10,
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
