-- B27 y B28: códigos de 6 dígitos por correo.
--
-- "Recuperar contraseña" guarda el código por la huella del correo (HMAC) y
-- no por la persona: así existe un código pendiente también para correos sin
-- cuenta, y "reset" responde igual con o sin cuenta (no revela qué correos
-- están registrados). Por eso usuario_id pasa a ser opcional.

-- AlterTable
ALTER TABLE "codigos_verificacion" ADD COLUMN     "huella_correo" VARCHAR(64),
ALTER COLUMN "usuario_id" DROP NOT NULL;

-- Ninguna versión anterior emitía códigos de recuperación; si quedara alguno
-- sin huella, ya no serviría con este esquema.
DELETE FROM "codigos_verificacion"
WHERE "tipo" = 'recuperar_contrasena' AND "huella_correo" IS NULL;

-- Cada tipo con su dueño, y solo ese. Prisma no expresa CHECK: va aquí.
ALTER TABLE "codigos_verificacion" ADD CONSTRAINT "codigos_verificacion_dueno_check" CHECK (
  ("tipo" = 'verificar_correo' AND "usuario_id" IS NOT NULL AND "huella_correo" IS NULL)
  OR ("tipo" = 'recuperar_contrasena' AND "usuario_id" IS NULL AND "huella_correo" IS NOT NULL)
);

-- CreateIndex
CREATE INDEX "codigos_verificacion_huella_correo_tipo_creado_en_idx" ON "codigos_verificacion"("huella_correo", "tipo", "creado_en" DESC);
