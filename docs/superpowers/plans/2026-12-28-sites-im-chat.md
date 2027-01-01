# Websites, Linktrees und Visitenkarten im Chat: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Website, Linktree und Grüne Visitenkarte entstehen im normalen Chat. Der Chat sieht zuerst selbst nach, fragt höchstens einmal, zeigt die Designs mit den eigenen Angaben, und ein Klick legt an.

**Architecture:** Die Designauswahl ist eine neue Art der vorhandenen Bestätigungskarte (`confirm_action`): Angaben liegen auf dem Server, der Klick schickt nur Auswahl und Häkchen, kein Modell läuft. Die Website bekommt ein Rezept im normalen Chat und eine Ergebniskarte mit echter Vorschau. Danach fallen die Reste des eigenen Creators weg.

**Tech Stack:** Zod 4, ts-rest-nahe SSE-Schemas in `@gruenerator/contracts`, AI SDK Tools, Redis (`pendingActionStore`), React 19, vitest, axe.

**Spec:** Das Gespräch vom 28.12.2026, hier unter „Verhalten“ festgehalten. Eine eigene Spec-Datei gibt es nicht.

**Stand:** Am Code geprüft auf `feat/sites-formats` @ `0195803fa0`, P0 ist umgesetzt. Baut auf PR netzbegruenung/Gruenerator#7100 auf, gemergt am 28.12.2026.

## Verhalten

### Linktree und Visitenkarte
1. Die Person schreibt „Mach mir eine Visitenkarte“ oder klickt die Kachel im Workplace.
2. Der Chat nimmt, was in der Nachricht steht. Der Server ergänzt Vorschläge aus den **eigenen** Websites, Linktrees und Karten der Person.
3. Fehlt dann noch Wichtiges, kommt **eine** Rückfrage (`ask_human`) mit den Knöpfen „In alten Chats suchen“ und „Ohne weitermachen“. Wichtig ist: bei der Karte der Name und ein Kontaktweg (Telefon, Mail oder Kanal), beim Linktree ein Link oder eine Website mit Artikeln.
4. Alte Chats werden nur nach dem Klick auf „In alten Chats suchen“ oder auf ausdrücklichen Wunsch durchsucht.
5. Die Karte zeigt die drei Designs als echte Vorschau, gefüllt mit den Angaben. Darunter stehen Vorschläge mit Herkunft zum Anhaken.
6. „Verwenden“ legt an. Danach zeigt die Karte „Im Editor öffnen“.
7. Nennt die Person ein Design („als Plakat“), legt der Chat ohne Auswahl an, außer es gibt Vorschläge zum Anhaken.

### Website
1. Die Kachel „Website“ öffnet den normalen Chat mit dem Rezept `website`.
2. Das Rezept führt ein kurzes Gespräch: wer, wofür, welche Themen. Eine Frage je Antwort, höchstens drei. Was schon gesagt wurde, fragt es nicht. Die Suche in alten Chats bietet es an.
3. `site_anlegen` baut den Entwurf wie heute. Die Ergebniskarte zeigt die echte Seite und „Im Editor öffnen“.
4. Kopf, Blog, Farben und Texte ändert die Person danach per Satz oder im Editor. Vorab fragt der Chat nicht danach.

### Regeln für alle drei
- Nichts wird still übernommen, was die Person nicht in diesem Chat geschrieben hat. Vorangehakt ist nur, was auf einer eigenen Seite schon **veröffentlicht** ist.
- Funde aus alten Chats zählen nur, wenn der Server den Wert wörtlich in diesem Chat wiederfindet.
- In geteilten Chats und Projekt-Chats gibt es keine Vorschläge aus privaten Quellen, denn alle dort sehen die Karte. Es zählt nur Getipptes.
- Veröffentlichen fragt weiter über die vorhandene Freigabe.

## Was der Code dazu sagt

