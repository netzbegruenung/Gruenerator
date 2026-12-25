# Notebook-Priorisierung — Design

Stand: 10.12.2026

## Absicht

Eine Person soll in einem Notebook eine Quelle als maßgeblich markieren können
— Beispiel: ein Wahlprogramm, das in diesem Notebook die Grundlage ist und vor
Pressemitteilungen oder Notizen gehen soll. Dafür gibt es drei Stufen:
**Hoch / Normal / Niedrig**. Landesverbands-Admins sollen dasselbe für das
Notebook ihres LV können, dort aber nicht je Datei, sondern je Kategorie
(`content_type`: Beschlüsse, Wahlprogramm, Presse …), weil das LV-Notebook
tausende gescrapte Dokumente enthält.

## Ziele

- Eigene Notebooks: je Datei eine Stufe, **je Notebook** (dieselbe Datei kann
  in einem anderen Notebook normal sein).
- LV-Notebooks: je Kategorie eine Stufe, gesetzt von den Admins dieses LV,
  wirksam für alle, die das LV-Notebook nutzen.
- Die Stufe wirkt auf der Notebook-Seite und im Chat (`@`-Erwähnung, LV-Agenten), an zwei Stellen: (1) beim Sortieren der Treffer, (2) im
  Antwort-Prompt, damit das Modell weiß, welche Quelle bei Widerspruch vorgeht
  und zuerst zitiert wird.

## Nicht-Ziele

- Keine Priorität über System-Notebooks außer den LV-Notebooks (Bundestag,
  Grundsatzprogramm, …).
- Kein Ausschließen von Quellen über „Niedrig" — dafür gibt es Entfernen bzw.
  Filter.
- Keine garantierten Plätze in der Trefferliste (Ansatz 3, siehe unten) — erst,
  wenn die Eval zeigt, dass Ansatz 2 nicht reicht.

## Anti-Ziele

- „Hoch" darf eine schwache Quelle nicht über die Relevanzschwelle heben: eine
  Frage zum Verkehr soll nicht mit dem Wahlprogramm-Kapitel zu Bildung
  beantwortet werden, nur weil es „hoch" ist.
- Kein zweiter Ranking-Pfad neben `filterAndSortResults`.

## Ansätze

1. **Nur Sortierbonus** — billig, für das Modell unsichtbar; hilft beim Platz
   in der Trefferliste, nicht beim Gewicht in der Antwort. Verworfen: löst
   „das Wahlprogramm ist maßgeblich" nicht.
2. **Sortierbonus + Stufe im Prompt** — **gewählt.** Macht die Maßgeblichkeit
   für das Modell sichtbar; kostet eine Prompt-Änderung, die mit der
   Antwort-Eval gemessen wird.
3. **Wie 2 + reservierte Plätze** für hohe Quellen — stärkste Garantie,
   zusätzlicher Mechanismus. Zurückgestellt, bis 2 gemessen ist.

## Entwurf

### Datenmodell

- **Stufe:** `notebookSourcePrioritySchema = z.enum(['high', 'normal', 'low'])`
  in `@gruenerator/contracts` (F0 ab Einführung). `normal` ist der Standard
  und wird nicht gespeichert (fehlend = normal).
- **Eigene Notebooks:** Feld `priority` im Payload des Verknüpfungspunkts in
  der Qdrant-Sammlung `notebook_collection_documents` (`collection_id` +
  `document_id`). Postgres-Tabellen `notebook_collection_*` sind tot und
  bleiben unberührt. Kein Index nötig — gelesen wird zusammen mit den
  Dokument-IDs, die `getDocumentIdsFn(collectionId)` ohnehin holt.
- **LV-Notebooks:** neue Postgres-Tabelle
  `landesverband_category_priorities (landesverband_id, content_type, priority,
  updated_by, updated_at)`, PK `(landesverband_id, content_type)`. Nur
  `high`/`low` werden gespeichert; „Normal" setzen löscht die Zeile. Migration
  als Raw-SQL + Drizzle-Schema mit `InferSelectModel`. Keine nutzereigenen
  Inhalte → kein Papierkorb.

### Ranking

