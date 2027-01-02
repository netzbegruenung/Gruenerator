# CLAUDE.md

> **NEVER `git checkout -- <file>` without explicit user permission.** Other agents may be working concurrently.

> **Environment**: WSL2. ADB/Gradle use Windows executables via `/mnt/c/`.

> Behavioral guidelines (Think Before Coding, Simplicity First, Surgical Changes, Goal-Driven Execution) live in `~/.claude/CLAUDE.md` and apply to all projects.

## Project Overview

Grünerator: AI content creation platform for Die Grünen. pnpm monorepo (web, mobile, desktop, API). EU-hosted infrastructure.

**Locale: Austria (de-AT) is a first-class audience alongside Germany (de-DE).** Default to AT-aware code, not DE-with-AT-toggle. When adding agents, tag `audience: 'de-DE' | 'de-AT' | 'all'` explicitly — leaving it undefined defaults to `'all'` for backward compat, not as a way to skip the decision. System prompts with DE-specific terminology must fork via `userLocale === 'de-AT'`; the `## LÄNDERKONTEXT: ÖSTERREICH` block in `systemPrompt.ts` is the established seam. Notebook routing falls back to `oesterreich-notebook` for AT users when an agent has no `defaultNotebookId`.

## Commands

All from repo root (pnpm + Turborepo):

```bash
pnpm install                  # Install all deps
pnpm dev:web                  # Frontend (localhost:3000)
pnpm dev:backend              # Backend (requires Postgres, Redis, Keycloak)
pnpm build                    # Build all
pnpm build:web                # Build web only
pnpm typecheck                # TS check all packages
pnpm lint                     # ESLint all packages
pnpm format:check             # Prettier check
pnpm run ci                   # Full CI: typecheck + lint + format:check + test
pnpm test                     # All tests
```

Single workspace: `pnpm --filter @gruenerator/api test`, `pnpm --filter @gruenerator/desktop dev`

## Architecture

### Monorepo Layout

**Vor Änderungen an einem dieser Bereiche den passenden Abschnitt in `docs/CLAUDE-monorepo.md` lesen** (`grep -n '^## '` zeigt sie) — dort stehen Architektur, Fallen und Messwerte vollständig. Neue Regeln zu einem Bereich dort eintragen, nicht hier.

- **`apps/web`** — React 19 + Vite 8, Feature-Module in `src/features/`, Routen in `src/config/routes.ts`. Der Docs-Editor liegt in `src/features/docs/` und `packages/docs/`.
- **`apps/api`** — Express 5, Node.js cluster mode. HTTP in `routes/`, Logik in `services/`; `services/` bekommt keine neuen Importe aus `routes/` (Lint-Regel `api/no-service-to-route-import`). Siehe `docs/CLAUDE-routing.md`.
  - **Ein Weg zum Modell: `services/ai/generate.ts`** (`aiText`/`aiObject`/`aiTools`). Routing nur in `services/ai/lanes.ts`, das Modell je Stufe nur in `packages/core/src/models/routes.ts`; Ausnahmen über `AiCall.pinned`. Ein `type` ohne Zeile in `AI_LANES` landet still auf `default`.
  - **Chat: einziger Handler ist `routes/chat/chatGraphContractRouter.ts`** plus die Nodes in `agents/langgraph/ChatGraph/`; dort zuerst suchen, wenn Intent, Werkzeuge oder Prompts falsch laufen. Vor einem Umbau `docs/chat-architecture-evaluation.md` lesen.
  - **Kein erzwungener Werkzeugaufruf im Chat-Loop** (`toolChoice` auto) und keine Wortweiche über den Fragetext. Erstell-Aufträge: das Nomen gibt das Werkzeug frei, erst eine erkannte Bestellung erzwingt es.
  - **Konnektoren laden nur, wenn ein Turn sie anspricht.** Eine neue Frist im Turn hängt an `services/chat/personWait.ts`, weil sie bei Rückfragen stillstehen muss.
  - **Marktplatz: eine Tür, `GET /api/marketplace`.** Die alten Einzel-Endpoints bleiben für ausgelieferte Apps stehen (F0).
  - **Neue Teilen-Route** = Eintrag in `SHARE_PAGES` (`services/linkPreview/resolvers.ts`) + Pfad im Salt-`location` + Pfad in der `$robots_tag`-Map im Web-Dockerfile.
  - **Notebooks aus fremden APIs: `services/notebook/remoteSources/`.** Ein Ausfall ist `SOURCE_UNAVAILABLE`, nie „keine Treffer“.
- **`apps/mobile`** — Expo 58 / React Native 0.88 with Expo Router.
- **`apps/desktop`** — Tauri 2 um das Web-Frontend. **Immer von `master` bauen, nie von einem Feature-Branch:** die App spricht mit dem Prod-Backend, neue Endpunkte gäben dort 404. Braucht die Oberfläche etwas, das installierte Apps nicht haben, `nativeApi` in `apps/web/desktop-ota/compat.json` erhöhen.
- **Meetings** — `services/meetings/`, Mac-Aufnahme in `apps/desktop/src-tauri/src/meeting/`. Eine Aufnahme startet nie automatisch, Transkripte stehen nie in einem Log, Zugriff beantwortet nur `meetingAccess.ts`.
- **`packages/chat`** — Chat-UI, Runtime-Adapter, Stores. Modi, Modelle und Werkzeuge der Eingabe stehen nur hier, nie in einer App (`docs/CLAUDE-chat.md`).
- **`packages/shared`** — Shared stores (Zustand), hooks, API clients, feature modules.
- **`packages/sites`**, **`packages/sites-design`** — Website-Baukasten unter `/sites`. Den Entwurf außerhalb des Editors ändert nur `applySiteDraftOps`, nie `PUT /api/sites/:id`. Blog-Artikel schreibt nur `services/sites/blog/postService.ts` (mit `rev`), Domain-Bestellungen bewegt nur `syncDomainOrder`. Ein neuer Baustein mit Text braucht einen Eintrag in `siteTexts.ts` und `easyLanguage.ts` (`services/sites/languages/`), Layout nur mit logischen Klassen (`ms-`, `end-`). Linkseiten und Visitenkarten sind Sites mit `sections.format`; geändert wird die Form nur über `patchSiteFormat`.
- **`packages/canvas-editor`** — react-konva-Editor; UI-Regeln in `packages/canvas-editor/CLAUDE.md`. Der Kern (`@ggraphic/*`) kommt aus `Movm/ggraphic`: neue Editor-Funktionen nur dort.
- **`services/hocuspocus`** — Yjs-Server. Canvas-Zustand nur über `@ggraphic/core/ydoc` lesen und schreiben, vor `doc.transact` prüfen (Yjs kennt kein Rollback). Spätestens zusammen mit der Web-App deployen.
- **MCP server** (`https://mcp.gruenerator.eu`) — läuft in `apps/api` (`routes/mcp-server/`), siehe `docs/CLAUDE-mcp.md`.
- **`services/nlp`** — FastAPI + spaCy, außerhalb des pnpm-Workspace: `pnpm test` erfasst es nicht, die Tests laufen mit `pytest`.

### Produkte: Grünerator und Greendesk

**Ein Repo, zwei Produkte.** „Greendesk“ ist der Grünerator ohne Parteibezug, für NGOs und Verbände (Chat, Dokumente, Tabellen, Präsentationen, Boards, Projekte, Notebooks, Terminumfragen, Diktat und Vorlesen, Konnektoren, Cloud; noch nicht: Sharepics, Sprachgespräch, KI-Spalten in Boards; eine gemeinsame Instanz, in der sich alle selbst anmelden). Was ein Produkt ausliefert, steht an genau einer Stelle: `packages/shared/src/products/index.ts`. Jede Instanz (`shared/instances`) gehört zu einem Produkt.

- **Freigabelisten, keine Sperrlisten.** `null` heißt „keine Einschränkung“ (Grünerator), Greendesk nennt jeden API-Präfix, Webpfad, Job, Intent und jedes Chat-Werkzeug, das es führt. Neues ist dort also erst einmal nicht da. Wer es dort haben will, trägt es ein.
- **Gelesen** wird das Produkt über `CURRENT_PRODUCT` (`apps/api/config/product.ts` aus `PRODUCT`, `apps/web/src/config/product.ts` aus der Instanz), im Chat-Paket über `lib/instanceState.ts`. Verzweigt wird nach Eigenschaft (`partyMembership`, `publicContent`, `metered`), nicht nach der Produkt-Id.
- **Neuer Prompt oder Text, den Greendesk erreicht:** kein Parteibezug ohne Zweig auf `partyMembership`; `services/chat/partyFree.vitest.ts` durchsucht die Prompts, neue dort eintragen. Den Namen dekliniert `services/chat/assistantName.ts`.
- **Oberflächentext, der den Produktnamen oder die „Wolke“ nennt:** `productText` (`apps/web/src/config/product.ts`); in Greendesk heißt sie „Cloud“.
- **Präsentationen** baut Greendesk als Folien-Dokument (`/office/:id`) in der Marke `neutral` (`presentationBrand.ts`: freie Schriften, kein Logo), nicht als Design im Studio.
- **Neue KI-Tür:** `meterAi(<pfad>)` in `routes.ts`, sonst zählt sie nicht aufs Tageskontingent.
- **Fremde sehen einander nicht** (`publicContent: false`): Regeln und bekannte Grenzen in `docs/greendesk-sichtbarkeit.md`, Test `strangers.db.vitest.ts`. Konten verknüpft Greendesk nur bei bestätigter E-Mail-Adresse.
- **Rolle und Rezepte** liegen unter `apps/api/content/greendesk` (nicht parteiintern, dürfen ins Repo). Lokal starten: `docs/greendesk-lokal.md`, immer mit eigener Datenbank und eigenem Qdrant.

### Page Layout Modes

`layoutMode` in `routes.ts` (type `LayoutMode` in `PageLayout.tsx`): `default` (full header + `mt-lg`), `fullscreen` (header + `pt-12` + `h-dvh`), `immersive` (no header, `h-dvh`), `sidebarOnly` (SidebarToggle only), `rail` (app rail without the floating mobile toggle; the page brings its own back/menu control), `noChrome` (bare content).

### Resource URLs — Notion-style slugs, never bare UUIDs

User-facing/shareable resource URLs use a Notion-style slug — `slugifyName(name)` + a stable randomized 6-char suffix — **not** a raw UUID. Helpers live in `packages/shared/src/utils/slug.ts` (`slugifyName`, `generateSlugSuffix`, `buildNotebookSlug`/`buildGroupSlug`, `extractSlugSuffix`); reuse them, don't invent a new scheme. The suffix is the stable lookup key (immutable on rename); the name prefix is cosmetic. Store it as a `slug_suffix` column/field, generate it on create, backfill existing rows at boot, and keep a raw-UUID fallback so legacy links keep resolving (extract the suffix → resolve by it; else treat as UUID). Reference impls: notebooks (`NotebookResolver` + `resolveCollection`) and groups (`useGroupResolver` + `resolveGroup`).

### Projekte mit Feed und Kommentaren

