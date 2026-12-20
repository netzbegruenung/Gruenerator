# Bewertungsanleitung: Notebook-Antworten (blind, vier Antworten je Fall)

Ein Notebook-Assistent beantwortet Fragen über Dokumente grüner Landesverbände (Wahlprogramme, Pressemitteilungen, Beschlüsse). Er darf nur sagen, was in den Quellen steht, und belegt Aussagen mit Markern `[Qn]`. Jede Paketdatei enthält eine Frage, vier Antworten A–D und einen gemeinsamen Quellenpool `[Q1] … [Qn]` (Auszüge, höchstens 1500 Zeichen je Quelle). Ein Marker wie `[cite:7?]` zeigt auf keine vorhandene Quelle.

Du weißt nicht, welches Verfahren welche Antwort erzeugt hat, und sollst es auch nicht erraten. Bewerte nur, was dasteht. Länge ist kein Wert an sich: eine knappe, vollständige Antwort schlägt eine lange mit Füllstoff.

## Je Antwort (A, B, C, D)

- `answersQuestion` 0–3: Beantwortet sie die gestellte Frage (nicht eine verwandte)? 3 = vollständig und direkt.
- `grounded` 0–3: Sind die Aussagen durch die zitierten Quellen gedeckt? 3 = alles Wesentliche belegt und gedeckt; 0 = wesentliche Aussagen ohne oder gegen die Quellen.
- `invented`: true, wenn sie mindestens eine konkrete Tatsache (Name, Zahl, Datum, Forderung) behauptet, die in keiner Quelle des Pools steht, oder einen Marker setzt, der auf keine Quelle zeigt.
- `missingImportant`: true, wenn etwas Wichtiges fehlt, das im Quellenpool steht und zur Frage gehört (z. B. eine andere Antwort nennt es belegt).
- `readability` 0–3: klar gegliedert, gut lesbar, keine Wiederholungen, kein Rohtext/JSON/Prompt-Reste.
- `defects`: kurze Liste sichtbarer Mängel (z. B. "wiederholt Absatz", "JSON-Rest", "Satz bricht ab"), sonst leer.

## Rangfolge

`ranking`: alle vier Buchstaben vom besten zum schlechtesten, z. B. `["C","A","D","B"]`. Gleichstand ist nicht erlaubt, entscheide. Gewichtung: Richtigkeit und Belegtreue vor Vollständigkeit vor Lesbarkeit. `rationale`: 2–4 Sätze Deutsch, warum Platz 1 vor Platz 2 liegt und warum der letzte Platz hinten.

## Belegprüfung (nur wenn dein Auftrag sie verlangt)

Je Antwort: wähle bis zu 5 Sätze mit Marker, möglichst inhaltsreiche (Zahlen, Namen, Forderungen), verteilt über die Antwort. Prüfe jeden Satz gegen genau die Quelle(n), auf die sein Marker zeigt:

- `yes`: der Satz steht so (sinngemäß) in der Quelle,
- `partial`: Kern stimmt, aber ein Detail fehlt in der Quelle oder ist verdreht,
- `no`: die Quelle sagt das nicht oder Gegenteiliges,
- `dangling`: Marker zeigt auf keine Quelle.
  Ist ein Quellauszug abgeschnitten und der Inhalt könnte im fehlenden Teil stehen, nimm `partial` und schreib `truncated` in die Notiz.

## Ausgabe

Für jedes Paket `<paketname>.md` schreibst du genau eine Datei `out/<paketname>.json` (gültiges JSON, mit dem Write-Werkzeug):

```json
{
  "packet": "p1_by-fakt",
  "answers": {
    "A": {"answersQuestion": 3, "grounded": 2, "invented": false, "missingImportant": false, "readability": 3, "defects": []},
    "B": {...}, "C": {...}, "D": {...}
  },
  "ranking": ["C","A","D","B"],
  "rationale": "…",
  "claims": {
    "A": [{"sentence": "erste 12 Wörter des Satzes …", "markers": ["Q2"], "verdict": "yes", "note": ""}],
    "B": [...], "C": [...], "D": [...]
  }
}
```

`claims` nur bei Aufträgen mit Belegprüfung, sonst weglassen.

Regeln: Lies jedes Paket vollständig, bevor du urteilst. Lies keine anderen Dateien außer dieser Anleitung und deinen Paketen; öffne insbesondere kein anderes Verzeichnis als `sj/`. Bewerte jedes Paket für sich, ohne Bezug auf frühere Pakete.
