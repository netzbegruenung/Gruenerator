# Render-Benchmark für animierte Reels — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Instanz-Admin startet unter `/admin/render-benchmark` einen HyperFrames-Test-Render auf dem Server und sieht Gesamtzeit, Zeit je Phase und Hardware.

**Architecture:** Die API legt Jobs in eine Redis-Warteschlange. Ein neuer Workspace-Dienst `services/reel-render` (eigenes Image mit Chromium, ffmpeg und HyperFrames-CLI) holt sie ab, rendert eine mitgelieferte Test-Komposition und schreibt Fortschritt und Phasen zurück nach Redis. Die Admin-Seite liest das per ts-rest und fragt alle 2 s nach.

**Tech Stack:** ts-rest + Zod (`@gruenerator/contracts`), Express 5 (`apps/api`), `redis@^6` (wie `apps/api`), `hyperframes@0.10.18` (CLI), Node 22, React 19 + TanStack Query (`apps/web`), GitHub Actions `build-images.yml`, Salt (externes Repo).

**Spec:** `docs/superpowers/specs/2026-12-07-reel-render-benchmark-design.md`

## Global Constraints

- HyperFrames ist exakt auf `0.10.18` gepinnt, keine Caret-Version.
- GSAP wird lokal aus `node_modules` bzw. einer Fixture-Datei geladen, nie vom CDN. Die Komposition lädt nichts aus dem Netz.
- Testclip und Komposition liegen im Image. Der Clip wird beim Image-Bau synthetisch mit ffmpeg erzeugt, es gibt kein fremdes Videomaterial im Repo.
- Es gehen keine Daten an HeyGen: Telemetrie der CLI ist aus (der Schalter wird in Task 3 aus `hyperframes --help` bzw. der Paketdoku ermittelt und im Dockerfile als ENV gesetzt).
- Redis-Keys sind F0: `reel-render:queue`, `reel-render:job:<id>`, `reel-render:history`, `reel-render:heartbeat`, `reel-render:active`.
- Job-TTL 30 Tage, Verlauf die letzten 20 Läufe, Heartbeat-TTL 60 s, aktive Sperre `reel-render:active` mit TTL 1800 s.
- Es läuft immer nur ein Benchmark gleichzeitig. Ein zweiter Start bekommt 409.
- Länge `durationSeconds ∈ {15, 60}`, Worker `'auto' | 1 | 2 | 4 | 8`.
- Admin-Id und Pfad `render-benchmark` (`/admin/render-benchmark`), Gruppe `werkzeuge`. UI-Texte auf Deutsch, GitHub-Texte auf Englisch.
- Nur Instanz-Admins: `requireAuth` am Prefix `/api/auth/admin/render-benchmark` (routes.ts), jeder Handler prüft `requireInstanceAdmin`.

## Review Focus

1. **Worker nicht da:** Ohne Heartbeat antwortet `start` mit 503 „Render-Worker nicht erreichbar“, und die Seite zeigt den Hinweis statt des Knopfs. Es bleibt kein Job in der Warteschlange liegen (Test in Task 2).
2. **Worker stirbt mitten im Render:** Der Job bleibt sonst ewig auf `running`. Fehlt beim `get` eines laufenden Jobs die Sperre `reel-render:active`, wird der Job als `failed` mit „Worker abgebrochen“ gemeldet (Test in Task 2). Der Worker markiert beim Start einen eigenen verwaisten Job als failed (Test in Task 3).
3. **Render scheitert (Exit ≠ 0):** Status `failed`, `error` enthält die letzten 20 Zeilen stderr, die Sperre wird freigegeben (Test in Task 3).
4. **Unbekannte oder fehlende Phasen in der CLI-Ausgabe:** Der Parser überspringt unbekannte Phasen und wirft nicht, `phases` darf leer sein (Test in Task 3).
5. **Zwei Admins drücken gleichzeitig:** Genau einer bekommt die Id, der andere 409 (Test in Task 2, `SET NX`).

---

### Task 1: Contract und Schemas

