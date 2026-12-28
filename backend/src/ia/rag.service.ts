import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { RelacionGrafo, TipoNodoGrafo } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

/** Cuántos nodos del grafo van como contexto, como máximo. */
export const MAX_FRAGMENTOS = 6;
/** Caracteres de la descripción de cada nodo que se mandan al modelo. */
const MAX_DESCRIPCION = 1_500;
/** Relaciones de cada nodo que se mandan, como máximo. */
const MAX_RELACIONES_POR_NODO = 5;
/** Palabras de la consulta que se buscan, como máximo. */
const MAX_TERMINOS = 16;

/** Un nodo del grafo de la empresa que sirve de contexto para responder. */
export interface FragmentoRag {
  id: string;
  tipo: TipoNodoGrafo;
  etiqueta: string;
  descripcion: string | null;
  relaciones: {
    relacion: RelacionGrafo;
    sentido: 'sale' | 'entra';
    etiqueta: string;
  }[];
}

/** Estado del índice del RAG en una empresa (POST /tasks/rag/sincronizar). */
export interface EstadoIndiceEmpresa {
  nodos: number;
  conDescripcion: number;
  /** Nodos a los que les faltaba el texto de búsqueda y se rellenaron ahora. */
  reindexados: number;
  porTipo: { tipo: TipoNodoGrafo; nodos: number }[];
}

interface FilaNodo {
  id: string;
  tipo: TipoNodoGrafo;
  etiqueta: string;
  descripcion: string | null;
}

/**
 * Términos para to_tsquery a partir de la consulta: solo letras y números
 * (nada que PostgreSQL pueda leer como operador), en minúsculas, con y sin
 * tildes, unidos con "|" (basta que aparezca uno). PostgreSQL quita después
 * las palabras vacías ("el", "para") y reduce cada una a su raíz.
 * Devuelve null si no queda ninguna palabra útil.
 */
export function terminosBusqueda(consulta: string): string | null {
  const palabras = consulta
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((palabra) => palabra.length >= 3);
  const conYSinTildes = palabras.flatMap((palabra) => [
    palabra,
    palabra.normalize('NFD').replace(/\p{M}/gu, ''),
  ]);
  const unicos = [...new Set(conYSinTildes)].slice(0, MAX_TERMINOS);
  return unicos.length ? unicos.join(' | ') : null;
}

/**
 * RAG interno del asistente (docs/api/ia.md): busca en el grafo de
 * conocimiento de la empresa los nodos que tienen que ver con la consulta.
 * Usa el índice de texto completo de nodos_grafo (migración
 * rag_busqueda_grafo), que PostgreSQL mantiene solo con un trigger.
 *
 * Aislamiento doble: el WHERE filtra por la empresa del token y, aunque se
 * olvidara, RLS no deja ver nodos de otra empresa.
 *
 * La búsqueda es global dentro de la empresa: entran los nodos de todos sus
 * clientes (nodos_grafo.cliente_id) y los de la empresa entera, sin pedir
 * un cliente. Nunca cruza a otra empresa.
 */
@Injectable()
export class RagService {
  constructor(private readonly prisma: PrismaService) {}

  async buscar(consulta: string, tenantId: string): Promise<FragmentoRag[]> {
    const terminos = terminosBusqueda(consulta);
    if (!terminos) return [];

    const nodos = await this.prisma.$queryRaw<FilaNodo[]>`
      SELECT n.id, n.tipo, n.etiqueta, n.descripcion
      FROM nodos_grafo n, to_tsquery('spanish', ${terminos}) AS q(consulta)
      WHERE n.tenant_id = ${tenantId}::uuid AND n.busqueda @@ q.consulta
      ORDER BY ts_rank_cd(n.busqueda, q.consulta) DESC, n.actualizado_en DESC
      LIMIT ${MAX_FRAGMENTOS}`;
    if (!nodos.length) return [];

    const ids = nodos.map((nodo) => nodo.id);
    const aristas = await this.prisma.aristaGrafo.findMany({
      where: {
        tenantId,
        OR: [{ origenId: { in: ids } }, { destinoId: { in: ids } }],
      },
      select: {
        origenId: true,
        destinoId: true,
        relacion: true,
        origen: { select: { etiqueta: true } },
        destino: { select: { etiqueta: true } },
      },
      orderBy: { peso: 'desc' },
      take: MAX_FRAGMENTOS * MAX_RELACIONES_POR_NODO * 2,
    });

    return nodos.map((nodo) => ({
      ...nodo,
      descripcion: nodo.descripcion?.slice(0, MAX_DESCRIPCION) ?? null,
      relaciones: aristas
        .filter((a) => a.origenId === nodo.id || a.destinoId === nodo.id)
        .slice(0, MAX_RELACIONES_POR_NODO)
        .map((a) =>
          a.origenId === nodo.id
            ? {
                relacion: a.relacion,
                sentido: 'sale' as const,
                etiqueta: a.destino.etiqueta,
              }
            : {
                relacion: a.relacion,
                sentido: 'entra' as const,
                etiqueta: a.origen.etiqueta,
              },
        ),
    }));
  }

