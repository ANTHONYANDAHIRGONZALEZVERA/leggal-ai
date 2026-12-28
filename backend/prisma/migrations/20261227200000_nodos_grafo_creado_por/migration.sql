-- Autor de cada nodo del grafo: el alcance "propio" de POST
-- /tasks/rag/sincronizar (docs/api/tareas.md) revisa solo los nodos que creó
-- quien llama. Los nodos que ya existían quedan sin autor (NULL): siguen
-- siendo de la empresa y entran en el alcance "empresa". Si se borra la
-- cuenta, el nodo queda y pierde el autor.

-- AlterTable
ALTER TABLE "nodos_grafo" ADD COLUMN     "creado_por_id" UUID;

-- CreateIndex
CREATE INDEX "nodos_grafo_tenant_id_creado_por_id_idx" ON "nodos_grafo"("tenant_id", "creado_por_id");

-- AddForeignKey
ALTER TABLE "nodos_grafo" ADD CONSTRAINT "nodos_grafo_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