**Files:**
- Create: `packages/contracts/src/schemas/adminRenderBenchmark.ts`
- Create: `packages/contracts/src/contracts/adminRenderBenchmarkContract.ts`
- Create: `packages/contracts/src/schemas/adminRenderBenchmark.vitest.ts`
- Modify: `packages/contracts/src/contracts/index.ts` (Export neben `adminReportsContract`, Zeile ~69)
- Modify: `packages/contracts/src/index.ts` (Contract-Export ~Zeile 86, `export * from './schemas/adminRenderBenchmark.js'` ~Zeile 224)
- Modify: `packages/shared/src/api/contractsClient.ts` (~Zeile 283: `adminRenderBenchmark: { contract: 'adminRenderBenchmarkContract', opts: 'plain' }`)

**Interfaces:**
- Produces (Schemas, Typen per `z.infer`):
  - `renderBenchmarkStatusSchema = z.enum(['queued','running','completed','failed'])`
  - `renderBenchmarkPhaseSchema = z.enum(['compile','extract','audio','probe','setup','capture','encode','assemble'])`
  - `renderBenchmarkWorkersSchema = z.union([z.literal('auto'), z.literal(1), z.literal(2), z.literal(4), z.literal(8)])`
  - `renderBenchmarkStartBodySchema = z.object({ durationSeconds: z.union([z.literal(15), z.literal(60)]), workers: renderBenchmarkWorkersSchema })`
  - `renderBenchmarkHardwareSchema = z.object({ cpus: z.number().int(), memBytes: z.number(), cpuQuota: z.number().nullable(), memLimitBytes: z.number().nullable(), gpu: z.enum(['hardware','software','unknown']) })`
  - `renderBenchmarkJobSchema = z.object({ id: z.string().uuid(), status, durationSeconds, workers, progressPct: z.number().min(0).max(100), phases: z.array(z.object({ phase: renderBenchmarkPhaseSchema, seconds: z.number() })), totalSeconds: z.number().nullable(), hardware: renderBenchmarkHardwareSchema.nullable(), error: z.string().nullable(), createdAt: z.string(), startedAt: z.string().nullable(), finishedAt: z.string().nullable() })`
  - `renderBenchmarkListResponseSchema = z.object({ workerAlive: z.boolean(), jobs: z.array(renderBenchmarkJobSchema) })`
  - `renderBenchmarkErrorSchema = z.object({ success: z.literal(false), message: z.string() })`
  - `adminRenderBenchmarkContract` mit `list` (GET `/api/auth/admin/render-benchmark` → 200 List), `start` (POST `/api/auth/admin/render-benchmark` body StartBody → 200 `{ id }`, 409, 503), `get` (GET `/api/auth/admin/render-benchmark/:id` → 200 Job, 404); alle zusätzlich 401/403/500 mit `renderBenchmarkErrorSchema`, Aufbau wie `adminReportsContract.ts`.

- [ ] **Step 1: Failing test** `adminRenderBenchmark.vitest.ts`: `renderBenchmarkStartBodySchema.safeParse({durationSeconds: 30, workers: 'auto'}).success === false`; `{durationSeconds: 60, workers: 3}` → false; `{durationSeconds: 15, workers: 4}` → true; ein vollständiger Job mit `phases: [{phase:'capture', seconds: 483.9}]` parst; `phase: 'warp'` parst nicht.
- [ ] **Step 2:** `pnpm --filter @gruenerator/contracts exec vitest run src/schemas/adminRenderBenchmark.vitest.ts` → FAIL (Modul fehlt).
- [ ] **Step 3:** Schemas, Contract, Exporte und Client-Eintrag anlegen.
- [ ] **Step 4:** Test → PASS; `pnpm --filter @gruenerator/contracts exec tsc --noEmit` und `pnpm --filter @gruenerator/shared exec tsc --noEmit` grün.
- [ ] **Step 5: Commit** `feat(contracts): add admin render benchmark contract`

### Task 2: API — Warteschlange und Router

