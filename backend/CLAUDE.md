# Backend (NestJS)
- Prisma con filtro automático por tenant_id y Row-Level Security (docs/api/rls.md):
  nada de lotes `$transaction([...])`, y la bitácora se escribe con `createMany`.
- Trabajo pesado (documentos, embeddings, voz, recordatorios) siempre en colas BullMQ.
- Guard de permisos en cada endpoint: usuario activo → membresía activa → permiso requerido.
- Pruebas: Jest (unitarias) y Jest + Supertest (e2e).