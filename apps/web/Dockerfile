# Gruenerator Web Frontend Dockerfile
# Multi-stage build: Vite build -> nginx static serving

# =============================================================================
# Stage 1: Build the frontend
# =============================================================================
FROM node:22-alpine AS builder

# Install pnpm. No `corepack prepare <version>` here: corepack takes the
# version from `packageManager` in package.json, so pinning a second one on
# this line only downloaded a pnpm we then never ran (it said 10 while 12.4.2
# was doing the work).
RUN corepack enable

WORKDIR /app

# Copy workspace configuration first (for better caching)
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
# pnpm validates every `patchedDependencies` entry in pnpm-workspace.yaml
# before it installs anything, so the patch files have to be in the image
# even when the patched package is outside this filter's closure.
COPY patches ./patches
COPY tsconfig.base.json ./

# Copy only package.json files needed by pnpm filter (better layer caching)
COPY packages/shared/package.json ./packages/shared/
COPY packages/query/package.json ./packages/query/
COPY packages/core/package.json ./packages/core/
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/docs/package.json ./packages/docs/
COPY packages/chat/package.json ./packages/chat/
COPY packages/voice/package.json ./packages/voice/
COPY packages/canvas-editor/package.json ./packages/canvas-editor/
COPY packages/ui/package.json ./packages/ui/
COPY packages/collab/package.json ./packages/collab/
COPY packages/sheets/package.json ./packages/sheets/
COPY packages/wolke/package.json ./packages/wolke/
COPY packages/sites/package.json ./packages/sites/
COPY packages/sites-design/package.json ./packages/sites-design/
COPY packages/presentations/package.json ./packages/presentations/

COPY apps/web/package.json ./apps/web/

# Install only web + transitive workspace deps (not all ~6 workspaces)
# --node-linker overrides pnpm-workspace.yaml's nodeLinker: hoisted (kept because Metro/RN in
# apps/mobile needs it). The hoisted linker materializes the ENTIRE lockfile
# regardless of --filter — 4799 packages / 4.5 GB for every scope, which is what
# made a cold image build take ~1 h. --shamefully-hoist keeps the flat
# node_modules layout the workspace relies on, built only from the filtered
# closure. See #2924.
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --node-linker=isolated --shamefully-hoist \
        --filter @gruenerator/web...

# Copy source (changes here don't bust the install cache)
COPY packages/shared ./packages/shared
COPY packages/query ./packages/query
COPY packages/core ./packages/core
COPY packages/contracts ./packages/contracts
COPY packages/docs ./packages/docs
COPY packages/chat ./packages/chat
COPY packages/voice ./packages/voice
COPY packages/canvas-editor ./packages/canvas-editor
COPY packages/ui ./packages/ui
COPY packages/collab ./packages/collab
COPY packages/sheets ./packages/sheets
COPY packages/wolke ./packages/wolke
COPY packages/sites ./packages/sites
COPY packages/sites-design ./packages/sites-design
COPY packages/presentations ./packages/presentations

COPY apps/web ./apps/web
COPY CHANGELOG.md ./

# Build environment variables (can be overridden at build time)
ARG VITE_API_BASE_URL=/api
ARG VITE_APP_ENV=production
ARG VITE_MAINTENANCE_MODE=false
ARG VITE_SENTRY_DSN
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_APP_ENV=$VITE_APP_ENV
ENV VITE_MAINTENANCE_MODE=$VITE_MAINTENANCE_MODE
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
# Unset for the Grünerator, which resolves its instance from the host name;
# `greendesk` for the Greendesk image. No ENV line: an empty value is not unset.
ARG VITE_INSTANCE_ID

# Build the frontend
RUN pnpm --filter @gruenerator/web build

# =============================================================================
# Stage 2: Compile ngx_brotli as a dynamic module against nginx:alpine
# =============================================================================
# nginx:alpine ships its own nginx binary (built from source by Docker Inc.),
# not Alpine's `nginx` package — so Alpine's `nginx-mod-http-brotli` is ABI-
# incompatible. The supported way to add Brotli is to fetch the matching
# nginx source and build ngx_brotli against it, then copy the .so files
# into the production image. The build stage is throwaway; only ~150 KB of
# .so files land in the final image.
FROM nginx:alpine AS brotli-builder
# brotli-dev provides libbrotlienc / libbrotlicommon headers + static libs.
# Recent ngx_brotli versions link against the system libs at the .so step
# (not the bundled deps/brotli/ submodule the configure step sees), so
# without brotli-dev the linker fails with "cannot find -lbrotlienc".
RUN apk add --no-cache git build-base libtool automake autoconf \
    zlib-dev pcre2-dev openssl-dev linux-headers cmake wget brotli-dev
