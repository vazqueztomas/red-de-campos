# syntax=docker/dockerfile:1.7
# Imagen de la web: build de producción de Next.js (`next start`), no `next dev`.
# Build desde la RAÍZ del repo:  docker build -f apps/web/Dockerfile -t campos-web .
# OJO: el rewrite /api/* -> API_URL se resuelve en el BUILD, así que API_URL es un build arg.
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter web...

FROM deps AS build
ARG API_URL=http://api:3001
ARG NEXT_PUBLIC_API_BASE=/api
ARG NEXT_PUBLIC_MAP_TILES_URL
ARG NEXT_PUBLIC_MAP_TILES_ATTRIBUTION
ARG NEXT_PUBLIC_ARCGIS_API_KEY
ARG NEXT_PUBLIC_ARCGIS_BASEMAP_STYLE
ARG NEXT_PUBLIC_BUILD_ID=local
ENV API_URL=$API_URL \
    NEXT_PUBLIC_API_BASE=$NEXT_PUBLIC_API_BASE \
    NEXT_PUBLIC_BUILD_ID=$NEXT_PUBLIC_BUILD_ID \
    NEXT_TELEMETRY_DISABLED=1
COPY tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/web ./apps/web
# next/font/google baja las fuentes en el build: necesita red.
# Los ARG vacíos se des-definen: la web usa `??` y un string vacío pisaría el valor por defecto.
RUN for v in NEXT_PUBLIC_MAP_TILES_URL NEXT_PUBLIC_MAP_TILES_ATTRIBUTION NEXT_PUBLIC_ARCGIS_API_KEY NEXT_PUBLIC_ARCGIS_BASEMAP_STYLE; do \
      eval "[ -n \"\${$v}\" ] || unset $v"; \
    done; \
    pnpm --filter web build

FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app/apps/web
EXPOSE 3000
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s --retries=12 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["node_modules/.bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
