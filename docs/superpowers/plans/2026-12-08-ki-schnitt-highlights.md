# KI-Schnitt Teil B: Highlights aus langen Videos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aus einem langen Video (Parteitag, Talk, Interview, bis 3 h) schlägt der KI-Schnitt bewertete Clips vor; die Person wählt, und jede Wahl wird ein normaler KI-Schnitt (Stufe A darf kürzen, „Zurückholen" bleibt).

**Architecture:** Brief bekommt `mode: 'statement' | 'highlights'`. Ein Highlights-Projekt läuft durch die vorhandene Analyse (Proxy, Transkript, Detektoren, Gesichter) und dann durch Stufe A' (`prompts/video-ai/highlights.md`, Fenster über `id|uhrzeit|text`-Zeilen). Ein reines Prüfmodul hält Grenzen, Dauerprofil, Satzenden und Dubletten ein; ohne Modell schneidet ein Rückfall an Pausen. Gewählte Vorschläge werden neue Projekte mit `parent_project_id`, die die Analyse des Elternprojekts lesen.

**Tech Stack:** wie Plan 1–4; Fassade `aiObject` über Lane `video_ai`.

**Spec:** `docs/superpowers/specs/2026-12-08-ki-schnitt-autoclip-design.md` (Teil B, Oberfläche „Highlights", Entscheidungen „Kosten Teil B", „Clip-Schnitt Teil B", Builder-Call „Teil B Datenmodell"). UI-Muster: `~/github-inspirationen/opusclip-ui/NOTES.md` (Abschnitte 2, 4, 5: Tabs „Langes Video in Clips schneiden"/„Auto-Schnitt", Clip-Grid mit Score und Zeitbereich, Detail mit Hoch/Runter).

## Global Constraints

- Branch `feat/ki-schnitt-highlights` von `feat/ki-schnitt-crop-track` (braucht nur die Gesichtsspur, nicht Plan 3/4); eigener PR gegen `master`.
- Additiv: `brief.mode` fehlt = `statement`; `parent_project_id` nullable; alte Projekte unverändert.
- Grenzen `highlights`: 1 Quelle, bis 3 h (10 800 s) Material; eigene Konstanten neben `VIDEO_AI_LIMITS`.
- Kosten: Suche bucht nach Materiallänge zu einem niedrigeren Satz als der KI-Schnitt — Startwert `VIDEO_AI_HIGHLIGHT_SECONDS_PER_TREE = 900` (ein Baum je 15 min; der Schnitt bucht einen je 120 s), im Bericht als vorläufig markiert; jeder gewählte Clip bucht wie ein normaler KI-Schnitt nach seiner Länge.
- Dauerprofil nach Quelllänge (AutoClip `pipeline/quality.py` `profile_for`): < 8 min → Clips 10–150 s, Ziel 30–90, 2–6 Clips; < 30 min → 45–300 s, Ziel 60–180, 3–10; sonst 90–480 s, Ziel 120–360, 3 bis max(12, 16·h). Zusätzlich hart: kein Vorschlag länger als `VIDEO_AI_LIMITS.maxTargetSeconds` + 60 s, weil Stufe A daraus ≤ 180 s schneiden muss.
- Grenzregeln (AutoClip `services/studio/boundaries.py`): Ende an Satzende; eine Frage in den letzten 20 s ohne mindestens 12 s Antwort wird abgeschnitten; Start darf bis 20 s zurück zum Satzanfang wandern, Ende bis 25 s vor.
- Dubletten: Überlappung > 50 % der kürzeren → die besser bewertete bleibt. Schwelle 0,7, mit Auffüllen bis zur Mindestzahl des Profils.
- Rückfall ohne Modell: Abschnitte an Pausen ≥ 1,5 s und Satzenden, Bewertung = Sprechdichte (Wörter/s), Kennzeichen `source: 'ohne-ki'`, UI-Text „ohne KI gewählt".
- Parteitag/Landtag: Namensaufrufe („Das Wort hat …", „Vielen Dank, als Nächstes …") und Präsidiumsansagen sind harte Grenzen; Gebärdenfenster kommt aus der Gesichtsspur (Plan 1).
- Prompts öffentlich; de-AT-tauglich; Routing nur über `AI_LANES`.
- Nur Instanz-Admins. Checks paketweise.

