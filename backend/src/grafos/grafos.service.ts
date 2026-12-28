import { HttpStatus, Injectable } from '@nestjs/common';
import type { SesionActual } from '../auth/guardia/sesion-actual';
import { filaAuditoria } from '../auditoria/fila-auditoria';
import { ErrorApi } from '../comun/errores/error-api';
import type { ContextoPeticion } from '../comun/peticion/contexto-peticion';
import {
  type AristaGrafo,
  type NodoGrafo,
  Prisma,
  type RelacionGrafo,
  type TipoNodoGrafo,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AristaRespuesta,
  DatosGenerarDesdeAnalisis,
  DatosNuevaArista,
  DatosNuevoNodo,
  FiltroRed,
  Metadatos,
  NodoRespuesta,
  RespuestaEliminar,
  RespuestaGenerar,
  RespuestaRed,
} from './esquemas';
import {
  limpiarEtiqueta,
  nivelDeRiesgo,
  normalizarEtiqueta,
  PESO_RIESGO,
  recortar,
  tipoDeParte,
} from './normalizar';

type Tx = Prisma.TransactionClient;

interface EntradaNodo {
  tipo: TipoNodoGrafo;
  etiqueta: string;
  descripcion?: string;
  metadatos?: Metadatos;
  referenciaId?: string;
}

interface EntradaArista {
  origenId: string;
  destinoId: string;
  relacion: RelacionGrafo;
  peso?: number;
  metadatos?: Metadatos;
}

const noEncontrado = (mensaje = 'No encontramos ese nodo.') =>
  new ErrorApi(HttpStatus.NOT_FOUND, 'NO_ENCONTRADO', mensaje);

/** 400 en el campo `clienteId`: no existe o es de otra empresa (para esta, lo mismo). */
const clienteAjeno = () =>
  new ErrorApi(
    HttpStatus.BAD_REQUEST,
    'VALIDACION',
    'Revisa los datos marcados.',
    { clienteId: 'Ese cliente no existe en tu empresa' },
  );

/**
 * Revisa que el cliente sea de la empresa del token. RLS ya oculta los de
 * otras empresas y la llave compuesta (tenant_id, cliente_id) impediría
 * guardarlo, pero así la respuesta es un 400 claro y no un error de FK.
 */
async function validarCliente(
  tx: Tx,
  tenantId: string,
  clienteId: string | undefined,
): Promise<string | null> {
  if (!clienteId) return null;
  const cliente = await tx.cliente.findFirst({
    where: { id: clienteId, tenantId },
    select: { id: true },
  });
  if (!cliente) throw clienteAjeno();
  return cliente.id;
}

const claveNodo = (tipo: TipoNodoGrafo, etiquetaNormalizada: string) =>
  `${tipo}:${etiquetaNormalizada}`;

const claveArista = (
  a: Pick<EntradaArista, 'origenId' | 'destinoId' | 'relacion'>,
) => `${a.origenId}:${a.destinoId}:${a.relacion}`;

/** Solo valores no vacíos: `{}` y `undefined` no se guardan como metadatos. */
const json = (m: Metadatos | undefined) =>
  m && Object.keys(m).length > 0 ? (m as Prisma.InputJsonObject) : undefined;

export const nodoRespuesta = (n: NodoGrafo): NodoRespuesta => ({
  id: n.id,
  tipo: n.tipo,
  etiqueta: n.etiqueta,
  descripcion: n.descripcion,
  metadatos: (n.metadatos as Record<string, unknown> | null) ?? null,
  referenciaId: n.referenciaId,
  clienteId: n.clienteId,
  creadoEn: n.creadoEn.toISOString(),
  actualizadoEn: n.actualizadoEn.toISOString(),
});

export const aristaRespuesta = (a: AristaGrafo): AristaRespuesta => ({
  id: a.id,
  origenId: a.origenId,
  destinoId: a.destinoId,
  relacion: a.relacion,
  peso: a.peso,
  metadatos: (a.metadatos as Record<string, unknown> | null) ?? null,
  creadoEn: a.creadoEn.toISOString(),
});

