# KI-Schnitt: lokaler Testsatz für die Ausschnitt-Spur

`runTestset.ts` misst die Gesichts-Ausschnitt-Spur (`services/videoAi/faces/`) an handbeschriftetem Material. Kein CI-Job, kein DB-Zugriff; das Material bleibt lokal und wird nie committet (Videos, Einzelbilder, Kontaktbögen). Berichte enthalten nur Zahlen und Beschreibungen.

```bash
cd apps/api
VIDEO_AI_TESTSET_DIR=~/video-ai-testset ../../node_modules/.bin/tsx evals/video-ai/runTestset.ts --out /private/tmp/report.md
```

Optionale Variablen: `VIDEO_AI_ONLY=id1,id2` (nur diese Projekte), `VIDEO_AI_TRACK_CACHE=<dir>` (Gesichtsspur und Schnitte je Projekt zwischenspeichern, damit Konstanten in `cropTrack.ts` ohne neue Gesichtsanalyse neu bewertet werden; Echtzeitfaktor dann nur aus dem Lauf, der den Cache schrieb), `VIDEO_AI_WORK_DIR` (Proxys, Standard `/private/tmp/video-ai-testset-work`; werden nach jeder Datei gelöscht).

## Format von `testset.json`

```ts
{
  note?: string;
  projects: {
    id: string;
    kind: 'handy' | 'quer-1' | 'quer-2' | 'interview' | 'parteitag';
    files: string[];            // relativ zum Testsatz-Ordner, Symlinks werden gefolgt; es zählt files[0]
    format: VideoAiFormat;      // Zielformat, z. B. '9:16'
    expected: {
      shots: {
        from: number;           // Quellsekunden
        to: number;
        mode: 'crop' | 'fit' | 'none';
        side?: 'links' | 'mitte' | 'rechts';   // nur bei crop
      }[];
    };
  }[];
}
```

Abweichungen von der ursprünglichen Planung:

- `expected.shots` sind **beschriftete Bereiche** in Quellsekunden, keine Einstellungen. Nur eindeutige Bereiche sind beschriftet; unbeschriftete Zeit wird nicht bewertet.
- `mode: 'none'` heißt: kein Ausschnitt nötig (Quelle hat schon das Zielformat). Treffer, wenn `deriveCrop` `null` liefert.
- `side` ist das Drittel des Quellbilds (links < 1/3, mitte, rechts > 2/3), in dem die Mitte des Ausschnitts liegen soll.

## Bewertung

Je Datei: Proxy (`transcodeProxy`) -> `analyzeClip` (Szenenschnitte) -> `observeFaces` (gemessen; Echtzeitfaktor = Sekunden Gesichtsanalyse / Clip-Sekunden) -> Clip an den Schnitten in Einstellungen teilen -> ein `deriveCrop`-Aufruf je Einstellung (Piece = Einstellung, Ausgabezeit = Quellzeit, kein Zoom). Je beschrifteter Bereich alle 0,5 s: Modus der Einstellung (null = `none`), Seite aus dem interpolierten Ausschnitt-Zentrum (gleiche Zeit = Sprung, linear dazwischen, außerhalb halten). Ein Bereich trifft, wenn die Mehrheit der Proben stimmt. Schwenks/min = Positionswechsel zwischen aufeinanderfolgenden Schlüsseln mit verschiedener Zeit und verschiedenem x innerhalb einer Einstellung (Sprünge an Schnitten zählen nicht), geteilt durch die Clip-Minuten.

Abnahme: Echtzeitfaktor <= 0,5 (2 Threads: ffmpeg `-threads 2`, ONNX `intraOpNumThreads: 2`), Modus-Treffer >= 80 %, Schwenks <= 4/min.
