# KI-Schnitt: Schnitt-Blenden und fertiges Video — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Knopf „Fertiges Video erstellen" rendert eine KI-Schnitt-Version serverseitig zu einem fertigen MP4 (Ausschnitt-Spur, Untertitel, Titel, Bauchbinde, Logo, Bilder, B-Roll, Musik, weiche Tonschnitte), legt es in die Mediathek und liefert Post-Texte und ein Cover.

**Architecture:** Neue Tabelle `video_ai_renders` als Queue (Muster `videoAiWorker`: `FOR UPDATE SKIP LOCKED`, Heartbeat, Zeitlimit). Ein reiner Graph-Bauer übersetzt `VideoAiTimeline` in ffmpeg-Argumente (je Piece Trim + Crop-Ausdruck bzw. Fit + `afade`, dann `concat`, darüber ASS-Untertitel und PNG-Overlays). Post-Texte über eine eigene Lane, Cover aus der Gesichtsspur. Ergebnis als Video in der Mediathek, Benachrichtigung wie beim Schnitt.

**Tech Stack:** Node/Express 5, Postgres + Drizzle, ffmpeg über `ffmpegPool`, ASS über `services/subtitler/assSubtitleService.ts`, `sharp` für PNGs, Vitest, React (Projektseite).

**Spec:** `docs/superpowers/specs/2026-12-08-ki-schnitt-autoclip-design.md` (Phase A4, Phase A5, Oberfläche „Fertiges Video", Builder-Calls „Quelle des Renders", „Render-Last", Entscheidung „Look-Treue"). Baut auf Plan 1 (Spur) und Plan 3 (`faceBox`) auf.

## Global Constraints

