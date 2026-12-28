-- Grafo separado por cliente (docs/api/grafos.md#por-cliente) y la versión
-- mínima de clientes (docs/api/clientes.md).
--
-- - clientes: los clientes del despacho, con RLS por empresa.
-- - nodos_grafo.cliente_id: a qué cliente pertenece el nodo. NULL = de la
--   empresa, compartido (como todos los nodos que ya existían). La llave
--   compuesta (tenant_id, cliente_id) impide apuntar a un cliente de otra
--   empresa, aunque el código fallara.
-- - La unicidad del nodo pasa de (empresa, tipo, etiqueta) a dos índices
--   parciales: uno para los nodos sin cliente (igual que antes) y otro por
--   cliente. Los nodos que ya existían cumplen el primero, así que no hay que
--   migrar datos. creado_por_id (alcance "propio" del RAG) no cambia.

-- CreateEnum
CREATE TYPE "tipo_cliente" AS ENUM ('persona', 'empresa');

-- DropIndex
DROP INDEX "nodos_grafo_tenant_id_tipo_etiqueta_normalizada_key";

-- AlterTable
ALTER TABLE "nodos_grafo" ADD COLUMN     "cliente_id" UUID;

-- CreateTable
CREATE TABLE "clientes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "tipo" "tipo_cliente" NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "identificacion" VARCHAR(13) NOT NULL,
    "creado_por_id" UUID,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clientes_tenant_id_nombre_idx" ON "clientes"("tenant_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_tenant_id_id_key" ON "clientes"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_tenant_id_identificacion_key" ON "clientes"("tenant_id", "identificacion");

-- CreateIndex
CREATE INDEX "nodos_grafo_tenant_id_cliente_id_idx" ON "nodos_grafo"("tenant_id", "cliente_id");

-- CreateIndex
CREATE UNIQUE INDEX "nodos_grafo_empresa_tipo_etiqueta_key" ON "nodos_grafo"("tenant_id", "tipo", "etiqueta_normalizada") WHERE (cliente_id IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "nodos_grafo_cliente_tipo_etiqueta_key" ON "nodos_grafo"("tenant_id", "cliente_id", "tipo", "etiqueta_normalizada") WHERE (cliente_id IS NOT NULL);

-- AddForeignKey
ALTER TABLE "nodos_grafo" ADD CONSTRAINT "nodos_grafo_tenant_id_cliente_id_fkey" FOREIGN KEY ("tenant_id", "cliente_id") REFERENCES "clientes"("tenant_id", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Seguridad a nivel de fila (B36, docs/api/rls.md): cada empresa ve,
-- registra y cambia solo sus clientes, siempre con la empresa del JWT.
CREATE POLICY clientes_empresa ON "clientes" FOR SELECT
  USING ("tenant_id" = app_tenant_id());

CREATE POLICY clientes_agregar ON "clientes" FOR INSERT
  WITH CHECK ("tenant_id" = app_tenant_id());

CREATE POLICY clientes_cambiar ON "clientes" FOR UPDATE
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

ALTER TABLE "clientes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clientes" FORCE ROW LEVEL SECURITY;

-- Sin DELETE en esta versión (no hay ruta para borrar clientes). Borrar la
-- empresa (CASCADE) lo hace PostgreSQL como dueño de la tabla.
GRANT SELECT, INSERT, UPDATE ON TABLE "clientes" TO leggal_api;
REVOKE DELETE ON TABLE "clientes" FROM leggal_api;

-- nodos_grafo ya tiene RLS forzado y sus GRANT (migración
-- grafos_conocimiento): la columna nueva no los cambia.
