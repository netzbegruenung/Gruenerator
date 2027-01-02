import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

import { desktopPublicFilesPlugin } from './desktopPublicFilesPlugin';
import { vorlagenMockPlugin } from './devMocks/vorlagenMock';
import { wissenMockPlugin } from './devMocks/wissenMock';
import { precompressPlugin } from './precompressPlugin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Detect Tauri build environment - set by Tauri CLI during builds
const isTauri = process.env.TAURI_ENV_PLATFORM !== undefined;

// Native app detection (Tauri desktop)
const isNativeBuild = isTauri;

// Tauri packages that need stubs when running in web context
const tauriPackages = [
  '@tauri-apps/api',
  '@tauri-apps/api/app',
  '@tauri-apps/api/path',
  '@tauri-apps/api/window',
  '@tauri-apps/plugin-fs',
  '@tauri-apps/plugin-opener',
  '@tauri-apps/plugin-shell',
  '@tauri-apps/plugin-updater',
  '@tauri-apps/plugin-process',
];

// Build-only plugin: inject <link rel="preload"> for the fonts on the
// LCP critical path so the browser starts fetching them in parallel with
// CSS parsing instead of after it. Chrome DevTools traces showed
// Raleway-SemiBold (heading font, where the LCP text element renders) was
// the last node in the critical chain at ~3.3s. Asset filenames are
// content-hashed, so the plugin resolves the actual emitted filename from
// the build bundle at HTML-emit time rather than hardcoding a hash.
function preloadFontsPlugin(): Plugin {
  const TARGETS = [
    { pattern: /^assets\/fonts\/Raleway-SemiBold-latin-.+\.woff2$/, type: 'font/woff2' },
    { pattern: /^assets\/fonts\/PTSans-Regular-latin-.+\.woff2$/, type: 'font/woff2' },
  ];
  return {
    name: 'preload-critical-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        const tags: string[] = [];
        for (const { pattern, type } of TARGETS) {
          const match = Object.keys(bundle).find((name) => pattern.test(name));
          if (!match) continue;
          tags.push(`<link rel="preload" as="font" type="${type}" href="/${match}" crossorigin>`);
        }
        if (tags.length === 0) return html;
        return html.replace('</head>', `    ${tags.join('\n    ')}\n  </head>`);
      },
    },
  };
}

// The global stylesheet must not block the first paint (#5891): index.html
// carries a static app shell and the terms banner, both styled inline, which
// can paint as soon as the HTML arrives. A render-blocking <link> held them
// back until the 600 KB stylesheet had downloaded, and on Slow 4G it competes
// with the entry chunks for bandwidth. So the entry stylesheet becomes
// preload (high priority) + media="print" (non-blocking), and src/index.tsx
// waits for it and switches it to media="all" BEFORE React renders. The app
// itself therefore never paints unstyled, exactly as before.
// The data-app-css attribute is the contract between this plugin and
// src/index.tsx.
function nonBlockingEntryCssPlugin(): Plugin {
  const STYLESHEET = /<link rel="stylesheet"[^>]*href="(\/assets\/css\/[^"]+\.css)"[^>]*>/g;
  return {
    name: 'non-blocking-entry-css',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        // One stylesheet per CSS-carrying chunk of the static closure: one
        // with the merged boot chunks, three with natural splitting.
        let found = 0;
        const out = html.replace(STYLESHEET, (_link, href: string) => {
          found += 1;
          return [
            `<link rel="preload" as="style" crossorigin href="${href}">`,
            `<link rel="stylesheet" crossorigin href="${href}" media="print" data-app-css>`,
            `<noscript><link rel="stylesheet" crossorigin href="${href}"></noscript>`,
          ].join('\n    ');
        });
        if (found === 0) {
          throw new Error('non-blocking-entry-css: no entry stylesheet found in index.html');
        }
        return out;
      },
    },
  };
}