- Branch `feat/ki-schnitt-render` von `feat/ki-schnitt-hooks` (gestapelt), eigener PR gegen `master`.
- A4 nur im Server-Render: Ton je Piece ein 8 ms / aus 12 ms (`afade`); der Editor bleibt ohne (Remotion-Lautstärke wirkt je Frame, 8 ms liegen unter einem Frame — Ruling, im PR nennen).
- Lautheit bleibt einpassig im Proxy (−14 LUFS); keine zweite Normalisierung.
- Quelle: Arbeitskopie; ist ihre Auflösung für den Ausschnitt zu klein (Ausschnittbreite in Pixeln < 0,5 × Ausgabebreite), aus dem Original in der Mediathek.
- Ausgabe: 1080 px kurze Seite (9:16 → 1080×1920, 16:9 → 1920×1080, 4:5 → 1080×1350, 1:1 → 1080×1080), 30 fps, H.264 + AAC; höchstens 180 s.
- Render-Worker: Parallelität 1 je API-Prozess, über `ffmpegPool`; Zeitlimit 20 min je Render.
- Look-Treue: nah dran — gleiche Farben, Schrift, Position wie der Editor (Vorlagen aus dem Editor-Repo `src/captionStyles.ts` als Daten portiert, nur Werte, kein SDK-Code); Abweichung bei Animation/Schatten ok. Belegt durch Vergleichsbilder je Caption-Vorlage und Overlay-Art.
- Schriften: Raleway liegt im Repo; die Editor-Vorlagen nutzen Gotham/GrueneType über `INTERN_CONTENT_DIR` (`brandFontPath()`), fehlt der Checkout → Raleway, Warnung im Log.
- Post-Texte: Instagram, TikTok, YouTube Shorts, LinkedIn, Bluesky, Mastodon; Längen und Hashtag-Zahl im Code erzwungen (Instagram ≤ 2200 Z./≤ 5 Hashtags, TikTok ≤ 2200/≤ 5, Shorts-Titel ≤ 100, LinkedIn ≤ 3000/≤ 3, Bluesky ≤ 300/≤ 2, Mastodon ≤ 500/≤ 3); Hashtags nur aus Wörtern des Transkripts; keine Fakten außer Gesagtem/Briefing; Fehler → Hook-Titel als Text. Neue Zeile `video_ai_posts` in `AI_LANES`; de-AT über die Briefing-Locale.
- Cover: Standbild mit größter frontaler Gesichtsfläche (Gesichtsspur), Hook-Titel gesetzt; keine Bildgenerierung.
- Neue Tabelle: Soft-Delete-Regeln (`docs` in CLAUDE.md „Papierkorb"), `trashReaders.vitest.ts` muss grün bleiben; Drizzle-Schema + SQL-Migration synchron; nur Instanz-Admins (vorhandenes Gate).
- Checks paketweise, nie `pnpm run ci`.

## Review Focus

1. **Version ohne Spur und ohne Gesichter (altes Projekt):** Render gelingt mit festem `framing`-Ausschnitt bzw. `cover`, keine Ausnahme. Test in Task 2.
2. **Zwei Renders derselben Version kurz hintereinander:** der zweite Klick liefert den laufenden Auftrag zurück, kein zweiter Job. Test in Task 5.
3. **Projekt wird während des Renders in den Papierkorb gelegt:** Worker bricht sauber ab, legt kein Mediathek-Video an. Test in Task 5.
4. **Untertitel-Vorlage `weiss-pur` / `balken-tanne`:** Farben im Render = Editor (Vergleichsbild). Task 3 + Task 7.
5. **Post-Text-Modell liefert Hashtags, die nicht gesagt wurden, oder zu lange Texte:** gefiltert bzw. gekürzt, nie unverändert ausgegeben. Test in Task 6.

---

### Task 1: Datenmodell und Endpunkte

**Files:** Create `apps/api/database/postgres/migrations/zz_20261209a_video_ai_renders.sql`; Modify `apps/api/database/schema/videoAi.ts`, `apps/api/database/postgres/schema.sql`, `packages/contracts/src/schemas/videoAi.ts`, `packages/contracts/src/contracts/videoAiContract.ts`, der ts-rest-Router des KI-Schnitts; Tests daneben.

**Interfaces — Produces:**
- Tabelle `video_ai_renders(id uuid pk, project_id uuid fk → video_ai_projects on delete cascade, user_id uuid fk → profiles, version int, status text check in ('queued','rendering','ready','failed','cancelled'), error text, video_share_token text, cover_share_token text, post_texts jsonb, claim_at timestamptz, attempts int default 0, created_at, updated_at, deleted_at)`; partieller Unique-Index `(project_id, version) WHERE deleted_at IS NULL AND status IN ('queued','rendering')`.
- `videoAiRenderDtoSchema = { id, version, status, error, videoShareToken, coverShareToken, postTexts: Record<Platform, string> | null, createdAt }`; Projekt-DTO bekommt `renders: VideoAiRenderDto[]` (optional für alte Clients).
- `POST /api/video-ai/projects/:id/renders` `{ version }` → 202 mit Render-DTO (vorhandener laufender Auftrag wird zurückgegeben).

- [ ] Tests (Repository gegen Test-DB nach Muster der vorhandenen `*.db.vitest.ts`, sonst Unit mit gemocktem Pool): Anlegen, Doppelklick liefert denselben Auftrag, Projekt-DTO enthält Renders, Papierkorb-Leser-Wächter grün. → FAIL → implementieren → PASS → **Commit** `feat(video-ai): queue table and endpoint for finished video renders`

### Task 2: Render-Graph (rein)

**Files:** Create `apps/api/services/videoAi/render/renderGraph.ts`, Test `__tests__/renderGraph.vitest.ts`

**Interfaces — Produces:**
- `buildRenderGraph(input: { timeline: VideoAiTimeline; sources: Map<clipId, { path: string; width: number; height: number }>; overlays: RenderOverlayInput[]; assPath: string | null; output: { width: number; height: number; fps: 30 } }): string[]` (ffmpeg-Argumente ohne Binärpfad).
- `cropExpression(keys: VideoAiCropKey[], piece, src, out): { w: string; h: string; x: string; y: string }` — stückweise lineare `if(lt(t,…),…)`-Kette in Piece-Zeit; gleiches `t` = Sprung; `scale` → Ausschnitthöhe.
- Ohne `crop`: fester Ausschnitt aus `framing` (links 25 %, mitte 50 %, rechts 75 % wie der Editor) bzw. bei Hochkant auf Quer `fit`.
- `fit`: `split` → Hintergrund `scale…,boxblur=20,eq=brightness=-0.3`, Vordergrund `contain`, `overlay`.
- Audio je Piece `afade=t=in:d=0.008,afade=t=out:st=<dur−0.012>:d=0.012`.

- [ ] Tests: Ausdruck für zwei Keys mit Sprung; `fit` enthält `boxblur`; Piece ohne Spur nutzt `framing`; `afade` mit 0,008/0,012; Concat-Reihenfolge = Pieces. Rauchtest: 2 Pieces aus `~/video-ai-testset/src/lanz-a.mp4` (nur wenn `VIDEO_AI_TESTSET_DIR` gesetzt, sonst `skip`) rendert ohne Fehler, Dauer = Summe ± 0,1 s. → **Commit** `feat(video-ai): build the ffmpeg graph for a finished ki-schnitt video`

### Task 3: Untertitel als ASS

**Files:** Create `apps/api/services/videoAi/render/captionsAss.ts` (+ Test)

- `KI_CAPTION_STYLES: Record<VideoAiCaptionTemplate, AssStyleSpec>` — Werte aus dem Editor-Repo `src/captionStyles.ts` (Farben, Schrift, Größe relativ zur Höhe, Hervorhebung des gesprochenen Worts, Balken); Kopfkommentar nennt die Quelle.
- `buildCaptionsAss(timeline, output, style): string` — Wörter gruppiert wie der Editor (`wordsPerCaption`), nie über eine Segmentgrenze, Hervorhebung des aktiven Worts per `\k`/Farbwechsel; nutzt `AssSubtitleService` für Header/Escaping/Zeitformat.
- [ ] Tests je Vorlage (Primär-/Hervorhebungsfarbe im Stil-Block), keine Zeile über Segmentgrenze, Escaping. → **Commit** `feat(video-ai): render ki-schnitt captions as ass`

### Task 4: Overlays als PNG

**Files:** Create `apps/api/services/videoAi/render/overlayImages.ts` (+ Test)

- Titel (Hook/Statement), Bauchbinde (Name/Rolle aus `timeline.person`), Logo (Ecke/Abspann, `de-DE`/`de-AT`-Variante wie der Editor) als PNG über `sharp` + SVG-Text; Position nach `faceBox` wie Plan 3 Task 5; Assets (`vollbild`/`bild-im-bild`/`sticker`) aus der Mediathek; B-Roll als zweiter Video-Eingang; Musik mit `sidechaincompress` unter der Sprache (Lautstärke leise 0,12 / mittel 0,25 wie der Editor).
- [ ] Tests: PNG-Maße und Position je Art; Logo-Variante je Locale; Musik-Filter vorhanden. → **Commit** `feat(video-ai): titles, lower thirds, logos and assets for the server render`

### Task 5: Worker, Mediathek, Benachrichtigung, Cover

**Files:** Create `apps/api/services/videoAi/render/renderWorker.ts` (+ Test), Start neben `videoAiWorker` (gleiche Stelle im Boot).

- Claim → Zeitleiste kompilieren (`compileTimeline`) → Quellen auflösen (Proxy oder Original, siehe Constraints) → ASS + PNGs → ffmpeg → `createVideoShare` (Titel „KI-Schnitt: <Projekt> – Version <n>") → Cover (`coverFrame(analysis, timeline)` = Ausgabezeit des größten frontalen Gesichts, Hook-Titel als PNG darüber) → `createImageShare` → Post-Texte (Task 6) → `ready` + Benachrichtigung. Projekt im Papierkorb → `cancelled`, nichts anlegen. Fehler → `failed` mit deutscher Meldung, Temp-Dateien immer weg.
- [ ] Tests mit gemockten Diensten: Erfolg setzt Tokens; Papierkorb bricht ab; Fehler räumt auf; Heartbeat. Rauchtest end-to-end lokal mit Dev-Bypass (Task 8). → **Commit** `feat(video-ai): render worker for finished ki-schnitt videos`

### Task 6: Post-Texte

**Files:** Create `apps/api/services/videoAi/render/postTexts.ts`, `apps/api/prompts/video-ai/posttexte.md`; Modify `apps/api/services/ai/lanes.ts` (Zeile `video_ai_posts`, gleiche Modellwahl wie `video_ai`), Tests.

- Ein `aiObject`-Aufruf je Render, Antwort je Plattform; danach `enforcePostLimits(texts, transcriptWords)`: Länge kürzen am Satzende, Hashtags nur aus Transkriptwörtern (normalisiert, ohne Umlaut-Unterschied), Höchstzahl je Plattform. Fehler → alle Plattformen = Hook-Titel.
- [ ] Tests: ungesagter Hashtag fällt weg; 400-Zeichen-Bluesky wird ≤ 300 am Satzende; Modellfehler → Hook-Titel; de-AT-Locale landet im Prompt. → **Commit** `feat(video-ai): platform post texts for finished videos`

### Task 7: Projektseite

**Files:** Modify `apps/web/src/features/video-ai/KiSchnittProjectPage.tsx` (+ vitest.tsx)

- Block „Fertiges Video" über „Was soll anders werden?": Untertitel-Vorlage als kleine Vorschaubilder (die acht Vorlagen, Wahl über vorhandene Op `set_captions`), Ausschnitt-Hinweis je Einstellung („folgt der Person" / „ganzes Bild", aus `pieces[].crop`), zwei gleichrangige Knöpfe „Fertiges Video erstellen" und „Im Editor weiterbearbeiten". Nach dem Render Karte: Hochkant-Vorschau, Dauer, „Herunterladen", „Post-Texte" (aufklappbar je Plattform, Kopieren-Knopf), „Cover". Läuft ein Render: Status mit Polling wie der Schnitt.
- [ ] RTL/MSW-Tests: Knopf schickt `{ version }`; laufender Render zeigt Status; fertiger zeigt Download-Link und sechs Post-Texte; `axe`. → **Commit** `feat(web): finished video block on the ki-schnitt page`

### Task 8: Vergleich, Abnahme, PR

- [ ] Ein Testprojekt im Dev-Bypass (Clips aus `~/video-ai-testset`), Render auslösen, fertiges MP4 ansehen (Standbilder je Overlay-Art).
- [ ] Vergleichsbilder: je Caption-Vorlage und je Overlay-Art ein Standbild aus Editor-Export (Plan 2) und Server-Render nebeneinander (ffmpeg `hstack`), abgelegt im Scratchpad, verlinkt/angehängt im PR.
- [ ] Checks nacheinander; Push; PR (Englisch, „depends on" Plan-3-PR); CI ansehen. Nicht mergen.