/** Tabla con su FK rota: el nodo se borró en medio (otra petición). */
const esNodoQueNoExiste = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2003';

/**
 * Grafo de conocimiento jurídico de la empresa activa (docs/api/grafos.md).
 * La empresa sale siempre del token. Además de filtrar por tenant_id, cada
 * consulta corre con RLS: aunque un filtro faltara, PostgreSQL no deja ver
 * ni tocar el grafo de otra empresa, y las llaves compuestas (tenant_id, id)
 * impiden unir nodos de dos empresas.
 */
@Injectable()
export class GrafosService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * La red para dibujar. Con nodo central, recorre el grafo hacia los dos
   * lados hasta `profundidad` saltos (WITH RECURSIVE) y devuelve primero los
   * más cercanos; sin él, los nodos más conectados de la empresa. Las
   * aristas son solo las que unen nodos devueltos.
   *
   * Con `clienteId` es la vista local del cliente: solo sus nodos (ni los de
   * otros clientes ni los de la empresa entera), y el recorrido no sale de
   * ellos. Sin `clienteId`, la red de toda la empresa, nunca de otra.
   */
  async red(filtro: FiltroRed, sesion: SesionActual): Promise<RespuestaRed> {
    const tenantId = empresaDe(sesion);
    return this.prisma.$transaction(async (tx) => {
      const clienteId = await validarCliente(tx, tenantId, filtro.clienteId);
      const filas = filtro.nodoCentralId
        ? await this.recorrer(
            tx,
            tenantId,
            clienteId,
            filtro.nodoCentralId,
            filtro,
          )
        : await this.masConectados(tx, tenantId, clienteId, filtro);

      // Uno de más para saber si se cortó por el límite.
      const truncado = filas.length > filtro.limite;
      const elegidos = filas.slice(0, filtro.limite);
      const ids = elegidos.map((f) => f.id);
      const nivelDe = new Map(elegidos.map((f) => [f.id, f.nivel]));

      const [nodos, aristas] = [
        await tx.nodoGrafo.findMany({ where: { tenantId, id: { in: ids } } }),
        await tx.aristaGrafo.findMany({
          where: { tenantId, origenId: { in: ids }, destinoId: { in: ids } },
          orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
        }),
      ];
      const orden = new Map(ids.map((id, i) => [id, i]));
      nodos.sort((a, b) => orden.get(a.id)! - orden.get(b.id)!);

      return {
        nodos: nodos.map((n) => ({
          ...nodoRespuesta(n),
          nivel: nivelDe.get(n.id) ?? null,
        })),
        aristas: aristas.map(aristaRespuesta),
        totalNodos: nodos.length,
        totalAristas: aristas.length,
        truncado,
      };
    });
  }

  /**
   * Recorrido en anchura desde el nodo central, en los dos sentidos de cada
   * arista. Con `tipos`, solo se avanza por nodos de esos tipos (el central
   * siempre va), así la red sigue conectada. UNION descarta los pares
   * (nodo, nivel) repetidos y la profundidad (máximo 3) corta los ciclos.
   */
  private async recorrer(
    tx: Tx,
    tenantId: string,
    clienteId: string | null,
    centralId: string,
    { profundidad, tipos, limite }: FiltroRed,
  ): Promise<{ id: string; nivel: number | null }[]> {
    // En la vista local, un nodo central de otro cliente (o de la empresa)
    // no se ve: 404, igual que uno que no existe.
    const central = await tx.nodoGrafo.findFirst({
      where: { id: centralId, tenantId, ...(clienteId && { clienteId }) },
      select: { id: true },
    });
    if (!central) throw noEncontrado();

    const filtroTipos = tipos
      ? Prisma.sql`AND vecino.tipo::text = ANY(${tipos}::text[])`
      : Prisma.empty;
    const delCliente = clienteId
      ? Prisma.sql`AND vecino.cliente_id = ${clienteId}::uuid`
      : Prisma.empty;
    return tx.$queryRaw<{ id: string; nivel: number }[]>`
      WITH RECURSIVE recorrido(id, nivel) AS (
        SELECT ${centralId}::uuid, 0
        UNION
        SELECT vecino.id, recorrido.nivel + 1
        FROM recorrido
        JOIN aristas_grafo arista
          ON arista.tenant_id = ${tenantId}::uuid
         AND (arista.origen_id = recorrido.id OR arista.destino_id = recorrido.id)
        JOIN nodos_grafo vecino
          ON vecino.tenant_id = arista.tenant_id
         AND vecino.id = CASE WHEN arista.origen_id = recorrido.id
                              THEN arista.destino_id ELSE arista.origen_id END
        WHERE recorrido.nivel < ${profundidad} ${filtroTipos} ${delCliente}
      )
      SELECT id::text AS id, MIN(nivel)::int AS nivel
      FROM recorrido
      GROUP BY id
      ORDER BY nivel, id
      LIMIT ${limite + 1}`;
  }

  /** Sin nodo central: los más conectados primero, después los más recientes. */
  private async masConectados(
    tx: Tx,
    tenantId: string,
    clienteId: string | null,
    { tipos, limite }: FiltroRed,
  ): Promise<{ id: string; nivel: null }[]> {
    const filtroTipos = tipos
      ? Prisma.sql`AND nodo.tipo::text = ANY(${tipos}::text[])`
      : Prisma.empty;
    const delCliente = clienteId
      ? Prisma.sql`AND nodo.cliente_id = ${clienteId}::uuid`
      : Prisma.empty;
    const filas = await tx.$queryRaw<{ id: string }[]>`
      SELECT nodo.id::text AS id
      FROM nodos_grafo nodo
      WHERE nodo.tenant_id = ${tenantId}::uuid ${filtroTipos} ${delCliente}
      ORDER BY (
        SELECT count(*) FROM aristas_grafo arista
        WHERE arista.tenant_id = nodo.tenant_id
          AND (arista.origen_id = nodo.id OR arista.destino_id = nodo.id)
      ) DESC, nodo.actualizado_en DESC, nodo.id
      LIMIT ${limite + 1}`;
    return filas.map(({ id }) => ({ id, nivel: null }));
  }

  /**
   * Crea el nodo o devuelve el que ya existe con el mismo tipo y la misma
   * etiqueta normalizada (idempotente: no lo modifica). Solo lo que se crea
   * queda en la bitácora.
   */
  async crearNodo(
    datos: DatosNuevoNodo,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<{ nodo: NodoRespuesta; creado: boolean }> {
    const { clienteId: pedido, ...entrada } = datos;
    return this.prisma.$transaction(async (tx) => {
      const clienteId = await validarCliente(tx, empresaDe(sesion), pedido);
      const { nodos, creados } = await asegurarNodos(tx, sesion, clienteId, [
        entrada,
      ]);
      const nodo = nodos[0];
      if (creados > 0) {
        await auditar(tx, sesion, contexto, {
          accion: 'grafo.crear_nodo',
          entidad: { tipo: 'nodo_grafo', id: nodo.id },
          // Solo el tipo y el id del cliente: la etiqueta puede ser un nombre.
          detalle: { tipo: nodo.tipo, ...(clienteId && { clienteId }) },
        });
      }
      return { nodo: nodoRespuesta(nodo), creado: creados > 0 };
    });
  }

  /**
   * Relaciona dos nodos de la empresa activa. Si alguno no existe (o es de
   * otra empresa, que para esta es lo mismo) responde 404. La misma relación
   * entre los mismos nodos no se repite: se devuelve la que ya estaba.
   *
   * Coherencia por cliente: dos nodos de clientes distintos no se unen
   * (400). Un nodo de un cliente sí se puede unir a uno de la empresa
   * entera (una norma que cita su contrato, por ejemplo).
   */
  async crearArista(
    datos: DatosNuevaArista,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<{ arista: AristaRespuesta; creada: boolean }> {
    const tenantId = empresaDe(sesion);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const extremos = await tx.nodoGrafo.findMany({
          where: { tenantId, id: { in: [datos.origenId, datos.destinoId] } },
          select: { clienteId: true },
        });
        if (extremos.length < 2)
          throw noEncontrado('No encontramos uno de los nodos.');
        const clientes = new Set(
          extremos.map((n) => n.clienteId).filter(Boolean),
        );
        if (clientes.size > 1) {
          throw new ErrorApi(
            HttpStatus.BAD_REQUEST,
            'VALIDACION',
            'Revisa los datos marcados.',
            { destinoId: 'Los dos nodos son de clientes distintos' },
          );
        }

        const { aristas, creadas } = await asegurarAristas(tx, tenantId, [
          datos,
        ]);
        const arista = aristas[0];
        if (creadas > 0) {
          await auditar(tx, sesion, contexto, {
            accion: 'grafo.crear_arista',
            entidad: { tipo: 'arista_grafo', id: arista.id },
            detalle: {
              relacion: arista.relacion,
              origenId: arista.origenId,
              destinoId: arista.destinoId,
            },
          });
        }
        return { arista: aristaRespuesta(arista), creada: creadas > 0 };
      });
    } catch (error) {
      if (esNodoQueNoExiste(error))
        throw noEncontrado('No encontramos uno de los nodos.');
      throw error;
    }
  }

  /** Borra el nodo y, en cascada, todas sus aristas. */
  async eliminarNodo(
    id: string,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaEliminar> {
    const tenantId = empresaDe(sesion);
    return this.prisma.$transaction(async (tx) => {
      const nodo = await tx.nodoGrafo.findFirst({
        where: { id, tenantId },
        select: { id: true, tipo: true },
      });
      if (!nodo) throw noEncontrado();
      const aristasEliminadas = await tx.aristaGrafo.count({
        where: { tenantId, OR: [{ origenId: id }, { destinoId: id }] },
      });
      const { count } = await tx.nodoGrafo.deleteMany({
        where: { id, tenantId },
      });
      // Otra petición lo borró entre la búsqueda y el borrado.
      if (count === 0) throw noEncontrado();

      await auditar(tx, sesion, contexto, {
        accion: 'grafo.eliminar_nodo',
        entidad: { tipo: 'nodo_grafo', id },
        detalle: { tipo: nodo.tipo, aristasEliminadas },
      });
      return { id, eliminado: true, aristasEliminadas };
    });
  }

  /**
   * Convierte la salida de POST /ia/analizar-documento en un subgrafo, en una
   * sola transacción:
   * - el documento (con el resumen como descripción);
   * - cada parte (persona o empresa) —FIRMA→ documento;
   * - documento —TIENE_RIESGO→ cada riesgo (peso 1, 2 o 3 según el nivel);
   * - documento —VENCE_EN→ cada fecha clave (nodo `clausula`).
   * Nada se duplica: los nodos se reutilizan por (tipo, etiqueta) y las
   * aristas por (origen, destino, relación), así que repetirlo no cambia nada.
   */
  async generarDesdeAnalisis(
    datos: DatosGenerarDesdeAnalisis,
    sesion: SesionActual,
    contexto: ContextoPeticion,
  ): Promise<RespuestaGenerar> {
    const tenantId = empresaDe(sesion);
    const { analisis } = datos;
    const documento: EntradaNodo = {
      tipo: 'documento',
      etiqueta: datos.tituloDocumento,
      descripcion: analisis.resumen,
      referenciaId: datos.documentoId,
      metadatos: { origen: 'analisis_ia' },
    };
    const partes = analisis.partes.map((p) =>
      typeof p === 'string' ? { nombre: p, rol: undefined } : p,
    );
    const riesgos = analisis.riesgos.map((r) => ({
      ...r,
      nivel: nivelDeRiesgo(r.nivel),
    }));
    const nodoParte = (p: (typeof partes)[number]): EntradaNodo => ({
      tipo: tipoDeParte(p.nombre),
      etiqueta: p.nombre,
    });
    const nodoRiesgo = (r: (typeof riesgos)[number]): EntradaNodo => ({
      tipo: 'riesgo',
      etiqueta: recortar(r.descripcion),
      descripcion: r.descripcion,
      metadatos: { nivel: r.nivel },
    });
    const nodoFecha = (
      f: (typeof analisis.fechasClave)[number],
    ): EntradaNodo => ({
      tipo: 'clausula',
      etiqueta: recortar(`${f.fecha} · ${f.descripcion}`),
      descripcion: f.descripcion,
      metadatos: { fecha: f.fecha, evento: true },
    });

    return this.prisma.$transaction(async (tx) => {
      // Con cliente, todo el subgrafo (documento, partes, riesgos, fechas)
      // queda a su nombre y no se mezcla con el de otro cliente.
      const clienteId = await validarCliente(tx, tenantId, datos.clienteId);
      const entradas = [
        documento,
        ...partes.map(nodoParte),
        ...riesgos.map(nodoRiesgo),
        ...analisis.fechasClave.map(nodoFecha),
      ];
      const { porClave, nodos, creados } = await asegurarNodos(
        tx,
        sesion,
        clienteId,
        entradas,
      );
      const id = (n: EntradaNodo) =>
        porClave.get(claveNodo(n.tipo, normalizarEtiqueta(n.etiqueta)))!.id;
      const idDocumento = id(documento);

      const { aristas, creadas } = await asegurarAristas(tx, tenantId, [
        ...partes.map((p) => ({
          origenId: id(nodoParte(p)),
          destinoId: idDocumento,
          relacion: 'FIRMA' as const,
          metadatos: p.rol ? { rol: p.rol } : undefined,
        })),
        ...riesgos.map((r) => ({
          origenId: idDocumento,
          destinoId: id(nodoRiesgo(r)),
          relacion: 'TIENE_RIESGO' as const,
          peso: PESO_RIESGO[r.nivel],
          metadatos: { nivel: r.nivel },
        })),
        ...analisis.fechasClave.map((f) => ({
          origenId: idDocumento,
          destinoId: id(nodoFecha(f)),
          relacion: 'VENCE_EN' as const,
          metadatos: { fecha: f.fecha },
        })),
      ]);

      await auditar(tx, sesion, contexto, {
        accion: 'grafo.generar_desde_analisis',
        entidad: { tipo: 'nodo_grafo', id: idDocumento },
        // Solo cifras e ids: ni el título, ni los nombres, ni los riesgos.
        detalle: {
          partes: partes.length,
          riesgos: riesgos.length,
          fechasClave: analisis.fechasClave.length,
          nodosCreados: creados,
          aristasCreadas: creadas,
          ...(datos.documentoId ? { documentoId: datos.documentoId } : {}),
          ...(clienteId ? { clienteId } : {}),
        },
      });

      const documentoGuardado = nodos.find((n) => n.id === idDocumento)!;
      return {
        documento: nodoRespuesta(documentoGuardado),
        nodos: nodos.map(nodoRespuesta),
        aristas: aristas.map(aristaRespuesta),
        totalNodos: nodos.length,
        totalAristas: aristas.length,
        nodosCreados: creados,
        aristasCreadas: creadas,
      };
    });
  }
}

