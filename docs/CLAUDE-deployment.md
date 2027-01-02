# CLAUDE-deployment.md

Deployment, Docker, and environment configuration.

## Docker Images

- **Workflow**: "Build and Push Docker Images" (`build-images.yml`)
  - Triggers on push to `master` (when app/service files change)
  - Manual dispatch with `force_all: true` to rebuild everything
  - Individual services: `build_web`, `build_api`, `build_doku`, `build_hocuspocus`, `build_gruen_o_mat`, `build_nlp`, `build_browser_agent`, `build_reel_render`, `build_canvas_render`
  - Registry: `ghcr.io/netzbegruenung/gruenerator-<service>`

### Sharepic-Renderer (`gruenerator-canvas-render`)

Server-PNGs von Sharepics und Canvas-Dokumenten (Mail-Anhänge, später Vorschauen). Der Dienst `services/canvas-render` fährt ein Chromium, das die öffentliche Web-Seite `/render-host` lädt und dort mit dem echten Renderer zeichnet; die API spricht nur `services/canvasRender/canvasRenderService.ts` an. Betrieb:

- **Nur intern erreichbar**, Port 3020, Gesundheit `GET /health` (200 erst, wenn Seite und Hausschriften geladen sind). Kommt die Web-App beim Start nicht, beendet sich der Prozess — der Container braucht `restart: unless-stopped`.
- **Env im Dienst:** `CANVAS_RENDER_TOKEN`, `CANVAS_RENDER_WEB_URL` (die Instanz, deren `/render-host` und `/api` die Seite lädt — gleiche Herkunft; im Compose-Netz `http://nginx`. Die Seite schickt an `/api` das Dienst-Token im Header `x-canvas-render-service-token`, damit lassen die Asset-Lesepfade die CORS-Prüfung aus — schon die Schriften beim Start, vor jedem Auftrag; eine Person trägt nur das Asset-Token), optional `CANVAS_RENDER_IMAGE_HOSTS` (Standard `images.unsplash.com`), `CANVAS_RENDER_JOB_TIMEOUT_MS`, `CANVAS_RENDER_RECYCLE_EVERY`, `CANVAS_RENDER_MAX_QUEUE` (Standard 8).
- **Last:** Aufträge laufen strikt nacheinander. Mehr als `CANVAS_RENDER_MAX_QUEUE` im Dienst (laufend plus wartend) → sofort 503 mit `Retry-After`, die API meldet „nicht verfügbar“. Ein wartender Auftrag, dessen Aufrufer weg ist, wird übersprungen; ein laufender endet erst am Job-Timeout. Body über 5 MiB → 413. SIGTERM wartet bis 8 s auf laufende und wartende Aufträge (unter Dockers 10 s Stop-Frist) und nimmt währenddessen nichts Neues an.
- **Env in der API:** `CANVAS_RENDER_URL`, `CANVAS_RENDER_TOKEN` (gleich wie im Dienst, das **einzige** neue Geheimnis). Den Schlüssel der Asset-Tokens leitet die API aus `SESSION_SECRET` ab, er liegt also nie im Dienst; ein eigenes `CANVAS_RENDER_ASSET_SECRET` ist optional und darf nie gleich `CANVAS_RENDER_TOKEN` sein (sonst schaltet die API das Asset-Token ab). Ohne URL und Token ist der Renderer „nicht verfügbar“, Aufrufer laufen ohne Bild weiter.
- **Strikt:** Ein Bild oder eine Schrift, die nicht lädt, macht den Auftrag zum Fehler statt zu einem Bild ohne Foto. Neue Bildquelle im Editor = Pfad in `RENDER_ASSET_PATHS` (`services/canvasRender/assetToken.ts`), externe Bild-Hosts in `CANVAS_RENDER_IMAGE_HOSTS`.
- **Lokal:** `cd services/canvas-render && pnpm build && CANVAS_RENDER_TOKEN=x CANVAS_RENDER_WEB_URL=http://localhost:3000 PORT=3034 node dist/main.js`; eine Web-App **ohne** Dev-Bypass (mit Bypass hängt der Vite-Proxy die Dev-Person an jede Anfrage, und ein fehlendes Recht fiele lokal nicht auf), die API mit `CANVAS_RENDER_URL` und `CANVAS_RENDER_TOKEN` (`SESSION_SECRET` steht in der lokalen `.env`).

### Adding a New Shared Package (Docker Checklist)

Three files must be updated — **but only the first fails loudly**:

1. **Every Dockerfile that transitively depends on it** — add `COPY packages/<name>/package.json` and `COPY packages/<name>`. Check deps: `pnpm --filter <app> list --depth 1 --json | grep @gruenerator`. Vergessen = roter Build.
2. **`.github/workflows/build-images.yml`** — add `'packages/<name>/**'` to that image's `dorny/paths-filter`. Vergessen = **Stille**: eine Änderung an nur diesem Paket löst den Workflow aus (`packages/**` steht im Trigger), überspringt jeden Build-Job und wird nie ausgeliefert. Nichts wird rot. `scripts/check-image-build-filters.mjs` (Guards-Job) leitet die Soll-Liste aus den `COPY packages/…`-Zeilen der Dockerfiles ab und bricht ab, wenn ein Filter dahinter zurückbleibt.
3. **`.gitignore`** — verify path not matched by broad pattern (e.g. `docs/` matches `*/docs/`; use `/docs/`).

### `packages/shared` Runtime `.ts` Trap

`packages/shared` exports raw `.ts` (no build in dev). Node.js cannot import `.ts` at runtime. Docker services not bundled by Vite have two options:

1. **Inline** (preferred for small utils) — copy function into service. Avoids shared's transitive deps.
2. **Build + rewrite** (heavy usage) — build shared in Docker, copy `dist/`, `sed`-rewrite exports `.ts` → `.js`. See `apps/api/Dockerfile`.

## Build Checks

Es gibt keine Testumgebung mehr (beta/`test-branch` ist seit 12/2026 abgeschaltet).

### Verifying a deploy landed

Compare the asset hash in `https://gruenerator.eu/index.html` against the local `pnpm --filter @gruenerator/web build` output (`apps/web/build/assets/js/`). If the served `<script src>` hash matches, the rollout is in.

### Path filter gotcha

A push that touches **only** `.github/**` or files outside the `web:` filter list in `build-images.yml` will be reported `success` with `build-web: skipped`. Silence ≠ deploy. To force a rebuild, dispatch the workflow with `-f build_web=true`.

## Production

Production deployment is owned outside this repo (no `deploy-prod.yml` here). Coordinate with infrastructure when promoting `master`.

### Prozessrollen (`PROCESS_ROLE`)

Ein Image, drei Rollen. Ohne die Variable ist alles wie bisher.

| Rolle  | HTTP und Streams | Hintergrund-Jobs | Master-Jobs (Aufräumen, Domain-Bestellungen) |
| ------ | ---------------- | ---------------- | -------------------------------------------- |
| `all`  | ja               | ja               | ja                                           |
| `web`  | ja               | nein             | nein                                         |
| `jobs` | nur `/health`    | ja               | ja, in genau einem Prozess                   |

**Welcher Job wohin gehört, steht nur in `apps/api/config/backgroundJobs.ts`.** Ein neuer Job braucht dort einen Eintrag, sonst kompiliert `startJob` in `server.ts` nicht. In beiden Rollen laufen `memoryRecorder`, `modelLatencyRollup` und `docsIndexRefresh`, weil jeder Prozess seinen eigenen Speicher misst bzw. füllt; nur in `web` laufen `customHostRefresh` und `researchFilterCache`.

**Diese Hintergrundarbeit bleibt trotz Trennung in `web`, weil ein HTTP-Aufruf sie direkt startet:**

- der **Content-Sync** (`routes/internal/contentSyncContractRouter.ts`): `jobs` stößt nur den GitHub-Workflow an, der ruft die API auf. Der Hauptverdächtige aus #6956 zieht also nicht mit um;
- das **Einlesen innerhalb einer Anfrage**, deren Antwort das fertige Dokument braucht: `/documents/upload-manual`, `/add-text`, die `crawl-url`-Routen und Chat-Anhänge;
- „Jetzt ausführen“ bei wiederkehrenden Aufgaben und das Tagesbriefing beim ersten Besuch.

**Die Dokument-Warteschlange (`/documents/upload-only`, „Neu indexieren“) arbeitet nach der Trennung nur `jobs` ab.** In `all` stößt der Aufruf das Einlesen sofort an (`kickIngestWorker`), in `web` tut dieser Anstoß nichts. Das Dokument wartet dann auf den nächsten Takt von `jobs`, höchstens 15 Sekunden, wenn die Warteschlange leer ist. Läuft kein `jobs`-Container, bleibt es auf „uploaded“ stehen.

**Umstellung in Salt** (anderes Repo). Der zweite Container ist eine Kopie des Dienstes `api` mit demselben Tag, derselben `.env` und denselben Volumes:

```yaml
api:
  environment:
    - PROCESS_ROLE=web
    # Rest unverändert

api-jobs:
  image: ghcr.io/netzbegruenung/gruenerator-api:${TAG:-latest}
  restart: unless-stopped # nötig: siehe Sperre
  env_file: .env
  environment:
    - PROCESS_ROLE=jobs
    - WORKER_COUNT=0 # ein Prozess; 2 = zwei Aufträge je Warteschlange gleichzeitig wie bisher
    # PORT, NODE_ENV, WEB_BASE_URL, HOCUSPOCUS_INTERNAL_URL wie bei api
  volumes: # dieselben drei wie bei api, sonst fehlen den Jobs die Uploads
    - api-uploads:/app/apps/api/uploads
    - system-media:/app/apps/api/uploads/system-media
    - api-logs:/app/apps/api/logs
  # networks, extra_hosts, healthcheck, INTERN_CONTENT_DIR-Mount wie bei api; eigenes mem_limit
```

1. `PROCESS_ROLE` je Container setzen, **nicht in der gemeinsamen `.env`**.
2. Beide Container im selben Deploy umstellen. `all` fragt die Sperre nicht ab: Läuft `all` neben `jobs`, laufen die Master-Jobs doppelt. Muss es nacheinander gehen, dann zuerst `api` auf `web`, danach `api-jobs` starten. Dazwischen bleibt Arbeit liegen, auch neue Uploads werden so lange nicht eingelesen.
3. nginx zeigt weiter nur auf `api`. `api-jobs` bekommt keinen öffentlichen Weg.
4. Prüfen: `docker logs` von `api-jobs` zeigt „This process runs the master jobs“ und „answers /health“; im Log von `api` startet kein Job mit „Started (interval“.
5. Zurück: `api-jobs` stoppen, dann `PROCESS_ROLE` bei `api` entfernen.

**Sperre für die Master-Jobs.** In der Rolle `jobs` starten sie erst mit einem Advisory Lock in Postgres (`masterJobLock.ts`, Schlüssel 42000002, `application_name` `gruenerator-master-jobs`). Ein zweiter `jobs`-Prozess arbeitet die Warteschlangen mit ab und fragt alle 30 s nach der Sperre. Verliert der Inhaber seine Verbindung, zum Beispiel bei einem Postgres-Neustart, beendet er sich, und Docker startet ihn neu. Die Sperre braucht eine direkte Verbindung; ein PgBouncer im Transaktionsmodus dazwischen hebt sie auf.

**Herunterfahren.** Bei SIGTERM nimmt jeder Prozess keine Anfragen mehr an, lässt laufende bis zu 6 s ausreden, schreibt Nutzungszahlen und Latenzmessung und schließt dann Redis und Langfuse. Nach 9 s beendet der Master hängende Worker, das liegt unter Dockers Stopp-Frist von 10 s (`utils/shutdown/`). `jobs` wartet nicht auf laufende Aufträge. Den Auftrag nimmt der nächste Prozess wieder auf, sobald sein Claim verfällt (je nach Job 5 bis 20 Minuten). Ausnahmen: Eine laufende wiederkehrende Aufgabe wird als fehlgeschlagen markiert, ein Kalenderhinweis kann ausfallen (er gilt schon vor dem Versand als erledigt), ein KI-Schnitt-Rendering hat zwei Versuche, ein Dokument drei.

**Was sich je Prozess vervielfacht:** bis zu 20 Postgres-Verbindungen (plus eine für die Sperre), eine eigene rembg-Warteschlange mit je einem Bild gleichzeitig (`services/image/rembgIntegration.ts`; rembg braucht rund 2 GB je Bild) und ein eigener Abstand zwischen Docling-Aufrufen bei GreenPT.

**`/admin/speicher`** zeigt jeden Prozess als eigenen „Worker“. Die Rolle steht dort nicht dabei.

### Party-internal prompts (`INTERN_CONTENT_DIR`)

This repo is public, and `packages/shared` is bundled into the web app and into every shipped mobile binary. So both prompt registries are split: `agents/skills/*.md` (recipes) and `agents/definitions/*.md` (system agents) carry **frontmatter only**, and the prompt text lives in the private repo **`netzbegruenung/gruenerator-intern`**:

```
skills/<mention>.md        e.g. presse.md — the skill's mention, not its filename
agents/<identifier>.md     e.g. gruenerator-antrag.md
```

**Salt owns the rollout**: clone the private repo onto the server and point `INTERN_CONTENT_DIR` (API env) at its root. Unset falls back to `.external/gruenerator-intern` — a gitignored dev checkout, not a production path.

Read at boot and cached, so a changed prompt needs an API restart. `apps/api/services/skills/internalPrompts.ts` is the loader; `respondNode` appends a recipe body as the `## AKTIVE PLATTFORM` block, `routes/chat/agents/agentLoader.ts` fills in each system agent's `systemRole`, and `GET /api/skills/:mention/prompt` (behind `requireAuth`) serves recipes to the Agentura detail view.

**A missing directory does not crash the API — it quietly makes it worse.** Two different degradations:

- **Recipes** fall back to the agent's base systemRole; output gets generic.
- **Agents** get a generic substitute persona, because an empty `systemRole` makes `promptAssemblyGraph.buildSystemText` throw. One error line per agent.

After a deploy, check the log for both counts:

```
[internalPrompts] Loaded 20 internal skills prompt(s) from …
[internalPrompts] Loaded 25 internal agents prompt(s) from …
```

Nothing user-facing breaks if the rollout is missed, which is exactly why it needs looking at.

**Brand fonts** (GrueneType, GrueneTypeNeue, Gotham Narrow) come from the same checkout, `<INTERN_CONTENT_DIR>/fonts/`: the server renderers (sharepics, PDF, DOCX, slide metrics, subtitles) read them directly, and `GET /api/fonts/:file` serves them to web, desktop and app. If `fonts/` is missing the API still runs; sharepics and exports render in the fallback face and the log carries one error line per missing cut. **Roll the intern repo out before the API that expects it.**

The LV agents (`lvPrAgents.ts` / `lvBuergerAgents.ts`) keep their systemRole in code — one template fans out to N agents, and its content is generic craft guidance plus a regional topic list.

Guards against putting the prompts back: `build-skills.ts` and `build-agents.ts` refuse to emit a body, and `scripts/check-internal-content.mjs` (CI, `pnpm check:internal`) fails on a body in a public skill or agent file, a `skillSystemPrompt` or non-empty `systemRole` in a generated file, anything tracked under `.external/` or `documentation/docs/intern/`, or a tracked brand font file.

### System MCP sources (bahn/reise/wetter/news chat intents)

The Deutsche-Bahn / Open-Meteo / ARD-Tagesschau / trivago chat sources are env-gated: set `SYSTEM_MCP_DB_URL`, `SYSTEM_MCP_WEATHER_URL`, `SYSTEM_MCP_ARD_URL`, `SYSTEM_MCP_TRIVAGO_URL` (+ optional `…_TOKEN` for shared bearer auth) in the API's deploy env to activate them. The `reise` umbrella intent mounts bahn + hotel + wetter together. Unset URL = intent degrades gracefully (web/direct fallback). The first-party endpoints live only in deploy env — never commit them; users never see them (trivago's hosted URL is public: `https://mcp.trivago.com/mcp`).

