# Groala als 3D-Figur

Groala ist der Koala der Grünerator Friends. Hier liegen die Quellen der 3D-Figur im Flaum-Stil, passend zu Soli: ein Koala mit grüner Kappe und Eukalyptuszweig. Die App benutzt sie nicht, dort stehen weiter die kleinen SVG-Figuren aus `packages/shared/src/agents/friendFigures.ts`.

![Groala steht, winkt und freut sich](bilder/groala-posen.webp)

## Rendern

Nötig sind macOS mit Google Chrome (Metal), für Videos auch `ffmpeg`. `three` gehört nicht zum Workspace und wird nur hier installiert:

```bash
npm install --no-save --no-package-lock --prefix scripts/friends-3d/groala three@0.188.0
node scripts/friends-3d/groala/rendern.mjs bild winkt
node scripts/friends-3d/groala/rendern.mjs video winkt
```

Das Ergebnis liegt in `ausgabe/` (nicht im Git). Ein Standbild dauert auf einem M5 rund eine halbe Minute, ein Video rund vier Sekunden je Einzelbild. Immer nur einen Lauf gleichzeitig starten, sonst liefert die Grafikkarte leere Bilder.

- **Standbilder:** `steht`, `winkt`, `freut`
- **Videos** (1080 × 1200, 30 Bilder je Sekunde, ohne Ton): `ruhe` (Schleife), `winkt`, `freut`, `doest`. Alle beginnen und enden in derselben Haltung und lassen sich aneinanderhängen. Die Szene, in der Groala die Kappe abnimmt (`cap` in `spiel-def.txt`), ist noch nicht an das heutige Aussehen angepasst.

## Aufbau

`rendern.mjs` hängt die Dateien aus `teile/` aneinander und bündelt sie. Es sind Abschnitte eines Programms, keine Module.

| Datei | Inhalt |
| --- | --- |
| `kopf-def` | Hilfsfunktionen, Fell |
| `buehne`, `buehne-film` | Licht, Kamera, Ausgabe für Bild und Video |
| `zahnrad`, `cap-def` | Kappe mit Zahnrad |
| `druck-def` | Fell weicht der Kappe aus |
| `stab`, `euka`, `euka-film` | Finger, Eukalyptuszweig (im Video biegsam) |
| `figur-def`, `figur-def-film` | Figur starr und beweglich |
| `spiel-def` | Bewegungen |

Die Figur steht zweimal darin: Wer Form oder Farben ändert, ändert `figur-def` und `figur-def-film`.
