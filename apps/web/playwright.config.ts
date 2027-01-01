import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E config for apps/web.
 *
 * Tests live under `tests/e2e/` and run against a locally-started Vite dev
 * server (spawned by `webServer` below). The API is expected to be running
 * on `localhost:3001` — tests that need API interaction will hit it directly;
 * tests that only need the auth UI + Keycloak redirect chain mock Keycloak
 * via `page.route()` and never touch a real IdP.
 *
 * Run:
 *   pnpm --filter @gruenerator/web test:e2e          # headless
 *   pnpm --filter @gruenerator/web test:e2e:headed   # with browser visible
 *   pnpm --filter @gruenerator/web test:e2e:ui       # interactive runner
 */
const PREVIEW = process.env.E2E_SERVE === 'preview';
const DEV_HARNESS_URL = 'http://localhost:3010';
const DEV_HARNESS_SPECS = /(notebook-card-click|kanban-drag)\.spec\.ts/;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',

  // Parallel runs inside a file; files run sequentially unless `workers > 1`.
  fullyParallel: true,

  // Fail the build if `test.only` is left in source.
  forbidOnly: !!process.env.CI,

  // Retry flaky tests in CI, fail fast locally.
  retries: process.env.CI ? 2 : 0,

  // One worker locally (fewer surprises with dev server); several in CI.
  workers: process.env.CI ? 4 : 1,

  // In CI one full app load against the Vite dev server (E2E_SERVE unset) already
  // costs most of the default 30 s: run 47702782135 (06.12.2026) measured a median of 20.5 s
  // and a p90 of 24.5 s per passing a11y test, each loading the app once. Every
  // test that loads it twice (settings over /start, the sites gate) timed out
  // in all three attempts while `page.goto` was still fetching modules — slow,
  // not hung. Locally a load takes a few seconds, so 30 s stays the limit there.
  timeout: process.env.CI ? 60_000 : 30_000,

  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],

  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // These harnesses are source-module pages (`/src/...` imports, no build
      // entry), so they can only be served by the dev server.
      testIgnore: PREVIEW ? DEV_HARNESS_SPECS : undefined,
    },
    ...(PREVIEW
      ? [
          {
            name: 'chromium-dev-harness',
            testMatch: DEV_HARNESS_SPECS,
            use: { ...devices['Desktop Chrome'], baseURL: DEV_HARNESS_URL },
          },
        ]
      : []),
  ],

  // Spawn the dev server before running tests. Set `reuseExistingServer` so
  // local dev workflows (`pnpm dev:web` already running) don't double-start.
  // `E2E_SERVE=preview` serves the production build (`apps/web/build`, built
  // beforehand with `VITE_E2E_AUTH_BYPASS=true` — the flag is inlined at build
  // time) via `vite preview` on port 3000. The a11y lane uses it: one app load
  // is a handful of chunks instead of ~2,000 dev-server modules. A second dev
  // server on 3010 (`VITE_DEV_PORT` moves its HMR port too) serves only the
  // harness project above, which loads a few modules, not the app.
  webServer: process.env.E2E_SKIP_SERVER
    ? undefined
    : [
        {
          command: PREVIEW ? 'pnpm exec vite preview' : 'pnpm dev',
          url: 'http://localhost:3000',
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          // In CI sichtbar: dort zeigt nur diese Ausgabe, ob Vite Abhängigkeiten
          // neu bündelt und offene Seiten neu lädt.
          stdout: process.env.CI ? 'pipe' : 'ignore',
          stderr: 'pipe',
        },
        ...(PREVIEW
          ? [
              {
                command: 'pnpm dev',
                url: DEV_HARNESS_URL,
                env: { VITE_DEV_PORT: '3010' },
                reuseExistingServer: !process.env.CI,
                timeout: 120_000,
                stdout: process.env.CI ? ('pipe' as const) : ('ignore' as const),
                stderr: 'pipe' as const,
              },
            ]
          : []),
      ],
});
