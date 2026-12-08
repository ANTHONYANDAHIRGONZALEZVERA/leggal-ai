# syntax=docker/dockerfile:1
# Imagen de la API (B15). Varias etapas: se compila con todas las
# dependencias y la imagen final lleva solo lo que corre en producción.
#
#   docker build --target produccion  -t leggal-api .   → la API
#   docker build --target migraciones -t leggal-migrar .  → prisma migrate deploy
#
# Node 26.13.0 como en el equipo (CLAUDE.md); bookworm-slim y no alpine:
# argon2 trae binarios ya compilados para glibc.
ARG IMAGEN_NODE=node:26.13.0-bookworm-slim

# 1. Dependencias completas (incluye la CLI de Prisma y TypeScript). Solo se
#    rehace si cambian package.json o el lock.
FROM ${IMAGEN_NODE} AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 2. Cliente de Prisma y compilación.
FROM dependencias AS compilacion
COPY . .
# prisma.config.ts exige DATABASE_URL aunque generate no se conecte: basta
# una de relleno, que no queda en la imagen.
RUN DATABASE_URL=postgresql://relleno:relleno@localhost:5432/relleno npx prisma generate \
 && npm run build

# 3. Migraciones (servicio "migrar" del compose de producción). Lleva la CLI
#    de Prisma, que es de desarrollo; corre una vez y termina.
FROM compilacion AS migraciones
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# 4. Solo dependencias de producción.
FROM compilacion AS podado
RUN npm prune --omit=dev --no-audit --no-fund

# 5. Imagen final: sin código fuente, sin herramientas de compilación y sin root.
FROM ${IMAGEN_NODE} AS produccion
ENV NODE_ENV=production \
    PORT=3000 \
    ARCHIVOS_CARPETA=/app/uploads
WORKDIR /app
COPY --from=podado --chown=node:node /app/package.json ./
COPY --from=podado --chown=node:node /app/node_modules ./node_modules
COPY --from=podado --chown=node:node /app/dist ./dist
# Fotos de perfil (ALMACENAMIENTO_TRANSPORTE=local): el compose monta aquí un
# volumen; tiene que ser del usuario node para poder escribir.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
USER node
EXPOSE 3000
# /health/live: solo que el proceso responda. Que la base y Redis estén bien
# lo dice /health/ready (monitor externo, B25).
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