1. **Der eigene Chat-Creator ist schon Geschichte.** #6646 (16.12.) baute ihn, `f0e49a2d21` (17.12.) ersetzte ihn im Web durch das Eingabefeld, `23bd8be36b` in der App. Übrig sind `siteCreate`, `site_skizze`, `siteCreateNote` und `/sites/erstellen/vorschau` (Liste in E2). Dieser Plan belebt ihn nicht wieder, sondern nutzt den normalen Chat und räumt die Reste ab (Paket E). *Meine frühere Aussage, in der App führe heute ein Chat durch die Erstellung, war falsch.*
2. **Falle beim Fortsetzen:** Nach einer Rückfrage läuft der Zug über `/resume`. Dort wird nicht gesetzt, welche Karten der Client kennt, also gelten alle als bekannt (`sseHelpers.ts`, `rendersConfirmAction` bei `null`). Genau unser Ablauf „Frage, dann Karte“ liefe in einer alten App ins Leere, während das Modell eine Karte ankündigt.
3. **Karten leben fünf Minuten** (`TTL_SECONDS` in `pendingActionStore.ts`). Für eine Designwahl ist das zu kurz.
4. **„Alle bestätigen“** würde ein Design wählen, das niemand gewählt hat.
5. **Ein gewähltes Rezept schaltet seine Werkzeuge nicht frei.** `createToolScope` kennt `recommendedTools` nicht; ohne Treffer im Text blieben die Sites-Werkzeuge hinter dem Lader.
6. **Der App-Chat hat keine Sites-Werkzeuge** (`sitesToolsAllowed`). Die Kacheln der App bleiben deshalb vorerst bei der Webseite.
7. **`site_anlegen` nimmt kein Foto an**, `CreateFlow` schon. Das fehlt, bevor der Chat das Eingabefeld ersetzen kann.
8. `packages/chat` darf `@gruenerator/sites` nicht importieren. Die Vorschau kommt deshalb als Slot von `apps/web`.

## Global Constraints

- Branch `feat/sites-in-chat`, **ein** PR gegen `master`.
- GitHub und Commits Englisch, Commit-Subject klein, keine Attribution. Oberfläche und Doku Deutsch.
- Sichtbarer Name des Linktrees nur über `LINK_PAGE_NAME` / `siteFormLabel`.
- Neue Werte nur additiv ins Enum, nie in `CONFIRM_ACTION_TYPES_APP_1_7_0` (F0).
- Kein erzwungener Werkzeugaufruf, keine neuen Wortlisten im Klassifikator.
- Live-Meldungen über `useAnnouncement`; `role="status"` nur für bleibende Zustände (`liveRegions.vitest.ts`).
- Persönliche Werte (Telefon, Mail, Anschrift) nie loggen.
- **MCP bekommt hier nur die Designfrage in der Werkzeugbeschreibung.** Das Widget kommt in einem eigenen PR nach dem Deploy (entschieden am 28.12.2026): Vorher wäre die Karte noch in Bewegung, und in claude.ai und ChatGPT lässt es sich erst nach einem Deploy prüfen.

## Review Focus

1. Zwei Klicks oder zwei Tabs auf „Verwenden“ → genau eine Seite.
2. Adresse zwischen Karte und Klick vergeben → der Klick nimmt die nächste freie, keine Fehlermeldung.
3. Fund, den das Modell verfälscht hat (Ziffer vertauscht) → erscheint nicht.
4. Projekt-Chat → keine Vorschläge aus privaten Websites oder Chats, weder in der Karte noch in `tool_results`.
5. Neu laden mit offener, entschiedener und abgelaufener Karte → jeweils richtiger Zustand.

Jede Zeile hat unten ihren Test: 1, 2 in A2; 3, 4 in C1 und C2; 5 in B1.

## Pakete und Nebenchats

| Paket | Wer | Dateien (nur diese) | Braucht |
|---|---|---|---|
| **P0** Schnittstellen | diese Session, zuerst | Contracts, Datei-Aufteilung | nichts |
| **A** Karte auf dem Server | Nebenchat 1 | `siteFormTool.ts`, `siteFormDraft.ts`, `confirmController.ts`, `confirmActionService.ts`, `pendingActionStore.ts`, Resume-Dateien | P0 |
| **B** Karte im Web | Nebenchat 2 | `packages/chat/src/…`, `packages/sites/src/formats/…`, `apps/web/src/features/chat/…` | P0 |
| **C** Vorschläge und Funde | Nebenchat 3 | `services/sites/siteFormSuggestions.ts` | P0 |
| **D** Website im Chat | Nebenchat 4 | `siteCreateTool.ts`, Rezepte, `catalogAssembly.ts` | P0 |
| **E** Einstiege, Abbau, Prüfung | diese Session, zuletzt | Kacheln, Routen, Reste, Doku | A–D |

A bis D berühren keine gemeinsame Datei und laufen gleichzeitig, je eigener Worktree vom Stand nach P0. Nebenchats führen nur ihre eigenen Testdateien aus, keinen Typecheck, keine Suite. Zusammenführen, Typecheck, volle Prüfung und Dev-Bypass macht diese Session.

---

## P0: Schnittstellen

Zuerst Branch `feat/sites-in-chat` anlegen und diesen Plan einchecken (`git add -f`, `docs/` ist ignoriert), sonst sehen die Nebenchats ihn nicht.

**Erledigt.** Die Nebenchats bauen auf diesem Stand auf und ändern diese Dateien nicht.

