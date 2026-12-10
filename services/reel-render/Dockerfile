# Gruenerator Reel Render Worker Dockerfile
# Multi-stage: builder compiles TS, production runs the worker with Chrome
# (chrome-headless-shell) and ffmpeg for the HyperFrames CLI.

# =============================================================================
# Stage 1: Builder - Install deps and compile TypeScript
# =============================================================================
FROM node:22-slim AS builder

RUN corepack enable

WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
# pnpm validates every `patchedDependencies` entry before installing.
COPY patches ./patches
# The worker has no runtime workspace dependency; contracts and eslint-config
# are dev-only (drift test, lint) but pnpm needs their manifests to link them.
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/eslint-config/package.json ./packages/eslint-config/
COPY services/reel-render/package.json ./services/reel-render/

# --node-linker=isolated: see services/hocuspocus/Dockerfile (#2924) — the
# hoisted linker from pnpm-workspace.yaml would install the whole lockfile.
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --node-linker=isolated --shamefully-hoist \
        --filter @gruenerator/reel-render

COPY services/reel-render ./services/reel-render

WORKDIR /app/services/reel-render
RUN pnpm exec tsc --project tsconfig.build.json

# =============================================================================
# Stage 2: Production
# =============================================================================
# Debian, not Alpine: chrome-headless-shell is a glibc build.
FROM node:22-bookworm-slim AS production

LABEL org.opencontainers.image.title="Gruenerator Reel Render"
LABEL org.opencontainers.image.description="Renders HyperFrames reel compositions from a Redis queue"
LABEL org.opencontainers.image.source="https://github.com/netzbegruenung/Gruenerator"
LABEL org.opencontainers.image.vendor="Gruenerator"

ARG TARGETARCH=amd64

# Shared libraries for chrome-headless-shell plus fonts, as in the HyperFrames
# renderer image (node_modules/hyperframes/dist/docker/Dockerfile.render).
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl xz-utils \
    libgbm1 libnss3 libatk-bridge2.0-0 libdrm2 libxcomposite1 \
    libxdamage1 libxrandr2 libcups2 libasound2 libpangocairo-1.0-0 \
    libxshmfence1 libgtk-3-0 \
    fonts-liberation fonts-noto-color-emoji fonts-noto-core fonts-dejavu-core \
    fontconfig \
    && rm -rf /var/lib/apt/lists/* && fc-cache -f

# The same pinned static FFmpeg as the HyperFrames renderer image, so timings
# stay comparable with the local `hyperframes render --docker` measurement.
ARG FFMPEG_RELEASE=https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-02-28-12-59
ARG FFMPEG_BUILD=ffmpeg-n8.0.1-66-g27b8d1a017
ARG FFMPEG_SHA256_AMD64=26d2ecd0cefba99f9d1ea92252a3a4f743a58df4c1c3cf9f8bbaaa40b1fca5b0
ARG FFMPEG_SHA256_ARM64=d72cc324cb65dd92a9ffe699cc95ccbacfef4def8d3ad9fe2b5164a6a71b9595
RUN case "$TARGETARCH" in \
      amd64) FF_ARCH=linux64; FF_SHA256="$FFMPEG_SHA256_AMD64" ;; \
      arm64) FF_ARCH=linuxarm64; FF_SHA256="$FFMPEG_SHA256_ARM64" ;; \
      *) echo "unsupported TARGETARCH '$TARGETARCH'" >&2; exit 1 ;; \
    esac \
    && curl -fsSL -o /tmp/ffmpeg.tar.xz "$FFMPEG_RELEASE/$FFMPEG_BUILD-$FF_ARCH-gpl-8.0.tar.xz" \
    && echo "$FF_SHA256  /tmp/ffmpeg.tar.xz" | sha256sum -c - \
    && tar -xJf /tmp/ffmpeg.tar.xz -C /usr/local/bin --strip-components=2 --wildcards '*/bin/ffmpeg' '*/bin/ffprobe' \
    && rm /tmp/ffmpeg.tar.xz \
    && ffmpeg -version | grep -F "ffmpeg version ${FFMPEG_BUILD#ffmpeg-}"

RUN groupadd -g 1001 gruenerator && \
    useradd -u 1001 -g gruenerator -m -s /bin/sh gruenerator && \
    mkdir -p /app /home/gruenerator/.cache && \
    chown gruenerator:gruenerator /app /home/gruenerator/.cache

RUN corepack enable

# No data to HeyGen, no update checks, no installs at render time.
ENV HYPERFRAMES_NO_TELEMETRY=1 \
    DO_NOT_TRACK=1 \
    HYPERFRAMES_NO_UPDATE_CHECK=1 \
    HYPERFRAMES_NO_AUTO_INSTALL=1 \
    HYPERFRAMES_NO_OPTIONAL_INSTALL=1 \
    CONTAINER=true \
    NODE_ENV=production

WORKDIR /app

COPY --from=builder --chown=gruenerator:gruenerator /app/pnpm-workspace.yaml /app/package.json /app/pnpm-lock.yaml ./
COPY --from=builder --chown=gruenerator:gruenerator /app/patches ./patches
COPY --from=builder --chown=gruenerator:gruenerator /app/services/reel-render/package.json ./services/reel-render/

USER gruenerator

# See the matching notes in services/hocuspocus/Dockerfile for both mounts.
RUN --mount=type=cache,id=pnpm-prod,target=/home/gruenerator/.local/share/pnpm/store,uid=1001,gid=1001 \
    --mount=type=cache,id=pnpm-prod-meta,target=/home/gruenerator/.cache/pnpm,uid=1001,gid=1001 \
    pnpm install --prod --frozen-lockfile --node-linker=isolated --shamefully-hoist \
        --filter @gruenerator/reel-render

COPY --from=builder --chown=gruenerator:gruenerator /app/services/reel-render/fixture ./services/reel-render/fixture
COPY --from=builder --chown=gruenerator:gruenerator /app/services/reel-render/scripts ./services/reel-render/scripts

WORKDIR /app/services/reel-render

# The CLI's own pinned chrome-headless-shell (digest-checked), into
# ~/.cache/hyperframes; then GSAP and the synthetic test clip for the fixture.
# Before the dist copy, so a code change does not re-encode the clip.
RUN node_modules/.bin/hyperframes browser ensure && node scripts/prepare-fixture.mjs

COPY --from=builder --chown=gruenerator:gruenerator /app/services/reel-render/dist ./dist

CMD ["node", "dist/main.js"]
