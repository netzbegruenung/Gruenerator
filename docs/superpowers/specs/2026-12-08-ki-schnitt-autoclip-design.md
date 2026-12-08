# KI-Schnitt mit dem Wissen von AutoClip — Design

Stand 08.12.2026. Grundlage: KI-Schnitt auf `master` (#5622, `apps/api/services/videoAi/`, `apps/api/prompts/video-ai/`, `apps/web/src/features/video-ai/`, Contract `packages/contracts/src/schemas/videoAi.ts`) und AutoClip (`~/github-inspirationen/autoclip`, MIT; Analyse in `~/github-inspirationen/autoclip-vs-gruenerator.md`).

## Warum

Der KI-Schnitt macht heute aus bis zu zehn Anläufen (≤ 15 min) ein Statement (≤ 180 s) und übergibt den Plan an den Video Editor. Drei Dinge fehlen, die AutoClip zeigt:

1. **Der Bildausschnitt ist grob.** `framing` kennt pro Satz nur `links | mitte | rechts` aus einem Kontaktbogen (`services/videoAi/framing.ts`). Querformat-Material, Interviews und Parteitags-Mitschnitte brauchen einen Ausschnitt, der der sprechenden Person folgt.
2. **Es gibt kein fertiges Video.** Wer nicht im Editor feilen will, hat keinen Weg zum postbaren MP4 samt Post-Text und Cover.
3. **Lange Videos gehen nicht.** Aus einer Rede, einem Interview oder einem Podcast mehrere Clips zu ziehen, ist ein anderer Auftrag als „viele Anläufe → ein Statement".

## Entscheidungen der Person (08.12.2026)

- **Reihenfolge:** erst den heutigen Ablauf verbessern (Teil A), dann den Highlights-Modus auf derselben Grundlage (Teil B).
- **Material:** Handy hochkant, Querformat-Aufnahmen, Parteitag/Landtag-Mitschnitte, Interviews/Podcasts — alles.
- **Ergebnis:** beides wählbar — Plan für den Editor **und** fertiges Video per Klick.
- **Zielgruppe:** bleibt nur Instanz-Admins.
- **Bauweg:** Analyse im API, Ausschnitt als Spur, zwei Ausgänge (siehe Approaches).
- **Editor-Repo:** `gruenerator-videoeditor` zieht mit, eigene PRs dort.

## Ziele

- Ausschnitt folgt der sprechenden Person, ruhig, mit „Fit" (ganzes Bild über Unschärfe) wo kein Crop passt.
- Fertiges Video aus derselben Zeitleiste, die der Editor bekommt — ohne Editor.
- Hook-Titel in drei Varianten zur Wahl.
- Einblendungen verdecken das Gesicht nicht und kommen nicht zu dicht.
- Highlights-Modus: aus einem langen Video mehrere vollständige Clips vorschlagen, die Person wählt, jeder Clip läuft danach wie ein normaler KI-Schnitt weiter.
- Messbar: ein kleiner Testsatz aus echtem Material, gegen den jede Stufe vorher/nachher läuft.

## Nicht-Ziele

- Veröffentlichen auf Plattformen (Upload-Post o. ä.).
- Style Cloner, Template-Marktplatz, animierte GSAP-Einblendungen (das ist die offene Frage aus #6305 / `services/reel-render`).
- Lokales Whisper, andere ASR — Transkription bleibt wie sie ist.
- Freigabe für alle, Mobile-App.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- **Sinntreue verletzt:** ein Clip, Hook oder Titel legt jemandem Worte in den Mund. Alles Neue läuft durch `validateEdl` bzw. gleich strenge Prüfungen; Clips bestehen nur aus ganzen Einheiten.
- **Gesichter generativ verändert** (kein KI-Cover mit Bildgenerierung).
- **Editor und fertiges Video sehen unbemerkt verschieden aus.** Abweichungen werden per Vergleichsbild geprüft, nicht angenommen.
- **Ein Job legt die API lahm:** Gesichtsanalyse und Render laufen mit Zeitlimit und begrenzter Parallelität (wie `FFMPEG_LIMITS_MS`, `ffmpegPool`).

## Approaches

1. **Analyse im API, Ausschnitt-Spur in der Zeitleiste, zwei Ausgänge — gewählt.** YuNet im Analyse-Schritt, abgeleitete Spur in `videoAiTimeline`, Editor liest sie; fertiges Video per ffmpeg im API. Schnell (Simple-Reel-Export ~30 s), baut auf vorhandenem ffmpeg-/ASS-Code. Preis: zwei Renderer, deren Look auseinanderlaufen kann; Editor-Repo muss mitziehen.
2. **Alles über `services/reel-render` (HyperFrames/Chrome).** Ein Renderer, animierte Einblendungen. Verworfen: Benchmark 9:44 min auf 2 CPU, Design offen, Editor bekäme trotzdem keinen Ausschnitt.
3. **Ausschnitt in die Arbeitskopie einbrennen.** Editor unverändert. Verworfen: jede Korrektur = neu kodieren, Querformat-Original im Editor weg, Interviews starr.

## Design

### Phase 0 — Testsatz (vor jeder Änderung)

Der Spike vom 10.11. (`apps/api/evals/video-ai/spike-2026-11-10.md`) lief auf synthetischem Material; „Stufe A auf echtem Handy-Rohmaterial" ist dort offen. Ein Testsatz von 6–8 Projekten: 3× Handy hochkant mit mehreren Anläufen, 2× Querformat (eine Person, zwei Personen), 1× Interview, 1–2× Parteitags-Ausschnitt. Material nur mit Einverständnis, nicht ins Repo (internes Repo oder lokal, Pfad über Env). Je Projekt festgehalten: erwartete Einheiten, erwarteter Hook, erwartete Ausschnitt-Art je Einstellung. Ein Skript fährt die Pipeline und schreibt einen Bericht nach `apps/api/evals/video-ai/`. Kein CI-Job (Modellkosten, Material).

### Phase A1 — Ausschnitt-Spur

**Analyse** (in `analyzeOneClip`, nach Proxy und Szenenanalyse):
- Gesichter mit YuNet (`face_detection_yunet_2023mar.onnx`, opencv_zoo, MIT) über `onnxruntime-node` auf Frames der Arbeitskopie. Abtastung wie AutoClip: je Sekunde ein Bildpaar im Abstand 0,25 s.
- Sprechende Person über Mundbewegung (mittlere Grauwertdifferenz in der Mundbox des Paars); Frontal-Test über Landmarken, Hinterköpfe raus.
- Einstellungen aus den vorhandenen Szenenschnitten (`ffmpegAnalysis.ts`).
- Ergebnis je Clip als `faces`-Spur in der gespeicherten Analyse (Zeit, Boxen, Sprech-Wert). Wird einmal pro Clip berechnet und beim Retry wiederverwendet wie die übrige Analyse.

**Ableitung** (rein, in `projectTimeline.ts` bzw. eigenem Modul neben `framing.ts`):
- Pro Einstellung: `crop` auf die sprechende Person, oder `fit` (ganzes Bild über weichgezeichnetem Hintergrund) bei mehreren Personen, die im Bild bleiben müssen, ohne Gesicht (Folien) oder bei abgewandtem stillen Kopf.
- Glättung aus AutoClip `services/studio/framing.py`: Halten ≥ 2 Abtastungen, Sprung erst ab 12 % Bildbreite, Richtungsumkehr < 0,8 s verwerfen, Segmente < 1,2 s zusammenfassen außer an Schnitten, Schwenk 0,45 s bei Sprecherwechsel in der Einstellung, harter Sprung am Schnitt.
- Abhängig vom Format (`9:16`, `4:5`, `1:1`, `16:9`): bei Quellformat = Zielformat entfällt die Spur.
- **Manuelle Korrektur gewinnt:** setzt die Person `framing` (Op `set_framing`), gilt für dieses Segment ein fester Ausschnitt an der Position — die Spur wird dort ignoriert. Kein neues EDL-Feld nötig: Entscheidungen stehen im EDL, die Spur ist abgeleitet.
- Ohne Gesichtsdaten (Modell fehlt, Fehler) fällt die Ableitung auf das heutige `framing` aus dem Kontaktbogen zurück.
- Eigene Ausnahmen für Parteitag/Landtag: das Gebärdenfenster (oben rechts) zählt nicht als Gesicht — Regel aus `~/.claude/skills/parteitag-reden/scripts/reel.py`.

**Contract:** `videoAiTimelineSchema.pieces[]` bekommt ein optionales `crop` (`{ mode: 'crop' | 'fit', keys: { t, x, y?, scale? }[] }` in Ausgabezeit, normiert 0–1). Additiv (F0); ältere Editor-Builds ignorieren es und nehmen weiter `framing`.

**Editor-Repo:** liest `crop`, setzt Keyframes; `fit` als Blur-Hintergrund. Eigene PR dort.

**Budget:** auf 2 CPU messen (wie Benchmark #6305). Akzeptanz: Gesichtsanalyse ≤ 0,5× Echtzeit des Materials auf dem Prod-Server; sonst Abtastung senken.

### Phase A2 — Hook-Titel in drei Varianten

- Stufe B (`decideDesign.ts`, `gestaltung.md`) liefert für den Titel `hook` drei Varianten: Widerspruch, Ergebnis, Frage (je ≤ 6 Wörter, wie heute). Eine ist gesetzt, zwei sind gespeichert.
- Jede Variante läuft durch die bestehende Titel-Prüfung (Zahlen/Zitate nur wenn gesagt) plus einen Clickbait-Filter (Regex-Liste aus AutoClip `services/studio/hooks.py`, auf Deutsch übertragen: „Du wirst nicht glauben", „Schock", Emoji-Ketten …). Fällt eine durch, wird sie verworfen, nicht repariert.
- Projektseite: Variante wählen; neue Op `set_hook_title` (additiv im Op-Union). Editor zeigt nur den gesetzten Titel.

### Phase A3 — Einblendungs-Regeln

In `validateEdl` (gilt damit auch für Korrekturrunden und direkte Ops):
- höchstens 3 Text-/Bild-Einblendungen je 60 s Ausgabe, ≥ 1,2 s Abstand zwischen ihnen (Bauchbinde und Logo zählen nicht).
- In der Zeitleiste je Piece eine Gesichtsbox in Ausgabekoordinaten (`faceBox`, optional, aus A1). Editor und Server-Render setzen `titel`, `sticker` und `bild-im-bild` auf die Seite ohne Gesicht. Kontrast bleibt Sache der Untertitel-/Titel-Vorlagen (im Editor schon WCAG-geprüft).

### Phase A4 — Schnitt-Blenden

An jeder Piece-Grenze Ton ein/aus 8 ms / 12 ms (AutoClip `services/studio/audio.py`). Lautheit bleibt einpassig im Proxy (bewusste Entscheidung in `proxy.ts`). Vorher prüfen, ob der Editor schon blendet; wenn ja, nur im Server-Render.

### Phase A5 — Fertiges Video

- **Auslöser:** Knopf „Fertiges Video erstellen" auf der Projektseite neben „Im Editor öffnen", für eine Version.
- **Render:** Job im selben Muster wie der KI-Schnitt-Worker (Postgres-Queue mit `FOR UPDATE SKIP LOCKED`, Heartbeat, Zeitlimit). Liest `videoAiTimeline`:
  - je Piece Trim aus der Arbeitskopie, `crop`-Spur als ffmpeg-Ausdruck bzw. `fit` (Blur + Overlay), Blenden aus A4, concat;
  - Untertitel als ASS über den vorhandenen Weg (`services/subtitler/assSubtitleService.ts`, `ffmpegExportUtils.ts`); die acht Vorlagen aus `videoAiCaptionTemplateSchema` als ASS-Stile nachgebaut;
  - Titel, Bauchbinde, Logo als PNG (Schrift Raleway bzw. die Vorlagen-Schrift des Editors), Assets und B-Roll als Overlay, Musik leise mit Ducking.
  - Ergebnis als Video in die Mediathek, Benachrichtigung wie beim Schnitt.
- **Post-Texte:** ein Aufruf für Instagram, TikTok, YouTube Shorts, LinkedIn, Bluesky, Mastodon; Längen und Hashtag-Zahl im Code erzwungen, Hashtags nur aus Wörtern im Transkript, keine Fakten außer Gesagtem/Briefing. Fehler → Hook-Titel als Text. Lane-Zeile in `AI_LANES`.
- **Cover:** Standbild mit größter frontaler Gesichtsfläche aus A1, Hook-Titel gesetzt; keine Bildgenerierung.
- **Vergleich:** für jede Caption-Vorlage und jede Overlay-Art ein Standbild aus Editor-Export und Server-Render nebeneinander, vor dem Merge angesehen.

### Teil B — Highlights-Modus

- **Brief:** neues Feld `mode: 'statement' | 'highlights'` (additiv, fehlt = `statement`). Für `highlights` eigene Grenzen in `VIDEO_AI_LIMITS` (Vorschlag: bis 3 h Material, 1 Clip-Quelle; Kosten und Proxy-Zeit vorher am Testsatz messen).
- **Stufe A' (neuer Prompt `prompts/video-ai/highlights.md`):** Einheiten als `id|uhrzeit|text`, in Fenstern (Größe nach Gemma-Kontext, mit Überlappung). Antwort je Fenster: `{ fromUnit, toUnit, titel, grund, score }`. Regeln aus AutoClip `pipeline/clip_finder.py`: ein Clip ist ein vollständiges Argument bzw. eine vollständige Frage+Antwort; nicht vor der nächsten Frage enden; keine Begrüßungen; lieber zu wenige.
- **Prüfung (rein):** zusammenhängender Einheiten-Bereich, Dauerprofil nach Quelllänge (`pipeline/quality.py`), Ende an Satzende und ohne angehängte Folgefrage (`services/studio/boundaries.py`), Dubletten bei > 50 % Überlappung (bessere Bewertung bleibt), Schwelle 0,7 mit Auffüllen bis zur Mindestzahl. Verstöße als Reparatur-Turn wie bei `validateEdl`.
- **Rückfall ohne Modell:** Abschnitte an langen Pausen und Satzenden, Bewertung über Sprechdichte (aus `local_fallback_slicer.py`), klar als „ohne KI gewählt" markiert.
- **Auswahl:** Projektseite zeigt die Vorschläge mit Titel, Grund, Länge und Vorschau; die Person wählt. Jede Wahl wird ein eigener KI-Schnitt (statement) mit den Einheiten des Bereichs als Segmente in gesprochener Reihenfolge, danach Stufe B, A1–A5 wie gehabt. Transkript und Analyse werden geteilt, nicht neu bezahlt.
- **Parteitag/Landtag:** Namensaufrufe und Präsidium als Grenze (aus dem `parteitag-reden`-Skill), Gebärdenfenster aus A1.

## Oberfläche

Heute (Screenshots 08.12.2026, `/studio/ki-schnitt` mit nachgebildeter API): Startseite = nur Ablagefläche („bis 15 Minuten Video") plus Liste „Deine KI-Schnitte" mit Status-Chip; Projektseite = Editor-Vorschau (iframe) links, rechts Warnungen, „So hat die KI geschnitten", „Was soll anders werden?" mit „Stelle merken" und „Korrigieren (0,1 Baum)", „Rausgeschnitten" mit „Zurückholen", „Versionen", unten „Im Editor weiterbearbeiten" und „In den Papierkorb". Läuft ein Job: Stufenanzeige Sichten → Schneiden → Gestalten mit „Abbrechen".

Was bleibt: „Rausgeschnitten / Zurückholen" und die Begründung — AutoClip hat nichts Vergleichbares, es ist unser Sinntreue-Versprechen in der Oberfläche. Die Startseite bleibt „nur Dateien".

Was dazukommt (Muster aus AutoClips Projekt- und Studio-Seite):
- **Rechte Spalte bekommt einen Block „Fertiges Video"** über „Was soll anders werden?": Hook-Titel als drei Auswahlknöpfe (A2), Untertitel-Vorlage als kleine Vorschaubilder statt unsichtbar (die acht aus `videoAiCaptionTemplateSchema`), Ausschnitt-Hinweis je Einstellung („folgt der Person" / „ganzes Bild"), darunter zwei gleichrangige Knöpfe **„Fertiges Video erstellen"** und **„Im Editor weiterbearbeiten"**. Nach dem Render: Karte mit Hochkant-Vorschau, Dauer, „Herunterladen", „Post-Texte" (aufklappbar je Plattform, kopierbar), „Cover".
- **Highlights (Teil B):** Startseite bekommt einen zweiten Weg „Aus langem Video Clips finden" (eigene Ablagefläche, eigenes Limit). Ergebnisseite als Kartenraster wie AutoClips Clip-Liste: je Vorschlag Standbild, Zeitbereich, Bewertung, Titel, Grund, Aktionen „Schneiden" / „Verwerfen"; gewählte Karten werden zu normalen KI-Schnitt-Projekten und verlinken dorthin.
- Nicht übernommen: Plattform-Wahl beim Hochladen (bei AutoClip zuerst gefragt) — bei uns erst beim fertigen Video, damit der Upload-Schritt einfach bleibt.

## Entscheidungen der Person nach der Dokument-Prüfung (08.12.2026)

- **Look-Treue:** nah dran, per Vergleichsbild geprüft — gleiche Farben, Schrift, Position; kleine Abweichungen bei Animation und Schatten sind in Ordnung.
- **Kosten Teil B:** die Highlight-Suche bucht nach Materiallänge zu einem niedrigeren Satz als der KI-Schnitt; jeder gewählte Clip bucht danach wie ein normaler KI-Schnitt nach seiner Länge. Den Satz legt der Builder nach Messung am Testsatz fest.
- **Clip-Schnitt Teil B:** Kürzen erlaubt — Stufe A läuft auf dem gewählten Abschnitt mit allen heutigen Prüfregeln und „Zurückholen".
- **Testmaterial (Phase 0):** Parteitags-Mitschnitte aus dem `parteitag-reden`-Skill plus Sendungen aus MediathekViewWeb (Interviews, Talk, Reden im Querformat). Nur lokal bzw. im internen Repo, nie im öffentlichen Repo; Handy-Anläufe kommen später dazu.

## Entscheidungen aus der Dokument-Prüfung (Builder-Calls, korrigierbar)

- **Koordinaten der Spur:** `keys[].x/y` = Mittelpunkt des Ausschnitts, normiert auf das Quellbild; `scale` = Ausschnitthöhe / Quellhöhe (1 = volle Höhe). `crop` ersetzt `framing`; `zoom: 'nah'` wirkt als Faktor auf `scale`. `faceBox` steht im Ausgabebild (nach dem Ausschnitt).
- **Quelle des Renders:** die Arbeitskopie; reicht ihre Auflösung für den Ausschnitt nicht (Querformat 1920 px → 9:16 ergibt 608 px Breite), rendert der Job aus dem Original in der Mediathek. Lautheit ist je Clip schon auf −14 LUFS, das genügt für mehrere Clips.
- **YuNet-Modell** liegt im Repo (≈ 230 KB, MIT, Lizenzdatei daneben); fehlt es, Rückfall auf `framing`, Warnung im Log, kein Fehler.
- **Render-Last:** eigener Worker im API-Prozess mit Parallelität 1 je Prozess, über `ffmpegPool`; Ausgabe höchstens 180 s (Teil A) bzw. Dauerprofil-Maximum (Teil B).
- **Hook-Varianten** stehen optional im EDL (`hookTitleVariants`, additiv); `set_hook_title` ersetzt nur den Text des `titel`/`hook`-Overlays — ältere Editor-Builds zeigen damit automatisch den gewählten Titel.
- **Lieferreihenfolge:** API zuerst, alle neuen Felder optional; Editor-PRs folgen, ältere Builds ignorieren `crop`/`faceBox`.
- **Teil B Datenmodell:** ein gewählter Clip wird ein neues `video_ai_projects`-Projekt mit Verweis auf das Highlights-Projekt (`parent_project_id`), liest dessen gespeicherte Analyse.

## Randbedingungen

- Contract-Änderungen nur additiv (F0: ausgelieferte Editor-Builds, gespeicherte Versionen).
- Modellwahl nur über `AI_LANES`; Lane `video_ai` für A' prüfen, eigene Zeile für Post-Texte.
- Portierter Code aus AutoClip mit MIT-Hinweis im Dateikopf; YuNet-Lizenz im Repo vermerken.
- Prompts öffentlich im Repo (keine parteiinternen Inhalte).
- de-AT: Post-Texte und Prompts AT-tauglich, Briefing-Locale wird durchgereicht.
- Nur Instanz-Admins (vorhandenes Gate).

## Dem Builder überlassen

Abtastrate und Schwellen nach Messung am Testsatz; Wahl `onnxruntime-node` vs. OpenCV-Bindings; wie Titel-PNGs serverseitig gesetzt werden (vorhandene Sharepic-/Font-Pipeline bevorzugen); Fenstergröße für A'; Aufteilung in PRs (Vorschlag: 0, A1 API, A1 Editor, A2+A3, A4+A5, B).