`filterAndSortResults` (`services/search/SearchResultProcessor.ts`) bekommt
neben dem Aktualitätsbonus einen Prioritätsbonus, additiv in `effective()`
(Konstanten in einer eigenen kleinen Datei neben `recency.ts`, z. B.
`priority.ts`). **Größenordnung:** dichte Werte liegen eng (die ersten 15
Treffer innerhalb von 0,024, gemessen für `sourceTier.ts`, #4307) — schon
0,005 verschiebt spürbar. Startwert deshalb `high +0,02`, `low −0,01`
(asymmetrisch: Hoch soll klar vorne liegen, Niedrig nur nach hinten rücken,
nicht faktisch verschwinden), dann gegen die Eval justieren.

**Verhältnis zur Quellen-Ampel (`applySourceTier`):** bleibt, wie sie ist. Sie
zieht einen Abschlag vor dem Schnitt ab und ist für Parlaments-Notebooks
gemessen; die Priorität wirkt nur auf die Sortierung. LV-Sammlungen tragen
kein `demotedContentTypes`, es stapelt sich also nichts. Wie beim Aktualitätsbonus
läuft der **Schnitt** weiter auf `dense_similarity ?? similarity` — die
Priorität sortiert nur um, was ohnehin qualifiziert (Anti-Ziel 1). Die Stufe
reist als Feld `priority` am `ExpandedChunkResult`; wer keine setzt, bekommt
Normal und damit unverändertes Verhalten (bestehende Tests bleiben grün).
Gleiches gilt für `selectAcrossQueryGroups`, das intern denselben Score nutzt.

Die Stufe wird aufgelöst, wo der Notebook-Pfad die Trefferliste baut
(`NotebookQAService`), und zwar an **allen vier** Aufrufstellen von
`filterAndSortResults`/`buildReferencesMap` (Einzel- und Mehrfach-Sammlung,
je Stream und Nicht-Stream; heute `:246`, `:462`, `:718`, `:884`):

- **Eigene Notebooks:** `document_id → priority`-Map je `collection_id`. Neuer
  Leser neben `getDocumentIdsFn` (dessen Signatur `string[]` bleibt), der die
  Verknüpfungspunkte samt `priority` liest; derselbe Trash-Filter wie dort.
- **LV-Notebooks:** `content_type → priority`-Map des LV, einmal pro Anfrage
  aus Postgres (≤ 20 Zeilen). Zuordnung Sammlung → LV über `LANDESVERBAENDE`
  (`notebookId` ↔ System-Sammlung `{id}-system`). Gilt nur für die
  `{id}-system`-Sammlungen, **nicht** für `parteitage-system`, auch wenn es
  dieselben Punkte liest. Österreich (`oesterreich`) bekommt es genauso.
- **`content_type` muss durchgereicht werden:** `ExpandedChunkResult` kennt es
  heute nicht; `expandResultsToChunks` übernimmt es aus
  `top_chunks[0].content_type` (dieselbe Quelle, die `applySourceTier` liest).
  Fehlt es, gilt Normal.
- In einer Mehrfach-Suche gilt je Treffer die Stufe seiner eigenen Sammlung
  (`collection_id` am Treffer).

### Prompt

`buildReferencesMap` übernimmt `priority` in `ReferenceData`. Im Antwort-Prompt
bekommt jede Quelle mit `high` eine Markierung (z. B. `[maßgeblich]`), `low`
eine `[nachrangig]`; Normal bleibt ohne Markierung. Dazu eine Regel im
System-Prompt der Notebook-Antwort, **nur wenn mindestens eine markierte Quelle
im Prompt steht**: „Als maßgeblich markierte Quellen gehen bei Widersprüchen
vor und werden zuerst zitiert; nachrangige nur ergänzend." Ohne markierte
Quelle ändert sich der Prompt nicht (keine Wirkung auf bestehende Notebooks).

### Chat

Die Priorität gilt auch im Chat. Beide Chat-Türen laufen schon durch
`NotebookQAService`: eigene Notebooks über das Werkzeug `notebook`
(`services/notebook/notebookToolSearch.ts` → `askSingleCollection`),
System- und LV-Notebooks über `gruenerator_search`
(`routes/chat/agents/notebookCollectionSearch.ts` → `getSearchContext`). Das
Ranking kommt dort also ohne Zusatzarbeit an. Zu bauen bleibt:

- Die Stufe muss im Werkzeug-Ergebnis stehen, das das Chat-Modell liest:
  `DirectSearchResult` (eine Zeile je Quelle) bekommt `priority`, und die
  Darstellung für das Modell (`toolCatalog` liest `excerpt`) markiert sie wie
  im Notebook-Prompt.
- Die Regel „maßgeblich geht vor“ steht im Chat-Loop-Prompt nur, wenn ein
  Werkzeug-Ergebnis des Turns eine markierte Quelle enthält, sonst bleibt der
  Prompt unverändert.
- Eigene Testfälle: Chat mit `@<Notebook>` und Wahlprogramm (hoch) neben einer
  widersprechenden Pressemitteilung; derselbe Fall über einen LV-Agenten mit
  priorisierter Kategorie. Golden-Tests unter `routes/chat/__integration__`
  vor dem Push lokal fahren.

### API

- **Eigene Notebooks:** `PUT /api/notebooks/:collectionId/documents/:documentId/priority`
  Body `{ priority }` (ts-rest-Contract, Zod). Darf setzen, wer
  in diesem Notebook Quellen hinzufügen/entfernen darf (dieselbe Prüfung wie
  die Quellen-Routen); geschrieben wird per Payload-Set am Verknüpfungspunkt,
  kein Read-modify-write. Die
  Dokumentliste des Notebooks liefert `priority` je Quelle mit.
- **LV:** zwei Routen am bestehenden `landesverbandAdminContract`:
  `GET /api/auth/admin/landesverband/:landesverbandId/category-priorities`
  (Kategorien des LV mit Anzahl Dokumente und Stufe) und
  `PUT …/category-priorities/:contentType` Body `{ priority }`. Erste Zeile
  jedes Handlers `requireLandesverbandAdmin`, `landesverbandId` nur aus den
  Params, jede Query mit `WHERE landesverband_id = …` (Muster der Datei). Die
  Liste der Kategorien kommt aus den tatsächlich vorhandenen `content_type`-
  Werten des LV in `landesverbaende_documents` (Facette über
  `collectionFacets.ts`, mit dem `defaultFilter` der LV-Sammlung, also nur
  dieses LV), `contentType` im PUT wird gegen diese Liste geprüft. Der Reiter
  erscheint nur für das LV, das im `LandesverbandSwitcher` gewählt ist und
  dessen Admin die Person ist; die Route prüft es ohnehin.

### UI

- **Eigenes Notebook** (`features/notebook/components/hub/SourceTable.tsx`):
  im Aktionsmenü jeder Zeile ein Untermenü „Priorität" mit Hoch / Normal /
  Niedrig (Häkchen an der aktuellen). In der Zeile neben dem Namen ein kleines
  Abzeichen „Maßgeblich" bzw. „Nachrangig"; Normal zeigt nichts. Optimistisch
  über TanStack Query, Fehler als Toast.

  ```
  ☐  Wahlprogramm 2026.pdf   [Maßgeblich]      PDF   12.11.   ⋯
  ☐  PM Verkehrswende.pdf                      PDF   03.12.   ⋯
                                                     ┌──────────────┐
                                                     │ Priorität  ▸ │ ✓ Hoch
                                                     │ Umbenennen   │   Normal
                                                     │ Entfernen    │   Niedrig
                                                     └──────────────┘
  ```

- **LV-Admin** (`features/landesverband-admin/LandesverbandAdminPage.tsx`):
  neuer Reiter „Notebook" mit einer Liste der Kategorien des LV, je Zeile Name,
  Anzahl Dokumente und eine Drei-Stufen-Auswahl (Segmented Control).

  ```
  Notebook · Grüne Berlin
  Welche Quellen sollen in Antworten vorgehen?

  Beschlüsse        412 Dok.   ( Hoch | Normal | Niedrig )
  Wahlprogramm       38 Dok.   ( Hoch | Normal | Niedrig )
  Presse           2.130 Dok.  ( Hoch | Normal | Niedrig )
  ```

- Wording: in der UI „Priorität", Stufen „Hoch / Normal / Niedrig",
  Abzeichen „Maßgeblich" / „Nachrangig". Produktname in CLAUDE.md
  „Sprachregelungen" nachtragen.
- A11y: Untermenü über Radix-Dropdown (Tastatur, `role=menuitemradio`),
  Segmented Control als Radiogruppe mit sichtbarem Label je Kategorie.

### Messen

Vor und nach der Prompt-Änderung die Antwort-Eval (`apps/api/evals/answer/`)
fahren, plus eigene Fälle: Notebook mit Wahlprogramm (hoch) und widersprechender
Pressemitteilung; Frage, die das Wahlprogramm nicht abdeckt (darf nicht mit
Wahlprogramm-Stellen beantwortet werden). Erst wenn hohe Quellen trotzdem aus
der Liste fallen, Ansatz 3 erwägen.

## Dem Builder überlassen

- Exakte Bonuswerte (Startwert ±0,05, gegen die Eval justieren).
- Genaue Formulierung der Prompt-Markierung und -Regel.
- Wo genau die Markierung im Prompt steht (Label der Quelle, nicht im
  zitierfähigen Text, damit sie nicht in `cited_text` landet).
- Ob die Priorität bei jedem Quelltyp im Menü steht (Vorschlag: bei allen,
  auch URL/Text/Notiz).
- Ob Mobile die Priorität anzeigt (Lesen reicht vorerst; Setzen nur Web).