// Chunks and stylesheets of the first page, requested next to the boot bundle
// instead of after it has run (#5891). The inline script at the end of index.html
// picks the route; this fills in the built file names.
const PRELOADED_ROUTES = {
  '/': ['src/components/pages/Startseite/Home.tsx'],
  '/login': ['src/features/auth/pages/LoginPage.tsx'],
  // Both chunks the route asks for, see StartPage in src/config/routes.ts.
  '/start': ['src/features/workplace/StartPage.tsx', 'src/features/workplace/tabs/ArbeitenTab.tsx'],
};
function routePreloadPlugin(): Plugin {
  const TOKEN = '/* route-assets */ {}';
  return {
    name: 'route-preload',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const chunks = Object.values(ctx.bundle ?? {}).filter((file) => file.type === 'chunk');
        const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
        const addClosure = (fileName: string, into: Set<string>) => {
          if (into.has(fileName)) return;
          into.add(fileName);
          for (const imported of byName.get(fileName)?.imports ?? []) addClosure(imported, into);
        };
        const boot = new Set<string>();
        for (const chunk of chunks) if (chunk.isEntry) addClosure(chunk.fileName, boot);

        const assets = Object.fromEntries(
          Object.entries(PRELOADED_ROUTES).map(([route, sources]) => {
            const closure = new Set<string>();
            for (const source of sources) {
              const id = path.resolve(__dirname, source);
              const page = chunks.find((chunk) => chunk.moduleIds.includes(id));
              if (!page) throw new Error(`route-preload: ${source} is not in the bundle`);
              addClosure(page.fileName, closure);
            }
            const files = [...closure].filter((file) => !boot.has(file));
            const css = files.flatMap((file) => [
              ...(byName.get(file)?.viteMetadata?.importedCss ?? []),
            ]);
            return [route, [...new Set([...css, ...files])].map((file) => `/${file}`)];
          })
        );
        if (!html.includes(TOKEN)) throw new Error('route-preload: token missing in index.html');
        return html.replace(TOKEN, () => JSON.stringify(assets));
      },
    },
  };
}

// Plugin to provide stub modules for Tauri packages in web context
function tauriStubPlugin(): Plugin {
  return {
    name: 'tauri-stub',
    enforce: 'pre',
    resolveId(id) {
      if (tauriPackages.some((pkg) => id === pkg || id.startsWith(pkg + '/'))) {
        return `\0tauri-stub:${id}`;
      }
      return null;
    },
    load(id) {
      if (id.startsWith('\0tauri-stub:')) {
        // Return empty stub module - actual Tauri imports are guarded by isDesktopApp() checks
        return `export default {};
export const check = () => Promise.resolve(null);
export const getVersion = () => Promise.resolve("web");
export const relaunch = () => Promise.resolve();
export const invoke = () => Promise.resolve(null);
export const listen = () => Promise.resolve(() => {});
export const addPluginListener = () => Promise.resolve({ unregister: () => Promise.resolve() });
export class Resource { close() {} }
export const writeFile = () => Promise.resolve();
`;
      }
      return null;
    },
  };
}

/**
 * The MCP sharepic widget (`src/mcp-widget/sharepicWidget.ts`) is built in a
 * second pass (`MCP_WIDGET_BUILD=1`, see the `build` script; the desktop app runs
 * `build:app` without it) into the same `build/`, not as a second input of the app build: the `$initial` chunk groups
 * below take every entry's static closure, so a second entry would land in
 * `boot-app` — next to `src/index.tsx` — and loading it would boot the whole
 * app inside the MCP host's sandbox.
 *
 * Its hashed file name is unknown to the API's `ui://` shell, so the pass writes
 * `mcp/sharepic-widget.json` (`{ "entry": "/assets/js/…" }`), which nginx serves
 * uncached with CORS for the MCP sandboxes (apps/web/Dockerfile).
 */