/**
 * Crea los nodos que falten y devuelve todos (los nuevos y los que ya
 * estaban). `ON CONFLICT DO NOTHING` sobre los índices únicos parciales:
 * (empresa, tipo, etiqueta normalizada) para los nodos de la empresa entera
 * y (empresa, cliente, tipo, etiqueta normalizada) para los de un cliente.
 * Dos peticiones a la vez no duplican ni fallan, y la misma etiqueta en dos
 * clientes son dos nodos distintos. Quien llama queda como autor de los
 * nodos nuevos.
 */
async function asegurarNodos(
  tx: Tx,
  sesion: SesionActual,
  clienteId: string | null,
  entradas: EntradaNodo[],
) {
  const tenantId = empresaDe(sesion);
  const unicas = new Map<string, EntradaNodo & { normalizada: string }>();
  for (const entrada of entradas) {
    const normalizada = normalizarEtiqueta(entrada.etiqueta);
    const clave = claveNodo(entrada.tipo, normalizada);
    if (!unicas.has(clave)) unicas.set(clave, { ...entrada, normalizada });
  }
  const lista = [...unicas.values()];
  const { count } = await tx.nodoGrafo.createMany({
    data: lista.map((n) => ({
      tenantId,
      tipo: n.tipo,
      etiqueta: limpiarEtiqueta(n.etiqueta),
      etiquetaNormalizada: n.normalizada,
      descripcion: n.descripcion,
      metadatos: json(n.metadatos),
      referenciaId: n.referenciaId,
      clienteId,
      // Autor solo de los que se crean ahora: uno que ya existía conserva el suyo.
      creadoPorId: sesion.usuarioId,
    })),
    skipDuplicates: true,
  });
  const nodos = await tx.nodoGrafo.findMany({
    where: {
      tenantId,
      // null = los de la empresa entera; nunca los de otro cliente.
      clienteId,
      OR: lista.map((n) => ({
        tipo: n.tipo,
        etiquetaNormalizada: n.normalizada,
      })),
    },
  });
  const porClave = new Map(
    nodos.map((n) => [claveNodo(n.tipo, n.etiquetaNormalizada), n]),
  );
  // En el orden pedido (el documento primero en el análisis).
  const ordenados = [...unicas.keys()].map((clave) => porClave.get(clave)!);
  return { porClave, nodos: ordenados, creados: count };
}

