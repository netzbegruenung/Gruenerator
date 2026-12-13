# KI-Schnitt: Ausschnitt-Spur im Video Editor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der Video Editor (privates Repo `netzbegruenung/gruenerator-videoeditor`) spielt die neue Ausschnitt-Spur `pieces[].crop` aus dem KI-Schnitt ab: `crop` folgt der Person mit weichen Schwenks, `fit` zeigt das ganze Bild über weichgezeichnetem Hintergrund; ohne Spur bleibt alles wie heute — nur dass `framing` (links/mitte/rechts) endlich wirkt.

**Architecture:** `kiTimeline.ts` liest `crop` und `framingManual` tolerant. `edlToOverlays.ts` übersetzt die Keys (Ausgabezeit, Quellkoordinaten) in `styles.positionKeys` (Frames relativ zum Overlay, `object-position` in Prozent) am Video-Overlay. Die vendorte Ebene `video-layer-content.tsx` wendet `objectPosition` an (heute fehlt das ganz) und interpoliert `positionKeys` je Frame. Das Overlay bleibt ein gewöhnliches, bearbeitbares Overlay.

**Tech Stack:** React 19, Remotion (über RVE Pro, vendort unter `src/rve`), Zod, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-ki-schnitt-autoclip-design.md` (Phase A1 „Contract", „Editor-Repo", Builder-Call „Koordinaten der Spur") und Plan 1 `docs/superpowers/plans/2026-12-08-ki-schnitt-ausschnitt-spur.md` (Contract-Semantik Task 1).

## Global Constraints

- Arbeit in einem Worktree von `~/gruenerator-videoeditor` auf Branch `feat/ki-schnitt-crop-track` von `origin/main`; der Hauptcheckout gehört anderen Agenten.
- Das Repo ist privat und proprietär (RVE-Pro-SDK): nichts daraus ins öffentliche Grünerator-Repo kopieren.
- Wire-Semantik (aus dem Contract, wörtlich): Keys sortiert nach `t`, linear interpoliert; zwei Keys mit gleichem `t` = harter Sprung (der zweite gilt ab dort); vor dem ersten/nach dem letzten Key gilt dieser. `t` ist Ausgabezeit in Sekunden (wie `outStart`). `x`/`y` = Mitte des Ausschnitts in 0..1 des Quellbilds (`y` fehlt = 0,5); `scale` = Ausschnitthöhe / Quellhöhe (fehlt = 1). `mode: 'fit'` hat genau einen Key und heißt „ganzes Bild über weichgezeichnetem Hintergrund". `zoom: 'nah'` ist in `scale` schon enthalten — mit `crop` darf der Editor `ZOOM_FACTOR` nicht zusätzlich anwenden.
- Additiv: Zeitleisten ohne `crop` ergeben exakt die heutigen Overlays (bis auf das jetzt wirksame `objectPosition`).
- Checks: `npm run typecheck`, `npx vitest run <datei>` im Editor-Repo (npm, eigenes `package-lock.json`).
- Commits Englisch, Conventional Commits, ein PR für den ganzen Plan.

## Review Focus

1. **Bestehende Projekte ohne Spur:** gleiche Overlay-Anzahl, gleiche Zeiten wie vorher; der einzige sichtbare Unterschied ist, dass `framing: 'links'` jetzt links zeigt. Test in Task 3.
2. **Person bearbeitet ein Video-Overlay mit Spur** (Zuschneiden im Details-Panel): die Spur weicht, die Handeinstellung gilt. Test in Task 4.
3. **Hochkant-Quelle in 9:16 mit `crop`** (sollte die API nie liefern, kann aber in alten/fremden Daten stehen): Bruchteil ≥ 1 → `object-position` 50 %, kein NaN. Test in Task 2.
4. **Overlay wird im Editor gekürzt oder verschoben:** `positionKeys` sind relativ zum Overlay-Start, ein Kürzen am Ende ändert nichts, ein Kürzen am Anfang verschiebt die Keys nicht kaputt (Frames vor 0 halten den ersten Key). Test in Task 2.
5. **Export (Web-Renderer) statt Vorschau:** dieselbe Ebene rendert, die Spur wirkt auch im exportierten Video. Nachweis in Task 5.

---

### Task 1: Zeitleiste liest Spur und Handmarkierung

**Files:** Modify `src/ki/kiTimeline.ts`; Test `src/ki/kiTimeline.test.ts` (neu)

**Interfaces:**
- Produces: `KiTimeline['pieces'][number]['crop']?: { mode: 'crop' | 'fit'; keys: { t: number; x: number; y?: number; scale?: number }[] }`; `segments[].framingManual?: boolean | null`.

- [ ] **Step 1:** Test: `kiTimelineSchema` parst die vorhandene Fixture `radweg-timeline.json` unverändert; parst dieselbe Fixture mit `crop: {mode:'crop', keys:[{t:0,x:0.7},{t:2,x:0.7},{t:2,x:0.3}]}` am ersten Piece und `framingManual: true` am ersten Segment und behält beide Felder.
- [ ] **Step 2:** `npx vitest run src/ki/kiTimeline.test.ts` → FAIL.
- [ ] **Step 3:** Felder im Schema ergänzen (`.optional()` bzw. `.nullish()`), Werte-Grenzen wie im Contract (`x`,`y` 0..1, `scale` >0..1).
- [ ] **Step 4:** PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(ki): read crop tracks from the ki-schnitt timeline`

