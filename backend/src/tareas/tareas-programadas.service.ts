import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import { cronHabilitado, type Entorno, ENTORNO } from '../config/entorno';
import { RagService } from '../ia/rag.service';
import { conContextoBd } from '../prisma/contexto-bd';
import { PrismaService } from '../prisma/prisma.service';
import type { RespuestaSincronizarRag } from './esquemas';

/** Hora de Ecuador: las tareas corren de madrugada para el despacho, no para UTC. */
const ZONA_HORARIA = 'America/Guayaquil';
const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Cuánto se guardan las sesiones vencidas o cerradas. 30 días y no 0: si
 * aparece un refresh viejo robado, la fila todavía existe y la API lo detecta
 * como reuso (cierra todas las sesiones de la persona) en vez de responder
 * solo "token inválido".
 */
const RETENCION_SESIONES_MS = 30 * DIA_MS;
/** Los códigos duran 10 minutos; un día alcanza para el tope por hora y los reenvíos. */
const RETENCION_CODIGOS_MS = DIA_MS;

/**
 * Llave del candado de PostgreSQL (pg_try_advisory_xact_lock) de la
 * limpieza. Con varias instancias de la API, solo una limpia; el candado en
 * memoria solo cuida a la instancia propia.
 */
const CANDADO_LIMPIEZA = 724_500_104;

export interface ResultadoLimpieza {
  sesiones: number;
  codigos: number;
}

/**
 * Tareas programadas (docs/api/tareas.md). Reglas comunes:
 * - Zona horaria explícita (America/Guayaquil).
 * - Nunca dos a la vez: candado en memoria por tarea (y waitForCompletion,
 *   que salta la ejecución siguiente si la anterior sigue corriendo).
 * - Un fallo se registra con Logger y no tumba el servidor.
 * - CRON_HABILITADO apaga las automáticas; el disparo manual sigue andando.
 * - Corren fuera de una petición: sin empresa, así que RLS no les deja ver
 *   datos de ninguna. Por eso solo tocan tablas sin tenant_id (sesiones,
 *   códigos) o el catálogo de PostgreSQL.
 */