/** Igual que `asegurarNodos`, para las aristas: sin repetir (origen, destino, relación). */
async function asegurarAristas(
  tx: Tx,
  tenantId: string,
  entradas: EntradaArista[],
) {
  const unicas = new Map<string, EntradaArista>();
  for (const entrada of entradas) {
    if (!unicas.has(claveArista(entrada)))
      unicas.set(claveArista(entrada), entrada);
  }
  const lista = [...unicas.values()];
  if (lista.length === 0) return { aristas: [], creadas: 0 };
  const { count } = await tx.aristaGrafo.createMany({
    data: lista.map((a) => ({
      tenantId,
      origenId: a.origenId,
      destinoId: a.destinoId,
      relacion: a.relacion,
      peso: a.peso ?? 1,
      metadatos: json(a.metadatos),
    })),
    skipDuplicates: true,
  });
  const aristas = await tx.aristaGrafo.findMany({
    where: {
      tenantId,
      OR: lista.map(({ origenId, destinoId, relacion }) => ({
        origenId,
        destinoId,
        relacion,
      })),
    },
  });
  const porClave = new Map(aristas.map((a) => [claveArista(a), a]));
  return {
    aristas: [...unicas.keys()].map((clave) => porClave.get(clave)!),
    creadas: count,
  };
}

/** Un evento del grafo en la bitácora de la empresa (B46). */
function auditar(
  tx: Tx,
  sesion: SesionActual,
  contexto: ContextoPeticion,
  evento: Pick<
    Parameters<typeof filaAuditoria>[0],
    'accion' | 'entidad' | 'detalle'
  >,
) {
  return tx.auditoria.createMany({
    data: [
      filaAuditoria({
        tenantId: empresaDe(sesion),
        actorId: sesion.usuarioId,
        contexto,
        ...evento,
      }),
    ],
  });
}

/** El guard ya exige empresa en el token (EMPRESA_NO_ELEGIDA): esto no debería pasar. */
function empresaDe(sesion: SesionActual): string {
  if (!sesion.empresaId)
    throw new Error('Grafos: ruta sin empresa en el token');
  return sesion.empresaId;
}