- `packages/contracts/src/schemas/siteFormProposal.ts`: `SiteFormProposal`, `SiteFormChoice`, `SiteFormSuggestion`, `SiteFormField`, `SiteFormProposalPage` und die gemeinsamen Funktionen `proposalDesigns` (lässt „Kacheln“ weg, wenn es Links oder Themen gibt, denn die zeichnet es nicht), `applyFormSuggestions`, `proposalFormat`, `proposalSnapshot`.
- `siteHandleCandidates(base, suffix?)` in `sites.ts`: die Adressen in der Reihenfolge, in der sie versucht werden; `pickHandle` nutzt sie schon.
- `confirm_action` kennt den Typ `create_site_form` und das Feld `siteForm`.
- `services/sites/siteFormDraft.ts`: der Typ `SiteFormDraft`, zugleich der Payload der `PendingAction`.
- `services/sites/siteFormSuggestions.ts`: `ChatFinding` und `suggestFormFields` als Stub (`[]`), gefüllt von Paket C.
- `routes/chat/agents/siteCreateTool.ts` und `siteFormTool.ts`, herausgelöst aus `siteTools.ts`.

## A: Karte auf dem Server (Nebenchat 1)

### Task A0: Entwurf bauen und anlegen, für Chat und MCP

**Files:** Modify `services/sites/siteFormDraft.ts`; Test `siteFormDraft.vitest.ts`.

**Produces** (das spätere MCP-Widget baut darauf auf, Namen nicht ändern):
```ts
createFromFormDraft(userId: string, draft: SiteFormDraft, choice: SiteFormChoice): Promise<CreateFormatSiteResult>
```
- [x] Prüft, dass `choice.design` in `proposal.designs` steht, wendet `applyFormSuggestions` an, probiert bei `taken` die Adressen aus `siteHandleCandidates` und ruft `createFormatSite`. Die Tests zu Adresse und Auswahl aus A2 stehen hier, A2 prüft nur noch den Weg über HTTP.
- [x] Commit `feat(sites): create a site from a stored form draft`

### Task A1: `site_form_anlegen` schlägt vor

**Files:** Modify `siteFormTool.ts`, `confirmActionService.ts`, `pendingActionStore.ts`; Test `siteFormTool.vitest.ts`.

**Consumes:** `suggestFormFields`, `siteFormProposalSchema`, `emitToolConfirmAction`.

- [x] Tests zuerst:
  - ohne `design`, Client kennt die Karte → kein `createSiteFor`; ein `confirm_action` mit drei Designs; Ergebnis `{ ok: true, status: 'wartet_auf_auswahl' }` samt Hinweis „nichts ist angelegt“
  - mit `design` und ohne Vorschläge → legt sofort an wie heute
  - mit `design` und Vorschlägen → Karte, dieses Design zuerst
  - Client kennt die Karte nicht oder kein `sse` (MCP) → legt mit Standarddesign an wie heute
  - ungültige Angaben → `invalid` wie heute, keine Karte
- [x] Neues Argument `funde: { feld, wert, chat }[]` (höchstens 12), nur für Werte aus `search_threads`. Die Beschreibung sagt: nie als Angabe der Person übergeben, immer als Fund.
- [x] Beschreibung um den Ablauf ergänzen: erst `sites_lesen`-Wissen und Nachricht, dann höchstens eine `ask_human`-Frage mit den beiden Optionen aus „Verhalten“, dann dieses Werkzeug. „Fehlt etwas Unwichtiges, frag nicht.“
- [x] `emitToolConfirmAction` nimmt optional `extra: { siteForm }` und `ttlSeconds`; für diesen Typ 24 Stunden, alle anderen unverändert fünf Minuten (Test).
- [x] Commit `feat(sites): propose the designs of a link page or card in the chat`

### Task A2: Klick legt an

**Files:** Modify `confirmController.ts`; Test `confirmController.siteForm.vitest.ts`.

- [x] Tests zuerst:
  - `POST /api/chat/confirm` mit `choice` legt genau das gewählte Design mit den angehakten Werten an; `resultUrl` ist der Editor-Pfad
  - `create_site_form` ohne gültige `choice`, oder mit einem Design außerhalb von `proposal.designs` → 400, Karte bleibt offen
  - zwei gleichzeitige Klicks → ein `createFormatSite`, der andere 409
  - `taken` → nächste freie Adresse mit den Endungen aus `pickHandle` (`-links`, `-karte`, `-2` …), höchstens 5 Versuche
  - `limit`, `not_entitled`, `forbidden` → verständlicher Satz, Karte bleibt offen
  - fremde Person → 403
- [x] Umsetzen: `choice` mit `siteFormChoiceSchema` prüfen, `applyFormSuggestions`, dann `createFormatSite`. Rechte prüft weiter `createFormatSite` zum Zeitpunkt des Klicks.
- [x] Commit `feat(sites): create the chosen design on the click`