**Files:**
- Create: `apps/api/services/renderBenchmark/renderBenchmarkStore.ts`
- Create: `apps/api/services/renderBenchmark/renderBenchmarkStore.vitest.ts`
- Create: `apps/api/routes/admin/adminRenderBenchmarkContractRouter.ts`
- Modify: `apps/api/routes.ts` (Import + `mountAdminRenderBenchmarkContractRouter(app)` neben `mountAdminReportsContractRouter`; `app.use('/api/auth/admin/render-benchmark', requireAuth)` neben Zeile ~1092)

**Interfaces:**
- Consumes: Schemas/Contract aus Task 1; `redisClient` aus `apps/api/utils/redis/index.js`; `requireInstanceAdmin`, `getAuthedUser`, `logContractValidationError`, `createLogger` wie in `adminReportsContractRouter.ts`.
- Produces (Store, alle Redis-Zugriffe nur hier; nimmt den Client als Parameter, damit der Test einen Fake reicht):
  - `startBenchmark(redis, body: RenderBenchmarkStartBody): Promise<{ ok: true; id: string } | { ok: false; status: 409 | 503; message: string }>`. Reihenfolge: Heartbeat fehlt → 503 „Render-Worker nicht erreichbar.“; `SET reel-render:active <id> NX EX 1800` scheitert → 409 „Es läuft bereits ein Benchmark.“; sonst Job (`status: 'queued'`, `progressPct: 0`) als JSON nach `reel-render:job:<id>` mit `EX 2592000`, `LPUSH reel-render:history <id>` + `LTRIM 0 19`, `RPUSH reel-render:queue <id>`.
  - `getBenchmark(redis, id): Promise<RenderBenchmarkJob | null>`. Ist der Job `running` oder `queued` und `reel-render:active` ≠ id, wird `{status:'failed', error:'Worker abgebrochen.'}` zurückgegeben und gespeichert.
  - `listBenchmarks(redis): Promise<RenderBenchmarkListResponse>` aus `LRANGE reel-render:history 0 19` und `EXISTS reel-render:heartbeat`.
  - Router `adminRenderBenchmarkContractRouter` + `mountAdminRenderBenchmarkContractRouter(app: Application): void`, 403-Muster wie `adminReportsContractRouter.ts`, `get` ohne Treffer → 404 „Benchmark nicht gefunden.“

- [ ] **Step 1: Failing tests** im Store-Test mit einem In-Memory-Fake für `get/set(NX,EX)/exists/lPush/lTrim/rPush/lRange`:
  - `start ohne Heartbeat → 503, Warteschlange leer`
  - `start mit Heartbeat → ok, Job queued, Id in queue und history`
  - `zweiter start während aktiv → 409` (zwei `startBenchmark` per `Promise.all`, genau ein `ok`)
  - `history bleibt bei 20` (21 Läufe nacheinander, Sperre zwischendurch gelöscht)
  - `get eines running-Jobs ohne passende Sperre → failed 'Worker abgebrochen.'`
- [ ] **Step 2:** `cd apps/api && npx vitest run services/renderBenchmark/renderBenchmarkStore.vitest.ts` → FAIL.
- [ ] **Step 3:** Store und Router implementieren, in `routes.ts` mounten.
- [ ] **Step 4:** Test → PASS; `pnpm --filter @gruenerator/api exec tsc --noEmit` grün (bei OOM-Abbruch Exit-Code prüfen, nicht nur fehlende Ausgabe).
- [ ] **Step 5: Commit** `feat(api): queue admin render benchmarks in redis`

### Task 3: Worker-Dienst `services/reel-render`

