-- CreateEnum
CREATE TYPE "tipo_nodo_grafo" AS ENUM ('documento', 'persona', 'empresa', 'clausula', 'norma', 'riesgo', 'caso');

-- CreateEnum
CREATE TYPE "relacion_grafo" AS ENUM ('FIRMA', 'REPRESENTA_A', 'CONTIENE_CLAUSULA', 'CITA_NORMA', 'TIENE_RIESGO', 'VENCE_EN', 'RELACIONADO_CON');

-- CreateTable
CREATE TABLE "nodos_grafo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "tipo" "tipo_nodo_grafo" NOT NULL,
    "etiqueta" VARCHAR(200) NOT NULL,
    "etiqueta_normalizada" VARCHAR(200) NOT NULL,
    "descripcion" VARCHAR(5000),
    "metadatos" JSONB,
    "referencia_id" UUID,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "nodos_grafo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aristas_grafo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "origen_id" UUID NOT NULL,
    "destino_id" UUID NOT NULL,
    "relacion" "relacion_grafo" NOT NULL,
    "peso" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "metadatos" JSONB,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aristas_grafo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "nodos_grafo_tenant_id_referencia_id_idx" ON "nodos_grafo"("tenant_id", "referencia_id");

-- CreateIndex
CREATE UNIQUE INDEX "nodos_grafo_tenant_id_id_key" ON "nodos_grafo"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "nodos_grafo_tenant_id_tipo_etiqueta_normalizada_key" ON "nodos_grafo"("tenant_id", "tipo", "etiqueta_normalizada");

-- CreateIndex
CREATE INDEX "aristas_grafo_tenant_id_destino_id_idx" ON "aristas_grafo"("tenant_id", "destino_id");

-- CreateIndex
CREATE UNIQUE INDEX "aristas_grafo_tenant_id_origen_id_destino_id_relacion_key" ON "aristas_grafo"("tenant_id", "origen_id", "destino_id", "relacion");

-- AddForeignKey
ALTER TABLE "nodos_grafo" ADD CONSTRAINT "nodos_grafo_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aristas_grafo" ADD CONSTRAINT "aristas_grafo_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aristas_grafo" ADD CONSTRAINT "aristas_grafo_tenant_id_origen_id_fkey" FOREIGN KEY ("tenant_id", "origen_id") REFERENCES "nodos_grafo"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aristas_grafo" ADD CONSTRAINT "aristas_grafo_tenant_id_destino_id_fkey" FOREIGN KEY ("tenant_id", "destino_id") REFERENCES "nodos_grafo"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Valores imposibles se rechazan en la base, aunque el código falle.
ALTER TABLE "nodos_grafo"
  ADD CONSTRAINT "nodos_grafo_etiqueta_no_vacia"
    CHECK (length(btrim("etiqueta")) > 0 AND length("etiqueta_normalizada") > 0);
ALTER TABLE "aristas_grafo"
  -- Un nodo no se relaciona consigo mismo.
  ADD CONSTRAINT "aristas_grafo_sin_bucles" CHECK ("origen_id" <> "destino_id"),
  ADD CONSTRAINT "aristas_grafo_peso_valido"
    CHECK ("peso" >= 0 AND "peso" <= 1000);

-- Seguridad a nivel de fila (B36, docs/api/rls.md). Las dos llevan
-- tenant_id: cada empresa lee, crea, cambia y borra solo lo suyo, siempre con
-- la empresa del JWT. Sin excepciones de lectura: el grafo de una empresa
-- nunca hace falta fuera de ella. Los permisos de tabla (SELECT, INSERT,
-- UPDATE, DELETE) los da el ALTER DEFAULT PRIVILEGES de la migración
-- rls_aislamiento_empresas.
CREATE POLICY nodos_grafo_empresa ON "nodos_grafo"
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

CREATE POLICY aristas_grafo_empresa ON "aristas_grafo"
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

ALTER TABLE "nodos_grafo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nodos_grafo" FORCE ROW LEVEL SECURITY;
ALTER TABLE "aristas_grafo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "aristas_grafo" FORCE ROW LEVEL SECURITY;
