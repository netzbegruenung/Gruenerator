# Gruenerator Canvas Render Service Dockerfile
# Multi-stage: builder compiles TS, production runs the service with the
# Chromium that matches the installed playwright-core. It loads the web app's
# /render-host page and serves internal HTTP POST /render and GET /health.

# =============================================================================
# Stage 1: Builder - Install deps and compile TypeScript
# =============================================================================
FROM node:22-slim AS builder

RUN corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
# pnpm validates every `patchedDependencies` entry before installing.
COPY patches ./patches
# The service has no runtime workspace dependency; contracts and eslint-config
# are dev-only (tests, lint) but pnpm needs their manifests to link them.
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/eslint-config/package.json ./packages/eslint-config/
COPY services/canvas-render/package.json ./services/canvas-render/

# --node-linker=isolated: see services/hocuspocus/Dockerfile (#2924) — the
# hoisted linker from pnpm-workspace.yaml would install the whole lockfile.
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --node-linker=isolated --shamefully-hoist \
        --filter @gruenerator/canvas-render

COPY services/canvas-render ./services/canvas-render

WORKDIR /app/services/canvas-render
RUN pnpm exec tsc --project tsconfig.build.json

# =============================================================================
# Stage 2: Production
# =============================================================================
# Debian, not Alpine: Playwright's Chromium is a glibc build.
FROM node:22-bookworm-slim AS production

LABEL org.opencontainers.image.title="Gruenerator Canvas Render"
LABEL org.opencontainers.image.description="Renders sharepic canvas documents to PNG with the web renderer in headless Chromium"
LABEL org.opencontainers.image.source="https://github.com/netzbegruenung/Gruenerator"
LABEL org.opencontainers.image.vendor="Gruenerator"

# Brand fonts come from the web app via @font-face; system fonts are only
# fallbacks and emoji. Chromium's own libraries follow below (--with-deps).
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl \
    fonts-liberation fonts-noto-color-emoji fonts-noto-core fonts-dejavu-core \
    fontconfig \
    && rm -rf /var/lib/apt/lists/* && fc-cache -f

RUN groupadd -g 1001 gruenerator && \
    useradd -u 1001 -g gruenerator -m -s /bin/sh gruenerator && \
    mkdir -p /app /home/gruenerator/.cache && \
    chown gruenerator:gruenerator /app /home/gruenerator/.cache

RUN corepack enable

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3020 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app

COPY --from=builder --chown=gruenerator:gruenerator /app/pnpm-workspace.yaml /app/package.json /app/pnpm-lock.yaml ./
COPY --from=builder --chown=gruenerator:gruenerator /app/patches ./patches
COPY --from=builder --chown=gruenerator:gruenerator /app/services/canvas-render/package.json ./services/canvas-render/

USER gruenerator

# See the matching notes in services/hocuspocus/Dockerfile for both mounts.
RUN --mount=type=cache,id=pnpm-prod,target=/home/gruenerator/.local/share/pnpm/store,uid=1001,gid=1001 \
    --mount=type=cache,id=pnpm-prod-meta,target=/home/gruenerator/.cache/pnpm,uid=1001,gid=1001 \
    pnpm install --prod --frozen-lockfile --node-linker=isolated --shamefully-hoist \
        --filter @gruenerator/canvas-render

WORKDIR /app/services/canvas-render

# Chromium and its system libraries via the installed playwright-core CLI, so
# the browser revision matches the library exactly. Needs root for apt; the
# browsers land in a world-readable directory the service user runs from.
USER root
RUN mkdir -p "$PLAYWRIGHT_BROWSERS_PATH" \
    && node node_modules/playwright-core/cli.js install --with-deps chromium \
    && chmod -R a+rX "$PLAYWRIGHT_BROWSERS_PATH" \
    && rm -rf /var/lib/apt/lists/*
USER gruenerator

COPY --from=builder --chown=gruenerator:gruenerator /app/services/canvas-render/dist ./dist

EXPOSE 3020

# 200 when the render host is loaded, 503 while loading: only 200 is healthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT}/health" || exit 1

CMD ["node", "dist/main.js"]