**Files:**
- Create: `services/reel-render/package.json` (`@gruenerator/reel-render`, `"type": "module"`, deps `redis` in der Version von `apps/api`, `hyperframes` exakt `0.10.18`, `gsap` exakt die Version, die `hyperframes` erwartet; scripts `build` (tsc), `start`, `test`, `typecheck`, `lint`)
- Create: `services/reel-render/tsconfig.json`, `services/reel-render/eslint.config.js` (Vorbild `services/hocuspocus`)
- Create: `services/reel-render/src/cliOutput.ts` + `src/cliOutput.vitest.ts`
- Create: `services/reel-render/src/hardware.ts`
- Create: `services/reel-render/src/runJob.ts` + `src/runJob.vitest.ts`
- Create: `services/reel-render/src/main.ts`
- Create: `services/reel-render/fixture/index.html` (Test-Komposition: Bauchbinde 1–6 s, Zahl 12–18 s, Erklärgrafik 30–40 s, `<video src="assets/reel.mp4" data-has-audio="true">` als Basis, 1080×1920, 30 fps, `data-duration="60"`; Vorlage `/private/tmp/claude-501/-Users-moritzwachter-Gruenerator/4451aad5-9915-43c9-a4d1-fb5dd3b7ca49/scratchpad/reel-full/index.html`, GSAP-`<script>` auf `assets/gsap.min.js` umgestellt)
- Modify: `pnpm-workspace.yaml` (`- 'services/reel-render'`), `pnpm-lock.yaml` (per `pnpm install`), `knip.json` (Entry `services/reel-render/src/main.ts`)

**Interfaces:**
- Consumes: Redis-Keys und Job-Form aus Task 1/2 (Typen aus `@gruenerator/contracts` nur als `import { type … }`. Das ist reiner Typ-Import ohne Laufzeitabhängigkeit; falls der Typcheck die Contracts nicht auflöst, die Typen hier lokal aus einem Zod-freien `type` spiegeln und das im Kopfkommentar begründen).
- Produces:
  - `parseProgressLine(line: string): number | null`: liest `@hf-progress {"pct":N,…}` → N, sonst null.
  - `parsePhaseSummary(line: string): { phase: RenderBenchmarkPhase; seconds: number }[]`: liest die Zeile `… compile 2.2s · extract 1m 22.5s · … · encode (during capture) 8m 3.9s · assemble 0.7s` und überspringt unbekannte Namen.
  - `parseGpu(line: string): 'hardware' | 'software' | null` (aus `software gpu` bzw. `browser GPU`).
  - `readHardware(): Promise<RenderBenchmarkHardware>`: `os.cpus().length`, `os.totalmem()`, cgroup v2 `/sys/fs/cgroup/cpu.max` (Quota/Periode, `max` → null) und `/sys/fs/cgroup/memory.max` (`max` → null), `gpu: 'unknown'` bis der Render es meldet.
  - `runJob(job, deps: { spawn, now, save(job) }): Promise<RenderBenchmarkJob>`: spawnt `hyperframes render --format=mp4 --quality=draft --no-wait --end=<durationSeconds> --workers=<workers> -o <tmp>/out.mp4 <fixtureDir>`, aktualisiert `progressPct` höchstens einmal pro Sekunde per `save`, setzt am Ende `phases`, `totalSeconds` (Wanduhr), `status`, löscht die Ausgabedatei.
  - `main.ts`: Heartbeat `SET reel-render:heartbeat 1 EX 60` alle 20 s, beim Start verwaisten eigenen Job (`reel-render:active` zeigt auf einen Job mit `running`) auf failed setzen und Sperre löschen, dann Schleife `BLPOP reel-render:queue 0` → `runJob` → `DEL reel-render:active`. Graceful Shutdown bei SIGTERM nach dem laufenden Job.

- [ ] **Step 1: Failing tests** `cliOutput.vitest.ts` mit den echten Zeilen aus dem Spike:
  - `parsePhaseSummary('screenshot capture · software gpu · compile 2.2s · extract 1m 22.5s · audio 4.6s · probe 0.4s · setup 4.6s · capture 8m 3.9s · encode (during capture) 8m 3.9s · assemble 0.7s')` ergibt `compile 2.2, extract 82.5, audio 4.6, probe 0.4, setup 4.6, capture 483.9, encode 483.9, assemble 0.7`
  - `parsePhaseSummary('compile 1s · warp 3s')` ergibt nur `compile 1`
  - `parseProgressLine('@hf-progress {"code":"capture","done":9,"total":150,"pct":28}') === 28`, `parseProgressLine('Capturing frame 9/150') === null`
  - `parseGpu('… · software gpu · …') === 'software'`