Jedes Projekt (eine Art, `group_type` spielt keine Rolle) hat Feed und „Alle“, eigene Beiträge mit Dateien, angeheftete Freigaben, Kommentar-Threads und Erwähnungen; die UI zeigt den Austausch, sobald mehr als eine Person im Projekt ist oder es dort Beiträge bzw. besprochene Freigaben gibt (#5950); Projekt-Chats sehen `read_artifact` und `groups` immer (Lesen, Suche, Text anlegen per Karte). Das System-Projekt „Grünerator“ enthält alle Profile; nur Instanz-Admins teilen/schreiben Beiträge, Mitgliederinfos bleiben verborgen, Meldungen bleiben in der App. Die Projektseite ist eine Übersicht aus Widgets, je Person und Projekt angeordnet (Projekt-Admins können einen Standard fürs Projekt setzen); „Workplace“ darin ersetzt die früheren Reiter Office und Studio. **Details und Rechte: `docs/CLAUDE-groups.md`.** Gemeinsame Feed-Aufbereitung: `packages/shared/src/groups/feed.ts`; API-Handler: `apps/api/routes/auth/groups/groupsContract/`; Logik: `services/groups/groupFeed.ts` und `groupPosts.ts`. `group_post` ist kein allgemeiner teilbarer Inhaltstyp — immer die Beitrags-Routen verwenden. **Je Landesverband gibt es ein automatisches Projekt** („Grüne Berlin“, `groups.auto_landesverband`, `services/groups/landesverbandProjects.ts`). **Sicherheitsgrenze:** automatisch Admin wird nur, wer eine LGS-Rolle **und** eine bestätigte Adresse (`profiles.email_verified`) genau auf der Domain dieses LV hat (`LV_MAIL_DOMAINS` in `shared/roles/roleFromEmail.ts`, keine Subdomain); die Rolle allein reicht nie, alle anderen kommen nur per Einladungslink. Umgekehrt bekommt eine bestätigte LV-Adresse die fehlende LGS-Rolle ergänzt. Eine Entscheidung (`planLandesverbandAccess`), drei Auslöser: Login, Rollen speichern, Boot. Rezepte und Notebook kommen nur beim Anlegen als einzelne Freigaben hinein, `groups.landesverband` bleibt bewusst leer (die Bindung mischte entfernte Rezepte im Chat wieder dazu). Danach gehört es den Admins: nichts wird zurückgesetzt, ein gelöschtes Projekt nicht neu angelegt, Austritte bleiben.

### Whiteboards

**Ein Whiteboard ist ein Board mit `content.board_type = 'whiteboard'`, dessen Y.Doc ein ggraphic-Dokument ist:** genau eine Seite mit `configId: 'whiteboard'` (Dokumentversion 4, Merge je Element über den Codec `@ggraphic/core/ydoc`). Kollaboration läuft über denselben Hocuspocus-Kanal wie jedes Board. Der Editor ist `BoardSurface` aus `@ggraphic/editor/board`; der Grünerator liefert nur die Hülle: `packages/canvas-editor/src/whiteboard/` (`WhiteboardEditor`, `WhiteboardToolbar`) und `apps/web/src/features/boards/components/WhiteboardView.tsx`.

- **Neue Elementart oder neues Werkzeug = Registrierung, nicht Fallunterscheidung.** Elementarten registriert ggraphic (`registerElementKind` mit `createActions`, `bounds`, `layer`, `dependents`), Werkzeuge `registerBoardTool`. Der Grünerator ruft sie in `whiteboard/registerWhiteboard.ts` beim Laden des Moduls auf, bevor ein Dokument geladen wird (Migrationen hängen an der Art); die Reihenfolge dort ist die der Werkzeugleiste. Eigene Arten des Grünerators erweitern `HostElementKinds`/`HostCanvasActions` über `declare module '@ggraphic/editor/host'` (Vorbild `utils/balkenUtils.ts`), nie über `@ggraphic/editor/internal/...`.
- **F0:** configId `whiteboard`, die State-Keys `stickyNotes`, `penStrokes`, `connectors`, `boardSections`, das Awareness-Feld `boardCursor` und der Text-Key `additionalTexts`. Gespeicherte Dokumente und ältere Clients lesen sie.
- **Lesen ohne Editor:** Die Vorschau (Hocuspocus `contentPreviews.ts`) und der Text-Auszug in `BoardService` (auch für die Mobile-Textliste) lesen die Texte über `whiteboardTexts`/`hasWhiteboardPage` aus `@gruenerator/shared` `boards/whiteboardDoc.ts`; das Duplizieren kopiert über `copyWhiteboardDoc` daneben. Wer das Dokumentlayout anfasst, ändert diese eine Datei.
- **Kommentare** hängen an Elementen: `board_comments.card_id` ist die Element-Id. Gelöschte Elemente behalten ihre Kommentare in der Liste „Kommentare zu gelöschten Elementen“.
- **Grenze:** ab `BOARD_SOFT_LIMIT` (2.000 Elemente) wird es langsam; eine sichtbare Warnung gibt es noch nicht.

### Database & Migrations

- **PostgreSQL**: Schema at `apps/api/database/postgres/schema.sql`. Migrations in `database/postgres/migrations/`, auto-run on startup via `PostgresService.init()`. No `BEGIN`/`COMMIT` in migrations (runner wraps in transaction). **Fresh instance:** on a database without `profiles` the runner loads `schema.sql` first, then retries failed migrations until a pass makes no progress (files run lexicographically, not in dependency order). Provisioning only needs the app role to own the database — `uuid-ossp`/`pg_trgm` are trusted extensions (PG ≥ 13), schema.sql creates them itself. `migrations.db.vitest.ts` builds from zero against the Postgres service in the CI `Tests` job; a migration that fails there fails on every new instance. **SQL im Code prüft niemand außer Postgres** — TypeScript sieht nur Text, Unit-Tests mocken die DB (#6009: `text = uuid` legte Bearbeiten/Löschen von Beiträgen zwei Monate lahm). Deshalb lässt `sqlPrepare.db.vitest.ts` jedes vollständige SQL-Literal aus `apps/api` gegen das migrierte Schema `PREPARE`n; Ausnahmen stehen exakt in `KNOWN_FAILURES`. **Blind** ist er für zusammengesetztes SQL (`${…}`, `+`, `+=`) — wer so baut, braucht einen eigenen `*.db.vitest.ts`.
- **Redis**: Sessions, caching, rate limiting.
- **Qdrant**: Vector embeddings for semantic search. Zwei Stores: jeder Eintrag in `config/qdrantCollectionsSchema.ts` trägt `store: 'content' | 'instance'` (gescrapte Systemsammlungen vs. Nutzerdaten; Wächter `config/qdrantStores.vitest.ts`), Zugriff nur über `getQdrantInstance().readClient(collection)`/`.writeClient(collection)`/`.operations` — nie einen Client cachen. Ohne `QDRANT_CONTENT_URL` bedienen beide Stores `QDRANT_URL` (prod/beta); bgst hält sein eigenes Qdrant für Nutzerdaten und liest `content` mit `QDRANT_CONTENT_READ_ONLY=true` nur lesend aus dem Prod-Qdrant (kein Schema-Abgleich, Schreibversuch wirft `ContentStoreReadOnlyError`). Ist das Content-Ziel nicht erreichbar, bleibt die Instanz verbunden (`init()` wartet höchstens 5 s darauf), Content-Lesezugriffe werfen sofort `content qdrant unavailable`, und `init()` bzw. `readClient()` versuchen die Verbindung im Hintergrund höchstens alle 30 s neu — ein Neustart ist nicht nötig. Skripte, die sich aus `QDRANT_URL` einen eigenen Client bauen (`createQdrantClient`), sehen auf einer getrennten Instanz nur das Instanz-Qdrant, nicht die Content-Sammlungen.

### Friends und Tagesbriefing

**Friends sind dauerhafte Chats, die sich von sich aus melden. Alle teilen ein Gerüst (`services/friends/`), jeder Friend bringt nur seinen Inhalt mit.** Der Rahmen `runFriendProactive` (`proactiveRun.ts`) prüft Profil und Einwilligung, nimmt den Claim im Ledger `friend_runs` (ein Lauf je Person, Friend und Tag in Europe/Berlin, auch über Cluster-Worker), ruft das `compose` des Friends (`FRIEND_RUNTIMES` in `friendRuntimes.ts`), schreibt die Nachricht und kümmert sich um Glocke, Push, Mail, Wiederholung und Selbstabschaltung. Neuer Friend = Definition in `packages/shared/src/agents/friends.ts`, Zugang, Schema der eigenen Einstellungen, `compose`, Agent und Auftrag im internen Repo.

- **Zwei Rhythmen.** `occasion` (Soli): schreibt nur bei Anlass, nur in einen Chat, den die Person geöffnet hat. `daily` (Groala): ein Tagesbriefing, der Rahmen legt den Chat selbst an, ersetzt beim nächsten Briefing nur eigene Nachrichten, auf die niemand geantwortet und die niemand bewertet hat (`rated` steht an der Nachricht), und wartet einen laufenden Turn ab (`deferRun`), statt den Tag zu überspringen.
- **Wann Groala schreibt.** Beim ersten Besuch ab 5 Uhr (`visitFriends`: Login-Hook und `POST /api/friends/visit` beim App-Start). Vorausgerechnet wird zur eingestellten Uhrzeit nur für Personen, die Mail oder Push bekommen; alle anderen kosten ohne Besuch nichts. **Opt-in:** Schalter in Groalas Einstellungen (`friend_prefs.proactive`), ohne Zeile gilt der alte `profiles.proactive_briefing_enabled`.
- **Fakten setzt der Code, das Modell schreibt nur die Sätze dazwischen** (`assistenz/composeBriefing.ts`, `assistenz/personalLines.ts`). Was nicht gelesen werden konnte oder ausgeschaltet ist, heißt nie „nichts offen“ — der Validator verwirft solche Sätze, danach kommt die feste Vorlage. Schlagzeilen stehen immer im Original mit Domain.
- **Einstellungen im Chat ändern:** Werkzeug `friend_einstellungen` (nur im Friend-Chat) zeigt eine Karte `change_friend_settings` mit altem und neuem Wert; geschrieben wird nach dem Klick über `saveFriendSettings`, dieselbe Tür wie die Einstellungsseite und „Anpassen“ auf `/friends` (`apps/web/src/features/friends/`).
- **`/friends` hat je Friend einen Bereich** (`FriendArea`, Raster in `friendLayout.ts`). Groalas große Karte liest `GET /api/friends/:friendId/latest` (`friendLatest.ts`): die Teile des Briefings aus `tool_results.briefing` — dieselben Fakten wie im Markdown, beide entstehen in `composeBriefing`; die Karte bekommt alle Aufgaben, zeigt je Abschnitt drei (allein sechs) und klappt den Rest über den Pfeil im Titel auf —, Solis große Karte zeigt von jedem Landesverband den neuesten Instagram-Post mit Bild, zugeklappt drei (`GET /api/friends/social/lv-posts`, `lvPosts.ts`), auch wenn Soli nicht von sich aus schreibt; Solis Vorschläge stehen nur im Chat. Ein Briefing von gestern zeigt die Karte nie. Die Seite informiert vorerst nur, in die Chats führt die Seitenleiste (Ausnahme: Solis erster Chat, ohne den Soli nicht schreiben kann; der Knopf steht in der Nachrichten-Karte). Gestaltung der Karten: eine Schrift, drei Größen, Grün nur zum Anklicken (`friendStyles.ts`).
- **Groala schreibt ein kurzes Briefing und „Hinweise“.** Das Briefing im Chat ist Gruß, ein Satz, höchstens vier Punkte und der Link auf `/friends`; Schlagzeilen stehen dort nicht mehr. Ein **„Hinweis“** (nicht „Dot“, nicht „Tipp“) ist eine eigene Nachricht zu genau einem Fund: Prüfungen im Code (`assistenz/finds.ts`, Arten in `friendHintKindSchema`) erzeugen Funde mit Faktenblatt, ein zweiter Modellaufruf (`assistenz/hintLines.ts`, Auftrag `friends/assistenz-hinweise.md` im internen Repo) schreibt je Fund oder schweigt, und der Prüfer lässt nur Zahlen und Uhrzeiten aus dem Faktenblatt durch; scheitert er, gibt es keinen Hinweis. Höchstens zwei je Lauf, ohne Postfach und Web. **Zwei Ledger:** `friend_runs` bleibt eine Zeile je Tag fürs Briefing, `friend_hints` führt die Funde (geschrieben oder geschwiegen, Schlüssel gehasht, bewusst nicht eindeutig: eine lange liegende Karte darf nach 30 Tagen wieder kommen). Drei Fallen: Briefing und Hinweise entstehen in einer Transaktion und brauchen `clock_timestamp()`, sonst ist ihre Reihenfolge im Chat zufällig; `removeUnanswered` ersetzt nur Briefings, nie eine Nachricht mit `tool_results.hint`; und wer „geöffnet“ oder „aktiv“ liest, liest beide Ledger (`listFriendSummaries`, `dueDailyRuns`). Schalter `hints` in `friend_prefs.own`; ein erzwungener Lauf löscht keine `friend_hints`-Zeilen. Eval: `pnpm --filter @gruenerator/api eval:friend-hints`.
- **Titel verlassen den Chat nicht:** Push, Mail, Ledger und Logs tragen nur Anzahlen.
- **Zugang je Friend** in `FRIEND_ACCESS` (`friendAccess.ts`), seit 01/2027 für beide `alle`; Auswertungen und `force` bleiben bei Instanz-Admins. Ohne `known` bekommt ein Client nur Soli oder 404: ausgelieferte Apps zeichnen sonst Soli für Personen, die sie nicht nutzen dürfen.
- **Fallen:** andere Nachrichten in Groalas Chat dürfen nicht `intent: 'friend_proactive'` tragen, sonst räumt das nächste Briefing sie weg; „zuletzt bearbeitet“ und Startvorschläge müssen Friend-Chats auslassen; `postedDetection` und Reaktionsquoten gelten nur für `social`.

**Das Lagebild** (Partei + Welt, je Monitor-Locale) entsteht stündlich im Monitor-Refresh (`refreshLagebild`) und liegt in `monitor_lagebilder` plus Redis — kein Modell je Person dafür. Das Modell wählt dort nur aus: Eine Nacherzählung hat im ersten echten Lauf einen Namen erfunden und eine Schlagzeile über eine reale Person ins Gegenteil gedreht. Aufgaben kommen aus `services/boards/myOpenCards.ts`: offene, per Profil-Id zugewiesene Karten, auf eigenen Boards auch datierte ohne Zuständige; Briefing und Chat lesen dieselbe Liste.

**Die alten Briefing-Chats** („Dein Tag · 6. Nov.“, `daily_briefings`) entstehen seit 12/2026 nicht mehr; vorhandene bleiben lesbar. `POST /api/briefing/today` bleibt für ausgelieferte Apps stehen und stößt nur noch den Besuch an.

Lokal testen: `npx tsx --conditions=development scripts/seed-dev-groala.ts --scenario=full` (nur Dev-Bypass-Person, `--reset` räumt ab), dann „Jetzt nachsehen“ im Aktivitäts-Dialog (Menü neben Groala in der Seitenleiste).

### Grünerator Wrapped

**Eine Ausgabe ist eine Konstante, ihre Zahlen sind eingefroren.** `WRAPPED_EDITION` (`packages/contracts/src/schemas/wrapped.ts`) legt Zeitraum und Beginn der Nutzungserfassung fest (`usageFrom`, 11.08.2026 — der erste Tag mit Zeilen in `user_usage_daily` auf Prod; der Code kam am 24.07., Prod erfasste erst ab dem Deploy). Strom und CO₂ sind nur ab dort gemessen; die Plattform-Story rechnet sie über die Anfragen aufs Jahr hoch (`extrapolateFootprint`, Startmonat anteilig nach Tagen) und zeigt sie als „ca.“ mit dem Hinweis, dass die Zahl eher zu hoch liegt (im Frühjahr weniger Modellaufrufe pro Anfrage). „Dein Jahr“ bleibt bei „seit 11. August“. **Anfragen zählen fürs ganze Jahr** aus dem, was ohnehin gespeichert ist: eigene Chat-Nachrichten (`role = 'user'`, dem Thread-Besitzer zugerechnet) plus `generation_logs` der alten Text-Generatoren (bis Juni 2026) — eine Tür, `services/wrapped/yearActivity.ts`. Daraus entstehen Jahreszahl, Monatsverlauf, Formate (`wrappedFormatSchema`), aktive Personen und die Schwellen für „Du gehörst zu den aktivsten … %“ (nur Schwellen, keine Personen im Stand). Was der Chat getan hat (Sharepics, Websuche, grünes Wissen …), steht nicht in der Spalte `chat_messages.tool_calls` (nie beschrieben), sondern je Antwort in `tool_results`: `intent` (seit Februar, trägt das frühe Jahr, als Sharepic und Suche Router-Zweige waren) und `toolCalls[].toolName` (der Loop, ab Sommer). `CHAT_TOOL_KEYS` in `yearActivity.ts` bildet beide auf `wrappedChatToolSchema` ab, eine Antwort zählt je Art einmal; was dort fehlt (`rezept_laden`, Anhänge lesen, `agentic`, `direct`), ist Mechanik und zählt nicht. **Gezeigt wird, was im Chat entstanden ist** (`WRAPPED_CREATION_TOOLS`: Sharepics, Bilder, Reels, Dokumente …), nicht über welchen Weg: fast alle nutzen nur den Chat, eine Frage „Chat oder Generator?“ verstand niemand. Nachschlagen (Websuche, Programme und Notebooks, Parlamente, Webseiten) steht nur als Nebensatz unter „Dein Typ“; die Plattform-Folie zeigt nur die drei häufigsten Arten. **Aussehen: flache geometrische Formen** (Scheiben, Kuppeln, Ringe, Viertelkreise, Balken, ein drehendes Zahnrad; Raleway 700/800) nach dem Claude-Design-Artefakt „Grünerator Wrapped 2026“. Jede Folie ist eine `Stage` (`slides/parts.tsx`): Text links, Bild rechts; auf dem Handy fällt das Bild unter die Überschrift, ohne Positions-CSS je Folie. Die Bausteine (`Tiles`, `Bars`, `Panel`, `Receipt`, `DotGrid`, `Clock`) liegen in `slides/pieces.tsx`, die Formen in `slides/shapes.tsx`; sie nehmen nur Daten, keine Positionen — alles fließt, damit eine Folie auch auf 375 × 667 ohne Scrollen passt. Farben kommen ausschließlich aus den Tokens in `wrapped.css`: eine Palette, je Fläche (`data-surface`: ink, mint, sand, night) die Rollen `--wr-bg/fg/accent/…`, und Kacheln wechseln Ton (`.wr-toned`) und Eckform (`.wr-shaped`) über `nth-child` — eine neue Fläche ist ein Token-Block, kein neues Komponenten-CSS. Vor dem Abspann wirbt eine Folie für Bundestag Wrapped (`bundestag`, Rolle `crossover`); Quizfragen fragen nur nach Erstelltem (`creationQuiz`), die alten Format-Quizfelder (`quizzes.format`, `me.quiz`) bleiben im Schema, werden aber nicht mehr erzeugt. Plattform- und LV-Stories rechnet ein Lauf einmal und legt sie in `wrapped_snapshots` ab (`services/wrapped/`), damit geteilte Zahlen sich nach NLP-Nachtagging oder neuen Energie-Koeffizienten nicht mehr ändern; nur „Dein Jahr“ (`GET /api/wrapped/me`) ist live und wird nie gespeichert. Ablauf über die Admin-Seite **Wrapped** (`/admin/wrapped`, `POST /api/auth/admin/wrapped/run`, `routes/admin/adminWrappedContractRouter.ts`; der GitHub-Workflow und `/api/internal/wrapped/compute` sind weg): `dry` (Abdeckung je LV), `compute` (Entwürfe, für Instanz-Admins mit `?preview=1` sichtbar), `publish` (ohne Neuberechnung), alles auch je LV. **Falle:** Rechnen setzt eine veröffentlichte Story wieder auf Entwurf (`writeSnapshot` leert `published_at`), deshalb fragt die Seite vorher nach. Verrauschte Köpfe, Begriffe oder Themen eines LV leert `omit` (`<lvId>:<abschnitt>`, auf der Seite „Leeren:“) vor dem Schreiben; die Auswahl gilt nur für den nächsten Lauf. Die LV-Zahlen kommen aus derselben Rechnung wie die Notebook-Übersicht (`aggregateOverview`, `signatureTerms`), nur mit Zeitfenster — eine zweite Themen- oder Begriffsrechnung gibt es nicht. **Österreich** hat kein LV-Notebook mit datiertem Material (gruene.at: 9 datierte Seiten 2026); seine Story liest dazu die Anträge des Grünen Klubs im Nationalrat aus der Filter-API des Parlaments (`services/wrapped/klubDocs.ts`, CC BY 4.0) — Themen aus den Parlamentsthemen, Köpfe = grüne Antragsteller*innen. Antwortet das Parlament nicht, ist die Story `unavailable`, nie eine halbe. Nicht OTS: dort liegen die Klub-Aussendungen, aber die APA behält sich Text- und Data-Mining vor (`ots.at/tdmrep.json`). Lokal: `npx tsx --conditions=development scripts/seed-dev-wrapped.ts` (Dev-Bypass). **Seit 21.12.2026 für alle angemeldeten Personen sichtbar.** Wieder schließen heißt: `WRAPPED_ADMIN_ONLY` (`services/wrapped/adminOnlyGate.ts`) auf `true` (hängt `requireInstanceAdminMiddleware` vor `/api/wrapped`) und `wrapped` zurück in `adminToolsGate.tsx` (Routen, Suche, Karte auf der Notebook-Übersicht).

### Gedächtnis

**Erinnerungen sind Zeilen in `user_memories` (Postgres) mit Fakten-Vektoren in Qdrant; alles läuft über `services/memory/`** (`memoryService` schreibt, `memoryRetrieval` wählt je Turn aus, `memoryPrompt` rendert, `memoryImport`, `memoryReview`). Das Chat-Werkzeug ist `routes/chat/agents/memoryTools.ts`, die API `routes/memory/memoryContractRouter.ts`, die Einstellungen `apps/web/src/features/settings/tabs/MemoriesSection.tsx`.

- **Herkunft ist ein Zusatzfeld.** Gespeichert steht `chat|manual|auto|import` in `user_memories.source`; auf dem Draht trägt `origin` diesen Wert, und `source` bleibt zweiwertig (`chat`/`manual`), weil ausgelieferte Clients es gegen das alte Enum `['chat','manual']` prüfen und an `auto`/`import` scheitern würden. Die Projektion steht im Contract-Router und fällt frühestens 2027-06-01.
- **Projekt-Gedächtnis verlässt sein Projekt nie.** `group_id` ist der Geltungsbereich; ein Chat liest `listApplicable(userId, groupId)` = allgemeine Einträge plus die des Projekts, und `groupId` kommt nur aus dem mitgliedschaftsgebundenen Projekt-Scope. Notebook-Stream und Import lesen fest `null`. Austritt, Entfernen und Projekt-Purge räumen die Einträge ab (`forgetProjectMemories`, `removeGroupVectors`).
- **Temporärer Chat (`chat_threads.is_temporary`):** `memoryEnabled` ist dort aus. Ausgeschlossen wird er in Liste und Cursor (`threadsContractRouter`), Suche (`chatSearchService`), Rückgriff (`pastChatRecallService`, `threadRecallEmbeddingService`), Tagesbriefing (`collectInputs`), Titel/Tags (`postResponseService`) und beiden Teilen-Routern. **`getSpaceRecallScope` filtert ihn absichtlich nicht:** ein temporärer Chat in einem Projekt behält dessen Scope, die Treffer filtern die Leser oben. Gelöscht wird hart durch `services/cleanup/temporaryThreadSweeper.ts`; was im Chat entstand (Dokumente, Sharepics), bleibt.
- **„Chat behalten“ (`chat_threads.kept_at`, `routes/chat/services/temporaryThreadKeep.ts`):** ein bedingtes UPDATE macht aus dem temporären einen normalen Chat; der Sweeper wiederholt `is_temporary = true` in seinem DELETE, deshalb gewinnt genau einer von beiden. Was vor `kept_at` geschrieben wurde, liest das Gedächtnis nie: `chatHistorySource` filtert es im SQL, die Durchsicht bekommt nur so viele letzte Turns, wie `countReviewableTurns` erlaubt. Eine Kopie des Chats trägt `kept_at` mit.
- **Chat-Kopien (`routes/chat/services/threadForkService.ts`, „In eigenem Chat fortsetzen“ und „Ab hier neuer Chat“):** Kopfkommentar sagt je Feld, was mitkommt; ein eigener Chat nimmt Anhänge, Projekt und Chat-Einstellungen mit, ein fremder nur Nachrichten. **Falle:** Kopie und Original teilen sich die Qdrant-Chunks eines Anhangs (`document_id`). Stempeln und Löschen gehen deshalb nur über `setAttachmentVectorsDeletedAt`/`deleteAttachmentVectors`, die vorher nachsehen, ob ein anderer lebender Chat die Datei noch nutzt.
- **Im Chat steht nur, DASS sich das Gedächtnis geändert hat, nie was.** Hat die Durchsicht geschrieben, zeigt die Antwort „Gedächtnis aktualisiert“ (Klick öffnet Einstellungen → Erinnerungen): gespeichert als `tool_results.memoryUpdatedFor` mit der Id der Person, live über das Ereignis `memory_updated` im Benachrichtigungs-Strom, weil der Chat-Strom da schon zu ist (die Mac-App hat diesen Strom nicht und zeigt die Zeile erst beim nächsten Öffnen). Das Werkzeug `memory` zeichnet weiter nichts (`SEARCH_PROGRESS_TOOLS`, `toolStatusLine.ts`); sehen und verwalten lässt es sich nur in Einstellungen → Erinnerungen (die Projektseite zeigt es nicht), nach „Merk dir …“ bestätigt die Antwort selbst.
- **„Von selbst merken“ schreibt erst nach dem Speichern der Antwort.** `memoryReview.plan` rechnet neben der Antwort (`streamStages/memoryReviewStage.ts`); `persistStage.ts` ruft `applyMemoryReviewAfterPersist` erst, wenn die Assistant-Nachricht gespeichert und nicht verworfen ist, nach dem Stream-Ende und ohne darauf zu warten — sonst wird nichts geschrieben. Sie ist bei neuen Konten standardmäßig an, ältere behalten ihre Einstellung (`profiles.memory_auto_enabled`); gelesen wird der Schalter aus der Datenbank, nicht aus der Sitzung, denn dort friert Better Auth die Nutzerzeile bis zu 30 Tage ein. Die Durchsicht läuft nur für Web-Clients (`platform === 'web'`, die App hat keine Verwaltung zum Prüfen oder Löschen) und nie in geteilten Chats. Das Modell sieht nur, was die Person tippte (`reviewableText`: Auftragsteil von `splitOrder`, höchstens 600 Zeichen), nie Anhänge oder Werkzeug-Ergebnisse.
- **Aus meinen Chats lernen** ist eine dritte Quelle des Imports (`POST /api/memory/import/from-chats`), kein eigener Schreiber: `chatHistorySource.ts` liest nur Getipptes (`reviewableText`) aus den jüngsten 50 privaten Chats (nie Projekt-, geteilte, temporäre, Friend- oder Doc-Chats), und gespeichert wird erst nach Auswahl über `/api/memory/import` mit Herkunft `import`. Wer die Teilen-Bedingungen in `threadsContractRouter` ändert, zieht das SQL dort nach.
- **Eval der Durchsicht:** `pnpm --filter @gruenerator/api eval:memory-review` (Fälle `evals/memory/memoryReviewCases.jsonl`, vergleicht die Stufen `standard` und `trivial`, braucht echte Provider-Keys in `apps/api/.env` und läuft deshalb nicht in `pnpm test`). Wer Prompt oder Stufe der Durchsicht ändert, fährt sie vorher und nachher.

### Papierkorb (Soft-Delete)

**Löschen heißt bei nutzereigenen Inhalten: die Zeile bleibt, sie bekommt `deleted_at`.** Nach 30 Tagen räumt der Purge-Worker (`services/trash/trashPurgeService.ts`) sie samt Dateien, Qdrant-Punkten und Yjs-Zeilen ab; bis dahin stellt `/papierkorb` sie wieder her. Welche Tabellen dazugehören und wie jede getrasht, wiederhergestellt und gepurgt wird, steht an genau einer Stelle: `services/trash/trashRegistry.ts`. `collaborative_documents` trägt zusätzlich das alte `is_deleted` — die CHECK-Constraint `collaborative_documents_trash_pair` zwingt beide Felder gleich (`COALESCE(is_deleted, false) = (deleted_at IS NOT NULL)`); wer `is_deleted = true` ohne `deleted_at` schreibt, bekommt einen 500, und das ist gewollt.

**Jeder vergessene Leser ist ein Leck aus dem Papierkorb** — in eine Liste, eine Suche, einen öffentlichen Link. Der Wächter ist `services/trash/trashReaders.vitest.ts`: er liest den Quelltext und verlangt für jedes SQL-Literal mit `FROM|JOIN <tabelle>` und jedes Drizzle-`.from()` den Trash-Zustand **im selben Statement** (`deleted_at IS NULL`, `IS NOT NULL` für die Papierkorb-Seite selbst, `notTrashed(<tabelle>)` bzw. `isNull(<tabelle>.deleted_at)` am Drizzle-Symbol **der gelesenen Tabelle**, bei `collaborative_documents` auch `is_deleted = false`). Ein Allowlist-Eintrag mit `marker` gilt nur für die Statements, deren SQL den Marker enthält; ohne `marker` entschuldigt er jeden ungefilterten Leser der Tabelle in der ganzen Datei — dauerhafte Ausnahmen in einer Datei mit gefilterten Lesern brauchen deshalb einen Marker. Die Liste ist in beide Richtungen exakt: ein toter Eintrag ist ebenso rot wie ein neuer ungefilterter Leser. **Falle:** eine Klausel an einem Alias, der auf `groups` zeigt (`INNER JOIN groups lg … lg.deleted_at IS NULL`), filtert das Projekt, nicht die Inhaltszeile — sie entschuldigt nur Leser von `groups`. Dasselbe in Drizzle: `notTrashed(sharedMedia)` im `leftJoin` entschuldigt nicht das `.from(studioAssets)`. SQL, das aus Tabellennamen zusammengesetzt wird, sieht der Scan nicht; es steht in `FRAGMENTED_SQL`.

**Bewusst ohne Filter:** die Datei- und Link-Sweeper unter `services/cleanup/` (ihr „gibt es die Zeile noch?" muss getrashte Zeilen sehen, sonst löschen sie deren Dateien, bevor die Frist um ist) — sie stehen mit Begründung in der Allowlist. **Bewusst hart gelöscht:** leere Chat-Threads (der Client räumt sie ständig ab und würde den Papierkorb fluten) und Threads mit `doc_id` (der Doc-Chat wird beim Löschen geleert, `uq_chat_threads_doc_id` ließe neben dem nächsten frischen Thread keinen getrashten zu); der Thread-DELETE meldet deshalb `trashed: boolean`, und nur bei `true` bietet der Web-Client „Rückgängig" an. **Eindeutigkeit gilt nur unter lebenden Zeilen**: die Unique-Keys sind partiell (`WHERE deleted_at IS NULL`, `zz_20260929b_trash_partial_unique.sql`) — wer neu anlegt, was im Papierkorb liegt, bekommt den Schlüssel, und die Wiederherstellung der alten Zeile endet in 23505 → 409.

**Was keinen Postgres-Leser hat, braucht einen eigenen Riegel.** Die Chunks von Chat-Anhängen liegen in der Qdrant-Sammlung `documents` ohne `documents`-Zeile, die eine Suche filtern könnte: beim Trashen eines Threads bekommen sie `deleted_at` in die Nutzlast, beim Wiederherstellen verlieren sie es, und die **ungescopten** Suchen in `DocumentSearchService/searchOperations.ts` verlangen `is_empty: deleted_at`. Gescopte Suchen (`documentIds`) prüfen den Stempel bewusst nicht — ein beim Wiederherstellen fehlgeschlagenes Entstempeln darf die Anhänge nicht im eigenen Thread verstecken. **Likes** (`entity_likes`, polymorph, ohne FK) räumt jeder Purge für seine Art selbst ab; einen Sweep „Like ohne Zeile" gibt es absichtlich nicht, weil Vorlagen-Likes auch auf System-Vorlagen ohne `user_templates`-Zeile zeigen. **Kontolöschung** bleibt hart und läuft am Papierkorb vorbei: `services/user/accountDeletionCleanup.ts` räumt vor dem Profil ab, was keine FK-Kaskade erreicht — jedes Dokument, das niemand anderes besitzt (sonst bliebe es mit `created_by = NULL` herrenlos liegen) — vorher gehen Dokumente mit Blogartikel an einen anderen Admin der Website (`handOverArticleDocuments`), ohne Erben bleiben sie herrenlos und privat und werden mit dem Artikel gepurgt —, alle Notebooks der Person in Qdrant samt Likes (die Postgres-Tabelle `notebook_collections` ist tot, ihre Kaskade räumt nichts) und die Likes der Person.

**Der Purge-Worker läuft im Probelauf**, bis die Code-Konstante `APPLY` in `trashPurgeService.ts` auf `true` steht — absichtlich kein Env-Schalter. Umschalten erst nach einem Deploy mit sauberen Probelauf-Logs je Kind.

### Content Sync & Scraping

Scrapers in `apps/api/services/scrapers/`. Automated via GitHub Actions (`content-sync.yml`): hourly for Landesverbände, daily for rest. Entry: `apps/api/update-all-content.ts`.

**NEVER full rescrape** (`--force` on all). Only targeted subsets (e.g. PDFs via `reprocess-pdfs.ts`). `satzungen_documents` is dormant — exclude.

**PDFs werden pro Datei nur einmal ausgelesen.** Die Dedup-Kette hing lange am Hash des _extrahierten Texts_ — der liegt aber erst nach Download, PDF.js-Parse und (bei Scans) einem seitenweise abgerechneten Mistral-OCR-Lauf vor, sodass jedes unveränderte PDF in jedem nächtlichen Lauf voll bezahlt und erst danach als „unchanged" verworfen wurde. Davor stehen jetzt zwei Gatter aus `services/scrapers/utils/binaryFingerprint.ts`: ein bedingter GET (`If-None-Match`/`If-Modified-Since` → 304 spart schon den Download) und ein SHA-256 über die rohen Bytes gegen den gespeicherten `file_hash`. **Wer ein drittes Gatter baut, muss das Nachtragen mitbauen:** ein PDF mit unverändertem Text schreibt keine Punkte, also persistiert nur der `unchanged`-Zweig (`DocumentProcessor.#refreshExtraPayload` bzw. `ProgramPdfScraper.#persistFingerprint`) den Fingerprint — ohne ihn bliebe jeder Punkt für immer ohne `file_hash` und das Gatter griffe nie. Aus demselben Grund gilt ein Punkt **ohne** gespeicherten `file_hash` als unbekannt, nicht als unverändert: er wird genau einmal ausgelesen und trägt danach seinen Hash.

**Ob die Gatter greifen, steht im Sync-Bericht, nicht in `stored/updated/skipped`.** Dort zählt ein vor der Extraktion übersprungenes Dokument wie ein danach übersprungenes — kosten tun sie sehr verschieden. `services/scrapers/extractionRecorder.ts` zählt deshalb getrennt: was ausgelesen wurde (mit Seitenzahl und OCR-Anteil), was _umsonst_ ausgelesen wurde (Text danach unverändert — die Zahl, die gegen 0 gehen soll), und was welches Gatter abgefangen hat. Gezählt wird an den Scraper-Aufrufstellen, **nicht** in `OcrService`: derselbe Dienst bedient Chat-Uploads und Notebook-Ingest, die im langlebigen API-Prozess sonst als Sync-Arbeit mitzählten. Der Puffer muss gedrained werden (wie bei `syncEventRecorder`), sonst trägt ein Lauf seine Zahlen in den Bericht des nächsten.

**`full_text` und `chunk_text` sind nicht derselbe Text.** Was ein Scraper an `smartChunkDocument` übergibt und als `full_text` ablegt, ist strukturerhaltend: Überschriften als `#`-Zeilen, Absätze durch eine Leerzeile getrennt. Das Plattdrücken für die Einbettung passiert **ausschliesslich** im Chunker und landet ausschliesslich in `chunk_text`. **Kein Scraper darf `.replace(/\s+/g, ' ')` auf Fließtext anwenden** — `segmentBlocks` arbeitet zeilenweise, ohne `\n` gibt es genau einen Block ohne Überschriftenpfad, und der Struktur-Pfad ist per Konstruktion unerreichbar. Genau so lagen `bundestag_content`, `gruene_at_documents` und `boell_stiftung_documents` im Index (#3163). Für Titel und Beschreibung bleibt `cleanText` richtig; für Fließtext ist `htmlToStructuredText` (`services/scrapers/utils/htmlCleaner.ts`) die einzige Tür, und `services/scrapers/fulltextStructure.vitest.ts` hält die vier Aufruforte fest — der Riegel liest den Quelltext, weil das Kaputte eine einzelne Zeile ist, die kein Typcheck sieht.

**Diese Reparatur braucht kein `--force`.** Für die drei Sammlungen gibt es kein Fingerprint-Gatter, nur einen Textvergleich **nach** der Extraktion (`content_hash === generateHash(content.text)`). Die Reparatur ändert `content.text` jedes Dokuments, also jeden `content_hash`, also gilt beim nächsten regulären Vollauf jedes Dokument als `updated` und wird neu zerlegt und neu eingebettet — der tägliche Cron um 03:00 CET heilt den Bestand von selbst. Keine zusätzlichen Downloads, kein OCR, keine Seiten.

**Chunk-Grenzen folgen der Struktur, und das hängt an einem einzigen Argument.** `smartChunkDocument` (`apps/api/services/document-services/TextChunker/`) zerlegt den Text zuerst in Blöcke (`blockSegmentation.ts`): eine Pipe-Tabelle bleibt ein Stück (bis 1800 Zeichen — dieselbe Zahl wie `PROMPT_SOURCE_MAX_CHARS`, sonst schneidet der Antwort-Prompt die sorgfältig geteilte Tabelle mitten in einer Zeile wieder ab; darüber zeilenweise mit wiederholter Kopf- und Trennzeile), ein Abschnitt endet an seiner Überschrift, und der Überschriftenpfad steht als `heading_path`/`heading`/`chunk_type`/`section_index` im Payload sowie vor dem Chunk im Einbettungstext (`embeddingText.ts`). Innerhalb eines `text`-Blocks ist alles wie vorher: `sentenceRepack` auf 1600 Zeichen mit 400 Überlappung. Kurze, benachbarte Textblöcke desselben Abschnitts werden vorher zusammengefasst (`mergeSiblingTextBlocks`) — ohne das bekommt jeder Block seinen eigenen Chunker-Lauf, nichts fasst über eine Blockgrenze hinweg zusammen, und ein überschriftendichtes Dokument zerfällt in einen Kleinstchunk je Abschnitt. **Die Erkennung hängt daran, dass die Blockzerlegung `cleanTextForEmbedding(text, true)` sieht** — mit der Vorgabe `preserveStructure=false` ersetzt die Funktion jedes `\s{2,}` durch ein Leerzeichen (`services/text/cleaning.ts:74-76`) und macht aus einer Tabelle eine Zeile, bevor irgendjemand sie erkennen kann. Wer das Argument „aufräumt", schaltet den Mechanismus still ab; der Wächter dagegen ist `blockSegmentation.vitest.ts`. Der zweite Wächter ist `chunkingGolden.vitest.ts`: ein Dokument **ohne** Markdown-Überschriften und **ohne** Pipe-Zeilen läuft über einen Schnellpfad durch den alten Code und muss byteweise dieselben Chunks erzeugen — die Sprengweite dieser Änderung ist damit exakt „Dokumente mit Überschriften oder Tabellen". Im Payload steht, welcher Chunker einen Punkt geschrieben hat: `chunkingMethod: 'structure-blocks'` gegen `'langchain-sentences'`. Zwei Dinge, die dabei nicht stimmen und je ein Issue haben: `'langchain-sentences'` ist gelogen, es ist kein LangChain installiert (#3135), und **eine Code-Änderung am Chunker wirkt nur auf neu eingelesene Dokumente** — für den Bestand braucht es einen Re-Chunk aus gespeichertem Volltext, den es heute nicht gibt. Bis der Re-Ingest aus #3145 gelaufen ist, stehen in derselben Sammlung deshalb Vektoren nebeneinander, die MIT und OHNE vorangestellten Überschriftenpfad eingebettet wurden; wer Ähnlichkeitswerte zweier Treffer vergleicht, vergleicht dann zwei verschieden gebaute Eingaben.

### Authentication

Keycloak OIDC via Passport.js. Multiple IdPs (.de, .at, .eu). Sessions in Redis.

**Better Auth**: Config at `apps/api/config/betterAuth.ts`. Tables use `ba_` prefix, snake_case columns. `fields` mapping must cover every camelCase→snake_case column or Kysely queries fail.

**Sherpa-ID (Grünes Netz):** Die Keycloak-ID des Grünen Netzes wechselt, wenn dort ein LDAP-Eintrag gelöscht und aus Sherpa neu synchronisiert wird; dann scheitert der Login im Broker (Realm `gruenerator`) mit „Das Benutzerkonto existiert bereits“, weil die alte Verknüpfung blockiert (Reparatur bis dahin: Link unter *Identity provider links* trennen, nicht das Konto löschen). Stabil ist die Sherpa-ID, Claim `uidnumber`. Seit 10.12.2026 schreibt jeder Grünes-Netz-Login sie nach `profiles.sherpa_id` (`config/sherpaIdSync.ts`, nur aus dem **ID-Token** — Better Auth liest das Access-Token nie; dafür braucht es in Keycloak einen Attribute Importer am IdP und einen ID-Token-Mapper am Client). Die Abdeckung zeigt `/admin/sherpa-id`. **Frühestens am 10.12.2027** wird der Broker umgestellt: Verknüpfungen mit bekannter Sherpa-ID umschreiben, die übrigen trennen, Mapper `${CLAIM.uidnumber}` → `BROKER_ID` einschalten. Der `sub` des Realms `gruenerator` und damit der Grünerator bleiben davon unberührt. Das Offboarding sucht zuerst über `sherpa_id`.

**Dev Auth Bypass**: `VITE_E2E_AUTH_BYPASS=true` + token in `apps/web/.env`, `ALLOW_DEV_AUTH_BYPASS=true` + token in root `.env`. Production fail-fast: `ALLOW_DEV_AUTH_BYPASS=true` in prod → HTTP 500.

**Local background removal (rembg)**: prod uses an external rembg service; locally (e.g. with the dev auth bypass) run `pnpm dev:rembg` — a lightweight stand-in on `127.0.0.1:7070` (small u2netp model, lower quality than prod; first run creates `.cache/rembg-lite-venv`). The API uses it automatically in development when `REMBG_URL` is unset; override with `REMBG_LITE_PORT` / `REMBG_LITE_MODEL`.

**Debugging the PRODUCTION bundle locally** (bundle-only bugs: chunk init order, lazy-load timing): the bypass is baked in at BUILD time (`import.meta.env` is inlined), so set `VITE_E2E_AUTH_BYPASS=true` in `apps/web/.env` BEFORE `pnpm build:web`, then serve with `cd apps/web && VITE_E2E_AUTH_BYPASS=true VITE_DEV_AUTH_BYPASS_TOKEN=<token> npx vite preview --port 3101`. The preview proxy (vite.config `preview.proxy`) forwards `/api` to the local backend on :3001, attaches the `x-dev-auth-bypass` header AND rewrites the `origin` header to `http://localhost:3000` — the backend's CORS allowlist only accepts :3000, so without the rewrite every API call fails with "Not allowed by CORS". Port 3000 is often taken by a running dev server; any other port works because of the rewrite. In worktrees, `.env` files are untracked — copy them from the main checkout first.

### App-Push

**Push geht direkt an APNs bzw. FCM, nie über Expo.** Expo kam am 10.08.2026 raus (`704197ab70`, Drittlandübermittlung): `getExpoPushTokenAsync` fragte bei jedem Start in den USA nach, jede Meldung lag dort im Klartext. Seit `services/push/` gilt:

- **Kein Klartext in einem Push.** Jede Meldung ist mit dem Schlüssel verschlüsselt, den das Gerät selbst erzeugt hat (`pushCrypto.ts`, AES-256-GCM). Der sichtbare iOS-Text ist die Konstante `APNS_FALLBACK_ALERT`, Android bekommt nur Daten. Collapse- und Thread-IDs sind je Gerät per HMAC gebildet, damit Apple Projektmitglieder nicht über eine gemeinsame ID verknüpfen kann.
- **Nur native Tokens** (`getDevicePushTokenAsync`), registriert erst nach dem Opt-in in der App.
- **Ein Gerät lebt mit seiner Sitzung.** `push_devices.session_id` hängt per CASCADE an `ba_sessions`, und der Versand prüft `expires_at`. Mit dem Abmelden ist der Push also weg. `NULL` gibt es nur beim Dev-Bypass.
- **Was pushen darf, steht in `PUSH_NOTIFICATION_GROUPS`** (`packages/contracts/src/schemas/notifications.ts`), sonst nirgends. Präferenzen engen nur ein, und Push braucht zusätzlich `in_app`: Das Web zeigte ab 08/2026 keine Push-Spalte, ein gespeichertes `push` ist dort der Preset-Default und keine Entscheidung.

### AI Providers

**Vor jeder Änderung an Modellen, Lanes, Ausweichketten, Transkription, Reranking oder Suche `docs/CLAUDE-ai-providers.md` lesen** — dort stehen die Messwerte, die Ausweichtabelle je Stufe und die Fallen.

- **In Benutzung:** Mistral (primär), Melious, Cortecs, GreenPT, LiteLLM/verdigado, Flux/BFL (Bilder), Staan (Websuche), KugelAudio (Stimme). **Kein direkter Anbieter mehr:** Regolo und Scaleway (Kennungen bleiben als F0 lesbar). Nicht in Produktion: Together AI, AssemblyAI, Gladia, Bedrock/Claude. Was wirklich gilt, steht in `ProviderName` (`services/ai/providers.ts`).
- **Routing nur über `AI_LANES`** (`services/ai/lanes.ts`). Alles Kleine zeigt auf `SPEED_ROUTE` oder `ECO_ROUTE` (`services/ai/tierRoutes.ts`). Eine freie Modellwahl gibt es nur im Modellwähler des Chats (`routes/chat/agents/providers.ts`).
- **Chinesische Modelle sind gesperrt** (`isExcludedTextModel`), einzige Ausnahme ist die freischaltpflichtige Lane Panda (`services/user/pandaEntitlement.ts`).
- **Ketten sperren den stillen Tausch in `getModel`** (`acceptTarget: () => false`), sonst läuft unter dem Namen einer Stufe ein anderes Modell. Gemma 4 `:speed` steht in keiner Ausweichkette (#6876).
- **Mistral 5 Nano/Flash** lehnen Temperatur ausser 1.0, `top_p`, Penalties und die Denkstufe `medium` mit HTTP 400 ab; das fängt `providerInstances.ts` ab.
- **Keine Platzhalter-Schlüssel in `vitest.config.ts`:** sie schalten die Live-Tests frei.
- **Websuche hat eine Tür:** `services/search/web/webSearch.ts`, Reihenfolge in `WEB_SEARCH_CHAIN`. Ein neuer Adapter trägt ein, was er nicht kann (`unsupported`).
- **`similarity` ist nicht überall ein Kosinus:** Schwellen lesen `dense_similarity ?? similarity`.
- **KugelAudio:** ein 429 „Concurrent generation limit“ ohne Gleichzeitigkeit heisst meist leeres Guthaben.

## Development Conventions

### Git Safety

- **NEVER `git stash`/`git stash pop`** — causes merge conflicts, loses work. Commit to a branch instead.
- **Before PR**: `git fetch origin master` to ensure fresh remote ref.
- **Regular merge only** (not squash). Squash breaks commit identity of stacked branches.
- **PR merges require admin.** Ohne `--admin` scheitert `gh pr merge`. Mergen nur auf ausdrücklichen Wunsch der Person, dann `gh pr merge <nr> --merge --admin`.
- **Gestapelte PRs: zwei Arten, zwei Wege.** `gh api -H "X-GitHub-Api-Version: 2026-03-10" repos/netzbegruenung/Gruenerator/pulls/<nr> --jq .stack` sagt, welche vorliegt.
  - **Nativer Stack** (`.stack` gesetzt, z. B. `{"base":{"ref":"master"},"position":2}`): `gh pr merge` und `PUT …/pulls/<nr>/merge` werden abgelehnt („part of a stack“), die Basis lässt sich nicht umhängen. Gemergt wird über `gh api -X PUT repos/netzbegruenung/Gruenerator/pulls/<nr>/merge-async -f merge_method=merge -f merge_action=direct_merge -F bypass_rules=true`; das Ziel ist `.stack.base` (master), auch wenn `base.ref` noch den unteren Branch zeigt. Die PRs darüber hängt GitHub nach dem Merge selbst um.
  - **Nur per Branch gestapelt** (`.stack` ist `null`): Vor dem Merge `gh pr edit <nr> --base master`, sonst landet der Merge im unteren Branch statt in master.
  - **Den Branch eines gemergten Basis-PRs erst löschen, wenn kein offener PR mehr darauf zeigt** (`gh pr list --base <branch> --state open`). Am 09.10.2026 hat das zu frühe Löschen von `feat/sharepic-vorlagen` die PRs darüber geschlossen statt umgehängt (#4337, #4341). Reparatur: Ref auf den gemergten Head-SHA neu anlegen (`gh api -X POST …/git/refs -f ref=refs/heads/<branch> -f sha=<sha>`), dann `gh pr reopen`.
  - Nach dem Merge eines Basis-PRs kann der nächste PR in Konflikt mit master geraten. Dann `origin/master` in den Branch mergen, nicht rebasen.
- **Worktree weg, sobald alles gepusht ist** — nicht erst nach dem Merge. Ein offener PR braucht kein lokales Verzeichnis, er lebt auf `origin`. Kriterium: `git status --porcelain` **und** `git log @{u}..` beide leer → `git worktree remove <pfad>` (Branch bleibt stehen). Nach dem Merge zusätzlich `git branch -d <br> && git worktree prune`. Nie `--force`, nie fremde Worktrees — andere Agenten arbeiten parallel.

### Sprache auf GitHub: Englisch

**Alles, was auf GitHub landet, wird auf Englisch geschrieben** — PR-Titel und -Beschreibung, PR- und Review-Kommentare, Issues (Titel, Body, Kommentare), Commit-Subject und -Body, Branch-Namen. Auch dann, wenn das Gespräch hier auf Deutsch läuft: deutsche Log-, Code- oder UI-Zitate bleiben im Original, die Prosa drumherum ist Englisch.

Nicht betroffen und weiterhin deutsch: dieser Chat, die Doku im Repo (`CLAUDE.md`, `docs/`, `documentation/`) und alles, was Nutzer*innen im Produkt sehen.

### Nebenbefunde werden Issues, nicht Prosa

**Ein Fehler, der bei anderer Arbeit auffällt, wird als GitHub-Issue abgelegt** (auf Englisch, siehe oben) — nicht nur im Chat erwähnt, nicht nur als Kommentar im Code, nicht in `/docs/` (gitignored). Der Chat ist weg, sobald das Fenster zu ist; ein Issue überlebt den Kontext und ist der Ort, an dem andere Agenten und Menschen danach suchen.

Gilt für alles, was ohne Zutun auffällt: ein 404 in einem mitgelesenen Log, ein `ContextCap`-Deckel, der mehr wegschneidet als gedacht, eine Zahl in der Antwort, die nicht zur Quelle passt.

Das Issue trägt die **Belege, nicht die Vermutung**. Konkret:

- **Die Logzeilen im Original**, mit Zeitstempel und Zahlen, nicht nacherzählt. `cap hit: 13790 → 1500 chars (12290 dropped, 89%)` ist der Befund; „die Kürzung ist zu hart" ist es nicht.
- **Die Stelle im Code** als `datei.ts:zeile` — nach dem Nachsehen, nicht nach dem Vermuten. Die Logs sagen _dass_ etwas passiert; erst der Code sagt _warum_.
- **Die Reproduktion**, soweit bekannt: welches Dokument, welche Frage, welcher Thread.
- **Was ungeprüft ist, steht als ungeprüft da.** „Mistral OCR hätte die Tabelle vermutlich sauber — die beiden Texte wurden nicht verglichen" ist eine brauchbare Aussage; dieselbe Vermutung als Tatsache geschrieben schickt die nächste Person in die falsche Richtung.
- **Die Falle beim Reparieren**, wenn du eine gesehen hast. Beim Nachsehen fällt oft auf, dass die naheliegende Reparatur nicht wirkt — das ist das Wertvollste am Befund und geht sonst verloren.

Beispiele: #2817 (doppelte Quelle — der Deckel ist nicht der Kern, der Schlüssel ist es), #2818 (zwei PDF-Extraktoren), #2819 (QueryRefine verliert das Thema — der Kontext fehlt nicht, die Prompt-Regel).

Was **kein** Issue braucht: was du im selben Zug reparierst, und was schon eins hat (`gh issue list --search`).

### Ein PR, der ein Issue abarbeitet, schließt es selbst

**Wer ein Issue in einem PR repariert, verlinkt es so, dass GitHub es beim Merge selbst schließt.** Sonst steht das Issue noch offen, wenn die Ursache längst weg ist, und die nächste Person arbeitet es ein zweites Mal ab — genau die Verschwendung, gegen die der Abschnitt oben antritt.

GitHub wertet dafür **nur englische Schlüsselwörter** aus, direkt gefolgt von `#<nummer>`, und nur in der **PR-Beschreibung** oder einer Commit-Message — **nicht im PR-Titel**: `close`/`closes`/`closed`, `fix`/`fixes`/`fixed`, `resolve`/`resolves`/`resolved`. Ein deutsches „Behebt #2887" liest sich für Menschen richtig und tut **nichts**; es erzeugt bloß eine Erwähnung. Mehrere Issues brauchen je ein eigenes Schlüsselwort: `Closes #1, closes #2` — `Closes #1, #2` verlinkt nur das erste.

**Nachsehen, nicht annehmen.** Ob die Verknüpfung wirklich steht, sagt die API, nicht der Text:

```bash
gh api graphql -f query='{repository(owner:"netzbegruenung",name:"Gruenerator"){pullRequest(number:PRNUMMER){closingIssuesReferences(first:10){nodes{number state}}}}}' \
  -q '.data.repository.pullRequest.closingIssuesReferences.nodes'
```

Leeres Array = kein Schlüsselwort erkannt. Steht es, erscheint es auch als „Linked issues" in der PR-Seitenleiste.

**Automatisch geschlossen wird nur beim Merge in `master`.** Ein PR gegen einen anderen Branch (etwa der Basis-PR eines Stapels) lässt das Issue offen — und die Verknüpfung **entsteht dabei gar nicht erst**: GitHub wertet Body-Schlüsselwörter nur aus, solange der PR gegen den Default-Branch läuft. Am 15.09.2026 an #3300 gemessen (Basis `feat/gruenerator-voice`, `Closes #3295, closes #3296` korrekt im Body): `closingIssuesReferences` lieferte `[]`. Sie entsteht erst, wenn der PR auf `master` umgehängt wird — beim Merge des Basis-PRs passiert das automatisch.

**Bei einem gestapelten PR gehört das Schlüsselwort deshalb in die Commit-Message.** Dort schließt es sein Issue, sobald der Commit `master` erreicht, unabhängig von Basis und Merge-Reihenfolge; beides gleichzeitig zu setzen schadet nicht. Nachgesehen wird dann am Commit statt am PR, denn `closingIssuesReferences` bleibt bei dieser Variante leer:

```bash
gh api repos/netzbegruenung/Gruenerator/commits/<sha> --jq '.commit.message' | tail -5
```

Ohne Schlüsselwort bleibt, was nur _erwähnt_ gehört: verwandte Issues, Vorgänger-PRs, und ein Nebenbefund, den dieser PR gerade **nicht** repariert — der bekommt sein eigenes Issue, siehe oben.

### Agent-Skills & versionsgenaue Doku

**Bevor du Code gegen eine Library änderst (AI SDK, Tailwind v4, LangGraph, Drizzle, Zod, Qdrant, Expo, Tiptap, Better Auth, Linkup, …): erst die versionsgenaue Quelle lesen, nicht aus dem Gedächtnis schreiben.** Welche Skill bzw. welches `llms.txt` — und die Fallen dabei — stehen in `docs/CLAUDE-agent-docs.md`. Ein Tool-Call ist billiger als ein Debug-Zyklus an einer umbenannten API.

### Expo Apps

Expo-Skills sind als Plugin `expo@claude-plugins-official` installiert (user scope) — siehe _Agent-Skills & versionsgenaue Doku_. Use `npx expo install` (not `pnpm add`). See `docs/CLAUDE-expo.md`. Always use `expo-image` (not RN `Image`) — RN can't render SVGs.

**React version is decoupled between web and mobile — never use a single global override.** RN bundles `react-native-renderer` pinned to one EXACT React version; React's runtime check rejects any mismatch (symptoms: `Incompatible React versions`, then cascading `Maximum call stack size exceeded` / `Cannot read property 'ErrorBoundary' of undefined` / phantom "missing default export" route warnings). So:

- `apps/mobile` pins `react`/`react-dom` to the **exact** version the Expo SDK ships. Bump it **only** via `npx expo install react react-dom` during an SDK upgrade — never independently. Dependabot ignores react/react-dom for `/apps/mobile` entirely (`.github/dependabot.yml`).
- Web/api/gruen-o-mat track their own react (`^`/latest) — separate Vite/Metro bundles never share a React runtime, so they need not match mobile.
- Do **not** add `react`/`react-dom` to root `pnpm.overrides`: a global override forces mobile to web's version and breaks RN. Shared `packages/*` declare react as `peerDependency: ^19.0.0`, so they inherit each consumer's react — no override needed for dedup.

### Styling & UI

See `docs/CLAUDE-styling.md` for Tailwind v4, theme/dark mode, CSS variables, shadcn/ui setup, docs app conventions.

### Barrierefreiheit

Zielstandard WCAG 2.2 AA im Rahmen von EN 301 549. **Vor Farb-, Karten-, Fokus- oder ARIA-Änderungen `docs/CLAUDE-a11y.md` lesen** — dort stehen die Prüfmittel je Ebene, die Farbregeln (ein Token kann nicht `bg-` und `text-` in beiden Modi bedienen; `opacity` frisst den Kontrast von allem darin) und das Messrezept, ohne das jede Nachmessung zwanzigmal die Loginseite prüft und grün meldet. Öffentliche Selbstauskunft: `documentation/docs/basics/barrierefreiheit.md` — bei behobenen oder neuen Mängeln dort das Stand-Datum und die Liste nachziehen.

### State Management

Zustand (global state). TanStack Query v5 (server state/fetching) with axios.

### Naming, IDs & Renames

**Vor jedem Rename, jeder neuen ID-Menge und jedem sichtbaren Text `docs/CLAUDE-naming.md` lesen** — dort stehen die Regeln vollständig, samt Produkt-Wording je Feature (Name, Pfad, Registry-Id, verbotene Alternativen). **„Grudel“** (der Grudel, Plural **„Grudels“**: die Terminumfrage unter Termine, „Wann können alle?“; ersetzt „Terminumfrage“ als Produktwort. Tool-Namen `terminumfrage_*`, Pfade `/termine/…` und Tabellen bleiben, F0/F1). Neue Produktnamen dort eintragen, bevor das Feature gebaut wird.

- **F0, extern eingefroren:** DB-Spalten, Contract-Felder und `z.enum`-Werte, MCP-Tool- und Prompt-Namen, Qdrant-Collections, Redis-/localStorage-Keys, Env-Vars, IDs in gespeicherten Inhalten, CI-Job-Namen in Required Checks. Nie umbenennen, nur additiv ändern und Altes weiterlesen. Alte URLs leiten für immer weiter.
- **F1, intern eingefroren:** Registry-IDs (Tool, Agent, Intent, Notebook, Icon, Theme). Bleiben, auch wenn sie semantisch veralten.
- **F2, frei:** Code-Symbole, Dateinamen, Anzeigenamen, Prosa.
- **Neue ID-Menge** = `as const`-Registry mit abgeleiteter Union; geht sie über den Draht, ein exportiertes `z.enum` in `@gruenerator/contracts`. Jeder zustand-persist-Store hat `version` + `migrate`.
- **Sprachregelungen, die am häufigsten verletzt werden:** „Rezepte" (nicht „Skills"), „Projekte" (nicht „Spaces" oder „Gruppen"), „Notebook" (nie „Notizbuch", außer in Detektoren über Nutzereingaben und im MCP-Prompt `notizbuch-antwort`), „Agents" (nicht „Agent\*innen"), „Marktplatz" (nicht „Agentura"), „Website" (nicht „Webseite"), „Mail-Eingang" (Seite `/mail-eingang`, Feature-Id `mail-eingang`, Tabellen `mail_inbox_*`; nicht „Post", nicht „Postfach").
- **Neue Agents gibt es nicht mehr:** Anlegen und Duplizieren sind überall geschlossen, stattdessen entsteht ein Rezept.

### Parteiinterne Inhalte gehören nicht in dieses Repo

**Dieses Repo ist öffentlich, und `packages/shared` landet im Web-Bundle und in jeder ausgelieferten Mobile-Binary.** Was dort hineingerät, ist veröffentlicht — `.gitignore` kommt zu spät, und eine ausgelieferte Binary holt man nicht zurück.

Betroffen sind **Rezept-Prompts und Agenten-Personas**: `agents/skills/*.md` und `agents/definitions/*.md` in `packages/shared` tragen nur Frontmatter. Der Prompttext liegt im privaten Repo `netzbegruenung/gruenerator-intern` und wird zur Laufzeit aus `INTERN_CONTENT_DIR` gelesen (`apps/api/services/skills/internalPrompts.ts`) — Rezepte in `respondNode`, Personas in `routes/chat/agents/agentLoader.ts`. Dasselbe gilt für Korpus-Rohdaten und Sprachanalysen unter `documentation/docs/intern/`.

Auch die generierten LV-Agenten (`lvPrAgents.ts` / `lvBuergerAgents.ts` / `lvWahlpruefsteinAgents.ts` / `lvSourceAgents.ts`) liefern `systemRole: ''` — ihre Kurzrollen (2–3 Sätze: Identität + Rezept-Verweis) liegen als `agents/<identifier>.md` im internen Repo. Das Textsorten-Wissen steht ausschließlich in den Rezept-Bodies (`skills/`); im Chat lädt es der Single-Pass-Pfad über `defaultRecipeMention` automatisch, der agentische Loop über `rezept_laden` — außer bei Agenten mit genau einem eigenen Rezept (Bürger*innenanfragen, Beschlusslage, Wahlprogramm, Wahlprüfsteine): die laden es vorab (`ownedDefaultRecipeMention`). Rollen enthalten bewusst keine Themenlisten und keine zeitgebundenen Fakten — Themen gibt der*die Nutzer*in vor, Personen/Wahlkampfstände leben nur im Rezept.

**Die Hausschriften GrueneType, GrueneTypeNeue und Gotham Narrow liegen ebenfalls dort**, unter `fonts/`. Der Server rendert mit `brandFontPath()` (`services/fonts/brandFonts.ts`), Web, Desktop und App laden sie über `GET /api/fonts/:file`. Welche Dateien die Route herausgibt, steht in `brandFontFileSchema` (`@gruenerator/contracts`); das Web hängt ihre `@font-face`-Regeln beim Start ein (`apps/web/src/assets/styles/common/brandFonts.ts`), weil die URL an der API-Basis hängt. Fehlt der Checkout, rendert alles in der Ersatzschrift (PDF: PT Sans), und die E2E-Render-Harnesse brechen ab. PT Sans, Raleway und Vollkorn bleiben im Repo.

`pnpm check:internal` (in `pnpm run ci` und in der CI) bewacht die Grenze. Neue interne Pfade in `PRIVATE_PREFIXES` in `scripts/check-internal-content.mjs` eintragen — **nicht** nur in `.gitignore`: eine bereits getrackte Datei ignoriert git weiter fröhlich mit (genau so lagen 26 Dateien aus `documentation/docs/intern/` auf `origin/master`, obwohl der Pfad seit Langem in `.gitignore` stand).

### Commits

Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`), **auf Englisch** (siehe _Sprache auf GitHub_). Atomic: one logical change per commit.

**Subject nach dem Doppelpunkt klein schreiben** — commitlint (`subject-case`) bricht sonst ab. lint-staged hat dann schon formatiert und re-staged: Commit einfach neu absetzen, es geht nichts verloren.

### TypeScript

Strict mode, entire stack. `import { type Foo }` (inline style, not `import type`). Never use `undefined` — widen to `| null` or omit optional fields.

**Type-safety rules** (full rationale in `~/.claude/projects/-home-morit-gruenerator/memory/feedback_typescript_advanced_patterns.md`):

1. **Defaulted generics for shared infra** — stores/hooks/factories shared across heterogeneous configs use `<T extends Record<string, unknown> = Record<string, unknown>>`. Existing call sites resolve to the default unchanged; opt-in stronger typing flows via inference from typed callbacks.
2. **Discriminated unions — never destructure** — `const { type, data } = obj` breaks narrowing. Keep `obj.type`/`obj.data` access through the if-chain so each branch auto-narrows.
3. **Existential types via render closure** — for arrays of `Item<T1, T2, TInner>` where `TInner` varies per element, capture `TInner` inside `defineItem`'s closure and expose only a `render()` method. `Item<T1, T2>` (no third generic) sits cleanly in the array.
4. **Boundary casts vs type holes** — a cast at a true type boundary IS the assertion (e.g. `Record<string, unknown>` → typed extraction, async heterogeneous-config loader). A cast in a flow path where a discriminated union or constraint would suffice is a hole. Don't remove the former; do remove the latter.
5. **Documented escape hatches** — computed property keys widen to `string` (`as Partial<State>` is the workaround); Immer `Draft<T>` conditional fails for unconstrained generics (`as (typeof state.field)[number]` at the push); one localized contravariance bridge cast at hook→provider boundaries when generic flows into a default-typed slot. Always comment why.

### Runtime types — Zod & Drizzle

Two canonical sources of truth. **Always derive TS types from them; never hand-duplicate the shape.**

- **Zod (HTTP boundaries):** define request/response schemas with `z.object({...})`. Use `validateBody(schema)` middleware on Express routes; handler receives `TypedRequest<z.infer<typeof schema>>`. Never `& AuthenticatedRequest` (collapses body to `any`); `TypedRequest<T>` already includes auth fields. For response types and cross-package contracts, prefer `z.infer<typeof schema>` over hand-written interfaces.
- **Drizzle (database):** schemas in `apps/api/database/schema/*.ts` as `pgTable(...)`, re-exported from `database/schema/index.ts`. Derive row types via `type Row = InferSelectModel<typeof tableName>` next to the schema; never declare a row interface by hand. **Migrations are raw SQL in `apps/api/database/postgres/migrations/`, auto-run on startup via `PostgresService.init()` — NOT `drizzle-kit migrate`.** Schema files are the type source; SQL files are the runtime DDL. Keep them in sync.

**Type-safety pass on bigger refactors:** Any non-trivial feature change (new endpoint, new dispatcher branch, new shared type) MUST audit the 4 layers before finishing:

1. **Contract (`@gruenerator/contracts/contracts/*Contract.ts`)** — is the endpoint contracted via ts-rest? If yes, frontend uses `getContractsClient()` and gets typed `result.body` per status code. If no, audit whether it should be (especially user-facing endpoints triggered from typed UI).
2. **Zod schema (`@gruenerator/contracts/schemas/*.ts`)** — is the request/response shape a Zod schema, with TS types derived via `z.infer`? Free-string fields (`z.string()`) representing a fixed set MUST be `z.enum([...])`. No hand-written response interfaces alongside a schema.
3. **Drizzle (`apps/api/database/schema/*.ts`)** — does the table use `pgTable(...)` with `InferSelectModel`? Service layer uses the inferred row type; never re-declares a parallel interface.
4. **ts-rest server (`*ContractRouter.ts`)** — every contract has a matching `initServer().router(contract, {...})` mounted via `createExpressEndpoints`. No silent legacy duplicate route on the same path.

Symptom of a missed pass: a frontend interface that duplicates a backend schema's shape, a `z.string()` field whose values are actually a closed set, or a typed-UI button that POSTs through raw `apiClient` instead of the contracts client.

### Backend Routing & Typing

See `docs/CLAUDE-routing.md` for Express 5 route typing, `TypedRequest`/`AuthRequest`, AI client access, locale-aware backend rules, and the admin surfaces with their `requireInstanceAdmin` gate (incl. the chunk inspector).

### External API Clients & SSRF

Validate user-provided URLs via `validateUrlForFetch()` from `utils/validation/urlSecurity.ts`. Use validated `url` from result. Use `new URL()` for normalization. CodeQL scans PRs for SSRF.

### Database Column Type Changes

When changing column type via migration, grep all queries for that column and update type casts. `$1::uuid` on a `TEXT` column fails at runtime.

### Code Quality

ESLint (flat config), Prettier, Husky pre-commit (lint-staged), Knip (unused code). Don't add files to `allowDefaultProject` if already discovered by TS project service.

**Jedes Paket mit `lint`-Skript hat sein eigenes `eslint.config.js`, und der pre-commit-Hook sucht die Config je Datei (`--flag v10_config_lookup_from_file` in `.lintstagedrc.json`).** Hook und CI lesen so dieselbe Datei. Paketregeln gehören deshalb ins Paket, nie in die Wurzel-`eslint.config.js` (die gilt nur für Dateien im Wurzelverzeichnis). Als die Wurzel die Paket-Configs nachbildete, liefen beide auseinander, und `eslint --fix` strich im Hook Direktiven, die die CI brauchte (#5322).

**`pnpm.overrides` hat zwei Ausfallarten, und für jede gibt es einen eigenen Check.** Ein Override _ersetzt_ den Bereich, den ein Paket selbst deklariert, und pnpm prüft danach nicht mehr nach — bei regulären `dependencies` warnt es auch nicht (nur unerfüllte `peerDependencies` meldet es). (1) Manifest und Lockfile driften auseinander, weil Dependabot `pnpm.overrides` nicht editieren kann → `pnpm overrides:check` / `overrides:fix`, läuft im `guards`-Job vor dem Install. (2) Das Override rutscht **unter** den Bereich, den ein Abhängiger in seinen `dependencies` ODER `peerDependencies` fordert → `pnpm overrides:ranges` (`scripts/check-override-ranges.mjs`), hängt am `typecheck`-Job, weil es `node_modules` braucht. Fall 2 trifft Paketfamilien, die gemeinsam versioniert sind und einzeln in den Overrides stehen (`@assistant-ui/*`, `@tiptap/*`, `@blocknote/*`): Dependabot hebt das eine Paket, die Geschwister-Pins bleiben stehen — und weil der alte Caret die alte Version weiterhin erlaubt, merkt es niemand bis der Bundler mit `MISSING_EXPORT` abbricht. **Ein Override einer Familie nie allein heben.** Bewusste Rückwärts-Pins (`@expo/dom-webview`) stehen mit Begründung in `DELIBERATE` im Check. **Was Fall 2 NICHT sieht: eine installierte Version, die im Bereich liegt und die API trotzdem bricht** — die Ausfallart von #2807 (`@qdrant/js-client-rest@1.19` erfüllte mem0s `^1.18.0` und hatte `search()` gestrichen). Ein Versionsvergleich kann das bauartbedingt nicht; dagegen hilft nur ein Rauchtest, der den echten Fremdcode gegen das echte Objekt fährt (so stand `apps/api/services/mem0/qdrantSearchCompat.vitest.ts`, bis mem0 am 01.09.2026 durch das explizite Gedächtnis in `services/memory/` ersetzt wurde). Der Kopfkommentar des Checks führt die Nähte, an denen wir einem Fremdpaket ein lebendes Objekt hereinreichen.

**Eine dritte Ausfallart hat gar keinen Check: ein Override kann die verlangte Node-Version heben.** `"undici": ">=8.9.0"` löst auf `undici@8.10.0` auf, das `engines: {node: '>=22.19.0'}` deklariert und `worker_threads.markAsUncloneable` ruft — während `apps/web`, `apps/gruen-o-mat` und `services/hocuspocus` noch auf `node:20` bauten (#2918, behoben in #2923). **pnpm erzwingt `engines` nicht**: der Install bleibt grün, der Bruch kommt erst beim _Laden_ und steht dann mehrere `[cause]`-Ebenen tief als `webidl.util.markAsUncloneable is not a function`. Weder `overrides:check` noch `overrides:ranges` sieht das — beide vergleichen Versionsbereiche untereinander, keiner hält `engines` gegen die Base-Images. **Wer ein Override hebt, das eine Laufzeit-API mitbringt, greppt `FROM node:`**: die Docker-Base-Images sind die einzige Stelle, an der die Node-Version im Repo wirklich festgelegt wird (alle CI-Lanes fahren `setup-node 22`, sie werden also nie rot davon). Zwei Fallen dabei: ein grüner Bild-Build beweist hier nichts, weil die `pnpm install`-Schicht praktisch immer `CACHED` ist (in Run 33008138746 in allen drei Jobs — der Install lief dort auf node:20 gar nicht); und ein `engines`-Eintrag im Wurzel-Manifest plus `engine-strict=true` **würde** greifen (gemessen: `pnpm install` bricht auf node:20 mit Exit 1 und „Expected version: >=22, Got: v20.20.2" ab), ist aber wegen der ungeprüften Nebenwirkungen auf `apps/mobile` bewusst nicht eingebaut.

**Eine vierte Ausfallart trifft nicht die Version, sondern den Peer-Suffix.** Ein Caret-Override lässt zwei Versionen desselben Peers im Lockfile stehen, wenn ein Teil-Refresh nur einen Teilbaum neu auflöst — 28.08.2026 stand `@types/node` auf 26.2.0 für `apps/api` und auf 26.3.0 für `packages/contracts` und `packages/shared`, beide innerhalb von `"^26.2.0"`. Pakete, die diesen Peer **optional** deklarieren, bekommen dann pro Variante ein eigenes Verzeichnis: zwei physische Kopien **derselben** Version. Bei `@ts-rest/core` sind `ContractNoBody` und `ContractPlainType` `unique symbol`s, jede Kopie ist also ein eigener Typ — der API-Docker-Build starb in **jedem** Router mit `c.noBody()` bzw. `c.type<T>()` an `Type 'unique symbol' is not assignable to type 'ContractAnyType | unique symbol'` (Run 33132056074, 248 Fehler aus einer Ursache). **Es braucht dafür zwei Änderungen, und keine bricht allein:** #2974 stellte den Builder am selben Abend von `node-linker=hoisted` auf `--node-linker=isolated --shamefully-hoist` um (Bildbau von ~1 h auf Minuten) — erst der isolierte Linker legt Peer-Varianten als getrennte Verzeichnisse an; der hoisted Linker hätte sie zu einer Kopie eingeschmolzen. Deshalb war #2974 grün und erst der nächste Build nach #2809 rot. Weder `overrides:check` noch `overrides:ranges` sieht das, beide vergleichen Bereiche und keiner Suffixe; lokal bleibt es unsichtbar, weil die `.npmrc` weiter `hoisted` sagt. Deshalb prüft `check-singleton-versions.mjs` für die Liste `TYPE_IDENTITY` die **volle** aufgelöste Version samt Klammern. Gepinnt wird der gespaltene Peer — `"@types/node": "26.3.0"` exakt in `pnpm.overrides`, wie bei jsdom —, nicht das Paket, das daran zerbricht.

**Die fünfte Ausfallart steht in keinem Manifest: `node_modules` ist gar nicht das, was das Lockfile sagt.** Alle vier Checks oben vergleichen **Deklarationen** miteinander — Manifest gegen Lockfile, Override gegen deklarierten Bereich, Lockfile gegen sich selbst. Keiner sieht den installierten Baum, und genau dort lag der Ausfall vom 17.09.2026: Lockfile korrekt, jeder Check grün, und trotzdem starben vier jsdom-Suiten in `packages/chat` an `SyntaxError: The requested module 'assistant-cloud' does not provide an export named 'createRunReport'`. In `node_modules` stand die halbe `@assistant-ui`-Familie eine Patch-Version zu hoch (`core@0.3.18` statt der gelockten `0.3.16`), und 0.3.18 zieht den Export aus `assistant-cloud@^0.2.0`, während der Baum 0.1.42 trug — ein **optionaler** Peer, also schweigt pnpm beim Install und der Bruch fällt erst beim Laden des Moduls auf. **Der Weg dorthin ist `node-linker=hoisted`:** die `.npmrc` legt EINEN flachen Baum an, den sich alle Worktrees teilen, und ein `pnpm install` aus einem Worktree auf einem anderen Branch schreibt dessen Versionen in dieses `node_modules`. Verräterisch ist `node_modules/.pnpm/lock.yaml` — pnpms Mitschrift des zuletzt installierten Lockfiles; weicht sie von `pnpm-lock.yaml` ab, war ein fremder Install hier.

**Der Haken, der die Reparatur kostet: `pnpm install` merkt das nicht.** pnpm cacht den Workspace-Zustand in `node_modules/.pnpm-workspace-state.json` und meldet danach „Already up to date" in ~130 ms — auch mit `--force`, und auch wenn die Pakete **physisch gelöscht** sind (am 17.09.2026 gemessen; geschrieben hatte den Zustand masters `pnpm@12.4.2`, gelesen hat ihn ein älterer Branch mit `pnpm@10.0.0`). Wer den Baum repariert, löscht erst diese Datei:

```bash
rm node_modules/.pnpm-workspace-state.json && pnpm install --frozen-lockfile
```

`pnpm deps:verify` (`scripts/check-installed-lockfile-drift.mjs`, hängt wie `overrides:ranges` am `typecheck`-Job, weil es `node_modules` braucht) vergleicht die direkten Abhängigkeiten aller Workspace-Importer **exakt** gegen die im Lockfile aufgelöste Version. Auf einem sauber installierten Baum ist der Check bauartbedingt still, ein Treffer ist deshalb immer ein echter Befund. Das ist zugleich das erste Werkzeug bei „der Test lief gestern noch": zuerst `pnpm deps:verify`, dann die Fehlersuche im Code.


**Gepatchte Abhängigkeiten stehen unter `patchedDependencies` in `pnpm-workspace.yaml`, jede mit ihrer Begründung im Kopfkommentar darüber** (`patches/`). Ein Patch ist die letzte Wahl, nicht die nächste nach dem Override. Das Lehrstück war `decode-uri-component@0.2.2` (GHSA-vcc3-ghjq-m6fr, bis Expo SDK 57): `expo-router` hing an `query-string@7`, die gepatchte Linie ab 0.5.0 ist ESM-only, während `query-string@7.1.3` CommonJS `require()`t. **Ein Override nach OBEN aus dem deklarierten Bereich heraus fällt durch jeden Check**: `check-override-ranges.mjs` prüft bewusst nur nach unten (Security-Floors zeigen nach oben), und `isPlainName()` überspringt scoped Selektoren wie `query-string>decode-uri-component` ohnehin — das Override wäre grün durchgelaufen und hätte den Router in der ausgelieferten Binary zerlegt. Ab `expo-router` 58.0.14 parst der Router Deep-Link-Queries über `URL#searchParams`, `query-string` ist aus dem Baum, der Patch samt `ignoreGhsas`-Eintrag ist weg; `apps/mobile/test/queryStringDos.vitest.ts` fährt die alte Nutzlast weiter gegen den echten `parseQueryParams`. Wer einen Patch anlegt, schreibt seine Begründung in den Kopfkommentar — und `pnpm audit` braucht für eine gepatchte Advisory einen `ignoreGhsas`-Eintrag, weil es die Version vergleicht, nicht den Dateiinhalt.

**Abhängigkeiten aktualisieren und Alerts triagieren: `docs/CLAUDE-deps.md`.** Drei Klassen mit drei Uhren (Sicherheit 72 h/7 Tage, Routine monatlich als Sammelbranch, Majors quartalsweise als Projekt), die Exposure-Triage vor jeder Frist, und warum Dependabot-PRs zu Override-Familien geschlossen statt repariert werden.

**Knip** (`pnpm knip`, nicht in CI) findet toten Code — die Entry-Punkte in `knip.json` sind load-bearing: was knip nicht als Entry kennt, sieht es als „unbenutzt" und alles darunter gleich mit. Dynamisch geladene Dateien müssen deshalb explizit als Entry stehen (`apps/mobile/app/**` kommt aus dem Expo Router; Web-Worker unter `apps/web/src/services/*.worker.ts`). Tests/Skripte gehören als **Entry** eingetragen, nicht in `ignore` — sonst zählen ihre Importe nicht als Nutzung und die Deps, die nur sie brauchen, gelten als unbenutzt. `apps/desktop` (Tauri-Wrapper) ist bewusst per `ignoreWorkspaces` ausgenommen.

**Cache-Soundness in `turbo.json` — die `^`-Kanten sind load-bearing, nicht kosmetisch.** Turbo hasht für einen Task nur die **eigenen** Dateien seines Pakets plus die Hashes der per `dependsOn` verketteten Tasks. Unsere Pakete lesen sich aber gegenseitig über tsconfig-`paths` **im Quelltext** (`apps/web/tsconfig.json` bildet `@gruenerator/shared` auf `../../packages/shared/src` ab, es gibt keine Project References). Ohne `^`-Kante fällt der Hash eines Konsumenten deshalb nicht aus, wenn sich die Quelle seiner Abhängigkeit ändert — Turbo liefert einen Cache-Treffer und ein echter Typfehler bleibt still grün. Gemessen am `web#typecheck`-Hash gegen eine Änderung in `packages/shared`: mit `^typecheck` `e0c91092…` → `7c2d8ba7…`, ohne die Kante zweimal `0d31e29f…`.

Konsequenzen:

- `typecheck` **und** `lint` tragen `dependsOn: ["^typecheck"]`. Bei `lint` sieht die Kante falsch aus, ist es aber nicht: ESLint läuft hier voll typ-bewusst (`projectService` + `no-floating-promises`/`no-unsafe-*` in `packages/eslint-config/base.js`) und liest dieselben fremden Quellen. `^lint` genügt nicht, weil viele Zwischenpakete (`collab`, `docs`, `presentations`, `sheets`, `voice`, `wolke`, `sites-design`) gar kein `lint`-Skript hat und die Hash-Kette dort abreißen würde — `typecheck` haben sie alle.
- Wer eine `^`-Kante entfernen will, weil sie „nur serialisiert": vorher den Hash messen (`turbo run <task> --dry=json`, Feld `hash`), nicht bloß prüfen, ob der Task isoliert grün läuft. `--only` beweist nur, dass die Reihenfolge egal ist, nichts über die Korrektheit des Caches.

**Check-Budget.** Auf einem M5/10 Kerne kostet ein kalter Voll-Typecheck ~64 s, ein kalter Voll-Lint ~287 s (`web` 287 s, `api` 281 s, `mobile` 236 s dominieren), die Testsuite ~114 s, `format:check` warm ~4 s (Prettier cacht mit `--cache --cache-strategy content`). Der Engpass ist aber nicht die Zeit, sondern der Speicher: bei ~5 parallelen Agenten auf 16 GB gilt:

- Während der Arbeit paketweise: `pnpm --filter @gruenerator/<pkg> exec tsc --noEmit`, `npx eslint <dateien>`, `npx vitest run <eine.vitest.ts>`.
- **`pnpm run ci` gar nicht — auch nicht einmal am Ende.** Das Skript ist `check:internal && check:overlays && turbo run typecheck lint test && format:check`: der mittlere Teil fährt typecheck, lint und Tests in **einem** Turbo-Aufruf gleichzeitig hoch. Bei ~5 parallelen Agenten auf 16 GB ist das der zuverlässigste Weg in den Swap, und der OOM-Abbruch sieht hinterher aus wie ein Testfehler. Stattdessen die Schritte **einzeln nacheinander**, jeder abgewartet, bevor der nächste startet:

  ```bash
  pnpm check:internal && pnpm check:overlays   # ~5 s, nicht weglassen
  pnpm typecheck                                # turbo, --concurrency=1 (CI: 3)
  pnpm lint
  pnpm test
  pnpm format:check
  ```

  Wo `--filter <pkg>` reicht, weil nur ein Paket berührt ist, ist es die bessere Wahl.

  Ein grüner Lokal-Lauf beweist ohnehin weniger, als er aussieht: der `Guards`-Job der CI fährt neun Skripte, von denen diese Liste nur zwei kennt. Die Entscheidung fällt auf dem PR, auf einer Maschine, die niemand sonst benutzt — dorthin gehört der Voll-Lauf.

  (**Nie `pnpm ci`** ohne `run` — das ist ein pnpm-Builtin, bricht mit `ERR_PNPM_CI_NOT_IMPLEMENTED` ab und liefert dabei Exit-Code 0: sieht aus wie grün, hat nichts geprüft.)

- Nie ganze Test-Verzeichnisse (`vitest run routes/chat agents/langgraph …` = 113 Dateien / 275 s / ~9 Forks).
- `--force` nur nach Änderungen an Build-Outputs geteilter Pakete, dann mit `--filter`. Nie als Reflex am Ende.

### Frontend component testing

`apps/web` and `packages/chat` have a jsdom vitest lane (`*.vitest.tsx`) running **alongside** the fast node lane (`*.vitest.ts`) — never flip the whole config to jsdom. Pick the tool by component shape: **RTL** for render/branching/interaction, **MSW** for `getContractsClient()` data hooks (success/error/empty branches), **axe** (`axe` from `test-utils`) wherever `aria-*`/`role=` is hand-written. Full guide, reference tests, the component→tool matrix, and the load-bearing gotchas (react aliased + react-query inlined in the dom project) live in **`apps/web/CLAUDE-testing.md`** — read it before adding component tests. jsdom is pinned exactly in `pnpm.overrides` (now `30.0.1`, was `26.1.0` while jsdom 29 broke against the `undici >=8.5.0` override) so the three vitest lanes and jest-expo's `jest-environment-jsdom` share one copy — a bump therefore needs the override line too, see `pnpm overrides:fix`.

### Newsletter

See `docs/CLAUDE-newsletter.md`. Landesverband notebooks: see `docs/CLAUDE-landesverband.md`.

## Deployment

See `docs/CLAUDE-deployment.md` for Docker images, test/prod environments, deploying steps, and shared package checklist.