## Langfuse LLM observability (optional, env-gated)

The API traces the chat flow to a self-hosted Langfuse when **all three** vars are set (in the API app's Coolify env); absence of any is a clean no-op, so unsetting them is the kill switch:

- `LANGFUSE_PUBLIC_KEY` (`pk-lf-…`), `LANGFUSE_SECRET_KEY` (`sk-lf-…`) — from the Langfuse project settings.
- `LANGFUSE_BASE_URL` — the instance URL (must be **HTTPS**; chat prompts/completions travel over it).
- `LANGFUSE_RELEASE` — _optional_ fourth var: image tag or commit sha, stamped onto every trace so a quality regression can be pinned to a deploy. Unset = traces stay unversioned, nothing else changes.

Instrumentation goes through Langfuse's own AI SDK 7 integration (`@langfuse/vercel-ai-sdk`), not the generic `@ai-sdk/otel` one: it writes generations in the Langfuse shape (model, usage, cost) instead of raw `gen_ai.*` attributes, which is also what puts them within reach of the `mask` hook.

**Tracing is opt-in per call.** An LLM call reaches Langfuse only if it passes the settings from `buildAiTelemetry()` — today `chat-graph.respond`, `chat-graph.resume`, `chat-graph.agentic.{unified,gather,synth}` and `notebook-chat.respond`. Everything else in the API (voice transcripts, receipt extraction, docs/boards/sheets/presentation generation, monitor, mem0) stays silent, which is what keeps the traced surface inside what the Datenschutzerklärung declares. Do **not** call `registerTelemetry()` — AI SDK 7 then treats telemetry as opt-out and every LLM call in the API ships its full input/output as an unnamed orphan trace. New call sites that should be traced must route through `buildAiTelemetry()` and sit inside a `withLangfuseTrace(...)`.

One trace per chat turn (`chat-turn`), grouped by user + thread, with the user's question and the answer on the root span. Both answer-writing paths open it: the single-pass respond call and the agentic loop. Turns that only emit a fixed confirmation (sharepic, `social_post`) are **not** traced — their LLM work happens in the intent pipeline, which passes no telemetry, so a trace there would be an empty span. A turn whose primary and sibling lane both failed is marked `level: ERROR`; `streamWithFallback` reports that as `null` rather than throwing, so it has to be set by hand at every call site.

Thumbs up/down in the chat UI post to `POST /api/chat-service/feedback`, which writes a **BOOLEAN** `user-thumbs` score onto the turn's trace. The buttons render only when the `done` event carried a `traceId`, i.e. only when Langfuse is actually on. The endpoint accepts only a 32-hex trace id that it can resolve back to one of the caller's own turns (`chat_messages.tool_results->>'traceId'`, indexed) — otherwise any logged-in user could score any trace. Set the project's **data retention to 30 days** in the Langfuse UI to match the Datenschutzerklärung. Init lives in `apps/api/instrument.ts` (runs in every cluster worker via `--import`); worker-thread LLM calls (classifier etc.) are not traced.

## Docs Expo (Android APK)

See `CLAUDE-expo.md` for build, install, and debug instructions.

## Desktop: Oberfläche ohne neue App-Version (OTA)

Der Job `desktop-ota` in `build-images.yml` (nur `master`) baut dieselbe Oberfläche wie die Desktop-App, packt und signiert sie mit einem eigenen Schlüssel (`apps/web/scripts/pack-desktop-ota.mjs`). Das Web-Image liefert sie unter `/desktop-ota/api-<nativeApi>/` aus. Scheitert der Job, geht das Web-Image ohne Paket raus, und die Apps behalten ihren Stand.

- **In der App** (`apps/desktop/src-tauri/src/ota.rs`, `apps/web/src/utils/desktopFrontendUpdater.ts`): Prüfung kurz nach dem Start und dann stündlich, Download im Hintergrund, aktiv beim nächsten Start oder über „Neu laden“. Ein Paket, das nie bis zum ersten Rendern kommt, fällt beim nächsten Start auf die eingebaute Oberfläche zurück und wird nicht wieder geladen.
- **Signierte Dateiliste** (`ota-files.json` im Paket): Kanal, Sequenz und ein Hash je Datei. Die App prüft sie bei jedem Start und jede Datei beim Ausliefern; was nicht passt, kommt aus der eingebauten Oberfläche. `latest.json` selbst ist nicht signiert, Angaben daraus gelten nur, wenn die Liste sie bestätigt.
- **Schlüssel:** Pakete signiert das Secret `DESKTOP_OTA_SIGNING_KEY` (mit `_PASSWORD`), der öffentliche Teil steht als `PUBLIC_KEY` in `ota.rs`. Ganze App-Versionen signiert weiter `TAURI_SIGNING_PRIVATE_KEY`; der gehört nur in `desktop-release.yml`. Eine Kopie außerhalb von GitHub gibt es nicht. Wechsel (verloren oder bekannt geworden): neues Paar mit `pnpm tauri signer generate`, Secrets und `PUBLIC_KEY` ersetzen, neue App-Version veröffentlichen. Ältere Apps lehnen die neuen Pakete ab und bleiben bis zu ihrem App-Update auf ihrem Stand.
- **`nativeApi`** (`apps/web/desktop-ota/compat.json`) erhöhen, wenn die neue Oberfläche in installierten Apps brechen würde: neuer Tauri-Befehl, neue Berechtigung, CSP, Pyodide. Ältere Apps finden dann kein Paket mehr (404) und bleiben auf ihrem Stand, bis sie die neue App-Version haben.
- **Python-Pakete** (`/pyodide/*.whl`, ~40 MB) sind nicht in der App, sie lädt sie bei Bedarf vom Web-Server und prüft sie gegen die Prüfsummen der mitgelieferten `pyodide-lock.json` (`desktopPublicFilesPlugin.ts`). Deshalb das Web-Image vor der App ausrollen. Nach einem Pyodide-Update liegen dort nur die neuen Pakete: Tabellenauswertungen brauchen dann das App-Update, bis dahin melden ältere Apps „Python-Pakete konnten nicht geladen werden“. Pyodide-Bump und App-Version also zusammen veröffentlichen.
- **Zurückrollen** heißt neu deployen: Apps nehmen nur Pakete mit neuerer Commit-Zeit. Ein Revert-Commit wirkt, ein älteres Image nicht.
- Nur Builds aus `desktop-release.yml` laden Pakete (`GRUENERATOR_OTA_SEQUENCE`). Lokale Builds behalten ihre eigene Oberfläche.