- [ ] **Step 2: Failing tests** `runJob.vitest.ts` mit Fake-`spawn` (EventEmitter mit stdout/stderr-Streams):
  - Exit 0 mit Fortschritts- und Zusammenfassungszeilen → `completed`, `phases` gefüllt, `progressPct 100`
  - Exit 1 → `failed`, `error` enthält die letzten stderr-Zeilen (höchstens 20)
  - Die Argumente enthalten `--end=15` und `--workers=4` für `{durationSeconds:15, workers:4}` und kein `--docker`
- [ ] **Step 3:** `cd services/reel-render && npx vitest run` → FAIL.
- [ ] **Step 4:** Implementieren. Den Telemetrie-Schalter per `node_modules/.bin/hyperframes --help` bzw. README des Pakets ermitteln und als Konstante im Dockerfile (Task 4) festhalten.
- [ ] **Step 5:** Tests → PASS; `pnpm --filter @gruenerator/reel-render typecheck` und `lint` grün.
- [ ] **Step 6: Lokaler Rauchtest:** `ffmpeg -f lavfi -i testsrc2=size=1080x1920:rate=30:duration=60 -f lavfi -i sine=frequency=220:duration=60 -c:v libx264 -pix_fmt yuv420p -g 30 -c:a aac -shortest services/reel-render/fixture/assets/reel.mp4` (Datei ist gitignored), Redis lokal, `REDIS_URL=… node dist/main.js`, per `redis-cli SET reel-render:active t1; …` einen 15-s-Job einstellen und warten → Job `completed` mit Phasen.
- [ ] **Step 7: Commit** `feat(reel-render): add hyperframes benchmark worker`

### Task 4: Image und Build-Pipeline

**Files:**
- Create: `services/reel-render/Dockerfile`, `services/reel-render/.dockerignore`
- Modify: `.github/workflows/build-images.yml` (Input `build_reel_render`, Pfadfilter `reel-render: ['services/reel-render/**']`, Job `build-reel-render` nach Vorbild `build-browser-agent`, Image `${{ env.IMAGE_PREFIX }}-reel-render`, Eintrag in den Summary- und Cleanup-Listen ~Zeilen 731/812/831/849)
- Modify: `.gitignore` (`services/reel-render/fixture/assets/reel.mp4`)

**Interfaces:**
- Consumes: Paket aus Task 3.
- Produces: Image `ghcr.io/netzbegruenung/gruenerator-reel-render:<branch>`, Entrypoint `node dist/main.js`, Env `REDIS_URL`, Telemetrie aus.

- [ ] **Step 1:** Dockerfile mehrstufig wie `services/hocuspocus/Dockerfile` (gefilterter Install `--filter @gruenerator/reel-render...`, `--node-linker=isolated --shamefully-hoist`). Im Laufzeit-Stage Chromium und ffmpeg nach dem Weg, den das HyperFrames-Paket für seinen eigenen Renderer-Container nutzt (dessen Dockerfile liegt im npm-Paket; `hyperframes render --docker` hat es lokal als `hyperframes-renderer:0.10.18` gebaut). Testclip im Build per ffmpeg-Befehl aus Task 3 Step 6, GSAP nach `fixture/assets/gsap.min.js` kopieren.
- [ ] **Step 2:** `docker build -f services/reel-render/Dockerfile -t reel-render:local .` → Erfolg. Danach `docker run --rm reel-render:local node_modules/.bin/hyperframes render --format=mp4 --quality=draft --end=5 -o /tmp/o.mp4 fixture` → Exit 0. Bei knappem Plattenplatz vorher `df -h` prüfen und das Image danach entfernen.
- [ ] **Step 3:** `node scripts/check-image-build-filters.mjs` und `node scripts/check-image-runtime-deps.mjs` grün.
- [ ] **Step 4: Commit** `ci: build reel-render image`

