# Notebook-Antworten: Bienenelfe, Gemma, Nano, Flash (19.12.2026)

Frage: Taugt Bienenelfe 1 (Aleph Alpha auf Hetzner, Lane `gruenerator-test`) für die Notebook-Antwort, und lohnt eine Weiche, die allgemeine Fragen an ein schnelles und genaue Fragen an ein stärkeres Modell gibt?

Antwort: **Nein und nein.** Bienenelfe ist mit Abstand am schnellsten, aber in Belegtreue und Formtreue am schwächsten. Flash ist bei jeder Fragenart vorn, eine Weiche nach Fragenart hat nichts aufzuteilen.

## Aufbau

Beide Tests fahren den Produktionspfad `handleNotebookStream` mit festem Modell (`modelEval.ts`, Tiefe `deep` auf 40 → 18 Passagen gepinnt).

| Variante     | Lane                 | Modell                             |
| ------------ | -------------------- | ---------------------------------- |
| `bienenelfe` | `gruenerator-test`   | Aleph-Alpha/Bienenelfe-1 (Hetzner) |
| `gemma`      | `gruenerator-medium` | Gemma 4 31B (Cortecs)              |
| `nano`       | `gruenerator-speed`  | Mistral 5 Nano                     |
| `flash`      | `gruenerator-ultra`  | Mistral 5 Flash                    |

1. **Antwortqualität:** die 23 LV-Fälle aus `MODEL_CASES` (fakt / position / ueberblick).
2. **Formtreue:** 10 Aufträge mit prüfbaren Formvorgaben (`IF_CASES`, `EVAL_CASESET=if`): Antwortschreiben auf eine Bürgeranfrage, 280 Zeichen, genau drei Listenpunkte, Tabelle mit festen Spalten, Einfache Sprache, Instagram-Post mit drei Hashtags, genau zwei Sätze, Englisch, Du-Mail, drei feste Abschnitte.

Bewertet hat **Claude Sonnet**, blind: je Fall alle vier Antworten als A–D in einem Paket, mit gemeinsamem Quellenpool (`[Qn]`, Auszüge ≤ 1500 Zeichen). Rubrik: `judge-rubric-2026-12-19.md`.

- Test 1 in zwei Durchgängen mit rotierter Reihenfolge, je Durchgang andere Subagents. Im ersten Durchgang zusätzlich Belegprüfung: je Antwort bis zu fünf zitierte Sätze gegen genau die Quelle ihres Markers.
- Test 2: ein Durchgang plus mechanische Prüfung (`instructionCheck.py`, ohne Modell; Quellenmarker zählen nicht zur Länge).

```bash
# Antworten (braucht echte Provider-Keys in apps/api/.env)
EVAL_PHASE=answers EVAL_VARIANTS=bienenelfe,gemma,nano,flash EVAL_OUT=answers-models-2026-12-19.json \
  npx tsx --conditions=development evals/answer/modelEval.ts
EVAL_CASESET=if EVAL_PHASE=answers EVAL_VARIANTS=bienenelfe,gemma,nano,flash EVAL_OUT=answers-if-2026-12-19.json \
  npx tsx --conditions=development evals/answer/modelEval.ts
# Formprüfung
python3 evals/answer/instructionCheck.py evals/answer/answers-if-2026-12-19.json
```

## Test 1: Antwortqualität (23 Fälle, 46 Urteile)

|                                         | Flash              | Nano               | Gemma              | Bienenelfe         |
| --------------------------------------- | ------------------ | ------------------ | ------------------ | ------------------ |
| Mittlerer Platz (1 = best)              | **1,48**           | 2,07               | 2,70               | 3,76               |
| Platz 1                                 | 30                 | 10                 | 6                  | 0                  |
| fakt / position / ueberblick            | 1,20 / 1,67 / 1,44 | 2,40 / 1,94 / 2,00 | 3,00 / 2,61 / 2,61 | 3,40 / 3,78 / 3,94 |
| Belegprüfung: steht nicht in der Quelle | 0 %                | 0 %                | 0 %                | **12 %**           |
| Belegprüfung: voll gedeckt              | 90 %               | 86 %               | 90 %               | 58 %               |
| erfunden (von 46)                       | 0                  | 0                  | 0                  | 8                  |
| Wichtiges fehlt (von 46)                | 0                  | 1                  | 7                  | 27                 |
| Lesbarkeit 0–3                          | 2,50               | 2,39               | 2,74               | 2,43               |
| Generierung / erstes Token (Median)     | 29,4 s / 16,3 s    | 15,1 s / 9,6 s     | 7,7 s / 4,8 s      | 3,4 s / 0,2 s      |
| Antwortlänge (Median, Zeichen)          | 7041               | 5541               | 4781               | 4060               |

