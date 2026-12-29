-- Foto de perfil (usuarios.foto_clave) y tokens push de Expo (tokens_push).
-- tokens_push no lleva tenant_id: el teléfono es de la persona, no de una
-- empresa (ver CLAUDE.md, tablas sin tenant_id).

-- CreateEnum
CREATE TYPE "plataforma_push" AS ENUM ('android', 'ios');

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN     "foto_clave" VARCHAR(120);

-- CreateTable
CREATE TABLE "tokens_push" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "sesion_id" UUID NOT NULL,
    "token" VARCHAR(255) NOT NULL,
    "plataforma" "plataforma_push" NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tokens_push_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tokens_push_token_key" ON "tokens_push"("token");

-- CreateIndex
CREATE INDEX "tokens_push_usuario_id_activo_idx" ON "tokens_push"("usuario_id", "activo");

-- CreateIndex
CREATE INDEX "tokens_push_sesion_id_idx" ON "tokens_push"("sesion_id");

-- AddForeignKey
ALTER TABLE "tokens_push" ADD CONSTRAINT "tokens_push_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