  /**
   * Revisa el índice de la empresa y rellena el texto de búsqueda de los
   * nodos que no lo tengan (solo pasa si se cargaron datos con el trigger
   * apagado, por ejemplo con una restauración parcial). Tocar la etiqueta
   * dispara el trigger; no cambia actualizado_en (eso lo hace Prisma).
   */
  async sincronizarEmpresa(tenantId: string): Promise<EstadoIndiceEmpresa> {
    return this.sincronizar(tenantId, null);
  }

  /**
   * Lo mismo, pero solo con los nodos que creó `autorId` en la empresa (el
   * alcance "propio" de POST /tasks/rag/sincronizar). Los nodos sin autor o
   * de otra persona no se cuentan ni se tocan.
   */
  async sincronizarAutor(
    tenantId: string,
    autorId: string,
  ): Promise<EstadoIndiceEmpresa> {
    return this.sincronizar(tenantId, autorId);
  }

  private async sincronizar(
    tenantId: string,
    autorId: string | null,
  ): Promise<EstadoIndiceEmpresa> {
    const filtro = autorId ? { tenantId, creadoPorId: autorId } : { tenantId };
    const delAutor = autorId
      ? Prisma.sql`AND creado_por_id = ${autorId}::uuid`
      : Prisma.empty;
    return this.prisma.$transaction(async (tx) => {
      const reindexados = await tx.$executeRaw`
        UPDATE nodos_grafo SET etiqueta = etiqueta
        WHERE tenant_id = ${tenantId}::uuid AND busqueda IS NULL ${delAutor}`;
      const grupos = await tx.nodoGrafo.groupBy({
        by: ['tipo'],
        where: filtro,
        _count: { _all: true },
        orderBy: { tipo: 'asc' },
      });
      const conDescripcion = await tx.nodoGrafo.count({
        where: { ...filtro, descripcion: { not: null } },
      });
      return {
        nodos: grupos.reduce((total, g) => total + g._count._all, 0),
        conDescripcion,
        reindexados,
        porTipo: grupos.map((g) => ({ tipo: g.tipo, nodos: g._count._all })),
      };
    });
  }

  /**
   * Revisión global sin datos de ninguna empresa: que existan el trigger y el
   * índice, y que PostgreSQL tenga el diccionario en español. La usa la
   * tarea de las 03:00, que corre sin empresa y por RLS no ve ningún nodo.
   */
  async revisarEstructura(): Promise<{
    trigger: boolean;
    indice: boolean;
    diccionario: boolean;
  }> {
    const [fila] = await this.prisma.$queryRaw<
      { trigger: boolean; indice: boolean; diccionario: boolean }[]
    >`
      SELECT
        EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'nodos_grafo_busqueda' AND NOT tgisinternal) AS trigger,
        EXISTS (SELECT 1 FROM pg_indexes WHERE tablename = 'nodos_grafo' AND indexname = 'nodos_grafo_tenant_id_busqueda_idx') AS indice,
        EXISTS (SELECT 1 FROM pg_ts_config WHERE cfgname = 'spanish') AS diccionario`;
    return fila ?? { trigger: false, indice: false, diccionario: false };
  }
}
