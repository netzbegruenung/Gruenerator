# KI-Schnitt: Hook-Titel in drei Varianten und Einblendungs-Regeln — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stufe B liefert drei geprüfte Hook-Titel (Widerspruch, Ergebnis, Frage), die Person wählt einen auf der Projektseite; Einblendungen halten Dichte- und Abstandsregeln ein und weichen dem Gesicht aus.

**Architecture:** Additiv im Contract: `edl.hookTitleVariants`, Op `set_hook_title`, `pieces[].faceBox`. Ein reines Modul `hookTitles.ts` prüft Varianten (Titel-Regeln aus `validateEdl` + deutscher Clickbait-Filter); `validateEdl` bekommt die Dichte-Regel. `compileTimeline` leitet `faceBox` aus der Gesichtsspur (Plan 1) ab; der Editor setzt Titel, Sticker und Bild-im-Bild auf die Seite ohne Gesicht.

**Tech Stack:** TypeScript, Zod, Vitest (node + jsdom/RTL/MSW für die Seite), Editor-Repo wie Plan 2.

**Spec:** `docs/superpowers/specs/2026-12-08-ki-schnitt-autoclip-design.md` (Phase A2, Phase A3, Oberfläche, Builder-Call „Hook-Varianten"). Baut auf Plan 1 (`…-ausschnitt-spur.md`, Branch `feat/ki-schnitt-crop-track`) und Plan 2 (`…-editor-crop.md`, Editor-Branch `feat/ki-schnitt-crop-track`) auf.

## Global Constraints

- Grünerator-Teil auf Branch `feat/ki-schnitt-hooks` **von `feat/ki-schnitt-crop-track`** (gestapelt, weil `faceBox` die Gesichtsspur braucht); eigener PR gegen `master`, Abhängigkeit im PR-Text.
- Editor-Teil (Task 5) als weitere Commits auf dem Editor-Branch aus Plan 2 (derselbe PR).
- Contract nur additiv (F0); alte EDLs ohne `hookTitleVariants` und ohne Op bleiben gültig.
- Hook-Varianten: genau die Arten `widerspruch`, `ergebnis`, `frage`; je ≤ 6 Wörter und ≤ `VIDEO_AI_LIMITS.maxOverlayTextChars` (80) Zeichen; Zahlen nur wenn gesagt/im Briefing, Zitate nur wörtlich (bestehende `numbersIn`/`quotesIn`-Logik); Clickbait verworfen, nicht repariert.
- `set_hook_title` ersetzt nur `text` des `titel`-Overlays mit `preset: 'hook'`; ältere Editor-Builds zeigen damit automatisch den gewählten Titel.
- Dichte: höchstens 3 Text-/Bild-Einblendungen (`titel`, `asset`) je 60 s Ausgabe, mindestens 2 erlaubt (Builder-Call: unter 40 s würde die Regel sonst schon den zweiten Titel verbieten, den der Prompt erlaubt); ≥ 1,2 s Abstand zwischen ihnen; `bauchbinde`, `logo`, `broll` zählen nicht.
- `faceBox` = Gesichtsbox der sprechenden Person im **Ausgabebild** (nach Ausschnitt), normiert 0–1, `{ x, y, w, h }` (linke obere Ecke), optional.
- Prompts öffentlich im Repo; de-AT-tauglich (keine DE-spezifischen Begriffe in den Varianten-Regeln).
- Prompt-Configs entscheiden kein Routing (Lane `video_ai` bleibt).
- UI-Wording deutsch, Raleway, bestehende Komponenten der Projektseite.
- Checks paketweise, nie `pnpm run ci`.

## Review Focus

1. **Altes Projekt ohne Varianten:** Projektseite zeigt keinen Wähler, nichts bricht. Test in Task 4.
2. **Alle drei Varianten fallen durch** (Zahl erfunden, Clickbait, zu lang): Stufe B setzt den Hook-Titel wie heute aus `titel`, `hookTitleVariants` bleibt leer, kein Reparatur-Turn nur deswegen. Test in Task 2.
3. **Person ändert per Korrekturrunde den Hook-Satz (`set_hook`)**: der Hook-Titel bleibt am neuen ersten Stück, die Varianten bleiben wählbar. Test in Task 3.
4. **Kurzes Video (25 s) mit Hook-Titel, Statement-Titel und einem Bild:** gilt als erlaubt (Minimum 2 + Abstand); ein drittes Bild 0,5 s nach dem zweiten wird mit deutscher Meldung abgelehnt. Test in Task 3.
5. **Piece ohne Gesichtsdaten:** kein `faceBox`, Editor platziert wie heute. Tests in Task 3 und Task 5.

---

### Task 1: Contract

**Files:** Modify `packages/contracts/src/schemas/videoAi.ts` (EDL-Schema, Op-Union Zeile ~320, Zeitleisten-Piece); Test `packages/contracts/src/schemas/videoAi.vitest.ts` (ergänzen)

**Interfaces — Produces:**
- `videoAiHookArtSchema = z.enum(['widerspruch', 'ergebnis', 'frage'])`
- `videoAiEdlSchema.hookTitleVariants: z.array(z.object({ art: videoAiHookArtSchema, text: z.string().min(1).max(VIDEO_AI_LIMITS.maxOverlayTextChars) })).max(3).nullish()`
- Op `{ kind: 'set_hook_title', text: z.string().min(1).max(VIDEO_AI_LIMITS.maxOverlayTextChars) }`
- `pieces[].faceBox: z.object({ x, y, w, h } je 0..1).optional()`

- [ ] Tests: EDL ohne/mit Varianten parst; vierte Variante abgelehnt; Op parst; Piece mit `faceBox` parst, ohne auch. → FAIL → implementieren → PASS, contracts-tsc → **Commit** `feat(contracts): add hook title variants, set_hook_title op and face boxes`

### Task 2: Varianten in Stufe B

**Files:**
- Create: `apps/api/services/videoAi/hookTitles.ts`, Test `apps/api/services/videoAi/__tests__/hookTitles.vitest.ts`
- Modify: `apps/api/services/videoAi/decideDesign.ts` (`answerSchema` Zeile ~91, JSON-Schema Zeile ~121, `toEdl`), `apps/api/prompts/video-ai/gestaltung.md`, Test `apps/api/services/videoAi/__tests__/decideDesign.vitest.ts`

**Interfaces — Produces:**
- `CLICKBAIT_PATTERNS: readonly RegExp[]` — deutsch, nach AutoClip `services/studio/hooks.py` `_CLICKBAIT_PREFIX_RE` übertragen und erweitert (mind.: „Schock", „schockierend", „du wirst nicht glauben", „unglaublich", „krass", „musst du sehen", „bis zum Ende", „Eilmeldung", „!!", drei oder mehr Emoji, nur Großbuchstaben ab 3 Wörtern).
- `isClickbait(text: string): boolean`
- `screenHookVariants(variants: { art: VideoAiHookArt; text: string }[], ctx: { spokenNumbers: ReadonlySet<string>; spokenText: string }): { art; text }[]` — verwirft je Variante (nicht repariert): > 6 Wörter, > 80 Zeichen, ungesagte Zahl, nicht wörtliches Zitat, Clickbait, doppelte Art (erste gewinnt). `numbersIn`/`quotesIn`/`normalizeText` aus `validateEdl.ts` wiederverwenden (dort exportieren, falls nötig).
- Stufe B: Antwortfeld `hook_varianten: [{ art, text }]` (nullish). Nach dem Prüfen: `edl.hookTitleVariants` = überlebende Varianten (leer → `null`); existiert ein `titel`/`hook`-Overlay, bekommt es den Text der ersten überlebenden Variante in der Reihenfolge widerspruch, ergebnis, frage — außer der Titel des Modells ist selbst unter den Überlebenden. Kein Reparatur-Turn wegen verworfener Varianten.
- Prompt `gestaltung.md`: ein Absatz zu den drei Arten mit je einem neutralen Beispiel ohne DE-Spezifika, Regeln wie für Titel, „lieber nüchtern als reißerisch".

- [ ] **Step 1:** Tests `hookTitles`: „Schock: Radweg gestrichen" → Clickbait; „Drei Jahre gewartet" mit gesagter 3? (Wort, keine Ziffer → ok); „Seit 12 Jahren nichts" mit nur 3 gesagt → verworfen; 7 Wörter → verworfen; zwei `frage` → nur die erste bleibt. Tests `decideDesign`: Modellantwort mit drei guten Varianten → EDL trägt 3 Varianten, Hook-Titel-Text = Variante `widerspruch`, wenn der Modell-Titel nicht darunter ist; alle Varianten schlecht → `hookTitleVariants: null`, Titel unverändert, kein Reparatur-Turn (Aufrufzahl des gemockten Modells = 1).
- [ ] **Step 2:** FAIL → **Step 3:** implementieren → **Step 4:** PASS (beide Dateien) → **Step 5: Commit** `feat(video-ai): offer three screened hook title variants`

### Task 3: Op, Dichte-Regel und Gesichtsbox

**Files:**
- Modify: `apps/api/services/videoAi/applyOps.ts`, `apps/api/services/videoAi/validateEdl.ts`, `apps/api/services/videoAi/projectTimeline.ts`, `apps/api/services/videoAi/faces/cropTrack.ts` (Hilfsfunktion für die Box)
- Test: `__tests__/applyOps.vitest.ts`, `__tests__/validateEdl.vitest.ts`, `__tests__/projectTimeline.vitest.ts`, `__tests__/cropTrack.vitest.ts`

**Interfaces — Produces:**
- `applyOps`: `set_hook_title` setzt `text` am ersten `titel`-Overlay mit `preset: 'hook'`; fehlt es → `{ ok: false, error: 'Im Schnitt gibt es keinen Hook-Titel.' }`. Der neue Text läuft durch die normale Validierung (Zahlen/Zitate/Clickbait).
- `validateEdl`: Clickbait in jedem `titel` → Fehler `${label}: Der Titel klingt reißerisch.`; Dichte: Startzeit je Einblendung = Ausgabe-Start ihres `atUnit` (kumulierte Einheitendauern der Segmente), Ende = Start + `durationSeconds`; erlaubt `max(2, ceil(3 × Dauer / 60))`; Abstand Ende→nächster Start ≥ 1,2 s. Meldungen: `Höchstens ${n} Einblendungen bei ${s} s Video, nicht ${m}.` und `${label}: zu dicht an der vorigen Einblendung (mindestens 1,2 s Abstand).`
- `faceBoxFor(input: { track; source; format; piece; crop: VideoAiCrop | null }): { x; y; w; h } | null` in `cropTrack.ts` — Median der Sprecher-Box über die Samples des Pieces, umgerechnet in das Ausgabefenster (bei `crop`: Fenster um `keys`-Mitte zur Piece-Mitte; bei `fit`/`null`: ganzes Bild mit Letterbox-Abbildung); null ohne Daten.
- `compileTimeline` setzt `faceBox`, wenn nicht null.

- [ ] Tests wie im Review Focus 3–5 plus: `set_hook_title` ohne Hook-Titel → Fehlertext; Box einer Person bei x 0,7 im Quellbild mit `crop`-Mitte 0,7 → `faceBox.x + w/2 ≈ 0.5`. → FAIL → implementieren → PASS (alle vier Dateien einzeln) → **Commit** `feat(video-ai): hook title op, overlay density rule and face boxes`

### Task 4: Wähler auf der Projektseite

**Files:** Modify `apps/web/src/features/video-ai/KiSchnittProjectPage.tsx` (`ProjectBody`, neben den anderen `useMutation`s Zeile ~118–160); Test `apps/web/src/features/video-ai/KiSchnittProjectPage.vitest.tsx` (ergänzen; Vorgehen nach `apps/web/CLAUDE-testing.md`: RTL + MSW, `axe`)

**Interfaces — Consumes:** `edl.hookTitleVariants`, Op `set_hook_title` über den vorhandenen `applyOps`-Contract-Client.
- Abschnitt „Hook-Titel" über „Was soll anders werden?": Radiogruppe (`role="radiogroup"`, Beschriftung „Hook-Titel"), je Variante ein Knopf mit Text und kleiner Art-Marke („Widerspruch", „Ergebnis", „Frage"); gewählt = aktueller Text des Hook-Overlays. Klick → Op, danach Projekt neu laden (wie `restore`). Ohne Varianten kein Abschnitt.

- [ ] Tests: ohne Varianten kein „Hook-Titel"; mit drei → drei Radios, das passende ist `checked`; Klick schickt `{ ops: [{ kind: 'set_hook_title', text }] }` (MSW fängt den Body); `axe` ohne Verstöße. → FAIL → implementieren → PASS → web-tsc paketweise → **Commit** `feat(web): pick the hook title variant on the ki-schnitt page`
- [ ] Screenshot im Dev-Bypass (gestubbte API wie die Screenshots vom 08.12., Skript `kischnitt-shots.cjs`-Muster) der Projektseite mit Wähler, Pfad im PR.

### Task 5: Editor weicht dem Gesicht aus (Editor-Repo)

**Files:** `src/ki/kiTimeline.ts` (`faceBox` optional), `src/ki/edlToOverlays.ts` (Platzierung `titel`, `asset` `sticker`/`bild-im-bild`), `src/ki/textBausteine.ts` falls die Box dort berechnet wird; Tests daneben.

- Regel: liegt die Gesichtsmitte (`faceBox.x + w/2`) im rechten Teil (> 0,5), wandern Sticker und Bild-im-Bild nach links, sonst nach rechts; Titel oben, solange `faceBox.y > 0,3`, sonst unten über den Untertiteln. Ohne `faceBox` heutige Position.

- [ ] Tests (Gesicht rechts → Sticker links; Gesicht oben → Titel unten; ohne Box → unverändert) → FAIL → implementieren → PASS, `npm run typecheck` → **Commit** `feat(ki): keep titles and stickers clear of the speaker's face`

### Task 6: PRs

- [ ] Grünerator: Push `feat/ki-schnitt-hooks`, PR gegen `master` (Englisch), „depends on #<PR aus Plan 1>"; Screenshot; CI ansehen. Editor: Push, PR-Text aus Plan 2 um A3 ergänzen. Nicht mergen.