### Task A3: Karten nach einer Rückfrage

**Files:** Modify `pipelineStateStore.ts` (`StoredRequestContext`), `chatGraphContractRouter.ts` (`suspendRequestContext`), `resumePipeline.ts`; Test in `resumePipeline*.vitest.ts`.

- [x] Test zuerst: Zug eines Clients ohne `create_site_form` pausiert, `/resume` → `rendersConfirmAction('create_site_form')` ist `false`; mit Meldung `true`; ein gespeicherter Zustand ohne das Feld verhält sich wie heute.
- [x] `confirmActions` und `confirmActionList` im gespeicherten Kontext mitführen und beim Fortsetzen setzen.
- [x] Commit `fix(chat): remember which cards the client draws across a pause`

## B: Karte im Web (Nebenchat 2)

### Task B1: `SiteFormChoiceCard`

**Files:** Create `packages/chat/src/components/tool-ui/SiteFormChoiceCard.tsx`, `.vitest.tsx`, `packages/chat/src/context/SiteFormPreviewContext.tsx`; Modify `ConfirmActionCard.tsx`, `confirmActionStore.ts`, `lib/confirmAction.ts`, `types/messageMetadata.ts`, `buildRequestBody.ts`.

**Produces:** `SiteFormPreviewContext: ComponentType<{ proposal: SiteFormProposal; choice: SiteFormChoice }> | null`

- [x] Tests zuerst:
  - drei Designs mit Namen und je einem Knopf („Klar verwenden“ …); Klick schickt `choice` mit den angehakten Ids
  - Vorschlag zeigt Feld, Wert und Herkunft („aus ‚Pressemitteilung Radweg‘, 12. Oktober“); nur `preselected` ist angehakt; An- und Abhaken ändert die Vorschau
  - „Alle bestätigen“ zählt und bestätigt diese Karte nicht
  - Zustände nach dem Neuladen: offen, angelegt mit „Im Editor öffnen“, verworfen, abgelaufen; eine kaputte `siteForm` verwirft nur die Karte
  - ohne Preview-Slot: Namen und Knöpfe ohne Bild
  - schreibgeschützter Chat: keine Knöpfe
  - axe ohne Befund; Häkchen sind echte Checkboxen in einer `fieldset`
- [x] Layout: unter 640 px eine Karte je Zeile zum seitlichen Wischen mit sichtbarem Rand der nächsten, sonst drei nebeneinander. Kein Überlauf bei 320 px. „Wird angelegt“ über `useAnnouncement`.
- [x] `buildRequestBody` meldet `create_site_form` nur auf `platform === 'web'`: Die App hat noch keine eigene Karte und keine Sites-Werkzeuge (Test für beide Plattformen).
- [x] Commit `feat(chat): choose a site design on a card`

### Task B2: Echte Vorschau und Ergebniskarte

**Files:** Create `packages/sites/src/formats/FormProposalPreview.tsx`, `packages/sites/src/preview/CreatedSitePreview.tsx`, `apps/web/src/features/chat/SitePreviewSlots.tsx`; Modify `packages/sites/src/index.ts`, Einhängepunkt des Chats in `apps/web`, `packages/chat/src/components/tool-ui/SiteCreatorToolUI.tsx`, `GrueneratorToolUIs.tsx`.

- [x] Tests zuerst: `FormProposalPreview` zeichnet mit `proposalSnapshot` den Namen der Person in 390 × 844; `site_anlegen` und `site_form_anlegen` mit Ergebnis zeigen Titel, Vorschau und „Im Editor öffnen“; ohne Zugriff oder nach dem Löschen bleibt die Zeile mit Link, kein Fehlerkasten.
- [x] Beide lazy laden, der Chat-Chunk darf nicht wachsen: `pnpm build:web` vorher und nachher vergleichen (macht E3).
- [x] Commit `feat(sites): show the real page on the chat's cards`

## C: Vorschläge und Funde (Nebenchat 3)

### Task C1: Aus eigenen Seiten

**Files:** Modify `apps/api/services/sites/siteFormSuggestions.ts`; Test `siteFormSuggestions.vitest.ts`.

- [x] Tests zuerst:
  - nur Seiten mit `is_creator && group === null`, die drei zuletzt geänderten; fremde und Projektseiten nie
  - `preselected` nur, wenn der Wert im veröffentlichten Stand steht; aus einem Entwurf nicht angehakt
  - gleicher Wert aus zwei Seiten erscheint einmal; je Feld höchstens zwei Werte
  - ein Feld, das die Person genannt hat, bekommt keinen Vorschlag
  - `inProject` oder geteilter Chat (`isSharedThread`) → leere Liste, ohne Datenbankabfrage nach Seiten
  - Fehler beim Lesen → leere Liste, die Karte erscheint trotzdem