### Task 2: Ebene setzt Position und folgt Keys

**Files:**
- Create: `src/rve/app/reactvideoeditor/pro/utils/position-keys.ts`, Test `src/rve/app/reactvideoeditor/pro/utils/position-keys.test.ts`
- Modify: `src/rve/app/reactvideoeditor/pro/types/index.ts` (`ClipOverlay.styles`), `src/rve/app/reactvideoeditor/pro/utils/remotion/components/video-layer-content.tsx` (`videoStyle`, Zeile ~259)

**Interfaces:**
- Produces:
  - `ClipOverlay.styles.positionKeys?: { frame: number; x: number; y: number }[]` — `frame` relativ zum Overlay-Start, `x`/`y` in Prozent 0–100 (CSS `object-position`).
  - `positionAt(keys: PositionKey[], frame: number): { x: number; y: number }` — Semantik wie die Wire-Keys (linear, gleicher Frame = Sprung, außerhalb halten).
  - `objectPositionPercent(center: number, fraction: number): number` — `fraction ≥ 1 → 50`, sonst `clamp01((center − fraction/2) / (1 − fraction)) × 100`.
- `videoStyle` bekommt `objectPosition`: aus `positionAt(keys, frame)` wenn Keys da sind, sonst `overlay.styles.objectPosition` (heute ignoriert — das behebt den toten `framing`-Weg).

- [ ] **Step 1:** Tests `positionAt`: ein Key → immer dieser; zwei Keys 0→100 über Frame 0–10 → Frame 5 = 50; Keys `[{frame:10,x:20},{frame:10,x:80}]` → Frame 9 = 20, Frame 10 = 80; Frame −5 hält den ersten Key. Tests `objectPositionPercent(0.7, 0.316) ≈ 79.2`, `(0.5, 0.316) = 50`, `(0.9, 1.2) = 50`, `(0.05, 0.316) = 0`.
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementieren; in `video-layer-content.tsx` `useCurrentFrame()` ist schon da (Zeile ~59) — Frame relativ zum Overlay so bestimmen, wie die Datei es für Enter/Exit-Animationen tut.
- [ ] **Step 4:** PASS; typecheck.
- [ ] **Step 5: Commit** `feat(rve): apply object position and follow position keys on video layers`

### Task 3: Spur in Overlays übersetzen

**Files:** Modify `src/ki/edlToOverlays.ts` (Footage-Schleife, Zeile ~115–165); Test `src/ki/edlToOverlays.test.ts` (ergänzen)