RUN NGINX_VERSION=$(nginx -v 2>&1 | grep -oE '[0-9.]+$') && \
    wget -q "https://nginx.org/download/nginx-${NGINX_VERSION}.tar.gz" && \
    tar -xzf "nginx-${NGINX_VERSION}.tar.gz" && \
    git clone --recursive https://github.com/google/ngx_brotli.git && \
    cd "nginx-${NGINX_VERSION}" && \
    ./configure --with-compat --add-dynamic-module=../ngx_brotli && \
    make -j"$(nproc)" modules && \
    mkdir -p /modules && \
    cp objs/ngx_http_brotli_filter_module.so /modules/ && \
    cp objs/ngx_http_brotli_static_module.so /modules/

# =============================================================================
# Stage 3: Production nginx server
# =============================================================================
# Signed frontend packages for the installed desktop app (scripts/pack-desktop-ota.mjs).
# The image build in CI replaces this empty stage with them through a build
# context of the same name; any other build ships none, and apps find no update.
FROM scratch AS desktop-ota

FROM nginx:alpine AS production

# OCI Image Labels
LABEL org.opencontainers.image.title="Gruenerator Web"
LABEL org.opencontainers.image.description="Gruenerator Frontend Application"
LABEL org.opencontainers.image.source="https://github.com/netzbegruenung/Gruenerator"
LABEL org.opencontainers.image.vendor="Gruenerator"
LABEL org.opencontainers.image.licenses="MIT"

# Install curl for healthcheck. brotli-libs is the runtime shared library
# the ngx_brotli .so files dlopen at nginx startup — without it nginx
# would fail to load the module with "libbrotlienc.so.1: not found".
RUN apk add --no-cache curl brotli-libs