@Injectable()
export class TareasProgramadasService {
  private readonly logger = new Logger('Tareas');
  /** Candado en memoria: nombres de las tareas que están corriendo ahora. */
  private readonly enCurso = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly rag: RagService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
  ) {}

  /** 03:00: revisa que el índice del RAG esté sano (trigger, índice y diccionario). */
  @Cron('0 3 * * *', {
    name: 'rag-revision',
    timeZone: ZONA_HORARIA,
    waitForCompletion: true,
  })
  async revisionNocturnaRag(): Promise<void> {
    await this.automatica('rag:global', async () => {
      const estructura = await this.rag.revisarEstructura();
      const sano =
        estructura.trigger && estructura.indice && estructura.diccionario;
      const resumen = `trigger=${estructura.trigger} índice=${estructura.indice} diccionario=${estructura.diccionario}`;
      if (sano) this.logger.log(`Índice del RAG sano (${resumen})`);
      else
        this.logger.error(
          `Índice del RAG dañado (${resumen}): revisa la migración rag_busqueda_grafo`,
        );
    });
  }

  /** 04:00: borra sesiones y códigos de verificación vencidos. */
  @Cron('0 4 * * *', {
    name: 'limpieza',
    timeZone: ZONA_HORARIA,
    waitForCompletion: true,
  })
  async limpiezaNocturna(): Promise<void> {
    await this.automatica('limpieza', async () => {
      const resultado = await this.limpiarVencidos();
      if (resultado) {
        this.logger.log(
          `Limpieza: ${resultado.sesiones} sesiones y ${resultado.codigos} códigos borrados`,
        );
      } else {
        this.logger.log('Limpieza: otra instancia ya la estaba haciendo');
      }
    });
  }

  /**
   * Borra lo vencido. Devuelve null si otra instancia tiene el candado. No
   * toca las invitaciones: tienen RLS y una vencida ya se rechaza por fecha
   * al canjearla.
   */
  async limpiarVencidos(ahora = new Date()): Promise<ResultadoLimpieza | null> {
    const corteSesiones = new Date(ahora.getTime() - RETENCION_SESIONES_MS);
    const corteCodigos = new Date(ahora.getTime() - RETENCION_CODIGOS_MS);
    return this.prisma.$transaction(
      async (tx) => {
        const [candado] = await tx.$queryRaw<{ obtenido: boolean }[]>`
          SELECT pg_try_advisory_xact_lock(${CANDADO_LIMPIEZA}::bigint) AS obtenido`;
        if (!candado?.obtenido) return null;
        const sesiones = await tx.sesion.deleteMany({
          where: {
            OR: [
              { venceEn: { lt: corteSesiones } },
              { revocadoEn: { lt: corteSesiones } },
            ],
          },
        });
        const codigos = await tx.codigoVerificacion.deleteMany({
          where: { venceEn: { lt: corteCodigos } },
        });
        return { sesiones: sesiones.count, codigos: codigos.count };
      },
      // Puede haber miles de filas la primera vez.
      { timeout: 60_000 },
    );
  }

  /**
   * POST /tasks/rag/sincronizar: lo mismo que la revisión de las 03:00 y,
   * además, revisa y rellena el índice de la empresa del token (con RLS,
   * como cualquier petición). Para demostraciones sin esperar a la noche.
   */
  async sincronizarRag(
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaSincronizarRag> {
    const tenantId = sesion.empresaId;
    if (!tenantId) throw new Error('Tareas: ruta sin empresa en el token');

    return this.conCandado(`rag:${tenantId}`, async () => {
      const inicio = performance.now();
      const estructura = await this.rag.revisarEstructura();
      const empresa = await this.rag.sincronizarEmpresa(tenantId);
      const duracionMs = Math.round(performance.now() - inicio);

      await this.prisma.auditoria.createMany({
        data: [
          filaAuditoria({
            tenantId,
            actorId: sesion.usuarioId,
            accion: 'tareas.rag_sincronizar',
            contexto,
            // Solo cifras: ni etiquetas ni descripciones de los nodos.
            detalle: {
              nodos: empresa.nodos,
              reindexados: empresa.reindexados,
              duracionMs,
            },
          }),
        ],
      });
      this.logger.log(
        `RAG sincronizado a mano: ${empresa.nodos} nodos, ${empresa.reindexados} reindexados (${duracionMs} ms)`,
      );
      return {
        ejecutadoEn: new Date().toISOString(),
        duracionMs,
        estructura,
        empresa,
      };
    });
  }

  /** Una tarea automática: respeta CRON_HABILITADO y nunca lanza. */
  private async automatica(
    nombre: string,
    tarea: () => Promise<void>,
  ): Promise<void> {
    if (!cronHabilitado(this.entorno)) return;
    try {
      // Contexto de base de datos propio y vacío: nada de una petición anterior.
      await conContextoBd(() => this.conCandado(nombre, tarea));
    } catch (error) {
      if (error instanceof ErrorApi) {
        this.logger.warn(
          `${nombre}: la anterior sigue corriendo, se salta esta`,
        );
        return;
      }
      this.logger.error(
        `${nombre} falló: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  /** Corre `tarea` si no hay otra con el mismo nombre; si la hay, 409 TAREA_EN_CURSO. */
  private async conCandado<T>(
    nombre: string,
    tarea: () => Promise<T>,
  ): Promise<T> {
    if (this.enCurso.has(nombre)) {
      throw new ErrorApi(
        HttpStatus.CONFLICT,
        'TAREA_EN_CURSO',
        'Esa tarea ya se está ejecutando. Espera a que termine.',
      );
    }
    this.enCurso.add(nombre);
    try {
      return await tarea();
    } finally {
      this.enCurso.delete(nombre);
    }
  }
}