**Interfaces:**
- Consumes: Task 1 (`piece.crop`), Task 2 (`positionKeys`, `objectPositionPercent`).
- Regeln je Piece:
  - kein `crop` → wie heute (inkl. `ZOOM_FACTOR` bei `nah`).
  - `crop.mode === 'crop'` → `objectFit: 'cover'`; Box-Zoom = `1 / (letzter scale ?? 1)` (statt `ZOOM_FACTOR`); `fraction_x = min(1, (boxW/boxH) / (srcW/srcH))`, `fraction_y = min(1, (boxH/boxW) / (srcH/srcW))`; je Key `{ frame: round(t·fps) − overlay.from, x: objectPositionPercent(x, fraction_x), y: objectPositionPercent(y ?? 0.5, fraction_y) }`; `styles.objectPosition` = Position des ersten Keys (Fallback für Builds ohne Task 2). Fehlen `clip.width/height` → Spur ignorieren, heutiges Verhalten.
  - `crop.mode === 'fit'` → `objectFit: 'contain'` plus Blur-Hintergrund-Kopie wie der heutige `portraitOnWide`-Zweig (gemeinsamen Code nutzen, nicht duplizieren).

- [ ] **Step 1:** Tests: (a) Fixture ohne `crop` ergibt dieselben Overlays wie vorher (Anzahl, `from`, `durationInFrames`, `objectFit`); (b) Querformat-Clip 1920×1080 in 9:16 mit Keys `x 0.7` → `positionKeys[0].x ≈ 79.2`, Box = Canvas (kein Zoom); (c) `scale 0.8` → Box 1,25 × Canvas, kein zusätzlicher `ZOOM_FACTOR`; (d) `fit` → Video `contain` und ein Hintergrund-Overlay mit Blur; (e) Key bei `t = outStart + 2` → `frame = 60` bei 30 fps.
- [ ] **Step 2:** FAIL. (Für (b)–(e) eine Kopie der Fixture im Test anpassen: `clips[0].width/height` auf 1920/1080, `crop` setzen.)
- [ ] **Step 3:** Implementieren.
- [ ] **Step 4:** PASS (alle Tests der Datei); typecheck.
- [ ] **Step 5: Commit** `feat(ki): turn crop tracks into position keys on footage overlays`

### Task 4: Handbearbeitung gewinnt

**Files:** Modify die Stelle, an der das Details-Panel Zuschnitt/Einpassung eines Video-Overlays schreibt (`src/rve/app/reactvideoeditor/pro/components/overlay/video/crop-settings.tsx` und ggf. `video-details.tsx` — Setter suchen); Test neben dem geänderten Modul.

- [ ] **Step 1:** Test: ein Update, das `cropEnabled`, `cropX…`, `objectFit` oder `objectPosition` setzt, entfernt `positionKeys` aus `styles`; ein Update nur der Lautstärke lässt sie stehen. Den Setter dafür als reine Funktion herauslösen, falls er heute inline im Komponenten-Callback steht.
- [ ] **Step 2:** FAIL → **Step 3:** implementieren → **Step 4:** PASS; typecheck.
- [ ] **Step 5: Commit** `feat(rve): manual crop or fit edits drop the ki position track`

### Task 5: Im Browser belegen und PR

- [ ] **Step 1:** Editor-Dev-Server starten (`npm run dev`, Port aus `vite.config.ts`), KI-Vorschau (`src/ki/KiPreview.tsx`) mit einer gestubbten Zeitleiste öffnen: `/api/video-ai/projects/:id/timeline` per Playwright-Route mit einer Fixture beantworten, deren Clip auf eine lokale Testdatei zeigt (`/api/share/<token>/stream` ebenfalls gestubbt auf `~/video-ai-testset/src/lanz-a.mp4`), mit einem Schwenk von x 0,3 nach 0,7. Screenshots vor, während und nach dem Schwenk; dazu ein `framing: 'links'`-Piece ohne Spur (belegt den behobenen `objectPosition`-Weg).
- [ ] **Step 2:** Ein kurzer Export (Web-Renderer) desselben Projekts, ein Standbild nach dem Schwenk per ffmpeg — Ausschnitt rechts.
- [ ] **Step 3:** `npm run typecheck`, alle geänderten Testdateien, `npm run lint` falls vorhanden.
- [ ] **Step 4:** Push, PR gegen `main` (Englisch): Spur-Semantik, behobenes `objectPosition`, Screenshots; Verweis auf den Grünerator-PR aus Plan 1. Nicht mergen.