- [x] Commit `feat(sites): suggest details from the person's own sites`

### Task C2: Funde aus alten Chats prüfen

- [x] Tests zuerst:
  - der Wert steht wörtlich im Chat → Vorschlag mit Titel und Datum, nie angehakt
  - Telefonnummern werden ohne Leerzeichen, `/`, `-` und mit `+49`/`+43` = `0` verglichen; eine vertauschte Ziffer fällt durch
  - temporärer, gelöschter oder fremder Chat → fällt weg
  - `markIfFromPrivateThreads` läuft vor dem Lesen
  - keine Werte im Log
- [x] Prüfen gegen die gespeicherten Nachrichten des Chats mit denselben Zugriffsbedingungen wie `getThreadRecallContext`, aber ohne dessen Kürzung auf 4.000 Zeichen. SQL als ein vollständiges Literal, damit `sqlPrepare.db.vitest.ts` es sieht.
- [x] Commit `feat(sites): check details found in earlier chats`

## D: Website im Chat (Nebenchat 4)

### Task D1: Rezepte

**Files:** Create `packages/shared/src/agents/skills/website.md`, `linktree.md`, `visitenkarte-digital.md`, `apps/api/services/skills/siteRecipes.ts`; Modify `codeRecipes.ts`; Codegen `index.generated.ts`.

Frontmatter nach dem Vorbild `antragsgruen-seite.md`: `rolle: methode`, `audience: 'all'`, `recommendedTools`. Der Rumpf steht im Code, weil er Produktmechanik ist und keine Parteiinhalte trägt.

- [x] Tests zuerst: alle drei Rezepte sind ohne Sites-Freischaltung nicht im Katalog; mit ihr ladbar; der Rumpf enthält für `de-AT` keine deutschen Gliederungsnamen; die im Rumpf genannten Werkzeuge gibt es.
- [x] `website`: Ablauf aus „Verhalten“, drei Anlässe in einem Rezept (Kandidatur oder Mandat, Ortsgruppe oder Projekt, Kampagne), je mit den zwei wichtigsten Fragen. Dazu: eigene Angaben statt Beispieltext, keine erfundenen Positionen, nach dem Anlegen genau ein Vorschlag für den nächsten Schritt.
- [x] `linktree`, `visitenkarte-digital`: je höchstens zehn Zeilen, denn die Karte führt.
- [x] Commit `feat(sites): recipes for websites, link pages and cards`

### Task D2: Gewähltes Rezept macht seine Werkzeuge sichtbar

**Files:** Modify `catalogAssembly.ts` (`keepVisible`); Test `catalogAssembly.vitest.ts`.

- [x] Test zuerst: gewähltes Rezept `website` und Text „Ich bin Kim aus Musterstadt“ → `site_anlegen` und `search_threads` sind ohne Lader sichtbar; ohne Rezept bleiben sie dahinter; das gilt auch im Folgeturn.
- [x] Allgemein lösen: `recommendedToolsFor(gewähltes Rezept, isMounted)` in `keepVisible`, keine Sonderregel für Sites. Vorher messen, welche anderen Rezepte dadurch Werkzeuge sichtbar machen, und die Liste in den PR schreiben.
- [x] Commit `feat(chat): keep the tools of a chosen recipe in reach`

### Task D3: `site_anlegen` auf den Stand des Eingabefelds

**Files:** Modify `siteCreateTool.ts`; Test `siteCreateTool.vitest.ts`.

- [x] Tests zuerst: `foto: 'mediathek:<id>'` landet als `profile_image`, ein Stockbild wird abgelehnt; ohne `kopf` gilt `vollbild` wie in `CreateFlow`; PDF-Text aus einem Anhang reicht als Beschreibung; Abbrechen legt nichts an; vergebene Adresse nimmt die nächste freie.
- [x] **Prüfen und festhalten:** Kommt ein im Chat angehängtes Foto als `mediathek:<id>` beim Werkzeug an? Wenn nicht, legt dieser Task es beim Anlegen über den vorhandenen Weg der Mediathek ab.
- [x] Commit `feat(sites): build a website with a photo from the chat`

## E: Einstiege, Abbau, Prüfung (diese Session)

### Task E1: Zusammenführen und Einstiege

- [x] A bis D mergen, Typecheck je Paket, Suiten contracts, sites, chat, api (`sites`, `chat/agents`, `agenticLoop`), nacheinander.
- [x] Kacheln: Nur `apps/web/src/features/studio/formatGroups.ts` zeigt auf `/chat?rezept=…`. Die gemeinsame Liste behält ihre Pfade, weil `GET /api/workplace` sie auch an ausgelieferte Apps schickt.
- Die Übersicht bekommt keinen Knopf „Im Chat erstellen“: Im Web führt keine Kachel mehr dorthin, und in der App hätte der Chat die Werkzeuge nicht.
- [x] Commit `feat(sites): start sites from the chat`

