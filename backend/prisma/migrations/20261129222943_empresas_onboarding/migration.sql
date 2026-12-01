-- CreateEnum
CREATE TYPE "tamano_equipo" AS ENUM ('1-5', '6-20', '21-50', '50+');

-- AlterEnum
ALTER TYPE "estado_membresia" ADD VALUE 'cancelada';

-- AlterTable
ALTER TABLE "empresas" ADD COLUMN     "tamano_equipo" "tamano_equipo",
ADD COLUMN     "verificada" BOOLEAN NOT NULL DEFAULT false;
