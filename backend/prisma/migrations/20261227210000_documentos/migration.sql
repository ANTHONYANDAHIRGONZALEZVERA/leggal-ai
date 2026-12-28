-- Documentos de la empresa (docs/api/documentos.md): el archivo vive en el
-- almacenamiento y aquí quedan sus datos y lo que extrajo la IA.

-- CreateEnum
CREATE TYPE "tipo_archivo" AS ENUM ('pdf', 'docx', 'imagen');

-- CreateEnum
CREATE TYPE "estado_documento" AS ENUM ('sin_analizar', 'pendiente', 'analizado');

-- CreateTable
CREATE TABLE "documentos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "tipo" "tipo_archivo" NOT NULL,
    "tamano" INTEGER NOT NULL,
    "clave" VARCHAR(200) NOT NULL,
    "estado" "estado_documento" NOT NULL DEFAULT 'sin_analizar',
    "caso_id" UUID,
    "subido_por_id" UUID,
    "paginas" INTEGER,
    "resumen" TEXT,
    "datos" JSONB NOT NULL DEFAULT '[]',
    "analisis" JSONB,
    "analizado_en" TIMESTAMPTZ(3),
    "revisado_por_id" UUID,
    "revisado_en" TIMESTAMPTZ(3),
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "documentos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documentos_clave_key" ON "documentos"("clave");

-- CreateIndex
CREATE INDEX "documentos_tenant_id_creado_en_idx" ON "documentos"("tenant_id", "creado_en" DESC);

-- CreateIndex
CREATE INDEX "documentos_tenant_id_caso_id_creado_en_idx" ON "documentos"("tenant_id", "caso_id", "creado_en" DESC);

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_subido_por_id_fkey" FOREIGN KEY ("subido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos" ADD CONSTRAINT "documentos_revisado_por_id_fkey" FOREIGN KEY ("revisado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Valores imposibles se rechazan en la base, aunque el código falle. El tope
-- de 10 MB es el mismo de MAX_BYTES_DOCUMENTO_IA (src/documentos/limites.ts).
ALTER TABLE "documentos"
  ADD CONSTRAINT "documentos_tamano_valido"
    CHECK ("tamano" > 0 AND "tamano" <= 10485760),
  ADD CONSTRAINT "documentos_paginas_no_negativas"
    CHECK ("paginas" IS NULL OR "paginas" >= 0),
  ADD CONSTRAINT "documentos_datos_es_lista"
    CHECK (jsonb_typeof("datos") = 'array');

-- Seguridad a nivel de fila (B36, docs/api/rls.md). Lleva tenant_id: cada
-- empresa ve, registra y cambia solo lo suyo, siempre con la empresa del JWT.
-- No hay excepciones: un documento nunca hace falta fuera de su empresa.
CREATE POLICY documentos_empresa ON "documentos" FOR SELECT
  USING ("tenant_id" = app_tenant_id());

CREATE POLICY documentos_agregar ON "documentos" FOR INSERT
  WITH CHECK ("tenant_id" = app_tenant_id());

-- WITH CHECK: tampoco se puede pasar un documento propio a otra empresa.
CREATE POLICY documentos_cambiar ON "documentos" FOR UPDATE
  USING ("tenant_id" = app_tenant_id())
  WITH CHECK ("tenant_id" = app_tenant_id());

ALTER TABLE "documentos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "documentos" FORCE ROW LEVEL SECURITY;

-- Sin DELETE en esta versión (no hay ruta para borrar). Borrar la empresa
-- (CASCADE) o a la persona (SET NULL) lo hace PostgreSQL como dueño de la
-- tabla.
GRANT SELECT, INSERT, UPDATE ON TABLE "documentos" TO leggal_api;
REVOKE DELETE ON TABLE "documentos" FROM leggal_api;
