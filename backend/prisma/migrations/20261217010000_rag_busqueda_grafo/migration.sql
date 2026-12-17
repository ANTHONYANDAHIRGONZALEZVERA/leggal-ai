-- RAG del asistente (src/ia/rag.service.ts, docs/api/ia.md): búsqueda de
-- texto completo en el grafo de conocimiento de cada empresa.

-- btree_gin deja poner tenant_id (uuid) dentro de un índice GIN, para que
-- este índice también empiece por tenant_id como los demás. Es una extensión
-- "trusted": la puede crear el dueño de la base sin ser superusuario.
CREATE EXTENSION IF NOT EXISTS btree_gin;

ALTER TABLE "nodos_grafo" ADD COLUMN "busqueda" tsvector;

-- La columna la llena un trigger en cada INSERT o UPDATE del nodo, así que no
-- hay nada que "sincronizar" a mano. No es GENERATED ALWAYS porque Prisma lo
-- lee como un DEFAULT y querría borrarlo en la siguiente migración.
-- Pesos: la etiqueta (A) cuenta más que la descripción (B). La etiqueta va
-- también sin tildes (etiqueta_normalizada) para que "apelacion" encuentre
-- "Apelación".
CREATE FUNCTION nodos_grafo_busqueda() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."busqueda" :=
    setweight(to_tsvector('spanish'::regconfig, coalesce(NEW."etiqueta", '') || ' ' || coalesce(NEW."etiqueta_normalizada", '')), 'A') ||
    setweight(to_tsvector('spanish'::regconfig, coalesce(NEW."descripcion", '')), 'B');
  RETURN NEW;
END;
$$;

CREATE TRIGGER nodos_grafo_busqueda
  BEFORE INSERT OR UPDATE OF "etiqueta", "etiqueta_normalizada", "descripcion"
  ON "nodos_grafo"
  FOR EACH ROW EXECUTE FUNCTION nodos_grafo_busqueda();

-- Los nodos que ya existían, con la receta de docs/api/rls.md ("Migraciones
-- de datos"): sin el NO FORCE, un dueño que no sea superusuario no vería
-- ninguna fila y el UPDATE no haría nada.
BEGIN;
ALTER TABLE "nodos_grafo" NO FORCE ROW LEVEL SECURITY;
UPDATE "nodos_grafo" SET "etiqueta" = "etiqueta";
ALTER TABLE "nodos_grafo" FORCE ROW LEVEL SECURITY;
COMMIT;

CREATE INDEX "nodos_grafo_tenant_id_busqueda_idx" ON "nodos_grafo" USING GIN ("tenant_id" uuid_ops, "busqueda");
