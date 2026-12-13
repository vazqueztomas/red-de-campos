# syntax=docker/dockerfile:1.7
# Imagen de la API. La usa el stack local (docker-compose.yml) y la usará el deploy (tarea 10.1).
# Build desde la RAÍZ del repo:  docker build -f apps/api/Dockerfile -t campos-api .
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
# La versión de pnpm sale de "packageManager" en package.json.
RUN corepack enable
WORKDIR /app

# --- deps: solo manifiestos, para cachear la instalación ---
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter api...

# --- runner ---
# La API corre con tsx (los imports no llevan extensión, no hay paso de compilación), así que
# se conservan las dependencias de desarrollo necesarias (tsx).
FROM base AS runner
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=deps /app/packages/shared/node_modules ./packages/shared/node_modules
COPY package.json pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
COPY docker/api-prestart.ts ./apps/api/prestart.ts
COPY docker/api-entrypoint.sh /usr/local/bin/api-entrypoint
RUN chmod +x /usr/local/bin/api-entrypoint && chown -R node:node /app
USER node
WORKDIR /app/apps/api
EXPOSE 3001
HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=12 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3001)+'/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["api-entrypoint"]
