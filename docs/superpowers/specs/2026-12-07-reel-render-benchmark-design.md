# Render-Benchmark für animierte Reels (HyperFrames)

Stand: 07.12.2026 · freigegeben von Moritz im Chat

## Warum

Nutzer*innen sollen ihre Reels künftig mit KI-Grafik-Einblendungen animieren können: Bauchbinde, Zahlen-Callout und Erklärgrafik. Die KI schlägt sie vor, die Person passt sie auf einer zweiten Timeline-Spur an, gerendert wird mit HyperFrames (HTML/CSS/GSAP → Video, Apache-2.0). Bevor das Feature gebaut wird, brauchen wir die Renderzeit auf der **Produktions-Hardware**. Die bisherigen Messungen (Scratchpad-Test, 07.12.2026) sind:

| Umgebung | 60-s-Reel 1080×1920, 3 Einblendungen |
|---|---|
| MacBook M5, 10 Kerne, GPU | 88 s (echtes Video) |
| Docker, Software-Rendering, 2 CPUs / 4 GB | 9 min 44 s (Auslesen 1:23, Aufnahme 8:04) |
| Heutiger Export ohne Animation (nur Neukodieren) | ~30 s |

Das Video im Chromium-Render (ein Durchgang) war schneller als ein transparentes Overlay mit anschließendem ffmpeg-Durchgang (166 s gegen 200–235 s, synthetisches Video, M5).

## Ziel

Ein Instanz-Admin startet unter `/admin/render-benchmark` einen Test-Render auf dem Prod-Server und sieht die Gesamtzeit, die Zeit je Phase und die Hardware.

**Nicht-Ziele:** keine Nutzer-Funktion, keine KI-Planung, kein Upload eigener Videos und keine Ausgabe-Datei für Nutzer*innen.
**Anti-Ziel:** Ein Benchmark darf die API nicht ausbremsen. Darum läuft er nicht im API-Prozess und nicht im API-Container.

## Ansätze

1. **Eigener Dienst `services/reel-render` mit Redis-Warteschlange (gewählt).** Er folgt dem Muster des früheren `apps/api/routes/video/renderController.ts` (`video-render:queue` für den nie ausgerollten Remotion-Dienst, Issue #5937; der Controller ist seit Commit 144434c684 entfernt). Der Container hat feste CPU- und RAM-Grenzen und wird später der Worker für den echten Reel-Export.
2. *Benchmark per `child_process` im API-Container.* Damit gibt es schneller eine Zahl, aber das API-Image wächst um Chromium (1–2 GB), und ein Render konkurriert mit der API um die CPU. Verworfen.
3. *Einmal per SSH messen.* Dafür braucht es keinen Code, aber die Messung ist nicht wiederholbar und kein Schritt zum Feature. Moritz wollte den Admin-Test.

## Entwurf

**Dienst `services/reel-render`** (Node 22, eigenes Dockerfile)
- Das Image enthält Chromium und ffmpeg, dazu `hyperframes`, fest auf 0.10.18 gepinnt. GSAP wird lokal mitgeliefert, nicht vom CDN geladen.
- Testmaterial liegt im Image: die Test-Komposition (Bauchbinde, Zahl, Erklärgrafik, 1080×1920, 30 fps) und ein Testclip, den ffmpeg beim Image-Bau synthetisch erzeugt. Damit gibt es keine Lizenzfrage und keine echten Personen.
- Ablauf:
  - Der Worker holt Jobs per `BLPOP reel-render:queue` und arbeitet immer nur einen Job gleichzeitig ab.
  - Er ruft `hyperframes render --format=mp4 --quality=draft --json` mit der gewünschten Länge (`--end`) und Worker-Zahl auf.
  - Er liest die Zeilen `@hf-progress` und die Phasen-Zusammenfassung (extract, capture, encode …).
  - Er schreibt Status, Fortschritt und Zeiten in `reel-render:job:<id>` (TTL 30 Tage) und hängt den Lauf an `reel-render:history` an (die letzten 20).
  - Die Ausgabedatei wird danach gelöscht.
- Hardware-Meldung: `os.cpus().length`, `os.totalmem()`, die cgroup-Grenzen (CPU-Quota, Speicher) und ob die GPU nutzbar ist (aus der HyperFrames-Ausgabe).
- Ein Health-Ping in Redis (`reel-render:heartbeat`, TTL 60 s), damit die Admin-Seite „Worker nicht erreichbar“ anzeigen kann.

**API** (ts-rest-Contract in `@gruenerator/contracts`, Router mit `requireInstanceAdmin`)
- `POST /api/admin/render-benchmark` mit `{ durationSeconds: 15 | 60, workers: 'auto' | 1 | 2 | 4 | 8 }` → `{ id }`. Läuft schon ein Benchmark, kommt 409.
- `GET /api/admin/render-benchmark/:id` → Status, Fortschritt, Phasen, Hardware, Fehler.
- `GET /api/admin/render-benchmark` → die letzten Läufe und ob der Worker lebt.
- Alle geschlossenen Mengen (Status, Phase) sind `z.enum`.

**Web**
- Ein Eintrag in `features/admin/adminSections.tsx` mit der Id `render-benchmark`, keine eigene Route. Gestaltet mit den Bausteinen aus `adminUi.tsx`.
- Die Seite hat Länge und Worker als Auswahl, einen Knopf „Benchmark starten“, einen Fortschrittsbalken (Polling alle 2 s) und eine Ergebnistabelle (Phase → Sekunden, Hardware).
- Darunter steht die Verlaufstabelle. Ist der Worker nicht erreichbar, erscheint ein Hinweis statt des Knopfs.

**Deploy**
- `build-images.yml` bekommt einen neuen Job `build_reel_render` → `ghcr.io/netzbegruenung/gruenerator-reel-render`, mit Pfadfilter.
- Im Salt-Repo kommt per PR der Container auf Prod dazu: Redis-URL aus der Env, Grenzen etwa 4 CPUs und 6 GB RAM, die genauen Werte legt der Salt-PR fest.

## Für die Umsetzung offen

- Den genauen Basis-Weg für Chromium im Image legt die Umsetzung fest. Infrage kommen das Debian-Paket `chromium` oder der Browser-Download der HyperFrames-CLI. Den gewählten Weg prüft ein Rauchtest beim Start (`hyperframes doctor` oder ein 1-s-Render).
- Telemetrie der CLI abschalten, falls vorhanden. Es dürfen keine Daten an HeyGen gehen.
- Ob der Heartbeat-Key oder ein eigener Status-Endpoint im Worker besser passt, entscheidet die Umsetzung. Gewünscht ist der Redis-Weg, ohne neuen Port.