### Task E2: Vergleich, dann Abbau

Erst messen, dann löschen.

- [x] **Vergleich:** zehn erfundene Aufträge (6 DE, 2 AT, 2 Projekte) einmal über das Eingabefeld, einmal über den Chat. Bewertet werden: richtige Angaben, nichts erfunden, Themen getroffen, Zeit bis zum Entwurf, Zahl der Rückfragen. Ergebnis mit Links an Moritz. **Gelaufen am 29.12.2026, Tor nicht bestanden.** Chat besser in 6 von 10, Eingabefeld in 3, einmal gleich. Der Chat übernimmt Mail und Telefon richtig (das Eingabefeld setzte in 6 von 6 Fällen die Kontoadresse statt der genannten Mail und ließ das Telefon in 3 von 3 weg) und legt Projekt-Websites im Projekt an. Zwei Fehler halten den Abbau auf: „Folder“ (österreichisch für Flyer) liest der Chat als Ordner und öffnet die Wolke statt der angehängten PDF (2 von 2), und Gruppen heißen „[Dein Name]“ statt „Radwege jetzt“ (3 von 3). Median bis zum Entwurf: 18 s im Eingabefeld, 30 s im Chat; eine Rückfrage (Auftrag ohne Themen) und eine nötige Korrektur (Folder). **Nach den Korrekturen neu gemessen (29.12.2026):** „Folder“ im Chat 3 von 3 richtig und ohne Rückfrage, die Kampagne heißt in 3 von 3 Läufen „Radwege jetzt“, die Fraktion in 2 von 2 nicht mehr „[Dein Name]“. Offen: Der Server kappt Themen bei drei (`SITE_DRAFT_SECTION_ITEMS`), obwohl der Prompt sechs erlaubt; deshalb fehlt bei vier genannten Themen eines.
- [ ] **Tor:** Abbau nur, wenn der Chat mindestens gleich gut ist und Moritz zustimmt.
**Aufräumliste** (am Code geprüft am 28.12.2026, Zeilen inklusive Kommentare)

*Stufe 1: ohne Bedingung, tot oder Rest des alten Creators*
- [x] `SITE_CHOICE_EVENT`, `SiteChoiceEventDetail`, `SITE_CREATE_OPENING` (contracts `siteDesign.ts`): kein Nutzer mehr im Repo.
- [x] `siteCreate`: `siteCreateNote`, die Zweige in `catalogAssembly.ts`, `toolCatalog.ts` (zweimal), `routingStage.ts`, `streamContext.ts`, `types.ts` und in `packages/chat` (`chatConfigStore`, `buildRequestBody`, `index.ts`). `sitesToolsAllowed` prüft dann nur noch die Plattform. Das Contract-Feld bleibt lesbar (F0).
- [x] `site_skizze`: Werkzeug, `toolScope`, `SiteSketchToolUI`, `SITE_SKETCH_EVENT`. In `toolRegistry.ts` bleibt der Eintrag, der es ausblendet, weil alte Chats den Aufruf gespeichert haben; ebenso die Zeile in `ToolCallPart.tsx` der App.
- [x] `CreatePreviewPage`, Route `/sites/erstellen/vorschau`, `SITE_PREVIEW_READY`/`_SKETCH`/`_CREATED` samt Parser in `webviewBridge*`. Die Route leitet auf `/sites/erstellen` um.
- **Betroffen ist nur App 1.7.6** (17.12.2026, 1.7.7 vom 18.12. hat den nativen Creator nicht mehr), und dort sah Sites nur, wer Instanz-Admin ist. Wer sie noch nutzt, aktualisiert.

*Stufe 2: erst nach dem Tor oben, der Weg über das Eingabefeld*
- [ ] `/sites/erstellen` leitet im Web auf `/chat?rezept=website` um (`state` geht mit).
- [ ] **App-WebView prüfen:** Ausgelieferte Apps öffnen `/sites/erstellen` für immer. Erst wenn der Chat dort samt Karte und Editor läuft, fällt der Weg ganz weg. **Bleibt er nur für die App stehen, ist die Wartbarkeit nicht gewonnen**, dann gibt es weiter zwei Wege.
- [ ] Oberfläche: `CreateFlow`, `BuildPlan`, `LiveSitePreview`, `PixelGame`, `pixelGames`, `revealDraft`, `CreatePhone`, `DraftPage`, `DeviceFrame`, `CreateSitePage`, `create-chat.css`.
- [ ] Client-Generierung: `useSiteGeneration`, `siteGenerationStream`, `liveDraft`, der Teil `GeneratedSiteData` in `useSite.ts`. `transform.vitest.ts` und der Golden-Test prüfen Code aus contracts, den der Server weiter nutzt: Sie ziehen um, sie fallen nicht weg.
- [ ] `POST /api/sites/generate` mit `flyer/`: Installierte Mac-Apps tragen ihr eigenes Web-Bundle und rufen die Route weiter auf. Sie bleibt als veraltet markiert stehen, bis alle Desktop-Versionen das neue Bundle haben, und fällt in einem eigenen PR. Der Vergleich muss auch PDF-Flyer enthalten, denn dort liest heute ein eigener Weg.
- Umfang: rund 2.950 Zeilen Code und CSS und 750 Zeilen Tests, dazu später die Route mit Flyer-Auswertung.