### Task 5: Admin-Seite

**Files:**
- Create: `apps/web/src/features/admin/render-benchmark/RenderBenchmarkView.tsx`
- Create: `apps/web/src/features/admin/render-benchmark/RenderBenchmarkView.vitest.tsx`
- Modify: `apps/web/src/features/admin/adminSections.tsx` (Eintrag nach `gruene-api`: `id: 'render-benchmark'`, `group: 'werkzeuge'`, `label: 'Render-Benchmark'`, `icon: FiFilm`, `title: 'Render-Benchmark'`, `description: 'Misst, wie lange der Server für ein animiertes Reel braucht – mit einer festen Test-Komposition, ohne echte Videos.'`)

**Interfaces:**
- Consumes: `getContractsClient().adminRenderBenchmark.{list,start,get}` aus Task 1; `AdminPanel`, `AdminStat`, `AdminStatGrid`, `AdminEmptyState` aus `components/adminUi.tsx`.
- Produces: `export default function RenderBenchmarkView()`.

- [ ] **Step 1: Failing tests** (RTL + MSW, siehe `apps/web/CLAUDE-testing.md`):
  - `workerAlive: false` → Text „Render-Worker nicht erreichbar“, kein Knopf „Benchmark starten“
  - Start mit 60 s / auto → POST-Body `{durationSeconds:60, workers:'auto'}`, danach Fortschritt sichtbar
  - abgeschlossener Job → Tabelle mit „Aufnahme“ und „483,9 s“, Gesamtzeit und „2 CPUs“
  - 409 → Meldung „Es läuft bereits ein Benchmark.“
  - `axe` ohne Verstöße
- [ ] **Step 2:** `cd apps/web && npx vitest run src/features/admin/render-benchmark/RenderBenchmarkView.vitest.tsx` → FAIL.
- [ ] **Step 3:** View bauen: Auswahl Länge (15/60 s) und Worker, Knopf, Fortschrittsbalken (`role="progressbar"` mit `aria-valuenow`), Polling alle 2 s per TanStack Query `refetchInterval`, solange `queued|running`. Phasen-Labels: compile „Kompilieren“, extract „Videoframes auslesen“, audio „Audio“, probe „Prüfen“, setup „Setup“, capture „Aufnahme“, encode „Kodieren“, assemble „Zusammensetzen“. Zahlen mit `toLocaleString('de-DE')`. Darunter die Verlaufstabelle.
- [ ] **Step 4:** Test → PASS; `pnpm --filter @gruenerator/web exec tsc --noEmit`, `npx eslint` auf den neuen Dateien grün.
- [ ] **Step 5: Im Browser zeigen:** Dev-Bypass (Admin-Store-Patch laut Memory `dev-bypass-admin-seite-store-patch`), lokaler Worker aus Task 3 läuft, 15-s-Benchmark starten, Screenshot an Moritz.
- [ ] **Step 6: Commit** `feat(web): add render benchmark admin page`

### Task 6: PR und Salt

- [ ] **Step 1:** `git fetch origin master`, `origin/master` hereinmergen falls nötig, Push, PR auf Englisch (`feat: render benchmark for animated reels (HyperFrames)`), Body mit den Messwerten aus der Spec und dem Hinweis auf den Salt-PR.
- [ ] **Step 2:** Im Salt-Repo (Pfad per Memory `salt-branch-vor-push-auf-remote-pruefen` / `feedback-salt-an-offenen-pr-andocken` ermitteln; erst prüfen, ob ein offener Salt-PR passt) den Container `reel-render` für Prod anlegen: Image `ghcr.io/netzbegruenung/gruenerator-reel-render:master`, `REDIS_URL` wie das Backend, `cpus: 4`, `mem_limit: 6g`, `restart: unless-stopped`, kein Port.
- [ ] **Step 3:** CI-Checks beider PRs ansehen (`gh pr checks`), rote reparieren.
