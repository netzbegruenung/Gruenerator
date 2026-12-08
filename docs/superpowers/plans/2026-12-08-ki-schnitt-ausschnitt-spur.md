# KI-Schnitt: Testsatz und Ausschnitt-Spur (API) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Der KI-Schnitt erkennt je Einstellung, wo die sprechende Person ist, und liefert in der Zeitleiste eine Ausschnitt-Spur (`pieces[].crop`), die der Editor (eigener Plan) abspielen kann; dazu ein lokaler Testsatz mit Bericht, der das an echtem Material misst.

**Architecture:** In `analyzeOneClip` läuft nach der Szenenanalyse eine Gesichtsabtastung (YuNet über `onnxruntime-node`, ein ffmpeg-Durchlauf mit 4 fps) und legt eine `faces`-Spur additiv in die gespeicherte Analyse. `compileTimeline` leitet daraus rein und deterministisch je Piece `crop` ab (Halten, Sprungschwelle, Schwenk, `fit`), außer die Person hat `framing` von Hand gesetzt. Fehlen Gesichtsdaten, bleibt alles wie heute (`framing` aus dem Kontaktbogen).

**Tech Stack:** TypeScript strict, Zod (`@gruenerator/contracts`), Vitest, ffmpeg über `ffmpegPool`, `onnxruntime-node` (neu), YuNet-ONNX (MIT).

