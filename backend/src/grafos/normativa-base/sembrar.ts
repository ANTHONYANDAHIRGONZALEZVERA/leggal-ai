import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import { aplicarContextoBd } from '../../prisma/contexto-bd';
import { ROL_API } from '../../prisma/prisma.service';
import { normalizarEtiqueta } from '../normalizar';
import {
  AVISO_NORMATIVA_BASE,
  NORMAS_BASE,
  type NormaBase,
  ORIGEN_NORMATIVA_BASE,
  RELACIONES_BASE,
  VERSION_NORMATIVA_BASE,
} from './normativa-ecuador';

// Siembra la normativa base de Ecuador en el grafo de una empresa
// (prisma/seed-rag-ecuador.ts, docs/api/grafos.md "Normativa base").
//
// - Idempotente: INSERT ... ON CONFLICT sobre el índice único de los nodos de
//   la empresa (tenant_id, tipo, etiqueta_normalizada WHERE cliente_id IS
//   NULL). La segunda vez no crea nada; si cambió el texto, lo actualiza.
// - Nodos de la empresa: cliente_id y creado_por_id quedan en NULL, así
//   entran en la búsqueda global del RAG y en el alcance "empresa" de POST
//   /tasks/rag/sincronizar, nunca en el "propio" de nadie.
// - Con RLS: escribe con el rol de la API (leggal_api) y fija app.tenant_id
//   en cada transacción. PostgreSQL rechaza cualquier fila de otra empresa.
// - No pisa nodos de la empresa: si ya hay una norma con la misma etiqueta
//   que no es de la normativa base (metadatos.origen), se deja como está y
//   se cuenta como "respetada".

export interface ResultadoSiembra {
  tenantId: string;
  creados: number;
  actualizados: number;
  sinCambios: number;
  /** Normas que la empresa ya tenía con esa etiqueta (no se tocan). */
  respetados: number;
  aristasCreadas: number;
}

/** Cliente de PostgreSQL con el rol de la API: para él rigen las políticas de RLS. */
export const clienteConRls = (url: string): PrismaClient =>
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url,
      options: `-c role=${ROL_API}`,
    }),
  });

const metadatosDe = (norma: NormaBase) => ({
  origen: ORIGEN_NORMATIVA_BASE,
  version: VERSION_NORMATIVA_BASE,
  pais: 'EC',
  cuerpo: norma.cuerpo,
  articulos: norma.articulos,
  aviso: AVISO_NORMATIVA_BASE,
});

interface FilaUpsert {
  id: string;
  creado: boolean;
}

/**
 * Siembra (o pone al día) la normativa base en la empresa `tenantId`, en una
 * sola transacción: si algo falla no queda a medias.
 */