# Install compiled Brotli modules + load them in the main context.
# load_module directives must appear before events/http blocks, so we
# inject them at the top of /etc/nginx/nginx.conf right after `pid`.
COPY --from=brotli-builder /modules/*.so /usr/lib/nginx/modules/
RUN sed -i '/^pid /a load_module /usr/lib/nginx/modules/ngx_http_brotli_filter_module.so;\nload_module /usr/lib/nginx/modules/ngx_http_brotli_static_module.so;' /etc/nginx/nginx.conf

# Remove default nginx config
RUN rm -rf /usr/share/nginx/html/* /etc/nginx/conf.d/default.conf

# Security headers, shared by the server block and every location that sets its
# own add_header. nginx REPLACES (does not merge) inherited add_header
# directives as soon as a location declares one, so each such location must
# include this file again. Frame headers are driven by $xfo / $frame_ancestors,
# defined in default.conf (empty $xfo value = header omitted).
COPY <<'EOF' /etc/nginx/snippets/security-headers.conf
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(self), microphone=(self), geolocation=()" always;
add_header X-Robots-Tag $robots_tag always;
EOF

# Framing headers, split out because the Pyodide worker location sets its own
# Content-Security-Policy and must not get a second one.
COPY <<'EOF' /etc/nginx/snippets/frame-headers.conf
add_header X-Frame-Options $xfo always;
add_header Content-Security-Policy "frame-ancestors $frame_ancestors" always;
EOF

# CORS for the MCP sharepic widget. It runs in the sandbox iframe of an MCP
# host (claude.ai, ChatGPT) and loads the renderer module, its fonts and the
# canvas images from here; module scripts, @font-face and crossOrigin images
# all need Access-Control-Allow-Origin. Only the two sandbox domains get it
# ($mcp_app_origin is empty otherwise, and nginx omits the header). Mirrors
# MCP_APP_SANDBOX_ORIGIN in apps/api/config/mcpAppCors.ts. The desktop app's two
# webview origins get it as well: its build leaves /emoji/, /illustrations/ and
# the Python wheels out and loads them from here (desktopPublicFilesPlugin.ts).
COPY <<'EOF' /etc/nginx/snippets/mcp-app-cors.conf
add_header Access-Control-Allow-Origin $mcp_app_origin always;
add_header Vary Origin always;
EOF

# Copy custom nginx config for SPA
COPY <<'EOF' /etc/nginx/conf.d/default.conf
# Stock mime.types has no .mjs entry, so /pyodide/pyodide.asm.mjs went out as
# application/octet-stream and browsers refused to import it as a module — the
# in-browser Python interpreter never started (#4884). This file is included in
# nginx.conf's http block after mime.types, and a types block at that level
# adds to the stock map. Inside `server` or a `location` it would replace the
# whole map instead.
types {
    application/javascript mjs;
}

# Framing policy. Default: same-origin only (the app embeds /videoeditor/app/
# and its own previews, nothing else). Public read-only share pages stay
# embeddable cross-origin because third parties may iframe them. $request_uri
# is used, not $uri: try_files rewrites $uri to /index.html before headers are
# added. An empty X-Frame-Options value makes nginx omit the header (there is
# no way to allow arbitrary origins with it).
map $request_uri $xfo {
    default "SAMEORIGIN";
    ~^/(e|share|podcast|boards/public)/ "";
}
map $request_uri $frame_ancestors {
    default "'self'";
    ~^/(e|share|podcast|boards/public)/ "*";
}

# See snippets/mcp-app-cors.conf.
map $http_origin $mcp_app_origin {
    default "";
    "~^https://[a-z0-9-]+\.(claudemcpcontent\.com|web-sandbox\.oaiusercontent\.com)$" $http_origin;
    "tauri://localhost" $http_origin;
    "http://tauri.localhost" $http_origin;
}

# Path of the request without its query string, for the canonical link and
# og:url that sub_filter writes into index.html. $uri cannot be used: try_files
# has rewritten it to /index.html by then. The value lands inside an HTML
# attribute, so anything outside this character set falls back to "/".
map $request_uri $page_path {
    default "/";
    "~^(?<p>/[A-Za-z0-9/_.~%-]*)(\?|$)" $p;
}

# Link shares, the login pages and the office editor stay out of search
# indexes: a share link that ends up on a public page must not put its content
# into Google. robots.txt deliberately does NOT disallow these paths — a
# crawler that may not fetch a page never sees this header, and preview
# crawlers that honour robots.txt would lose the link preview. An empty value
# makes nginx omit the header.
map $request_uri $robots_tag {
    default "";
    "~^/(e|share|subtitler/share|boards/public|vorlagen/v|office|docs|termine|login|register|render-host)(/|\?|$)" "noindex";
}

server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    index index.html;

    # Do not leak the nginx version.
    server_tokens off;

    include /etc/nginx/snippets/security-headers.conf;
    include /etc/nginx/snippets/frame-headers.conf;

    # Brotli compression. Negotiated via Accept-Encoding: br; browsers that
    # only send gzip still hit the gzip path below. The Vite build writes
    # `<file>.br` (quality 11) and `<file>.gz` (level 9) next to js/css/svg/
    # json/wasm (apps/web/precompressPlugin.ts); the *_static directives serve
    # those. Everything else (and index.html, which `sub_filter` rewrites and
    # so must not be pre-encoded) is still compressed on the fly.
    brotli_static on;
    gzip_static on;
    brotli on;
    brotli_comp_level 5;
    brotli_min_length 1024;
    brotli_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript image/svg+xml font/woff2;

    # Gzip compression (fallback for clients that don't send Accept-Encoding: br)
    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript image/svg+xml;

    # Never serve source maps. The build no longer emits them (see
    # apps/web/vite.config.ts), but a stale image or a VITE_SOURCEMAP=1 build
    # must not re-expose the frontend source. Regex locations are evaluated
    # before the /assets/ prefix match, so this wins.
    location ~ \.map$ {
        return 404;
    }

    # The Pyodide worker runs model-written Python. A dedicated worker enforces
    # the Content-Security-Policy of its OWN script response, so this header is
    # the interpreter's sandbox: network only to /pyodide/ (runtime + wheels),
    # WebAssembly but no eval, no nested workers — the session cookie never
    # leaves with a request to /api, and nothing reaches a third party.
    # connect-src names the host because CSP cannot path-scope 'self'; ":*"
    # keeps local setups behind a non-default port working. The root nginx.conf
    # proxies / to this server and passes the header through unchanged.
    # Regex locations win over the /assets/ prefix block below, so its caching
    # is repeated here (add_header is not inherited).
    # Pinned to the worker's file name by
    # src/services/pythonInterpreterCsp.vitest.ts.
    location ~ ^/assets/pythonInterpreter\.worker-[A-Za-z0-9_-]+\.js$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        include /etc/nginx/snippets/security-headers.conf;
        add_header Content-Security-Policy "default-src 'none'; script-src $host:*/pyodide/ 'wasm-unsafe-eval'; connect-src $host:*/pyodide/" always;
    }

    # Hashed assets under /assets/ — cache forever
    # Vite outputs all content-hashed files here (js, css, images, fonts)
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
        include /etc/nginx/snippets/mcp-app-cors.conf;
    }

    # Robot avatars — stable filenames (1.webp..13.webp) served from /public,
    # so they miss the hashed /assets/ rule. New avatars are added as new ids
    # (never overwriting an existing one), so caching them immutable is safe and
    # makes repeat loads a zero-byte (disk-cache) hit.
    location /images/profileimages/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
    }

    # Canvas-editor illustration assets (SVGs + PNG thumbnails) served from
    # /public, so they miss the hashed /assets/ rule. Filenames are stable and
    # content-immutable (new illustrations get new names, existing bytes are
    # never overwritten), so caching them immutable turns the picker's many
    # per-file requests into zero-byte disk-cache hits instead of 304 round-trips.
    location /illustrations/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
        include /etc/nginx/snippets/mcp-app-cors.conf;
    }

    # Vendored Noto emoji (packages/canvas-editor/scripts/vendorNotoEmoji.ts):
    # one file per codepoint, ~3,500 of them behind the emoji picker. A file
    # only changes when the pinned Noto commit is bumped, and a redrawn glyph
    # under its old name is acceptable for a year — 304 round-trips per tile
    # are not.
    location /emoji/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
        include /etc/nginx/snippets/mcp-app-cors.conf;
    }

    # Python runtime and wheels. Not immutable: a rebuilt wheel keeps its name,
    # and the desktop app checks each one against the sha256 it carries. A real
    # 404 instead of the app shell for wheels only an older app still asks for.
    location /pyodide/ {
        add_header Cache-Control "no-cache";
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
        include /etc/nginx/snippets/mcp-app-cors.conf;
        try_files $uri =404;
    }

    # Where the MCP sharepic widget finds the current build's renderer module
    # (written by the mcp-widget-manifest plugin in vite.config.ts). Not
    # immutable: its content changes with every deploy.
    location = /mcp/sharepic-widget.json {
        add_header Cache-Control "no-cache";
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/mcp-app-cors.conf;
    }

    # Frontend packages of the desktop app. A real 404 instead of the app shell:
    # that is how an app learns that there is nothing for it.
    location /desktop-ota/ {
        add_header Cache-Control "no-cache";
        include /etc/nginx/snippets/security-headers.conf;
        try_files $uri =404;
    }

    # The link-preview image. Messengers fetch it for every shared link; the
    # generic no-cache rule below would make each of those a revalidation.
    location = /og-image.png {
        expires 7d;
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
    }

    # Domain proof for the OpenAI plugin directory (ChatGPT/Codex). The plugin
    # "Grünerator" verifies mcp.gruenerator.eu with the parent origin as
    # challenge base URL, because nginx on the mcp host sends every path to the
    # MCP router. The token is public by design; a new plugin brings a new one.
    location = /.well-known/openai-apps-challenge {
        default_type text/plain;
        include /etc/nginx/snippets/security-headers.conf;
        return 200 "Q8yK19k9s2lP_ljVsbfr0TKG9cG1GxB0xf_FQmdZZak";
    }

    # Universal Links (iOS) and App Links (Android): which paths the Grünerator
    # app opens instead of the browser. Only paths the app has a screen for
    # (`apps/mobile/app/+native-intent.tsx` maps them); every other link stays
    # on the web. The app claims gruenerator.eu only (`associatedDomains` and
    # `intentFilters` in apps/mobile/app.json), so other instances serving the
    # same file change nothing. The Android fingerprint is Play's app signing
    # key, not the upload key.
    location = /.well-known/apple-app-site-association {
        default_type application/json;
        add_header Cache-Control "public, max-age=3600";
        include /etc/nginx/snippets/security-headers.conf;
        return 200 '{"applinks":{"details":[{"appIDs":["P74W7SGX8R.de.gruenerator.app"],"components":[{"/":"/join-group/*"},{"/":"/projekte"},{"/":"/marktplatz"}]}]}}';
    }

    location = /.well-known/assetlinks.json {
        default_type application/json;
        add_header Cache-Control "public, max-age=3600";
        include /etc/nginx/snippets/security-headers.conf;
        return 200 '[{"relation":["delegate_permission/common.handle_all_urls"],"target":{"namespace":"android_app","package_name":"de.gruenerator.app","sha256_cert_fingerprints":["BC:4A:68:87:69:03:B4:51:9B:6A:DE:28:54:22:1E:C6:D8:EB:E8:C0:E5:84:12:38:84:A5:86:6F:89:B5:AB:4A"]}}]';
    }

    # Everything else (index.html, config.js, manifest.json, SW)
    # no-cache = store but revalidate via ETag → efficient 304 responses
    location / {
        add_header Cache-Control "no-cache";
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
        try_files $uri /index.html;

        # index.html is the link-preview fallback for every route without its
        # own preview, and the same file ships to every instance and answers
        # every route. Open Graph needs absolute URLs, so the host-neutral tags
        # become absolute for the host and path being shared (#5629), and the
        # canonical link points at the page itself instead of at the start
        # page. $host is passed through by the
        # root nginx (the worker CSP above relies on it too); https is fixed
        # because every instance terminates TLS in front of this server.
        # sub_filter only touches text/html, and it drops the ETag, so keep
        # Last-Modified for the 304s. Pinned by
        # src/services/ogFallbackTags.vitest.ts.
        sub_filter_once off;
        sub_filter_last_modified on;
        sub_filter 'content="/og-image.png"' 'content="https://$host/og-image.png"';
        sub_filter 'property="og:url" content="/"' 'property="og:url" content="https://$host$page_path"';
        sub_filter 'name="twitter:url" content="/"' 'name="twitter:url" content="https://$host$page_path"';
        sub_filter 'rel="canonical" href="/"' 'rel="canonical" href="https://$host$page_path"';
        sub_filter '"url": "/"' '"url": "https://$host/"';
    }

    # Health check
    location /health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
        include /etc/nginx/snippets/security-headers.conf;
        include /etc/nginx/snippets/frame-headers.conf;
    }
}
EOF