**Spec:** `docs/superpowers/specs/2026-12-08-ki-schnitt-autoclip-design.md` (Abschnitte „Phase 0", „Phase A1", „Entscheidungen aus der Dokument-Prüfung")

## Global Constraints

- Arbeiten auf einem Branch von `origin/master` (z. B. `feat/ki-schnitt-ausschnitt-spur`) in eigenem Worktree; der aktuelle Checkout ist ein alter Branch ohne `services/videoAi/`.
- Contract-Änderungen nur additiv (F0): neue Felder optional (`.nullish()`/`.optional()`), alte Zeilen/Versionen müssen weiter parsen.
- Testmaterial (Parteitag, MediathekViewWeb) **nie** ins Repo; Pfad über `VIDEO_AI_TESTSET_DIR`.
- Portierter Code aus AutoClip mit Kopfkommentar `Adapted from zhouxiaoka/autoclip (MIT), backend/services/studio/framing.py`.
- YuNet-Modell `face_detection_yunet_2023mar.onnx` (232 589 Bytes) + `face_detection_yunet-LICENSE.txt` liegen unter `apps/api/assets/models/`; fehlt das Modell → Rückfall, Log-Warnung, kein Fehler.
- Koordinaten der Spur: `keys[].x/y` = Mittelpunkt des Ausschnitts, normiert aufs Quellbild; `scale` = Ausschnitthöhe / Quellhöhe (1 = volle Höhe); `t` in Ausgabezeit. `crop` ersetzt `framing`; `zoom: 'nah'` wirkt als Faktor auf `scale`.
- Konstanten aus AutoClip `framing.py` (Startwerte, nach Testsatz justierbar): `PAIR_GAP 0.25`, `SAMPLE_INTERVAL 1.0`, `MOTION_THRESHOLD 4.0`, `MIN_SCORE 0.72`, `MIN_FACE 0.035`, `MAX_FACE 0.55`, `EDGE_FACE 0.22`, `MIN_HOLD 2`, `MIN_JUMP 0.12`, `REVERSAL_GAP 0.8`, `MIN_SEGMENT 1.2`, `PAN_EASE 0.45`, `CUT_MARGIN 0.3`.
- Gebärdenfenster (Parteitag/Landtag) zählt nie als Gesicht: Box-Mitte x > 0,72, Mitte y < 0,4 (von oben), Breite < 0,09 der Bildbreite (aus `parteitag-reden/scripts/reel.py`, dort `f[1]` von unten gemessen — beim Portieren gegenprüfen).
- Akzeptanz Budget: Gesichtsanalyse ≤ 0,5× Echtzeit des Materials bei 2 Threads (`intraOpNumThreads: 2`, ffmpeg `-threads 2`).
- Checks nur paketweise: `pnpm --filter @gruenerator/api exec tsc --noEmit`, `npx vitest run <datei>`; nie `pnpm run ci`.
- Commits: Conventional Commits, Englisch, Subject klein. Alles in **einem** PR, Tasks als Commits.

## Review Focus

1. **Zwei Personen im Querformat, beide sprechen abwechselnd (Interview, Talk):** der Ausschnitt springt nicht bei jedem Blick hin und her — pro Sprecherwechsel höchstens ein Schwenk, Wechsel < 0,8 s zurück werden verworfen. Test in Task 4.
2. **Hochkant-Handyvideo für 9:16:** keine Spur (Quelle = Ziel), Editor verhält sich exakt wie heute. Test in Task 4 und Task 5.
3. **Person setzt `framing` von Hand auf eine Seite, die der automatischen gleicht:** ihr Wunsch gilt trotzdem fest (über `framingManual`), die Spur bewegt sich in diesem Segment nicht. Test in Task 5.
4. **Clip ohne Gesicht (Folie, B-Roll, Totale mit winzigen Köpfen) und alte Projekte ohne `faces`:** `fit` bzw. kein `crop` — nie ein Ausschnitt auf eine zufällige Stelle. Tests in Task 4 und Task 5.
5. **Gesichtsanalyse wirft oder läuft in das Zeitlimit:** Analyse des Clips gelingt trotzdem (`faces: null`), Job schlägt nicht fehl. Test in Task 3.

---

## File Structure

| Datei | Verantwortung |
| --- | --- |
| `packages/contracts/src/schemas/videoAi.ts` | `videoAiCropSchema`, `pieces[].crop`, `segment.framingManual` |
| `apps/api/assets/models/face_detection_yunet_2023mar.onnx` + `face_detection_yunet-LICENSE.txt` | Modell, Lizenz |
| `apps/api/services/videoAi/faces/yunet.ts` | Modell laden, Letterbox, Ausgaben dekodieren, NMS |
| `apps/api/services/videoAi/faces/faceRules.ts` | rein: frontal, verlässlich, Gebärdenfenster, Mundbewegung |
| `apps/api/services/videoAi/faces/observeFaces.ts` | ffmpeg-Durchlauf 4 fps → `FaceTrack` |
| `apps/api/services/videoAi/faces/cropTrack.ts` | rein: Spur je Piece ableiten |
| `apps/api/services/videoAi/projectTypes.ts` | `faces?: FaceTrack \| null` in `StoredClipAnalysis` |
| `apps/api/services/videoAi/analyzeProject.ts` | Abtastung einhängen |
| `apps/api/services/videoAi/applyOps.ts` | `set_framing` setzt `framingManual: true` |
| `apps/api/services/videoAi/projectTimeline.ts` | `crop` je Piece |
| `apps/api/evals/video-ai/runTestset.ts` + `README` im selben Ordner | Testsatz-Lauf, Bericht |

---

### Task 1: Contract — Ausschnitt-Spur und Handmarkierung

**Files:**
- Modify: `packages/contracts/src/schemas/videoAi.ts` (Segment-Schema Zeile ~77, Zeitleiste `pieces` Zeile ~404)
- Test: `packages/contracts/src/schemas/videoAi.vitest.ts` (neu)

**Interfaces:**
- Produces:
  - `videoAiCropKeySchema = z.object({ t: z.number(), x: z.number().min(0).max(1), y: z.number().min(0).max(1).optional(), scale: z.number().gt(0).max(1).optional() })`
  - `videoAiCropSchema = z.object({ mode: z.enum(['crop','fit']), keys: z.array(videoAiCropKeySchema) })`, `type VideoAiCrop`, `type VideoAiCropKey`
  - `pieces[].crop: videoAiCropSchema.optional()`
  - `videoAiSegmentSchema.framingManual: z.boolean().nullish()`
- Semantik (als Kommentar am Schema): Keys sortiert nach `t`, linear interpoliert; zwei Keys mit gleichem `t` = harter Sprung (der zweite gilt ab dort); vor dem ersten/nach dem letzten Key gilt dieser. `y` fehlt = 0,5; `scale` fehlt = 1. `mode: 'fit'` hat genau einen Key und bedeutet „ganzes Bild über weichgezeichnetem Hintergrund".

- [ ] **Step 1: Failing tests** — `videoAiTimelineSchema` parst (a) ein Piece ohne `crop` (Altbestand), (b) eines mit `{mode:'crop', keys:[{t:0,x:0.3},{t:2,x:0.3},{t:2,x:0.7}]}`, (c) lehnt `x: 1.2` ab; `videoAiSegmentSchema` parst `{unitId:'c1.s1', framing:'links', framingManual:true}` und ein Segment ohne das Feld.
- [ ] **Step 2:** `cd packages/contracts && npx vitest run src/schemas/videoAi.vitest.ts` → FAIL.
- [ ] **Step 3:** Schemas ergänzen, Typen exportieren (Barrel prüfen, wie `VideoAiFraming` exportiert wird).
- [ ] **Step 4:** Test → PASS; `pnpm --filter @gruenerator/contracts exec tsc --noEmit` grün.
- [ ] **Step 5: Commit** `feat(contracts): add optional crop track to video ai timeline pieces`

### Task 2: YuNet-Detektor

**Files:**
- Create: `apps/api/assets/models/face_detection_yunet_2023mar.onnx`, `apps/api/assets/models/face_detection_yunet-LICENSE.txt` (kopiert aus `~/github-inspirationen/autoclip/backend/assets/models/`)
- Create: `apps/api/services/videoAi/faces/yunet.ts`
- Modify: `apps/api/package.json` (`onnxruntime-node`, Version wie lokal geprüft: 1.31.x)
- Test: `apps/api/services/videoAi/__tests__/yunet.vitest.ts`

**Interfaces:**
- Produces:
  - `interface DetectedFace { x: number; y: number; w: number; h: number; score: number; landmarks: [number, number][] }` — Pixel im übergebenen Bild; Landmarken in YuNet-Reihenfolge: rechtes Auge, linkes Auge, Nase, rechter Mundwinkel, linker Mundwinkel.
  - `interface BgrFrame { data: Uint8Array; width: number; height: number }` (bgr24, zeilenweise)
  - `const YUNET_INPUT = 640`
  - `letterbox(frame: BgrFrame): { tensor: Float32Array; scale: number }` — skaliert die lange Seite auf 640, legt oben links an, Rest 0; CHW, BGR, Werte 0–255 (Annahme, Step 6 prüft).
  - `decodeYunet(outputs: Record<string, Float32Array>, opts?: { scoreThreshold?: number; nmsThreshold?: number; topK?: number }): DetectedFace[]` — in 640er-Koordinaten. Defaults `scoreThreshold 0.6` (`TRACK_SCORE`), `nms 0.3`, `topK 50`.
  - `loadYunet(): Promise<YunetDetector | null>`; `interface YunetDetector { detect(frame: BgrFrame): Promise<DetectedFace[]> }` — rechnet zurück in Bildpixel (÷ `scale`); `null` + einmalige Warnung, wenn Modell oder Laufzeit fehlt. Session mit `intraOpNumThreads: 2`, einmal je Prozess gecacht.
- Fakten (gemessen 08.12. mit onnxruntime-node 1.31.1): Eingang `input` fest `[1,3,640,640]` float32 (andere Größen werfen); Ausgaben `cls_8|16|32`, `obj_8|16|32` (N×1), `bbox_*` (N×4), `kps_*` (N×10), N = 6400/1600/400.
- Dekodierung (aus OpenCV `FaceDetectorYN`, **ungeprüft**, Step 6 belegt): für Stride s, Zelle i: `row = floor(i / (640/s))`, `col = i % (640/s)`; `score = sqrt(clamp01(cls) * clamp01(obj))`; `cx = (col + bbox0) * s`, `cy = (row + bbox1) * s`, `w = exp(bbox2) * s`, `h = exp(bbox3) * s`, Box = `(cx - w/2, cy - h/2, w, h)`; Landmarke n = `((kps[2n] + col) * s, (kps[2n+1] + row) * s)`; danach NMS über IoU.

- [ ] **Step 1: Failing tests (rein)** — `decodeYunet`: synthetische Ausgaben, alles 0 außer Stride-8-Zelle `i = 10*80 + 20` mit `cls=obj=0.9`, `bbox=[0.5,0.5,ln 4,ln 4]` → genau ein Gesicht mit `score≈0.9`, `x≈(20.5*8 - 16)`, `w≈32`; zwei stark überlappende Kandidaten → NMS lässt den stärkeren; `cls=0.3` → nichts. `letterbox` auf 320×180 → `scale 2`, Tensorlänge `3*640*640`, Pixel (0,0) Kanal 0 = B-Wert des Quellpixels, Zeile 400 nur Nullen.
- [ ] **Step 2:** `cd apps/api && npx vitest run services/videoAi/__tests__/yunet.vitest.ts` → FAIL.
- [ ] **Step 3:** `pnpm --filter @gruenerator/api add onnxruntime-node@~1.31.1`; prüfen, ob `pnpm-workspace.yaml` `onlyBuiltDependencies` den Postinstall braucht (Binaries liegen im Paket für linux-x64/arm64 und darwin; Image ist `node:22-slim`, glibc → passt). `pnpm deps:verify` danach.
- [ ] **Step 4:** `yunet.ts` implementieren; Modellpfad über `fileURLToPath(new URL('../../../assets/models/…', import.meta.url))` — prüfen, wie andere API-Assets im Docker-Image landen (`apps/api/Dockerfile`, COPY der `assets/`), sonst COPY ergänzen.
- [ ] **Step 5:** Smoke-Test im selben File: echte Session auf schwarzem 640×360-Bild → `[]`, und die zwölf Ausgabenamen sind vorhanden (bewacht Modell + Laufzeit). Tests → PASS.
- [ ] **Step 6: Dekodierung am echten Bild belegen (nicht committen):** lizenzfreies Porträtfoto (z. B. Wikimedia, gemeinfrei) im Scratchpad, ffmpeg → bgr24, `detect` → Box liegt auf dem Gesicht, Augen über Nase über Mund. Falls Kanalreihenfolge/Skalierung falsch: RGB bzw. 0–1 probieren, Ergebnis als Kommentar mit Datum in `yunet.ts` festhalten.
- [ ] **Step 7: Commit** `feat(video-ai): detect faces with yunet via onnxruntime-node`

### Task 3: Gesichtsspur je Clip

**Files:**
- Create: `apps/api/services/videoAi/faces/faceRules.ts`, `apps/api/services/videoAi/faces/observeFaces.ts`
- Modify: `apps/api/services/videoAi/projectTypes.ts` (`StoredClipAnalysis`), `apps/api/services/videoAi/analyzeProject.ts` (nach `analyzeClip`, nur `role === 'footage'`)
- Test: `apps/api/services/videoAi/__tests__/faceRules.vitest.ts`, `apps/api/services/videoAi/__tests__/observeFaces.vitest.ts`

**Interfaces:**
- Consumes: `loadYunet`, `DetectedFace`, `BgrFrame` (Task 2); `runCapture`/`settleWithin`/`FFMPEG_LIMITS_MS.pass` und `ffmpegPool` wie in `contactSheet.ts`.
- Produces:
  - `interface FaceSample { t: number; faces: { cx: number; cy: number; w: number; h: number; score: number; motion: number; frontal: boolean }[] }` — normiert 0–1 aufs Quellbild, nur Boxen, die `reliableBox` bestehen und kein Gebärdenfenster sind.
  - `interface FaceTrack { version: 1; samples: FaceSample[] }`
  - `StoredClipAnalysis.faces?: FaceTrack | null` (fehlt = Altbestand, `null` = versucht und gescheitert/kein Modell)
  - `faceRules.ts`: `isFrontal(face: DetectedFace): boolean`, `reliableBox(face: DetectedFace, frameWidth: number): boolean`, `isSignWindow(box: {cx:number; cy:number; w:number}): boolean`, `mouthMotion(face: DetectedFace, greyA: Uint8Array, greyB: Uint8Array, width: number, height: number): number`
  - `observeFaces(path: string, opts: { duration: number; sceneCuts: readonly number[]; width: number; height: number }): Promise<FaceTrack | null>`
- Regeln portiert aus `framing.py` `is_frontal` (Zeilen ~749–790: `FRONTAL_EYE_MIN 0.15`, `NOSE_OUTSIDE 0.09`, `NOSE_OPEN 0.13`, `OPEN_EYE 0.30`, Augen < Nase < Mund+0,1·h), `_reliable_box` (`MIN_SCORE`, `MIN_FACE`, `MAX_FACE`, `EDGE_FACE` am Rand), `_mouth_motion` (Mundbox aus Mundwinkeln ± 10 % Breite, −12 %/+20 % Höhe; mittlere absolute Grauwertdifferenz).
- Abtastung: **ein** ffmpeg-Lauf `-threads 2 -i <proxy> -an -vf fps=4,scale=<lange Seite 640>,format=bgr24 -f rawvideo -` ; Frames per fester Bytegröße aus dem Strom schneiden; Frame `4k` (t = k s) ist A, `4k+1` (t+0,25) ist B. Paare, deren Intervall einen Szenenschnitt ± `CUT_MARGIN` berührt, fallen weg. Detektion nur auf A; Grauwert = Luma aus BGR. Zeitlimit `FFMPEG_LIMITS_MS.pass`.
- Fehlerweg: `observeFaces` fängt alles, loggt `[video-ai] faces skipped: <grund>` und gibt `null`; Detektor `null` → `null` ohne ffmpeg-Lauf.

- [ ] **Step 1: Failing tests (rein)** — `isFrontal`: frontale Landmarken → true; Nase außerhalb der Augen um 0,15·w → false; Score 0,64 (Hinterkopf) → `reliableBox` false; Box 0,6 Bildbreite → false; Box 0,25 breit am linken Rand → false. `isSignWindow({cx:0.85, cy:0.2, w:0.06})` → true, `({cx:0.85, cy:0.6, w:0.06})` → false. `mouthMotion`: zwei gleiche Graubilder → 0; Mundbox um 20 Grauwerte verschoben → ≈20.
- [ ] **Step 2: Failing tests (Strom)** — ein reiner Helfer `pairFrames(frameIndex: number): 'A' | 'B' | null` bzw. ein Frame-Zerleger, der aus Chunks beliebiger Größe ganze Frames macht (Frame über Chunkgrenze); und `observeFaces` mit gemocktem `loadYunet → null` → `null`, ohne dass ffmpeg startet; mit Detektor, der wirft → `null`.
- [ ] **Step 3:** `npx vitest run services/videoAi/__tests__/faceRules.vitest.ts services/videoAi/__tests__/observeFaces.vitest.ts` → FAIL.
- [ ] **Step 4:** Implementieren; in `analyzeOneClip` zwischen `analyzeClip` und `buildContactSheets`: `const faces = input.role === 'footage' ? await observeFaces(proxyPath, { duration, sceneCuts: detectors.sceneCuts, width: meta.width, height: meta.height }) : null;` und ins Rückgabeobjekt.
- [ ] **Step 5:** Tests → PASS; bestehende `videoAiWorker.vitest.ts` und `ffmpegAnalysis.vitest.ts` weiter grün; `tsc --noEmit` für api.
- [ ] **Step 6: Commit** `feat(video-ai): sample a face track per footage clip`

### Task 4: Spur ableiten (rein)

**Files:**
- Create: `apps/api/services/videoAi/faces/cropTrack.ts`
- Test: `apps/api/services/videoAi/__tests__/cropTrack.vitest.ts`

**Interfaces:**
- Consumes: `FaceTrack`, `FaceSample` (Task 3); `VideoAiCrop`, `VideoAiFormat`, `VideoAiZoom` (Task 1/Contract).
- Produces:
  - `windowFraction(source: {width:number; height:number}, format: VideoAiFormat): number` — Breite des Ausschnitts als Anteil der Quellbreite bei voller Höhe (16:9 → 9:16 = 0,316); `≥ 0,98` heißt „kein Ausschnitt nötig".
  - `deriveCrop(input: { track: FaceTrack | null | undefined; source: {width:number; height:number} | null; format: VideoAiFormat; piece: { sourceStart:number; sourceEnd:number; outStart:number }; sceneCuts: readonly number[]; zoom: VideoAiZoom | null | undefined }): VideoAiCrop | null`
- Entscheidungen:
  - `null`, wenn `track` fehlt/`null`, `source` fehlt oder `windowFraction ≥ 0,98` (Hochkant → 9:16).
  - Piece in Einstellungen an `sceneCuts` teilen. Je Einstellung aus den Samples darin ein **Ziel** je Sample: die sprechende frontale Person (höchste `motion ≥ MOTION_THRESHOLD`); sonst die zuletzt sprechende, wenn noch sichtbar; sonst das größte frontale Gesicht.
  - Einstellung `fit`, wenn kein Sample ein Ziel hat, oder wenn in der Mehrheit der Samples ≥ 2 frontale Gesichter gleichzeitig sprechen bzw. ohne eindeutigen Sprecher sichtbar sind und nicht gemeinsam ins Fenster passen.
  - Ziel-x → Fenstermitte über `crop_x_for_subject` (Randfall „Kopf am Bildrand") und Begrenzung auf `[f/2, 1 − f/2]`.
  - Glättung: `segment_track` (`MIN_HOLD 2`, `MIN_JUMP 0.12`), Rücksprünge innerhalb `REVERSAL_GAP 0.8` verwerfen, Abschnitte < `MIN_SEGMENT 1.2` in den Nachbarn schlucken (nicht über einen Szenenschnitt). Wechsel innerhalb einer Einstellung = Schwenk über `PAN_EASE 0.45` (Key am Ende des alten Halts, Key 0,45 s später); an Szenenschnitten harter Sprung (zwei Keys gleiches `t`).
  - Ein Piece mit gemischten Einstellungen (crop und fit) wird ganz `crop`, solange mindestens eine Einstellung `crop` ist; die `fit`-Einstellungen behalten dabei den letzten crop-Wert. (Ein Piece hat genau einen `mode`; wenn das nach dem Testsatz nicht reicht, Piece-Teilung in einem späteren Plan.)
  - `zoom === 'nah'`: `scale = 0.8`, `y` = geglättete Gesichtsmitte (Builder-Call: 0,8 ≈ heutiger „nah"-Eindruck, am Testsatz prüfen).
  - Zeiten: `t = outStart + (src − sourceStart)`, auf 2 Nachkommastellen; Keys außerhalb `[outStart, outStart + (sourceEnd − sourceStart)]` abschneiden.

- [ ] **Step 1: Failing tests** — `windowFraction({1920,1080},'9:16') ≈ 0.316`; `({1080,1920},'9:16') ≥ 0.98`. `deriveCrop`:
  - Hochkantquelle → `null`; `track: undefined` → `null`.
  - eine Person bei x = 0,7, 10 s, keine Schnitte → `{mode:'crop'}`, alle `x ≈ 0.7` (begrenzt), höchstens 2 Keys.
  - zwei Personen bei 0,25 und 0,75, Sprecher wechselt bei 5 s, einzelne Blicke von 1 Sample → genau ein Schwenk von ≈0,25 nach ≈0,75 über 0,45 s; ein 0,5-s-Ausreißer zurück erzeugt keinen Key.
  - Szenenschnitt bei 4 s mit Positionssprung → zwei Keys mit gleichem `t = outStart + 4`.
  - keine Gesichter → `{mode:'fit', keys:[{t: outStart, x: 0.5}]}`.
  - zwei gleichzeitig sichtbare Personen, niemand spricht klar, Abstand > Fenster → `fit`.
  - `zoom:'nah'` → `scale 0.8` und `y` gesetzt.
  - Piece mit `sourceStart 3, outStart 10` → Keys beginnen bei `t = 10`.
- [ ] **Step 2:** `npx vitest run services/videoAi/__tests__/cropTrack.vitest.ts` → FAIL.
- [ ] **Step 3:** Implementieren mit MIT-Kopfkommentar (Quelle: `framing.py` `window_fraction`, `crop_x_for_subject`, `segment_track`, `_steady`, `_with_ease`, `_absorb_short`).
- [ ] **Step 4:** Tests → PASS.
- [ ] **Step 5: Commit** `feat(video-ai): derive a smoothed crop track per timeline piece`

### Task 5: In die Zeitleiste und Handkorrektur respektieren

**Files:**
- Modify: `apps/api/services/videoAi/projectTimeline.ts` (`compileTimeline`, Zeile ~33 `pieces`)
- Modify: `apps/api/services/videoAi/applyOps.ts` (Zeile ~67, `set_framing`)
- Test: `apps/api/services/videoAi/__tests__/projectTimeline.vitest.ts` (neu), `apps/api/services/videoAi/__tests__/applyOps.vitest.ts` (ergänzen)

**Interfaces:**
- Consumes: `deriveCrop` (Task 4), `StoredClipAnalysis.faces` (Task 3), `framingManual` (Task 1).
- Produces: `VideoAiTimeline.pieces[i].crop` gesetzt, wenn `deriveCrop` etwas liefert und `edl.segments[piece.segmentIndex].framingManual !== true`.

- [ ] **Step 1: Failing tests** — `applyOps` mit `set_framing` → Segment hat `framing` und `framingManual: true`; `set_zoom` lässt `framingManual` unverändert. `compileTimeline` mit Radweg-Fixture (`fixtures.ts`) plus erfundener Querformat-Analyse (`width 1920, height 1080`, `faces` mit einer Person bei 0,7): jedes Piece hat `crop.mode === 'crop'`; dasselbe mit `framingManual: true` im ersten Segment → erstes Piece ohne `crop`, die anderen mit; Analyse ohne `faces` → kein Piece hat `crop`; Ergebnis parst gegen `videoAiTimelineSchema`.
- [ ] **Step 2:** `npx vitest run services/videoAi/__tests__/projectTimeline.vitest.ts services/videoAi/__tests__/applyOps.vitest.ts` → FAIL.
- [ ] **Step 3:** Implementieren; `crop`-Feld nur setzen, wenn nicht `null` (kein `crop: undefined` — Projektregel „never use undefined").
- [ ] **Step 4:** Tests → PASS; alle Tests in `services/videoAi/__tests__/` einzeln nacheinander grün; api `tsc --noEmit`; `npx eslint services/videoAi`.
- [ ] **Step 5: Commit** `feat(video-ai): attach crop tracks to compiled timelines`

### Task 6: Testsatz und Bericht

**Files:**
- Create: `apps/api/evals/video-ai/runTestset.ts`, `apps/api/evals/video-ai/README.md`
- Create (außerhalb des Repos, nur lokal): `$VIDEO_AI_TESTSET_DIR/testset.json` + Videodateien
- Ausgabe: `apps/api/evals/video-ai/testset-<datum>.md` (committet, enthält nur Zahlen und Beschreibungen, keine Bilder aus dem Material)

**Interfaces:**
- Consumes: `transcodeProxy` (`proxy.ts`), `analyzeClip`, `observeFaces`, `deriveCrop`, `windowFraction`.
- Produces: `testset.json`-Format, im README dokumentiert:
  `{ projects: [{ id: string; kind: 'handy'|'quer-1'|'quer-2'|'interview'|'parteitag'; files: string[]; format: VideoAiFormat; expected: { shots: { from: number; to: number; mode: 'crop'|'fit'; side?: 'links'|'mitte'|'rechts' }[] } }] }`

- [ ] **Step 1: Material sammeln (lokal, nicht committen):** 6–8 Projekte nach Spec Phase 0 — 1–2 Parteitags-Ausschnitte aus dem `parteitag-reden`-Skill (mit Gebärdenfenster), 2× Querformat (eine/zwei Personen) und 1× Interview aus MediathekViewWeb, je 1–3 min; Handy-Anläufe später. Je Projekt `expected.shots` von Hand eintragen.
- [ ] **Step 2:** `runTestset.ts` (läuft mit `npx tsx`, kein DB-Zugriff): je Datei Proxy → `analyzeClip` → `observeFaces` (Laufzeit messen) → je Einstellung `deriveCrop` über ein Piece „ganze Einstellung" → Vergleich mit `expected` (Modus richtig? Seite richtig, also Mitte des Ausschnitts im erwarteten Drittel?). Bericht: Tabelle je Projekt (Treffer Modus, Treffer Seite, Anzahl Schwenks/min, Echtzeitfaktor Gesichtsanalyse), Summen, Liste der Fehltreffer mit Zeit.
- [ ] **Step 3:** Lauf mit `VIDEO_AI_TESTSET_DIR=… npx tsx evals/video-ai/runTestset.ts`; Abnahme: Echtzeitfaktor ≤ 0,5 bei 2 Threads; Modus-Treffer ≥ 80 %; Schwenks ≤ 4 pro Minute. Wenn nicht erreicht: Schwellen in `cropTrack.ts` justieren (Konstanten, nicht Logik), neu laufen, Begründung in den Bericht.
- [ ] **Step 4:** Kein CI-Job; `apps/api/evals/.gitignore` prüfen, dass Rohmaterial/Zwischenstände nicht mitkommen.
- [ ] **Step 5: Commit** `test(video-ai): add local testset runner and first crop report`

### Task 7: PR

- [ ] `git fetch origin master`, `origin/master` in den Branch mergen falls nötig; Spec und Plan mit `git add -f docs/superpowers/...` committen (`docs: add ki-schnitt autoclip design and plan 1`).
- [ ] Checks nacheinander: `pnpm check:internal && pnpm check:overlays`, `pnpm --filter @gruenerator/contracts exec tsc --noEmit`, `pnpm --filter @gruenerator/api exec tsc --noEmit`, die neuen und geänderten Vitest-Dateien einzeln, `pnpm format:check`.
- [ ] PR auf Englisch: was die Spur ist, dass alle Felder optional sind und ältere Editor-Builds sie ignorieren, Bericht-Zahlen aus Task 6, offene Punkte (Editor-Plan, A2–A5, Teil B). Nach dem Push die CI-Checks ansehen.