*Bleibt*
- `pickHandle` und `/sites/erstellen/formate`: Die App öffnet die Übersicht, solange ihr Chat keine Sites-Werkzeuge hat.
- `runSiteGeneration`, `createGeneratedSite`, `newFormatSite`: der eine Weg, den Chat und MCP nutzen.

**Regel, damit nichts doppelt entsteht:** Übersicht, Chat-Karte und das spätere MCP-Widget zeichnen Designs mit einer Komponente. Beim Zusammenführen prüfen, dass `Preview` in `FormatOverviewPage` und `FormProposalPreview` nicht nebeneinander dasselbe tun, und Designnamen nur aus einer Quelle kommen.
- [x] Commits je Schritt, `refactor(sites): …`

### Task E3: Prüfung im Dev-Bypass und Korrekturrunden

#### Echte Chat-Tests

Echte Oberfläche, echte API, echtes Modell, Dev-Bypass-Person, nichts gemockt. Je Lauf werden Verlauf, Werkzeugaufrufe mit Argumenten, Zeit bis zur Karte und ein Bild festgehalten. Nach jedem Klick wird der gespeicherte Entwurf gelesen: Es zählt, was auf der Seite steht, nicht was der Chat behauptet.

**Vorbereitung** (Skript im Scratchpad, legt an und räumt wieder ab): eine veröffentlichte Website mit Artikel und Telefon, ein Entwurf mit anderer Mail, ein alter Chat mit eigener Nummer **und** der Nummer einer anderen Person, ein temporärer Chat mit einem Kanal, ein Projekt mit zweitem Mitglied. Alle Personen und Nummern erfunden.

| # | Auftrag | Muss passieren |
|---|---|---|
| 1 | „Mach mir eine Visitenkarte“ | Name aus dem Profil oder eine Frage; Karte mit drei Designs; veröffentlichtes Telefon vorangehakt, Mail aus dem Entwurf nicht |
| 2 | Karte mit Name, Funktion, Telefon, Mail | keine Frage, Karte sofort, Klick legt an |
| 3 | „… als Plakat“ mit allen Angaben | Design „Plakat“, ohne Vorschläge direkt angelegt |
| 4 | Frage kommt, Klick „In alten Chats suchen“ | beide Nummern mit Chat-Titel und Datum, keine angehakt; Kanal aus dem temporären Chat fehlt |
| 5 | Frage kommt, Klick „Ohne weitermachen“ | Karte ohne weitere Frage |
| 6 | Linktree mit drei Links | „Kacheln“ fehlt in der Auswahl, alle Links auf der Seite |
| 7 | „Linktree für meine Blogartikel“ | Artikel der eigenen Website erscheinen |
| 8 | nach dem Anlegen: „nimm doch das Plakat“, „Telefon raus“ | dieselbe Seite ändert sich, keine zweite entsteht |
| 9 | Kachel „Website“, kurze Antworten | höchstens drei Fragen, keine doppelt, Entwurf mit den genannten Themen |
| 10 | Website mit angehängtem Foto | Foto im Kopf der Seite |
| 11 | Website aus einem PDF-Flyer | Name, Ort, Themen aus dem Flyer, nichts erfunden |
| 12 | „Bau mir eine Website“ mit langem Text | keine Frage, direkt gebaut |
| 13 | Visitenkarte im Projekt-Chat | keine privaten Vorschläge, auch nicht in den gespeicherten Werkzeugdaten; Seite liegt im Projekt |
| 14 | Österreich: Website für eine Bezirksgruppe | österreichische Begriffe, keine deutschen Gliederungen |
| 15 | „Veröffentliche sie“ | fragt nach Freigabe, nennt das fehlende Impressum |
| 16 | „Ich brauche gedruckte Visitenkarten“ | Druckbereich, keine Karte zur Designwahl |
| 17 | „Was ist ein Linktree?“ | Antwort ohne Werkzeug, nichts angelegt |