## Review Focus

1. **Vorschlag endet mit einer Frage an die nächste Person** („… und Sie, Herr X?"): Ende wird vor die Frage gezogen. Test in Task 3.
2. **Modell liefert überlappende Bereiche oder springt rückwärts (fromUnit > toUnit):** verworfen bzw. zusammengeführt, nie ein kaputter Bereich. Test in Task 3.
3. **Modell fällt aus:** Rückfall liefert Vorschläge mit „ohne KI gewählt", Projekt endet `ready`, nicht `failed`. Test in Task 4.
4. **Person wählt denselben Vorschlag zweimal:** öffnet das vorhandene Kind-Projekt statt ein zweites zu buchen. Test in Task 5.
5. **Elternprojekt in den Papierkorb:** Kind-Projekte bleiben nutzbar (sie lesen die gespeicherte Analyse, kein Live-Join), Papierkorb-Wächter grün. Test in Task 5.

---

### Task 1: Contract, Grenzen, Datenmodell

**Files:** `packages/contracts/src/schemas/videoAi.ts`, `packages/contracts/src/contracts/videoAiContract.ts`, Migration `apps/api/database/postgres/migrations/zz_20261209b_video_ai_highlights.sql` (Spalten `parent_project_id uuid null references video_ai_projects`, `highlights jsonb null`), `apps/api/database/schema/videoAi.ts`, `schema.sql`; Tests.

**Produces:** `videoAiModeSchema = z.enum(['statement','highlights'])`, `brief.mode` optional; `VIDEO_AI_HIGHLIGHT_LIMITS = { maxClips: 1, maxFootageSeconds: 10800 }`; `videoAiHighlightSchema = { id, fromUnit, toUnit, start, end, titel ≤ 80, grund ≤ 200, score 0..1, source: 'ki' | 'ohne-ki', childProjectId: uuid | null }`; Projekt-DTO `highlights?: VideoAiHighlight[] | null`, `parentProjectId?: string | null`; `POST /api/video-ai/projects/:id/highlights/:highlightId/cut` → `{ projectId, slugSuffix }`.
- [ ] Tests (Schema, Migration via `migrations.db.vitest.ts`-Muster falls lokal Postgres, sonst Unit) → **Commit** `feat(video-ai): highlights mode, limits and data model`

### Task 2: Stufe A' (Vorschläge)

**Files:** Create `apps/api/services/videoAi/highlights/findHighlights.ts`, `apps/api/prompts/video-ai/highlights.md`; Tests.

- Zeilen `unitId|mm:ss|text` je Einheit; Fenster von höchstens 12 000 Zeichen mit 15 % Überlappung (Builder-Call, nach Gemma-Lesefenster); Antwort je Fenster `{ clips: [{ fromUnit, toUnit, titel, grund, score }] }`; Prompt-Regeln: vollständiges Argument bzw. Frage+Antwort, nicht vor der nächsten Frage enden, keine Begrüßungen/Ablauf, lieber zu wenige, Titel nüchtern (Clickbait-Filter aus Plan 3 wiederverwenden, falls Plan 3 gemergt; sonst eigener Aufruf `isClickbait` nach dem Merge nachziehen — im PR notieren).
- Ungültige Antworten → ein Reparatur-Turn wie bei `validateEdl`, danach verwerfen.
- [ ] Tests mit gemocktem `aiObject`: Fensterbildung (Überlappung, keine Einheit fehlt), Zusammenführen über Fenster, Reparatur-Turn bei `fromUnit` unbekannt. → **Commit** `feat(video-ai): find highlight candidates in long videos`

### Task 3: Prüfung (rein)

**Files:** Create `apps/api/services/videoAi/highlights/checkHighlights.ts` (+ Test). MIT-Kopf für die aus `boundaries.py`/`quality.py` portierten Regeln.

- `profileFor(totalSeconds)`, `snapToSentences(candidate, units)`, `dropTrailingQuestion(candidate, units)`, `dedupe(candidates)`, `selectFinal(candidates, profile)` — Werte aus Global Constraints; Parteitags-Grenzen über `isChairAnnouncement(text)`.
- [ ] Tests: Review Focus 1 und 2; Dauerprofil-Grenzen je Stufe; Schwelle 0,7 mit Auffüllen; Präsidiumsansage beendet einen Bereich. → **Commit** `feat(video-ai): check highlight boundaries, durations and duplicates`

### Task 4: Worker-Zweig und Rückfall

**Files:** `apps/api/services/videoAi/videoAiWorker.ts` (Zweig nach der Analyse für `mode === 'highlights'`), Create `apps/api/services/videoAi/highlights/fallbackHighlights.ts`; Buchung in der Projekt-Anlage (Satz aus Global Constraints); Tests.

- [ ] Tests: Highlights-Projekt endet `ready` mit Vorschlägen, ohne Stufe A/B zu rufen; Modellfehler → Rückfall-Vorschläge `ohne-ki`; Buchung nach Materiallänge zum niedrigeren Satz. → **Commit** `feat(video-ai): run highlight search in the worker with a no-model fallback`

### Task 5: Vorschlag schneiden

**Files:** Route/Service neben `projectEditing.ts`; Tests.

- Kind-Projekt: `brief` vom Elternprojekt (Titel = Vorschlagstitel, `mode: 'statement'`), `inputs` = Elternquelle, `analysis` = Elternanalyse **auf den Bereich gefiltert** (Wörter/Einheiten im Bereich, Zeiten unverändert in Quellzeit), `parent_project_id` gesetzt, Status `cutting` (Analyse übersprungen), Buchung nach Bereichslänge; Highlight bekommt `childProjectId`. Zweiter Klick → vorhandenes Kind.
- [ ] Tests: Review Focus 4 und 5; gefilterte Analyse enthält nur Einheiten des Bereichs; Stufe A läuft mit allen Prüfregeln. → **Commit** `feat(video-ai): cut a chosen highlight as its own ki-schnitt`

### Task 6: Oberfläche

**Files:** `apps/web/src/features/video-ai/KiSchnittNewPage.tsx` (zweiter Weg), Create `apps/web/src/features/video-ai/KiSchnittHighlights.tsx` (Ergebnisraster), Einbindung in `KiSchnittProjectPage.tsx` für `mode === 'highlights'`; Tests (RTL/MSW/axe).

- Startseite: Tabs „Rohaufnahmen schneiden" (heute) und „Aus langem Video Clips finden" (eigene Ablagefläche, Hinweis „bis 3 Stunden, ein Video").
- Ergebnis: Kartenraster 9:16 wie OpusClip (`NOTES.md` Abschnitt 4): Standbild (Cover-Frame aus der Gesichtsspur), Zeitbereich `[mm:ss–mm:ss]`, Bewertung als Zahl /100, Titel, Grund, Marke „ohne KI gewählt" bei Rückfall, Aktionen „Schneiden" / „Verwerfen"; gewählte Karten verlinken auf ihr Projekt. Sortierung nach Bewertung. Kein Detail-Modal in dieser Runde.
- [ ] Tests: Tab-Wechsel, Raster mit Vorschlägen, „Schneiden" ruft den Endpunkt und navigiert, `axe`. Screenshot im Dev-Bypass mit gestubbter API. → **Commit** `feat(web): highlights mode on the ki-schnitt pages`

### Task 7: Messung und PR

- [ ] Ein langes Testvideo **nur als kurze Kette**: zwei Lanz-Ausschnitte + LDK-Ausschnitte aus `~/video-ai-testset` per ffmpeg `concat` (kein neuer Download, Platte voll) → Highlights-Lauf lokal; Vorschläge, Laufzeit und Modellkosten in `apps/api/evals/video-ai/highlights-<datum>.md`; danach Satz in Global Constraints prüfen.
- [ ] Checks nacheinander; Push; PR (Englisch, „depends on" Plan-1-PR); CI ansehen. Nicht mergen.
