# syntax=docker/dockerfile:1
# EnglishKidsApp — jeden obraz: API + worker (M4) + zbudowana SPA. Multi-arch (amd64, arm64).

# Kompilacja (tsc + vite) daje JS niezależny od architektury, więc biegnie natywnie na platformie
# budującej, bez emulacji QEMU. Zależności produkcyjne (sharp jest natywny) instalujemy na docelowej.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build-base
# node:26 nie zawiera corepacka — pnpm instalujemy wprost, w wersji z package.json.
RUN npm install -g pnpm@12.26.0 && npm cache clean --force
WORKDIR /app

FROM node:26-alpine AS base
RUN npm install -g pnpm@12.26.0 && npm cache clean --force
WORKDIR /app

FROM build-base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile
COPY packages packages
COPY apps apps
RUN pnpm build

FROM base AS prod-deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --prod --filter @ek/server...

FROM node:26-alpine AS runtime
ARG BUILD_SHA=dev
ENV NODE_ENV=production \
    EK_BUILD_SHA=${BUILD_SHA} \
    EK_PORT=3000 \
    EK_MEDIA_DIR=/data/media
WORKDIR /app
COPY --from=prod-deps /app/node_modules node_modules
COPY --from=prod-deps /app/packages/shared/node_modules packages/shared/node_modules
COPY --from=prod-deps /app/apps/server/node_modules apps/server/node_modules
COPY --from=build /app/packages/shared/package.json packages/shared/
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/server/package.json apps/server/
COPY --from=build /app/apps/server/dist apps/server/dist
COPY --from=build /app/apps/server/drizzle apps/server/drizzle
COPY --from=build /app/apps/server/seed-assets apps/server/seed-assets
COPY --from=build /app/apps/web/dist apps/web/dist
RUN mkdir -p /data/media && chown -R node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${EK_PORT}/healthz" >/dev/null || exit 1
CMD ["node", "apps/server/dist/main.js"]