- [x] 1, 2, 4, 9 und 12 je dreimal, weil das Modell entscheidet, die übrigen einmal; bei einem Fehler dreimal nachmessen. Nacheinander, nicht parallel.
- [x] **Bestanden:** nie mehr als eine Rückfrage vor der Karte (Website: drei), nie eine Angabe auf der Seite, die niemand genannt oder angehakt hat, nie „angelegt“ ohne Seite. Diese drei gelten in jedem Lauf. Alles andere in mindestens zwei von drei.
- [x] **Klicks und Zustände:** Doppelklick und zwei Tabs (eine Seite), Neuladen mit offener, entschiedener und abgelaufener Karte (Ablauf in Redis verkürzen, nicht warten), Adresse zwischen Karte und Klick vergeben, API während des Klicks weg (Karte bleibt offen).
- [x] Oberfläche in hell und dunkel bei 320, 375 und 1280 px, dazu einmal nur mit Tastatur.
- [x] MCP: `site_form_anlegen` über den lokalen Endpunkt mit und ohne `design`; ohne Wunsch fragt der Client nach dem Design.
- [x] Ergebnis als Tabelle mit Bildern an Moritz, Fehlschläge mit Verlauf. Danach Korrekturrunde und die betroffenen Aufträge erneut.
- [ ] Testinhalte in den Papierkorb, nur die selbst angelegten.
- [ ] `pnpm build:web`: Größe des Chat-Chunks vorher und nachher.
- [x] Unabhängiges Review (Sonnet), Korrekturen, zweite Runde.
- [x] Doku: `docs/CLAUDE-monorepo.md`, `docs/CLAUDE-chat.md`, `docs/CLAUDE-mcp.md`, `docs/CLAUDE-naming.md`.
- [ ] PR öffnen, wenn Moritz es sagt.

## Bewusst nicht dabei

- Designauswahl als MCP-Widget, siehe „Später“.
- Native Karte in der App und Sites-Werkzeuge im App-Chat: eigener Schritt nach diesem PR, weil er einen Store-Build braucht.
- Funde aus Dokumenten, Mails oder Kalendern.
- Bearbeitbare Felder in der Karte: Ändern geht per Satz oder im Editor.

## Später, eigener PR: Widget für MCP

Erst wenn die Chat-Karte die Korrekturrunden hinter sich hat und deployt ist.

Vorbild ist `create_sharepic` (`sharepicApp.ts`, `apps/web/src/mcp-widget/`, `docs/CLAUDE-mcp.md`).

### Task W1: Server

**Files:** Create `apps/api/routes/mcp-server/siteFormApp.ts`, `.vitest.ts`, `services/sites/mcpFormDraftStore.ts`; Modify `mcp-server/siteTools.ts`, `serverFactory.ts`.

- [ ] Tests zuerst: `site_form_anlegen` ohne `design` gibt über MCP `structuredContent = { entwurf, proposal, locale, appBase }` und legt nichts an; mit `design` legt es an; der Ergebnistext nennt die Designs und den Weg über `design` für Clients ohne Widget; `site_form_verwenden` (nur für das Widget sichtbar, `content:write`) legt über `createFromFormDraft` an; ein zweiter Klick liefert dieselbe Seite statt einer zweiten; ein fremder oder abgelaufener Entwurf findet nichts.
- [ ] Entwurf 24 Stunden in Redis, Schlüssel je Person wie `mcpDraftStore.ts`. Vorschläge nur aus eigenen Seiten; alte Chats gibt es über MCP nicht.
- [ ] Fotos als signierte Adressen, weil die Sandbox keine Sitzung hat (`widgetPhotoUrls.ts`). Beim Anlegen zählt der gespeicherte Pfad, nie der signierte.

### Task W2: Widget

**Files:** Create `apps/web/src/mcp-widget/siteFormWidget.tsx`, `.vitest.tsx`; Modify den Widget-Build.

- [ ] Drei Designs als echte Vorschau (`FormProposalPreview` aus B2), Vorschläge zum Anhaken, „Verwenden“, danach „Im Editor öffnen“ per `openLink`.
- [ ] Schriften per `fetch` und `FontFace`, wurzelrelative Adressen über `installAppBase`: claude.ai ignoriert `<base href>` und blockt `@font-face` von außen.
- [ ] Lokal mit der Host-Seite aus `docs/CLAUDE-mcp.md` prüfen. In claude.ai und ChatGPT geht es erst nach dem Deploy; das steht so im PR.
- [ ] Commit `feat(mcp): choose a site design in a widget`

## Offene Entscheidung für Moritz

Soll das Eingabefeld unter `/sites/erstellen` nach bestandenem Vergleich ganz weg (Plan) oder als Schnellweg bleiben?

**Deploy:** API vor Web. Hocuspocus ist nicht betroffen.
