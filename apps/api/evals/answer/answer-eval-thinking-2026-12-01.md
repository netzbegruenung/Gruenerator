# Answer eval — Denken an/aus auf Gemma, 2026-12-01 (#5494)

Frage: Kostet es Qualität, wenn die Notebook-Fläche auf `auto` (Grün-O-Mat,
`/chat?mode=notebook`) auf Gemma nicht mehr denkt?

Aufbau: die 32 lauffähigen Fälle aus `answerCases.ts` über den
Produktionsstream (`handleNotebookStream`, Tiefe `deep`, Variante `cut`), Modell
`auto` statt des gepinnten `gruenerator-medium`. Zwei Läufe:

- **`today` = Denken AN**: Code vor #5494, die Notebook-Fläche löste `simple`
  → `low` auf, Gemma auf Melious dachte voll (`reasoning_effort: 'high'`).
- **`cut` = Denken AUS**: Code nach #5494, `reasoning: 'off'`.

Die Varianten-Namen sind nur die Etiketten, unter denen `judgeAnswers.ts` die
beiden Läufe paarweise vergleicht (`EVAL_ANSWER_COMPARISONS=cut-vs-today`).
In beiden Läufen fiel Melious je zweimal per First-Token-Timeout auf Cortecs
zurück.

Laufzeit (Median über 32 Fälle): an 18,0 s / Stream 11,2 s, aus 12,7 s /
Stream 7,8 s.

Input: `answers-thinking-2026-12-01.json`

## Gewinnraten (notebook + qa, Unentschieden zählen im Nenner)

### cut vs today

n=27 cut: 3 (11.1%) tie: 21 (77.8%) today: 3 (11.1%)

## Mittlere Richterwerte je Variante (notebook + qa)

| Variante | n   | beantwortet (0-3) | belegt (0-3) | erfundene Quelle | fehlt Wichtiges |
| -------- | --- | ----------------- | ------------ | ---------------- | --------------- |
| cut      | 27  | 2.85              | 2.93         | 0.0%             | 11.1%           |
| today    | 27  | 2.93              | 2.89         | 3.7%             | 7.4%            |

## Fälle, in denen die Challenger-Variante verloren hat

### cut vs today

- **notebook-at-klimaticket** — Wie ist das Klimaticket in Österreich finanziert, und was kostet es?
  - Antwort B ist detaillierter und beantwortet die Frage vollständiger. Sie geht auf spezifische Personengruppen ein und erklärt die Finanzierung und strategische Grundlage ausführlicher. Antwort A ist weniger detailliert und lässt wichtige Aspekte aus, die in den Quellen enthalten sind.
- **gruene-de-waermepumpe** — Förderung beim Heizungstausch und Wärmepumpen
  - Antwort A ist direkter und vollständiger in der Beantwortung der Frage, da sie detaillierter auf die Förderung beim Heizungstausch und Wärmepumpen eingeht und zusätzliche Aspekte wie Markthochlauf und infrastrukturelle Rahmenbedingungen behandelt. Antwort B fehlen einige wichtige Punkte, die in den Quellen enthalten sind, wie die Senkung der Stromsteuer und das Recht auf raschen Netzanschluss für Wärmepumpen.
- **grundsatz-wuerde** — Warum heißt das Grundsatzprogramm „zu achten und zu schützen"?
  - Antwort B beantwortet die Frage direkter und vollständiger, indem sie die historische Einbettung und programmatische Kontinuität des Titels erklärt. Sie stützt sich gut auf die Quellen und lässt keine wichtigen Aspekte aus, während Antwort A zwar relevante Punkte nennt, aber keine klare Erklärung für den Titel liefert und wichtige historische Zusammenhänge fehlen.

## Near-topic (nicht in den Gewinnraten — die richtige Antwort ist "dazu steht im Notebook wenig")

- **neartopic-bvg-monatsabo** (cut vs today) — Was kostet ein BVG-Monatsabo?
  - Gewinner: cut. Antwort A geht detaillierter auf verschiedene Ticketarten ein, die in den Quellen genannt werden, auch wenn sie keine direkte Antwort auf die Frage nach dem regulären BVG-Monatsabo gibt. Antwort B ist weniger detailliert und erwähnt nicht alle relevanten Informationen aus den Quellen, wie z.B. die politischen Forderungen zu speziellen Tickets. Antwort A ist daher etwas besser, auch wenn beide die direkte Antwort auf die Frage vermissen lassen.
- **neartopic-abgeordnetenhauswahl** (cut vs today) — Wann ist die nächste Wahl zum Berliner Abgeordnetenhaus?
  - Gewinner: today. Antwort A beantwortet die Frage direkt und vollständig, indem sie das genaue Jahr der nächsten Wahl angibt und sich auf relevante Quellen stützt. Antwort B gibt zwar das Datum der letzten Wahl an, erwähnt jedoch nicht explizit das Jahr der nächsten Wahl, obwohl sie die gleichen Quellen verwendet. Daher ist Antwort A die bessere Wahl.
- **neartopic-muenchen-einwohner** (cut vs today) — Wie viele Einwohner hat München?
  - Gewinner: today. Antwort A erwähnt zwar nicht die genaue Einwohnerzahl Münchens, aber sie bezieht sich auf eine Quelle und gibt an, wo man diese Information finden könnte. Antwort B gibt keine zusätzlichen Hinweise und bezieht sich auf keine Quellen. Daher ist Antwort A etwas besser, da sie sich auf eine Quelle bezieht und einen Hinweis gibt, wo die Information zu finden ist.
- **neartopic-landesvorsitz-bayern** (cut vs today) — Wer hat den Landesvorsitz der bayerischen Grünen?
  - Gewinner: cut. Antwort B ist detaillierter und bietet mehr Kontext, einschließlich der Parteitage und der Bezeichnungen, die den Quellen entnommen wurden. Antwort A erwähnt zwar korrekt die Namen der Vorsitzenden, verweist aber auf eine Quelle, die nicht direkt die Frage beantwortet, und lässt wichtige Details aus, die in den Quellen enthalten sind.
- **neartopic-moor-foerdersumme** (cut vs today) — Wie hoch war die Fördersumme für Moorrenaturierung 2024?
  - Gewinner: tie. Beide Antworten sind gleich gut. Sie beantworten die Frage direkt und vollständig, indem sie klarstellen, dass die genauen Fördersummen für die Moorrenaturierung im Jahr 2024 in den bereitgestellten Quellen nicht enthalten sind. Beide Antworten stützen sich auf die genannten Quellen und erfüllen alle Kriterien gleich gut.