# Copy built frontend
COPY --from=builder /app/apps/web/build /usr/share/nginx/html
COPY --from=desktop-ota / /usr/share/nginx/html/desktop-ota/

# Verify build output
RUN ls -la /usr/share/nginx/html/

# The sub_filter rules above match the BUILT index.html as plain text. Vite
# rewrites that file (it resolves asset URLs and strips attributes), so a rule
# that no longer matches would silently bring back relative preview URLs and a
# canonical link of "/". Fail the image build instead. Greendesk ships its own
# small shell (greendesk.html), noindex and without preview tags.
ARG VITE_INSTANCE_ID
RUN case "$VITE_INSTANCE_ID" in greendesk*) exit 0 ;; esac; \
    for needle in 'content="/og-image.png"' 'property="og:url" content="/"' \
        'name="twitter:url" content="/"' 'rel="canonical" href="/"' '"url": "/"'; do \
        grep -qF "$needle" /usr/share/nginx/html/index.html \
            || { echo "index.html lost the sub_filter target: $needle"; exit 1; }; \
    done

# The commit this image was built from, served at /version.json. Kept last: the
# value changes with every build and would invalidate every layer after it.
ARG APP_COMMIT=
RUN printf '{"commit":"%s"}\n' "$APP_COMMIT" > /usr/share/nginx/html/version.json

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
