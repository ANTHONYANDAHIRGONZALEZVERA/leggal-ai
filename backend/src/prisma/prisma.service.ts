import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Entorno, ENTORNO } from '../config/entorno';
import { PrismaClient } from '../generated/prisma/client';
import { aplicarContextoBd } from './contexto-bd';

/**
 * Rol de PostgreSQL con el que trabaja la API (migración
 * rls_aislamiento_empresas). No es dueño de las tablas ni tiene BYPASSRLS:
 * para él rigen las políticas de seguridad a nivel de fila.
 */
export const ROL_API = 'leggal_api';

/** Cuánto espera una transacción por una conexión libre del pool. */
export const ESPERA_MAXIMA_CONEXION_MS = 10_000;

// Cliente de Prisma compartido por toda la API. Prisma 7 se conecta a
// PostgreSQL a través de un adaptador (pg).
//
// No se conecta al arrancar: Prisma abre la conexión con la primera consulta.
// Así la API levanta aunque la base todavía no esté lista, y es
// /health/ready (B21) quien informa si hay base o no.
//
// Seguridad a nivel de fila (B36, docs/api/rls.md):
// 1. Cada conexión entra con `role=leggal_api`, aunque el usuario de
//    DATABASE_URL sea superusuario (Docker local).
// 2. Cada consulta corre en una transacción que antes copia el contexto de
//    la petición (empresa, persona, código) con set_config. Así la empresa
//    nunca queda pegada a una conexión del pool.
// 3. En $transaction(fn) el contexto se copia al empezar y `fn` recibe el
//    cliente de la transacción. Los lotes $transaction([...]) no se permiten:
//    cada consulta del lote abriría su propia transacción.
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENTORNO) entorno: Entorno) {
    super({
      adapter: new PrismaPg({
        connectionString: entorno.DATABASE_URL,
        options: `-c role=${ROL_API}`,
      }),
      // Cada consulta es una transacción (punto 2), y Prisma solo espera 2 s
      // por una conexión libre para empezarla. Bajo carga eso devolvía 500
      // ("Unable to start a transaction in the given time") donde antes la
      // consulta simplemente esperaba su turno en el pool.
      transactionOptions: { maxWait: ESPERA_MAXIMA_CONEXION_MS },
    });
    // Nest guarda (e inyecta) lo que devuelve el constructor: el cliente con
    // el contexto en cada consulta.
    return conContexto(this);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

/** Mensaje para quien escriba un lote: ver el punto 3 de arriba. */
export const SIN_LOTES =
  'PrismaService: usa $transaction(async (tx) => ...) en lugar de un lote $transaction([...]): cada consulta del lote abriría su propia transacción y perdería el contexto de RLS.';

function conContexto(base: PrismaService): PrismaService {
  const extendido = base.$extends({
    query: {
      // Modelos y SQL crudo: todo pasa por aquí.
      async $allOperations({ args, query }) {
        const [, resultado] = await base.$transaction([
          aplicarContextoBd(base),
          query(args),
        ]);
        return resultado;
      },
    },
  });

  const transaccion = (
    fn: unknown,
    opciones?: Parameters<PrismaClient['$transaction']>[1],
  ) => {
    if (typeof fn !== 'function') throw new Error(SIN_LOTES);
    const callback = fn as (tx: unknown) => Promise<unknown>;
    return base.$transaction(async (tx) => {
      await aplicarContextoBd(tx);
      return callback(tx);
    }, opciones);
  };

  // Lo que se asigne desde afuera (jest.spyOn en las pruebas) tiene prioridad.
  const reemplazos = new Map<PropertyKey, unknown>();
  return new Proxy(base, {
    get(objetivo, propiedad, receptor) {
      if (reemplazos.has(propiedad)) return reemplazos.get(propiedad);
      if (propiedad === '$transaction') return transaccion;
      const valor: unknown = Reflect.get(extendido, propiedad);
      return valor !== undefined
        ? valor
        : Reflect.get(objetivo, propiedad, receptor);
    },
    set(_objetivo, propiedad, valor) {
      reemplazos.set(propiedad, valor);
      return true;
    },
    deleteProperty(_objetivo, propiedad) {
      reemplazos.delete(propiedad);
      return true;
    },
  });
}