const isMcpWidgetBuild = process.env.MCP_WIDGET_BUILD === '1';
const MCP_WIDGET_ENTRY = 'mcp-sharepic';
function mcpWidgetManifestPlugin(): Plugin {
  return {
    name: 'mcp-widget-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const entry = Object.values(bundle).find(
        (file) => file.type === 'chunk' && file.isEntry && file.name === MCP_WIDGET_ENTRY
      );
      if (!entry) this.error(`entry "${MCP_WIDGET_ENTRY}" missing from the bundle`);
      this.emitFile({
        type: 'asset',
        fileName: 'mcp/sharepic-widget.json',
        source: JSON.stringify({ entry: `/${entry.fileName}` }),
      });
    },
  };
}

// index.html is full of Grünerator: meta tags, terms banner, splash logo.
// Greendesk swaps in its own small shell instead of patching each of them.
function greendeskHtmlPlugin(): Plugin {
  return {
    name: 'greendesk-html',
    transformIndexHtml: {
      order: 'pre',
      handler: () => fs.readFileSync(path.resolve(__dirname, 'greendesk.html'), 'utf8'),
    },
  };
}

export default defineConfig(({ command }) => ({
  // Always use an absolute base. The Tauri webview serves the bundle from the
  // `tauri://localhost/` origin, so absolute `/assets/...` URLs resolve
  // correctly regardless of route depth. A relative base (`./`) only works at
  // the root route — on a deeper route like `/docs/:id` the webview resolves
  // `./assets/...` against `/docs/`, hits the SPA index.html fallback, and the
  // main stylesheet/chunks fail to load (symptom: docs editor renders as a
  // blank white page).
  base: '/',
  plugins: [
    ...(process.env.VITE_INSTANCE_ID?.startsWith('greendesk')
      ? [greendeskHtmlPlugin()]
      : isNativeBuild || isMcpWidgetBuild
        ? []
        : [routePreloadPlugin()]),
    // Only use Tauri stub plugin when NOT in Tauri context
    ...(!isTauri ? [tauriStubPlugin()] : []),
    preloadFontsPlugin(),
    nonBlockingEntryCssPlugin(),
    ...(isMcpWidgetBuild ? [mcpWidgetManifestPlugin()] : []),
    ...(isNativeBuild ? [desktopPublicFilesPlugin()] : []),
    precompressPlugin({ disabled: isNativeBuild || process.env.VITE_PRECOMPRESS === '0' }),
    react({ jsxRuntime: 'automatic' }),
    ...(command === 'build' ? [babel({ presets: [reactCompilerPreset()] })] : []),
    tailwindcss(),
    ...(process.env.DEV_MOCK_VORLAGEN === 'true' ? [vorlagenMockPlugin()] : []),
    ...(process.env.DEV_MOCK_WISSEN === 'true' ? [wissenMockPlugin()] : []),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '~': path.resolve(__dirname, './'),
      // The notebook cover images sit at packages/shared/**assets**/, NOT under
      // src/ — they are shipped files, not compiled sources, and Metro resolves
      // them through the package's `"./assets/*"` export. Web bypasses that
      // export map via the bare alias below, which would rewrite them to
      // packages/shared/**src**/assets/… and fail the build with
      //   "ENOENT: … packages/shared/src/assets/notebook-covers/hessen.webp".
      // Listed before the bare alias, per the ordering rule spelled out for the
      // contracts subpath further down.
      '@gruenerator/shared/assets': path.resolve(__dirname, '../../packages/shared/assets'),
      '@gruenerator/shared': path.resolve(__dirname, '../../packages/shared/src'),
      '@gruenerator/chat': path.resolve(__dirname, '../../packages/chat/src'),
      '@gruenerator/voice': path.resolve(__dirname, '../../packages/voice/src'),
      '@gruenerator/sites': path.resolve(__dirname, '../../packages/sites/src'),
      // Before the package itself, whose alias would look for the fonts under src.
      '@gruenerator/sites-design/fonts': path.resolve(
        __dirname,
        '../../packages/sites-design/assets/fonts'
      ),
      '@gruenerator/sites-design': path.resolve(__dirname, '../../packages/sites-design/src'),
      // @gruenerator/contracts is imported transitively from within the
      // @gruenerator/shared alias path (e.g. shared/api/contractsClient.ts
      // imports notebookContract from @gruenerator/contracts). Vite's alias
      // system doesn't cascade through workspace deps — any package aliased
      // to src/ must have ALL its workspace-package imports explicitly
      // aliased too, otherwise Rolldown's resolver can't find the source.
      // This surfaced in CI as:
      //   "Rolldown failed to resolve import '@gruenerator/contracts'
      //    from packages/shared/src/api/contractsClient.ts"
      // Subpath export must be listed BEFORE the bare alias — the bare
      // src/ mapping would otherwise resolve it to a nonexistent path.
      '@gruenerator/contracts/sites-richtext': path.resolve(
        __dirname,
        '../../packages/contracts/src/richtext/index.ts'
      ),
      '@gruenerator/contracts/presentations-richtext': path.resolve(
        __dirname,
        '../../packages/contracts/src/richtext/slideBody.ts'
      ),
      '@gruenerator/contracts/presentations-ops': path.resolve(
        __dirname,
        '../../packages/contracts/src/richtext/presentationDoc.ts'
      ),
      '@gruenerator/contracts/site-markdown': path.resolve(
        __dirname,
        '../../packages/contracts/src/richtext/siteMarkdown.ts'
      ),
      '@gruenerator/contracts/site-ydoc': path.resolve(
        __dirname,
        '../../packages/contracts/src/richtext/siteDoc.ts'
      ),
      '@gruenerator/contracts/brand': path.resolve(
        __dirname,
        '../../packages/contracts/src/brand/grueneBrand.ts'
      ),
      '@gruenerator/contracts/slides': path.resolve(
        __dirname,
        '../../packages/contracts/src/slides/index.ts'
      ),
      '@gruenerator/contracts/pdf-editor-ydoc': path.resolve(
        __dirname,
        '../../packages/contracts/src/pdfEditorYdoc.ts'
      ),
      '@gruenerator/contracts': path.resolve(__dirname, '../../packages/contracts/src'),
      // @gruenerator/core is imported transitively from the @gruenerator/shared
      // alias (shared/avatar + shared/models re-export from @gruenerator/core).
      // Same cascade rule as contracts above — alias it to src or Rolldown fails:
      //   "Rolldown failed to resolve import '@gruenerator/core/models'
      //    from packages/shared/src/models/index.ts".
      '@gruenerator/core': path.resolve(__dirname, '../../packages/core/src'),
      // @gruenerator/query is imported transitively from the @gruenerator/shared
      // alias (shared/utils/textNormalization + shared/search/{filters,vector}
      // re-export from @gruenerator/query/*). Same cascade rule as core above —
      // alias it to src or Rolldown fails:
      //   "Rolldown failed to resolve import '@gruenerator/query/text'
      //    from packages/shared/src/utils/textNormalization.ts".
      '@gruenerator/query': path.resolve(__dirname, '../../packages/query/src'),
    },
    // React MUST be deduped to a single physical copy. pnpm installs several
    // react versions (root 19.2.6, plus 19.2.3/19.2.4 nested under deps like
    // @tanstack/react-query); without dedupe, Rolldown links TWO Reacts into
    // the bundle. The second copy's dispatcher (ReactCurrentDispatcher.current)
    // is null, so the first hook call from a component that imported it —
    // QueryClientProvider's useEffect — throws "Cannot read properties of null
    // (reading 'useEffect')" and white-screens the whole app.
    // We CANNOT pin react via root pnpm.overrides (that forces mobile off its
    // Expo-locked react and breaks the RN renderer — see CLAUDE.md), so the
    // web bundle dedupes here instead.
    //
    // @assistant-ui/* MUST be deduped for the same reason: the runtime provider
    // (AuiProvider, lazy-loaded from @gruenerator/chat) and the thread-list
    // primitives are pulled through different entry points (workspace src via the
    // alias above vs. Vite's prebundled .vite/deps). Without dedupe they resolve
    // to TWO physical instances of the same version, so the React context set by
    // one is invisible to the other — "requires an AuiProvider" on /workplace
    // even though the provider is mounted above the consumer.
    //
    // Same class of bug for radix-ui: apps/web, packages/ui and packages/chat
    // import the unified `radix-ui` meta-package, while other consumers import
    // the individual `@radix-ui/react-*` packages directly. `radix-ui`
    // re-exports those same packages rather than bundling them, but Rolldown
    // still treats the two import specifiers as separate module-graph entries
    // and can link two physical copies — so a `<Tooltip.Root>` created via one
    // copy is invisible to a `<Tooltip.Trigger>` rendered via the other
    // ("`TooltipTrigger` must be used within `Tooltip`" crashing the docs
    // editor's selection toolbar, #2385).
    //
    // The individual `@radix-ui/react-*` entries that fixed #2385 are gone on
    // purpose: BlockNote no longer imports radix, and dedupe resolves a package
    // from the root, i.e. whatever copy the linker hoisted there. The Docker
    // build (isolated + shamefully-hoist) hoisted an older react-popover pulled
    // in by another dependency (Excalidraw; @univerjs/design pulls one too), so `radix-ui`'s Popover ran on a second DismissableLayer
    // that the Sheet's modal layer stack doesn't know — every popover inside a
    // Sheet (the board card's date picker) inherited `pointer-events: none`.
    //
    // @base-ui/react carries the same hazard as of BlockNote 0.53.0, which
    // rebuilt @blocknote/shadcn on base-ui instead of radix: packages/ui and
    // @blocknote/shadcn now both pull it, and a split context would break the
    // docs editor's toolbar the same way.
    dedupe: [
      'react',
      'react-dom',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'd3-path',
      '@assistant-ui/react',
      '@assistant-ui/tap',
      '@assistant-ui/core',
      'radix-ui',
      '@base-ui/react',
    ],
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      '@tanstack/react-query',
      'zustand',
      'axios',
      'uuid',
      'dompurify',
      'file-saver',
      'prop-types',
      '@tiptap/react',
      '@tiptap/core',
      // '@tiptap/pm' has no root export since 3.26 — pre-bundling the meta
      // package crashes the dev server; the subpath imports resolve fine.
      '@tiptap/static-renderer',
      '@assistant-ui/react',
      'recharts',
      'motion',
      'motion/react',
      'react-markdown',
      'lucide-react',
    ],
    // Keep heavy/native-binary deps out of prebundling — they handle their
    // own ESM and break esbuild's transformer.
    exclude: ['pyodide'],
    rolldownOptions: {
      transform: {
        define: {},
      },
      treeshake: true,
    },
  },
  build: {
    // Use compatible targets for native WebViews (Chrome=Edge WebView2, Safari=WKWebView)
    target: isNativeBuild ? ['chrome105', 'safari15'] : ['es2022', 'safari15'],
    // `'hidden'` still EMITS the .map files — it only drops the
    // `//# sourceMappingURL=` comment, so `<chunk>.js.map` stayed fetchable by
    // guessing the URL and served the whole frontend source (reported
    // 30.07.2026). Nothing consumes them: Sentry is wired at runtime
    // (@sentry/react) but no upload step (@sentry/vite-plugin / sentry-cli)
    // ever existed. Opt back in via VITE_SOURCEMAP=1 for a local perf/debug
    // build — and only together with an upload+delete step if it ever ships.
    sourcemap: process.env.VITE_SOURCEMAP === '1' ? 'hidden' : false,
    // CSS IS code-split per chunk. Combined with the natural JS splitting below
    // (only `vendor-react` is forced), each lazy route's CSS rides with its own
    // async chunk — the homepage eager-links ONLY the global `index.css`, not
    // the blocknote/editor CSS it never uses.
    //
    // This was unsafe before because canvas-editor had an internal sidebar↔configs
    // module-init cycle that crashed under natural splitting; that cycle is now
    // broken at the source (presentation tokens moved to a leaf module), so
    // per-chunk CSS is safe. Rollback: `VITE_SINGLE_BUNDLE=1` ships one bundle.
    cssCodeSplit: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 300,
    outDir: 'build',
    reportCompressedSize: false,
    // Vite's default modulePreload emits <link rel="modulepreload"> for the
    // entry's STATIC graph only; dynamic imports are never preloaded, so lazy
    // vendor chunks (blocknote export, canvas editor, ...) stay on demand and no
    // filtering is needed. (A `resolveDependencies` filter on `vendor-*` /
    // `pkg-canvas-editor` used to sit here; those chunk names no longer exist.)
    modulePreload: { polyfill: true },
    cssMinify: true,
    // The widget pass adds to the app build; it must neither wipe nor re-copy it.
    emptyOutDir: !isMcpWidgetBuild,
    copyPublicDir: !isMcpWidgetBuild,
    rolldownOptions: {
      treeshake: true,
      ...(isMcpWidgetBuild && {
        input: {
          [MCP_WIDGET_ENTRY]: path.resolve(__dirname, 'src/mcp-widget/sharepicWidget.ts'),
        },
      }),
      output: {
        // Filenames are `<sanitized-name>-[hash]` — a HYPHEN before the hash and
        // NO dots in the name part. Reason: the system nginx security filter
        // (blocked-paths-regex, case-insensitive `\.sh|\.env|\.conf|\.log|…`,
        // unanchored) 404s any path containing a `.<blockedExt>` segment. Two
        // ways a build asset could trip it: (1) a content hash starting with a
        // blocked ext after a dot — e.g. `index.sHm9A0Iy.css` matched `.sh`; and
        // (2) a chunk NAME containing a dotted ext — e.g. the canvas-editor
        // `dreizeilen_full.config-….js` matched `.conf`. Using a hyphen before
        // the hash kills (1); replacing dots in the name kills (2). Net: the
        // only dot left in any emitted filename is the real extension (.js/.css/
        // …), none of which are blocked. Verified post-build by running the exact
        // regex over every emitted filename (must be zero matches).
        entryFileNames: (chunk) => `assets/js/${chunk.name.replace(/\./g, '-')}-[hash].js`,
        chunkFileNames: (chunk) => `assets/js/${chunk.name.replace(/\./g, '-')}-[hash].js`,
        assetFileNames(assetInfo) {
          const name = assetInfo.names?.[0] || '';
          // base = name without its final extension, with any remaining dots
          // replaced by hyphens. `[extname]` re-appends the real extension.
          const base = name.replace(/\.[^.]+$/, '').replace(/\./g, '-') || 'asset';
          if (name.endsWith('.jsx') || name.endsWith('.tsx')) {
            return `assets/js/${base}-[hash].js`;
          }
          const ext = name.split('.').pop() || '';
          if (/png|jpe?g|svg|gif|tiff|bmp|ico|webp/i.test(ext)) {
            return `assets/images/${base}-[hash][extname]`;
          }
          if (/css/i.test(ext)) {
            return `assets/css/${base}-[hash][extname]`;
          }
          if (/woff2?|ttf|eot/i.test(ext)) {
            return `assets/fonts/${base}-[hash][extname]`;
          }
          return `assets/${base}-[hash][extname]`;
        },
        // NATURAL code-splitting plus three groups: `vendor-react` and, for the
        // entry's static closure, `boot-vendor` / `boot-app` (see below).
        // Everything else (app code, workspace packages, node_modules) is split
        // by Rolldown's own reachability analysis, so a library reached only via
        // a lazy() route lands in that route's async chunk — and so does its CSS
        // (cssCodeSplit:true above). This is what keeps blocknote/etc.
        // CSS off the homepage's eager path.
        //
        // Why only `vendor-react`: the historical prod crashes were a cross-chunk
        // module-init CYCLE where a chunk importing React initialized before the
        // chunk holding React-DOM/react-query, so `React` was null → "Cannot read
        // properties of null (reading 'useEffect')". Pinning the ENTIRE React
        // runtime — react, react-dom, scheduler, use-sync-external-store AND
        // @tanstack/react-query — into one eager chunk means no async
        // chunk can ever see a half-initialized React. react-query MUST stay
        // here. (@tanstack/react-table is NOT pinned: its only importer is the
        // admin users tab, so it follows that lazy route.)
        //
        // `boot-vendor` / `boot-app` collapse the entry's static closure (the
        // `$initial` tag: modules reachable from the entry through static
        // imports only) into a few files instead of ~270 tiny ones — every file
        // before first paint costs a request, a compression context and parse
        // overhead. Lazy-only modules are never tagged `$initial`, so nothing
        // heavy moves into the boot path. `boot-app` takes the entry module too: Rolldown then
        // emits one chunk named after the entry (`index-*.js`) that keeps
        // `isEntry` in the manifest. Excluding src/index.tsx would add a fifth
        // boot file for the same bytes (measured, #5891).
        //
        // The previous design ALSO used a catch-all `vendor` chunk + named heavy
        // leaf groups to tame the auto-splitter. That was only needed because
        // canvas-editor had an internal sidebar↔configs init cycle that the
        // auto-splitter exposed across chunks. That cycle is now broken at the
        // source (presentation tokens extracted to a leaf module; the two
        // ineffective internal dynamic imports made static), so natural splitting
        // is cycle-free and the manual groups are no longer required.
        //
        // Validate any change with a browser smoke test (load the app + each
        // heavy route, force-import the lazy chunks, assert no console init
        // error). Rollback: `VITE_SINGLE_BUNDLE=1` ships one bundle.
        // The widget pass has no boot path to collapse: natural splitting only.
        ...(isMcpWidgetBuild
          ? {}
          : process.env.VITE_SINGLE_BUNDLE === '1'
            ? { codeSplitting: false }
            : {
                advancedChunks: {
                  groups: [
                    {
                      name: 'vendor-react',
                      // react-dom/server is excluded: it's a leaf only reached via a
                      // dynamic import (canvas IllustrationPrimitive), so pinning it
                      // here would ship it eagerly on every page.
                      test: /[\\/]node_modules[\\/](react|react-dom(?![\\/](server|cjs[\\/]react-dom-server))|scheduler|use-sync-external-store|@tanstack[\\/](react-query|query-core))[\\/]/,
                      priority: 100,
                    },
                    {
                      name: 'boot-vendor',
                      tags: ['$initial'],
                      test: /[\\/]node_modules[\\/]/,
                      priority: 50,
                    },
                    {
                      name: 'boot-app',
                      tags: ['$initial'],
                      priority: 40,
                    },
                  ],
                },
              }),
      },
    },
  },
  server: {
    // VITE_DEV_PORT lets a second checkout/worktree run its dev server next to
    // the default one on 3000 (HMR must follow, see below).
    port: Number(process.env.VITE_DEV_PORT ?? 3000),
    strictPort: true, // Native apps expect exact port - fail if unavailable
    open: command === 'serve' && !isNativeBuild, // Don't auto-open browser for native app dev
    watch: {
      usePolling: true,
      ignored: [
        // Ignore external node_modules but allow workspace packages (symlinked by pnpm)
        '**/node_modules/.pnpm/**',
        '**/node_modules/.vite/**',
        '**/node_modules/.cache/**',
        '**/dist/**',
        '**/build/**',
        '**/.git/**',
        '**/coverage/**',
        '**/.nyc_output/**',
        '**/tmp/**',
        '**/temp/**',
      ],
    },
    hmr: {
      host: 'localhost',
      port: Number(process.env.VITE_DEV_PORT ?? 3000),
      overlay: false,
    },
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API || 'http://localhost:3001',
        changeOrigin: true,
        ws: true,
        ...(process.env.VITE_E2E_AUTH_BYPASS === 'true' && {
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('x-dev-auth-bypass', process.env.VITE_DEV_AUTH_BYPASS_TOKEN || '');
              // On a non-default VITE_DEV_PORT the backend's CORS allowlist
              // doesn't know this origin — present as the canonical dev origin.
              if (process.env.VITE_DEV_PORT) {
                proxyReq.setHeader('origin', 'http://localhost:3000');
              }
            });
            // `/api/voice/realtime` is an upgrade, which `resolveUpgradeAuth`
            // authenticates by query parameter only — the header above never
            // reaches it.
            proxy.on('proxyReqWs', (proxyReq) => {
              const token = encodeURIComponent(process.env.VITE_DEV_AUTH_BYPASS_TOKEN || '');
              proxyReq.path += `${proxyReq.path.includes('?') ? '&' : '?'}dev_auth_token=${token}`;
            });
          },
        }),
      },
      // Hocuspocus, mirroring nginx's `/ws` in prod. With the bypass on, the
      // upgrade carries the same header as `/api` so the bypass user can open
      // its own private documents.
      '/ws': {
        target: process.env.VITE_DEV_HOCUSPOCUS || 'ws://localhost:1240',
        ws: true,
        rewrite: (path) => path.replace(/^\/ws/, '') || '/',
        ...(process.env.VITE_E2E_AUTH_BYPASS === 'true' && {
          configure: (proxy) => {
            proxy.on('proxyReqWs', (proxyReq) => {
              proxyReq.setHeader('x-dev-auth-bypass', process.env.VITE_DEV_AUTH_BYPASS_TOKEN || '');
            });
          },
        }),
      },
      // Video editor (/studio/videoeditor), mirroring nginx's
      // `/videoeditor/app/` in prod. The app lives in the private
      // gruenerator-videoeditor repo; run its dev server (`npm run dev`, :3020)
      // next to this one. `ws` carries its HMR socket through.
      '/videoeditor/app': {
        target: process.env.VITE_DEV_VIDEOEDITOR || 'http://localhost:3020',
        ws: true,
      },
    },
  },
  // `vite preview` serves the production build (apps/web/build). It does not
  // inherit `server.proxy`, so mirror the /api proxy here. Lets the bundle
  // smoke test (load the built app, assert no chunk init-cycle console errors)
  // run against a real backend. `VITE_PREVIEW_API` overrides the target so the
  // build can be pointed at the test/beta API instead of a local one.
  preview: {
    port: 3000,
    proxy: {
      '/api': {
        target: process.env.VITE_PREVIEW_API || 'http://localhost:3001',
        changeOrigin: true,
        ws: true,
        // Mirror the dev-server bypass so a local preview (bundle smoke test /
        // prod-build debugging) can authenticate against the local backend.
        // The origin rewrite keeps the backend's CORS allowlist happy when the
        // preview runs on a non-3000 port (only localhost:3000 is allowlisted).
        ...(process.env.VITE_E2E_AUTH_BYPASS === 'true' && {
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('x-dev-auth-bypass', process.env.VITE_DEV_AUTH_BYPASS_TOKEN || '');
              proxyReq.setHeader('origin', 'http://localhost:3000');
            });
          },
        }),
      },
      // Same /ws entry as the dev server, otherwise a preview loses collab.
      '/ws': {
        target: process.env.VITE_DEV_HOCUSPOCUS || 'ws://localhost:1240',
        ws: true,
        rewrite: (path) => path.replace(/^\/ws/, '') || '/',
        ...(process.env.VITE_E2E_AUTH_BYPASS === 'true' && {
          configure: (proxy) => {
            proxy.on('proxyReqWs', (proxyReq) => {
              proxyReq.setHeader('x-dev-auth-bypass', process.env.VITE_DEV_AUTH_BYPASS_TOKEN || '');
            });
          },
        }),
      },
    },
  },
}));
