# Groala als 3D-Figur

Groala ist der Koala der Grünerator Friends. Hier liegen die Quellen der 3D-Figur im Flaum-Stil, passend zu Soli: ein Koala mit grüner Kappe und Eukalyptuszweig. Die App benutzt sie nicht, dort stehen weiter die kleinen SVG-Figuren aus `packages/shared/src/agents/friendFigures.ts`.

![Groala steht, winkt und freut sich](bilder/groala-posen.webp)

## Rendern

Nötig sind macOS mit Google Chrome (Metal), für Videos auch `ffmpeg`. `three` und `gsap` (nur für den Film) werden hier installiert, nicht im Workspace:

```bash
npm install --no-save --no-package-lock --prefix scripts/friends-3d/groala three@0.188.0 gsap@3.15.1
node scripts/friends-3d/groala/rendern.mjs bild winkt
node scripts/friends-3d/groala/rendern.mjs video winkt
```

Das Ergebnis liegt in `ausgabe/` (nicht im Git). Ein Standbild dauert auf einem M5 rund eine halbe Minute, ein Video rund vier Sekunden je Einzelbild. Immer nur einen Lauf gleichzeitig starten, sonst liefert die Grafikkarte leere Bilder.

- **Standbilder:** `steht`, `winkt`, `freut`
- **Videos** (1080 × 1200, 30 Bilder je Sekunde, ohne Ton): `ruhe` (Schleife), `winkt`, `freut`, `doest` (nickt ein), `cap` (nimmt die Kappe ab). Alle beginnen und enden in derselben Haltung und lassen sich aneinanderhängen.

## Vorstellungsfilm mit Soli

Der Film stellt Soli und Groala in 29,6 Sekunden vor (1920 × 1080, mit Ton).

![Sechs Bilder aus dem Vorstellungsfilm](bilder/friends-film.webp)

```bash
node scripts/friends-3d/groala/rendern.mjs szene alle
node scripts/friends-3d/groala/film/ton.mjs
node scripts/friends-3d/groala/film/schnitt.mjs film
```

1. `rendern.mjs szene` rendert neun freigestellte Szenen als PNG-Folgen, zusammen rund eine Stunde. Statt `alle` geht auch ein einzelner Name, zum Beispiel `nickt`.
2. `film/ton.mjs` mischt Geräusche und Musik. Die Klangdateien gehören nach `film/klaenge/` und liegen nicht im Git.
3. `film/schnitt.mjs` setzt Szenen, Kamera, Texte und Ton zusammen. `schnitt.mjs bild 12.3` liefert ein einzelnes Bild. Zeiten, Lagen und Texte stehen in `film/film.html`.

**Klänge:** Die Geräusche stammen aus der „FilmCow Royalty Free SFX Library“, die nötigen Dateinamen stehen in `film/ton.mjs`. Die Musik (`Divertissement.mp3`) steht unter CC BY 4.0. Wer den Film veröffentlicht, muss in der Beschreibung nennen:

> Musik: „Divertissement - Pizzicato (from the ballet Sylvia)“ Kevin MacLeod ([incompetech.com](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100256)), Komposition: Leo Delibes, lizenziert unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Geändert: gekürzt, Lautstärke angepasst, mit Geräuschen gemischt.

## Aufbau

`rendern.mjs` hängt die Dateien aus `teile/` aneinander und bündelt sie. Es sind Abschnitte eines Programms, keine Module.

| Datei                                   | Inhalt                                                         |
| --------------------------------------- | -------------------------------------------------------------- |
| `kopf-def`                              | Hilfsfunktionen, Fell                                          |
| `buehne`, `buehne-film`, `buehne-szene` | Licht, Kamera, Ausgabe für Bild, Video und freigestellte Szene |
| `zahnrad`, `cap-def`                    | Kappe mit Zahnrad                                              |
| `druck-def`                             | Fell weicht der Kappe aus                                      |
| `stab`, `euka`, `euka-film`             | Finger, Eukalyptuszweig (im Video biegsam)                     |
| `figur-def`, `figur-def-film`           | Figur starr und beweglich                                      |
| `spiel-def`                             | Bewegungen, auch für den Film                                  |
| `soli-szene`, `soli-material`           | Soli mit Bühne und Bewegungen für den Film                     |

Die Figur steht zweimal darin: Wer Form oder Farben ändert, ändert `figur-def` und `figur-def-film`.