Beispiel für „steht nicht in der Quelle“: Bienenelfe schreibt in `sl-position`, die Saar-Grünen lehnten Klimaschutzverträge ab; die zitierte Quelle sagt das Gegenteil.

**Weiche:** immer Flash = Platz 1,48; bestes Modell je Fall nachträglich gewählt (Orakel, Obergrenze jeder Weiche) = 1,24. Flash gewinnt jede Fragenart, eine Regel nach Fragenart ist deshalb identisch mit „immer Flash“.

## Test 2: Formtreue (10 Aufträge)

|                                     | Flash           | Gemma           | Nano            | Bienenelfe      |
| ----------------------------------- | --------------- | --------------- | --------------- | --------------- |
| Regeln erfüllt (mechanisch)         | 100 %           | 93 %            | 100 %           | 85 %            |
| Aufträge ganz erfüllt (mechanisch)  | 10/10           | 8/10            | 10/10           | 6/10            |
| Mittlerer Platz (Sonnet)            | **1,7**         | 2,0             | 2,7             | 3,6             |
| Regeln / Ton / Inhalt 0–3 (Sonnet)  | 2,9 / 2,7 / 2,7 | 2,7 / 2,7 / 2,6 | 2,9 / 2,3 / 2,3 | 1,7 / 1,4 / 2,4 |
| Generierung / erstes Token (Median) | 5,6 s / 4,6 s   | 6,1 s / 5,7 s   | 2,8 s / 2,4 s   | 0,9 s / 0,2 s   |

- **Bienenelfe:** beantwortet die englische Frage auf Deutsch (mit Wiederholungen, bricht ab), Instagram-Post ohne Hashtags, 426 statt ≤ 280 und 1700 statt ≤ 1200 Zeichen, Du-Mail ohne Du.
- **Gemma:** zweimal knapp über der Länge (905 statt ≤ 900, 1354 statt ≤ 1200), im Ton gleichauf mit Flash.
- **Nano:** hält jede zählbare Regel, trifft die Textsorte schwächer (Du-Mail in dritter Person über die Grünen, Listenpunkte mit identischem Satzanfang).
- **Flash:** erfüllt „genau zwei Sätze“ mit zwei Bandwurmsätzen von je ~500 Zeichen.

## Grenzen

- Die Rangfolge in Test 1 folgt auch der Antwortlänge; eine Vorliebe des Bewerters für längere Antworten ist nicht ausgeschlossen. Die Belegprüfung hängt nicht an der Länge.
- Nur in 14 von 23 Fällen wählten beide Durchgänge denselben Sieger.
- Die Bewerter werteten Daten, die im gekürzten Quellauszug fehlen, uneinheitlich (`partial` bzw. `yes` mit Notiz); das verschiebt „voll gedeckt“, nicht „steht nicht in der Quelle“.
- 23 bzw. 10 Fälle; nicht mit einer menschlichen Stichprobe geeicht.
- **Mistral Nano als paarweiser Bewerter (Bienenelfe gegen Gemma) kam zum umgekehrten Ergebnis** (Bienenelfe 26:19, Gemma 11 erfundene Quellen); Sonnet findet bei Gemma keine. Die Datei liegt bei (`judgments-mistral-nano-pairwise-2026-12-19.json`) als Warnung: Nano taugt nicht als Bewerter für diese Aufgabe.

## Dateien

- `answers-models-2026-12-19.json`, `answers-if-2026-12-19.json`: Antworten mit Zeiten und Zitaten
- `judgments-models-2026-12-19.json`: Sonnet-Urteile Test 1, Buchstaben bereits auf Modelle aufgelöst, mit Belegprüfung
- `judgments-if-2026-12-19.json`: Sonnet-Urteil Test 2
- `judge-rubric-2026-12-19.md`: Rubrik für Test 1
- `instructionCheck.py`: mechanische Formprüfung für Test 2
