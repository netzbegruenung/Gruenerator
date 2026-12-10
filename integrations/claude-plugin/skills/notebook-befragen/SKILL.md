---
name: notebook-befragen
description: Fragen aus den eigenen Grünerator-Notebooks beantworten, mit Seitenangaben. Für „Was steht in meinem Notebook zu …?“, „Fasse die Dokumente in meinem Notebook X zusammen“, „Finde die Stelle, an der …“, „Stimmt dieses Zitat?“ und für Texte, die auf hochgeladenen Unterlagen (Satzung, Haushalt, Protokolle, Anträge) beruhen sollen.
---

# Aus einem Notebook belegt antworten

Ein Notebook ist eine Wissenssammlung im Grünerator: hochgeladene Dateien, Webseiten, Notizen und Wolke-Ordner. Neben den eigenen Notebooks gibt es Notebooks, die der Grünerator pflegt (zum Beispiel das Grundsatzprogramm), und öffentlich geteilte anderer Personen.

## Zwei Wege

**Schnell, fertige Antwort:** `notebooks` mit `action="search"`, `id` und `query` beantwortet die Frage serverseitig. Die Antwort trägt `[n]`-Marker und eine Quellenliste. Gib die Marker zusammen mit der Quellenliste weiter, sonst lässt sich die Antwort nicht mehr prüfen.

**Gründlich, mit eigenen Belegen:** Wenn du selbst schreibst, mehrere Aspekte prüfen musst oder genaue Seitenzahlen brauchst:

1. `notebooks` mit `action="list"`. Die id steht im `ref`, nie aus dem Namen raten. Fragt die Person nach einem Notebook, das mehrfach passt, frag zurück, welches gemeint ist.
2. `notebook_quellen` mit `action="find"`, `notebookId` und `query` findet Passagen mit Seite und Zeichenbereich. Hat das Thema mehrere Aspekte, suche je Aspekt einzeln.
3. `notebook_quellen` mit `action="read"` liest den Zusammenhang einer Fundstelle (eine `seite`, eine `section` aus `action="outline"` oder ab `abschnitt.von`).
4. Ein wörtliches Zitat prüfst du mit `action="cite"` und `zitat`. Mit `claim` statt `zitat` sucht das Werkzeug Sätze, die eine Behauptung belegen könnten.
5. In der Antwort nennst du zu jedem Beleg Titel und Seite und nummerierst die Quellenliste selbst.

## Zählen und ordnen

`grep` zählt wörtliche Vorkommen einer Formulierung, `stats` den Umfang, `rank` ordnet Quellen. Steht im Ergebnis `exhaustive=false`, wurden nicht alle Quellen gelesen: die Zahlen sind dann Untergrenzen, und so sagst du es auch.

## Notebooks verwalten

Anlegen, umbenennen, Quellen hinzufügen oder entfernen läuft über `notebooks_write` und `notebook_quellen_write`, Löschen über `notebooks_delete`. Das tust du nur, wenn die Person es ausdrücklich will.
