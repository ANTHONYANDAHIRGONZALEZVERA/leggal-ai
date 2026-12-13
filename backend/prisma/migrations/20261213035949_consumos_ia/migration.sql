-- CreateEnum
CREATE TYPE "operacion_ia" AS ENUM ('consultar', 'analizar_documento', 'redactar');

-- CreateTable
CREATE TABLE "consumos_ia" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "usuario_id" UUID,
    "operacion" "operacion_ia" NOT NULL,
    "proveedor" VARCHAR(40) NOT NULL,
    "modelo" VARCHAR(100) NOT NULL,
    "tokens_entrada" INTEGER NOT NULL,
    "tokens_salida" INTEGER NOT NULL,
    "duracion_ms" INTEGER NOT NULL,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consumos_ia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "consumos_ia_tenant_id_creado_en_idx" ON "consumos_ia"("tenant_id", "creado_en");

-- AddForeignKey
ALTER TABLE "consumos_ia" ADD CONSTRAINT "consumos_ia_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumos_ia" ADD CONSTRAINT "consumos_ia_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Valores imposibles se rechazan en la base, aunque el código falle.
ALTER TABLE "consumos_ia"
  ADD CONSTRAINT "consumos_ia_tokens_no_negativos"
    CHECK ("tokens_entrada" >= 0 AND "tokens_salida" >= 0),
  ADD CONSTRAINT "consumos_ia_duracion_no_negativa" CHECK ("duracion_ms" >= 0);

-- Seguridad a nivel de fila (B36, docs/api/rls.md). Lleva tenant_id: cada
-- empresa ve y agrega solo lo suyo, siempre con la empresa del JWT. No hay
-- excepciones de lectura: el consumo nunca hace falta fuera de su empresa.
CREATE POLICY consumos_ia_empresa ON "consumos_ia" FOR SELECT
  USING ("tenant_id" = app_tenant_id());

CREATE POLICY consumos_ia_agregar ON "consumos_ia" FOR INSERT
  WITH CHECK ("tenant_id" = app_tenant_id());

ALTER TABLE "consumos_ia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "consumos_ia" FORCE ROW LEVEL SECURITY;

-- Como la bitácora: solo se agrega. Borrar la empresa (CASCADE) o a la
-- persona (SET NULL) lo hace PostgreSQL con los permisos del dueño de la tabla.
GRANT SELECT, INSERT ON TABLE "consumos_ia" TO leggal_api;
REVOKE UPDATE, DELETE ON TABLE "consumos_ia" FROM leggal_api;