export async function sembrarNormativaBase(
  bd: PrismaClient,
  tenantId: string,
): Promise<ResultadoSiembra> {
  return bd.$transaction(async (tx) => {
    await aplicarContextoBd(tx, {
      tenantId,
      usuarioId: null,
      hashInvitacion: null,
    });

    const resultado: ResultadoSiembra = {
      tenantId,
      creados: 0,
      actualizados: 0,
      sinCambios: 0,
      respetados: 0,
      aristasCreadas: 0,
    };
    const ids = new Map<string, string>();

    for (const norma of NORMAS_BASE) {
      const normalizada = normalizarEtiqueta(norma.etiqueta);
      const metadatos = JSON.stringify(metadatosDe(norma));
      // Solo actualiza si el nodo es de la normativa base y algo cambió: así
      // una segunda corrida no toca actualizado_en.
      const [fila] = await tx.$queryRaw<FilaUpsert[]>`
        INSERT INTO nodos_grafo
          (tenant_id, tipo, etiqueta, etiqueta_normalizada, descripcion, metadatos, actualizado_en)
        VALUES
          (${tenantId}::uuid, 'norma', ${norma.etiqueta}, ${normalizada}, ${norma.descripcion}, ${metadatos}::jsonb, now())
        ON CONFLICT (tenant_id, tipo, etiqueta_normalizada) WHERE cliente_id IS NULL
        DO UPDATE SET
          etiqueta = EXCLUDED.etiqueta,
          descripcion = EXCLUDED.descripcion,
          metadatos = EXCLUDED.metadatos,
          actualizado_en = now()
        WHERE nodos_grafo.metadatos->>'origen' = ${ORIGEN_NORMATIVA_BASE}
          AND (nodos_grafo.etiqueta, nodos_grafo.descripcion, nodos_grafo.metadatos)
            IS DISTINCT FROM (EXCLUDED.etiqueta, EXCLUDED.descripcion, EXCLUDED.metadatos)
        RETURNING id, (xmax = 0) AS creado`;

      if (fila) {
        ids.set(norma.etiqueta, fila.id);
        if (fila.creado) resultado.creados++;
        else resultado.actualizados++;
        continue;
      }
      const existente = await tx.nodoGrafo.findFirstOrThrow({
        where: {
          tenantId,
          tipo: 'norma',
          etiquetaNormalizada: normalizada,
          clienteId: null,
        },
        select: { id: true, metadatos: true },
      });
      ids.set(norma.etiqueta, existente.id);
      const origen = (existente.metadatos as { origen?: unknown } | null)
        ?.origen;
      if (origen === ORIGEN_NORMATIVA_BASE) resultado.sinCambios++;
      else resultado.respetados++;
    }

    for (const r of RELACIONES_BASE) {
      const origenId = ids.get(r.origen);
      const destinoId = ids.get(r.destino);
      if (!origenId || !destinoId) continue;
      resultado.aristasCreadas += await tx.$executeRaw`
        INSERT INTO aristas_grafo (tenant_id, origen_id, destino_id, relacion, metadatos)
        VALUES (${tenantId}::uuid, ${origenId}::uuid, ${destinoId}::uuid,
          ${r.relacion}::relacion_grafo, ${JSON.stringify({ origen: ORIGEN_NORMATIVA_BASE })}::jsonb)
        ON CONFLICT (tenant_id, origen_id, destino_id, relacion) DO NOTHING`;
    }
    return resultado;
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Empresas donde sembrar: la pedida (validando que exista) o, sin pedir
 * ninguna, todas las que hay, como `npm run db:seed`.
 */
export async function empresasDestino(
  bd: PrismaClient,
  tenantId: string | undefined,
): Promise<{ id: string; nombre: string }[]> {
  if (tenantId !== undefined) {
    if (!UUID.test(tenantId)) {
      throw new Error(`tenant_id inválido: "${tenantId}" (debe ser un uuid)`);
    }
    const empresa = await bd.empresa.findUnique({
      where: { id: tenantId },
      select: { id: true, nombre: true },
    });
    if (!empresa) throw new Error(`No existe la empresa ${tenantId}`);
    return [empresa];
  }
  return bd.empresa.findMany({
    select: { id: true, nombre: true },
    orderBy: { creadoEn: 'asc' },
  });
}

/** El `tenant_id` pedido: `--tenant <uuid>`, `--tenant=<uuid>` o SEED_TENANT_ID. */
export function tenantPedido(
  argumentos: readonly string[],
  entorno: NodeJS.ProcessEnv,
): string | undefined {
  const i = argumentos.findIndex(
    (a) => a === '--tenant' || a.startsWith('--tenant='),
  );
  if (i >= 0) {
    const valor = argumentos[i].includes('=')
      ? argumentos[i].slice('--tenant='.length)
      : argumentos[i + 1];
    if (!valor) throw new Error('Falta el uuid después de --tenant');
    return valor.trim();
  }
  const delEntorno = entorno.SEED_TENANT_ID?.trim();
  return delEntorno ? delEntorno : undefined;
}
