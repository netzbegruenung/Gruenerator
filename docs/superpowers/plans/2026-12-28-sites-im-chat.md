# Websites, Linktrees und Visitenkarten im Chat: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Website, Linktree und Grüne Visitenkarte entstehen im normalen Chat. Der Chat sieht zuerst selbst nach, fragt höchstens einmal, zeigt die Designs mit den eigenen Angaben, und ein Klick legt an.

**Architecture:** Die Designauswahl ist eine neue Art der vorhandenen Bestätigungskarte (`confirm_action`): Angaben liegen auf dem Server, der Klick schickt nur Auswahl und Häkchen, kein Modell läuft. Die Website bekommt ein Rezept im normalen Chat und eine Ergebniskarte mit echter Vorschau. Danach fallen die Reste des eigenen Creators weg.

**Tech Stack:** Zod 4, ts-rest-nahe SSE-Schemas in `@gruenerator/contracts`, AI SDK Tools, Redis (`pendingActionStore`), React 19, vitest, axe.

**Spec:** Das Gespräch vom 28.12.2026, hier unter „Verhalten“ festgehalten. Eine eigene Spec-Datei gibt es nicht.

**Stand:** Am Code geprüft auf `feat/sites-formats` @ `0195803fa0`, ausgeführt ist nichts. Baut auf PR netzbegruenung/Gruenerator#7100 auf.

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

1. **Der eigene Chat-Creator ist schon Geschichte.** #6646 (16.12.) baute ihn, `f0e49a2d21` (17.12.) ersetzte ihn im Web durch das Eingabefeld, `23bd8be36b` in der App. Übrig sind `siteCreate`, `site_skizze`, `siteCreateNote` und `/sites/erstellen/vorschau`. Dieser Plan belebt ihn nicht wieder, sondern nutzt den normalen Chat und räumt die Reste ab (Paket E). *Meine frühere Aussage, in der App führe heute ein Chat durch die Erstellung, war falsch.*
2. **Falle beim Fortsetzen:** Nach einer Rückfrage läuft der Zug über `/resume`. Dort wird nicht gesetzt, welche Karten der Client kennt, also gelten alle als bekannt (`sseHelpers.ts`, `rendersConfirmAction` bei `null`). Genau unser Ablauf „Frage, dann Karte“ liefe in einer alten App ins Leere, während das Modell eine Karte ankündigt.
3. **Karten leben fünf Minuten** (`TTL_SECONDS` in `pendingActionStore.ts`). Für eine Designwahl ist das zu kurz.
4. **„Alle bestätigen“** würde ein Design wählen, das niemand gewählt hat.
5. **Ein gewähltes Rezept schaltet seine Werkzeuge nicht frei.** `createToolScope` kennt `recommendedTools` nicht; ohne Treffer im Text blieben die Sites-Werkzeuge hinter dem Lader.
6. **Der App-Chat hat keine Sites-Werkzeuge** (`sitesToolsAllowed`). Die Kacheln der App bleiben deshalb vorerst bei der Webseite.
7. **`site_anlegen` nimmt kein Foto an**, `CreateFlow` schon. Das fehlt, bevor der Chat das Eingabefeld ersetzen kann.
8. `packages/chat` darf `@gruenerator/sites` nicht importieren. Die Vorschau kommt deshalb als Slot von `apps/web`.

## Global Constraints

- Branch `feat/sites-in-chat`, **ein** PR gegen `master`. Beginn erst, wenn #7100 gemergt ist, sonst als Stapel darauf.
- GitHub und Commits Englisch, Commit-Subject klein, keine Attribution. Oberfläche und Doku Deutsch.
- Sichtbarer Name des Linktrees nur über `LINK_PAGE_NAME` / `siteFormLabel`.
- Neue Werte nur additiv ins Enum, nie in `CONFIRM_ACTION_TYPES_APP_1_7_0` (F0).
- Kein erzwungener Werkzeugaufruf, keine neuen Wortlisten im Klassifikator.
- Live-Meldungen über `useAnnouncement`; `role="status"` nur für bleibende Zustände (`liveRegions.vitest.ts`).
- Persönliche Werte (Telefon, Mail, Anschrift) nie loggen.
- MCP bleibt wie heute: ohne Karte legt `site_form_anlegen` mit dem Standarddesign an. *Weicht vom Vorschlag „Link zur Übersicht“ ab: Der Link würde eine zweite Seite anlegen, das Design lässt sich mit `set_format` ändern.*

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
| **A** Karte auf dem Server | Nebenchat 1 | `siteFormTool.ts`, `confirmController.ts`, `confirmActionService.ts`, `pendingActionStore.ts`, Resume-Dateien | P0 |
| **B** Karte im Web | Nebenchat 2 | `packages/chat/src/…`, `packages/sites/src/formats/…`, `apps/web/src/features/chat/…` | P0 |
| **C** Vorschläge und Funde | Nebenchat 3 | `services/sites/siteFormSuggestions.ts` | P0 |
| **D** Website im Chat | Nebenchat 4 | `siteCreateTool.ts`, Rezepte, `catalogAssembly.ts` | P0 |
| **E** Einstiege, Abbau, Prüfung | diese Session, zuletzt | Kacheln, Routen, Reste, Doku | A–D |

A bis D berühren keine gemeinsame Datei und laufen gleichzeitig, je eigener Worktree vom Stand nach P0. Nebenchats führen nur ihre eigenen Testdateien aus, keinen Typecheck, keine Suite. Zusammenführen, Typecheck, volle Prüfung und Dev-Bypass macht diese Session.

---

## P0: Schnittstellen

Zuerst Branch `feat/sites-in-chat` anlegen und diesen Plan einchecken (`git add -f`, `docs/` ist ignoriert), sonst sehen die Nebenchats ihn nicht.

### Task 0.1: Contracts

**Files:** Create `packages/contracts/src/schemas/siteFormProposal.ts`, `…/siteFormProposal.vitest.ts`; Modify `chatStreamEvents.ts` (Enum, Event), Barrel.

**Produces:**
```ts
// Felder, die ein Vorschlag füllen kann
siteFormFieldSchema = z.enum(['funktion', 'telefon', 'email', 'anschrift', 'foto',
  'instagram', 'facebook', 'twitter', 'linkedin', 'mastodon', 'youtube'])

siteFormSuggestionSchema = z.object({
  id: z.string(),                       // vom Server vergeben
  field: siteFormFieldSchema,
  value: z.string().max(200),           // Foto: aufgelöste URL
  origin: z.object({ kind: z.enum(['site', 'chat']), label: z.string(), date: z.string().optional() }),
  preselected: z.boolean(),             // nur true, wenn schon öffentlich
})

siteFormProposalSchema = z.object({
  kind: z.enum(['links', 'card']),
  designs: z.array(siteFormatDesignSchema).min(1).max(3), // das empfohlene zuerst
  page: siteFormProposalPageSchema,     // name, tagline, phone, email, socialLinks, image, variant, intro, address, links, themes
  suggestions: z.array(siteFormSuggestionSchema).max(12),
})

siteFormChoiceSchema = z.object({ design: …, suggestionIds: z.array(z.string()).max(12) })

// rein, von Karte und Server benutzt: Vorschau und Ergebnis können nicht auseinanderlaufen
applyFormSuggestions(page, suggestions, ids): SiteFormProposalPage
proposalSnapshot(proposal, choice, locale): PublishedSiteSnapshot
```
`confirmActionTypeSchema` bekommt `'create_site_form'`; `confirmActionEventSchema` bekommt `siteForm: siteFormProposalSchema.optional()`. `siteFormatDesignSchema` ist die Vereinigung der vorhandenen Design-Enums aus `siteFormat.ts`, nicht neu geschrieben; `plakat` gibt es in beiden, deshalb prüft ein `superRefine` die Designs gegen `kind`.

- [ ] Tests zuerst: `applyFormSuggestions` überschreibt nie einen vorhandenen Wert der Person; unbekannte Ids ändern nichts; `proposalSnapshot` liefert für alle sechs Designs einen Snapshot, der `previewSiteSnapshotSchema` besteht (das strenge Schema verlangt ein Impressum); ein Event ohne `siteForm` parst weiter; `CONFIRM_ACTION_TYPES_APP_1_7_0` enthält den neuen Typ nicht.
- [ ] Rot sehen, umsetzen (`proposalSnapshot` über `newFormatSite` + `buildSitePreviewSnapshot`), grün sehen.
- [ ] Commit `feat(contracts): describe a link page or card proposal`

### Task 0.2: Dateien aufteilen und Nähte legen

**Files:** Modify `apps/api/routes/chat/agents/siteTools.ts`; Create `siteCreateTool.ts` (`makeSiteCreateTool`), `siteFormTool.ts` (`makeSiteFormCreateTool`), `siteToolShared.ts` (gemeinsame Helfer); Modify Importe in `toolCatalog.ts`, `mcp-server/siteTools.ts`.

**Produces** (Typen und Stub, damit A und C gleichzeitig arbeiten):
```ts
// apps/api/services/sites/siteFormSuggestions.ts
interface ChatFinding { field: SiteFormField; value: string; threadId: string }
suggestFormFields(input: {
  userId: string; threadId: string | null; inProject: boolean;
  known: SiteFormProposalPage; findings: readonly ChatFinding[];
}): Promise<SiteFormSuggestion[]>   // Stub: []
```
- [ ] Reine Verschiebung; vorhandene `siteTools*.vitest.ts` und MCP-Tests unverändert grün.
- [ ] `PendingAction` (`ChatGraph/types.ts`) um `create_site_form` mit `payload: { proposal: SiteFormProposal; subdomain: string; groupId: string | null; content: SiteFormatContent; live?: boolean; postsFrom?: string }` ergänzen. `CONFIRM_ACTION_CONFIG` bekommt Titel „Design wählen“, Knopf „Verwenden“. `ICON_MAP` in `ConfirmActionCard.tsx` ist über das Enum vollständig getypt und braucht den Eintrag schon hier.
- [ ] Commit `refactor(sites): split the chat tools that create sites`

## A: Karte auf dem Server (Nebenchat 1)

### Task A1: `site_form_anlegen` schlägt vor

**Files:** Modify `siteFormTool.ts`, `confirmActionService.ts`, `pendingActionStore.ts`; Test `siteFormTool.vitest.ts`.

**Consumes:** `suggestFormFields`, `siteFormProposalSchema`, `emitToolConfirmAction`.

- [ ] Tests zuerst:
  - ohne `design`, Client kennt die Karte → kein `createSiteFor`; ein `confirm_action` mit drei Designs; Ergebnis `{ ok: true, status: 'wartet_auf_auswahl' }` samt Hinweis „nichts ist angelegt“
  - mit `design` und ohne Vorschläge → legt sofort an wie heute
  - mit `design` und Vorschlägen → Karte, dieses Design zuerst
  - Client kennt die Karte nicht oder MCP (kein `sse`) → legt mit Standarddesign an wie heute
  - ungültige Angaben → `invalid` wie heute, keine Karte
- [ ] Neues Argument `funde: { feld, wert, chat }[]` (höchstens 12), nur für Werte aus `search_threads`. Die Beschreibung sagt: nie als Angabe der Person übergeben, immer als Fund.
- [ ] Beschreibung um den Ablauf ergänzen: erst `sites_lesen`-Wissen und Nachricht, dann höchstens eine `ask_human`-Frage mit den beiden Optionen aus „Verhalten“, dann dieses Werkzeug. „Fehlt etwas Unwichtiges, frag nicht.“
- [ ] `emitToolConfirmAction` nimmt optional `extra: { siteForm }` und `ttlSeconds`; für diesen Typ 24 Stunden, alle anderen unverändert fünf Minuten (Test).
- [ ] Commit `feat(sites): propose the designs of a link page or card in the chat`

### Task A2: Klick legt an

**Files:** Modify `confirmController.ts`; Test `confirmController.siteForm.vitest.ts`.

- [ ] Tests zuerst:
  - `POST /api/chat/confirm` mit `choice` legt genau das gewählte Design mit den angehakten Werten an; `resultUrl` ist der Editor-Pfad
  - `create_site_form` ohne gültige `choice`, oder mit einem Design außerhalb von `proposal.designs` → 400, Karte bleibt offen
  - zwei gleichzeitige Klicks → ein `createFormatSite`, der andere 409
  - `taken` → nächste freie Adresse mit den Endungen aus `pickHandle` (`-links`, `-karte`, `-2` …), höchstens 5 Versuche; die Zählregel wandert dafür aus `pickHandle.ts` als reine Funktion nach contracts
  - `limit`, `not_entitled`, `forbidden` → verständlicher Satz, Karte bleibt offen
  - fremde Person → 403
- [ ] Umsetzen: `choice` mit `siteFormChoiceSchema` prüfen, `applyFormSuggestions`, dann `createFormatSite`. Rechte prüft weiter `createFormatSite` zum Zeitpunkt des Klicks.
- [ ] Commit `feat(sites): create the chosen design on the click`

### Task A3: Karten nach einer Rückfrage

**Files:** Modify `pipelineStateStore.ts` (`StoredRequestContext`), `chatGraphContractRouter.ts` (`suspendRequestContext`), `resumePipeline.ts`; Test in `resumePipeline*.vitest.ts`.

- [ ] Test zuerst: Zug eines Clients ohne `create_site_form` pausiert, `/resume` → `rendersConfirmAction('create_site_form')` ist `false`; mit Meldung `true`; ein gespeicherter Zustand ohne das Feld verhält sich wie heute.
- [ ] `confirmActions` und `confirmActionList` im gespeicherten Kontext mitführen und beim Fortsetzen setzen.
- [ ] Commit `fix(chat): remember which cards the client draws across a pause`

## B: Karte im Web (Nebenchat 2)

### Task B1: `SiteFormChoiceCard`

**Files:** Create `packages/chat/src/components/tool-ui/SiteFormChoiceCard.tsx`, `.vitest.tsx`, `packages/chat/src/context/SiteFormPreviewContext.tsx`; Modify `ConfirmActionCard.tsx`, `confirmActionStore.ts`, `lib/confirmAction.ts`, `types/messageMetadata.ts`, `buildRequestBody.ts`.

**Produces:** `SiteFormPreviewContext: ComponentType<{ proposal: SiteFormProposal; choice: SiteFormChoice }> | null`

- [ ] Tests zuerst:
  - drei Designs mit Namen und je einem Knopf („Klar verwenden“ …); Klick schickt `choice` mit den angehakten Ids
  - Vorschlag zeigt Feld, Wert und Herkunft („aus ‚Pressemitteilung Radweg‘, 12. Oktober“); nur `preselected` ist angehakt; An- und Abhaken ändert die Vorschau
  - „Alle bestätigen“ zählt und bestätigt diese Karte nicht
  - Zustände nach dem Neuladen: offen, angelegt mit „Im Editor öffnen“, verworfen, abgelaufen; eine kaputte `siteForm` verwirft nur die Karte
  - ohne Preview-Slot: Namen und Knöpfe ohne Bild
  - schreibgeschützter Chat: keine Knöpfe
  - axe ohne Befund; Häkchen sind echte Checkboxen in einer `fieldset`
- [ ] Layout: unter 640 px eine Karte je Zeile zum seitlichen Wischen mit sichtbarem Rand der nächsten, sonst drei nebeneinander. Kein Überlauf bei 320 px. „Wird angelegt“ über `useAnnouncement`.
- [ ] `buildRequestBody` meldet `create_site_form` nur auf `platform === 'web'`: Die App hat noch keine eigene Karte und keine Sites-Werkzeuge (Test für beide Plattformen).
- [ ] Commit `feat(chat): choose a site design on a card`

### Task B2: Echte Vorschau und Ergebniskarte

**Files:** Create `packages/sites/src/formats/FormProposalPreview.tsx`, `packages/sites/src/preview/CreatedSitePreview.tsx`, `apps/web/src/features/chat/SitePreviewSlots.tsx`; Modify `packages/sites/src/index.ts`, Einhängepunkt des Chats in `apps/web`, `packages/chat/src/components/tool-ui/SiteCreatorToolUI.tsx`, `GrueneratorToolUIs.tsx`.

- [ ] Tests zuerst: `FormProposalPreview` zeichnet mit `proposalSnapshot` den Namen der Person in 390 × 844; `site_anlegen` und `site_form_anlegen` mit Ergebnis zeigen Titel, Vorschau und „Im Editor öffnen“; ohne Zugriff oder nach dem Löschen bleibt die Zeile mit Link, kein Fehlerkasten.
- [ ] Beide lazy laden, der Chat-Chunk darf nicht wachsen: `pnpm build:web` vorher und nachher vergleichen (macht E3).
- [ ] Commit `feat(sites): show the real page on the chat's cards`

## C: Vorschläge und Funde (Nebenchat 3)

### Task C1: Aus eigenen Seiten

**Files:** Modify `apps/api/services/sites/siteFormSuggestions.ts`; Test `siteFormSuggestions.vitest.ts`.

- [ ] Tests zuerst:
  - nur Seiten mit `is_creator && group === null`, die drei zuletzt geänderten; fremde und Projektseiten nie
  - `preselected` nur, wenn der Wert im veröffentlichten Stand steht; aus einem Entwurf nicht angehakt
  - gleicher Wert aus zwei Seiten erscheint einmal; je Feld höchstens zwei Werte
  - ein Feld, das die Person genannt hat, bekommt keinen Vorschlag
  - `inProject` oder geteilter Chat (`isSharedThread`) → leere Liste, ohne Datenbankabfrage nach Seiten
  - Fehler beim Lesen → leere Liste, die Karte erscheint trotzdem
- [ ] Commit `feat(sites): suggest details from the person's own sites`

### Task C2: Funde aus alten Chats prüfen

- [ ] Tests zuerst:
  - der Wert steht wörtlich im Chat → Vorschlag mit Titel und Datum, nie angehakt
  - Telefonnummern werden ohne Leerzeichen, `/`, `-` und mit `+49`/`+43` = `0` verglichen; eine vertauschte Ziffer fällt durch
  - temporärer, gelöschter oder fremder Chat → fällt weg
  - `markIfFromPrivateThreads` läuft vor dem Lesen
  - keine Werte im Log
- [ ] Prüfen gegen die gespeicherten Nachrichten des Chats mit denselben Zugriffsbedingungen wie `getThreadRecallContext`, aber ohne dessen Kürzung auf 4.000 Zeichen. SQL als ein vollständiges Literal, damit `sqlPrepare.db.vitest.ts` es sieht.
- [ ] Commit `feat(sites): check details found in earlier chats`

## D: Website im Chat (Nebenchat 4)

### Task D1: Rezepte

**Files:** Create `packages/shared/src/agents/skills/website.md`, `linktree.md`, `visitenkarte-digital.md`, `apps/api/services/skills/siteRecipes.ts`; Modify `codeRecipes.ts`; Codegen `index.generated.ts`.

Frontmatter nach dem Vorbild `antragsgruen-seite.md`: `rolle: methode`, `audience: 'all'`, `recommendedTools`. Der Rumpf steht im Code, weil er Produktmechanik ist und keine Parteiinhalte trägt.

- [ ] Tests zuerst: alle drei Rezepte sind ohne Sites-Freischaltung nicht im Katalog; mit ihr ladbar; der Rumpf enthält für `de-AT` keine deutschen Gliederungsnamen; die im Rumpf genannten Werkzeuge gibt es.
- [ ] `website`: Ablauf aus „Verhalten“, drei Anlässe in einem Rezept (Kandidatur oder Mandat, Ortsgruppe oder Projekt, Kampagne), je mit den zwei wichtigsten Fragen. Dazu: eigene Angaben statt Beispieltext, keine erfundenen Positionen, nach dem Anlegen genau ein Vorschlag für den nächsten Schritt.
- [ ] `linktree`, `visitenkarte-digital`: je höchstens zehn Zeilen, denn die Karte führt.
- [ ] Commit `feat(sites): recipes for websites, link pages and cards`

### Task D2: Gewähltes Rezept macht seine Werkzeuge sichtbar

**Files:** Modify `catalogAssembly.ts` (`keepVisible`); Test `catalogAssembly.vitest.ts`.

- [ ] Test zuerst: gewähltes Rezept `website` und Text „Ich bin Kim aus Musterstadt“ → `site_anlegen` und `search_threads` sind ohne Lader sichtbar; ohne Rezept bleiben sie dahinter; das gilt auch im Folgeturn.
- [ ] Allgemein lösen: `recommendedToolsFor(gewähltes Rezept, isMounted)` in `keepVisible`, keine Sonderregel für Sites. Vorher messen, welche anderen Rezepte dadurch Werkzeuge sichtbar machen, und die Liste in den PR schreiben.
- [ ] Commit `feat(chat): keep the tools of a chosen recipe in reach`

### Task D3: `site_anlegen` auf den Stand des Eingabefelds

**Files:** Modify `siteCreateTool.ts`; Test `siteCreateTool.vitest.ts`.

- [ ] Tests zuerst: `foto: 'mediathek:<id>'` landet als `profile_image`, ein Stockbild wird abgelehnt; ohne `kopf` gilt `vollbild` wie in `CreateFlow`; PDF-Text aus einem Anhang reicht als Beschreibung; Abbrechen legt nichts an; vergebene Adresse nimmt die nächste freie.
- [ ] **Prüfen und festhalten:** Kommt ein im Chat angehängtes Foto als `mediathek:<id>` beim Werkzeug an? Wenn nicht, legt dieser Task es beim Anlegen über den vorhandenen Weg der Mediathek ab.
- [ ] Commit `feat(sites): build a website with a photo from the chat`

## E: Einstiege, Abbau, Prüfung (diese Session)

### Task E1: Zusammenführen und Einstiege

- [ ] A bis D mergen, Typecheck je Paket, Suiten contracts, sites, chat, api (`sites`, `chat/agents`, `agenticLoop`), nacheinander.
- [ ] `packages/shared/src/studio/formats.ts`: im Web öffnen die Kacheln `/chat?rezept=website|linktree|visitenkarte-digital`. In der App bleiben die Pfade, bis ihr Chat die Werkzeuge hat. Tests `formats.vitest.ts`, `formatGroups.vitest.ts`.
- [ ] Übersicht `/sites/erstellen/formate` bleibt und bekommt „Im Chat erstellen“.
- [ ] Commit `feat(sites): start sites from the chat`

### Task E2: Vergleich, dann Abbau

Erst messen, dann löschen.

- [ ] **Vergleich:** zehn erfundene Aufträge (6 DE, 2 AT, 2 Projekte) einmal über das Eingabefeld, einmal über den Chat. Bewertet werden: richtige Angaben, nichts erfunden, Themen getroffen, Zeit bis zum Entwurf, Zahl der Rückfragen. Ergebnis mit Links an Moritz.
- [ ] **Tor:** Abbau nur, wenn der Chat mindestens gleich gut ist und Moritz zustimmt.
- [ ] Danach `/sites/erstellen` im Web auf `/chat?rezept=website` umleiten (alte Links gelten weiter, `state` geht mit).
- [ ] **App-WebView prüfen:** Ausgelieferte Apps öffnen `/sites/erstellen` für immer. Läuft der Chat dort samt Karte und Editor, fällt `CreateFlow` mit `BuildPlan`, `PixelGame`, `revealDraft` und Tests ganz weg. Läuft er dort nicht, bleibt `CreateFlow` nur für `isEmbedded()`, mit Issue für den Rest.
- [ ] Reste des alten Creators entfernen: `siteCreateNote`, `makeSiteSketchTool`, `SiteSketchToolUI`, Sketch-Events, `CreatePreviewPage`. **Vorher** klären, ob eine ausgelieferte App den nativen Creator enthält; sein Code (`891b84b68c`) war am 16.12. in `master`. Wenn ja, bleiben `siteCreate` und `/vorschau` samt Werkzeug stehen, mit Ablaufdatum im Kommentar. Das Contract-Feld `siteCreate` bleibt in jedem Fall lesbar (F0).
- [ ] Commits je Schritt, `refactor(sites): …`

### Task E3: Prüfung im Dev-Bypass und Korrekturrunden

- [ ] Durchspielen, je hell/dunkel und 375/1280 px: Karte ohne Angaben; Karte mit Angaben; „In alten Chats suchen“ mit einem vorbereiteten Chat, der auch eine fremde Nummer enthält; „Ohne weitermachen“; Linktree mit und ohne Website mit Artikeln; Design genannt; danach „nimm doch das Plakat“; Website-Gespräch mit Foto und mit PDF; Projekt-Chat; Österreich; Neuladen in jedem Kartenzustand.
- [ ] Jedes Gespräch dreimal, weil die Rückfrage eine Modellentscheidung ist. Ziel: nie mehr als eine Rückfrage vor der Karte, nie Erfolg gemeldet, ohne dass etwas angelegt ist.
- [ ] `pnpm build:web`: Größe des Chat-Chunks vorher und nachher.
- [ ] Unabhängiges Review (Sonnet), Korrekturen, zweite Runde.
- [ ] Doku: `docs/CLAUDE-monorepo.md`, `docs/CLAUDE-chat.md`, `docs/CLAUDE-mcp.md`, `docs/CLAUDE-naming.md`.
- [ ] PR öffnen, wenn Moritz es sagt.

## Bewusst nicht dabei

- Native Karte in der App und Sites-Werkzeuge im App-Chat: eigener Schritt nach diesem PR, weil er einen Store-Build braucht.
- Auswahlkarte als MCP-Widget.
- Funde aus Dokumenten, Mails oder Kalendern.
- Bearbeitbare Felder in der Karte: Ändern geht per Satz oder im Editor.

## Offene Entscheidung für Moritz

Soll das Eingabefeld unter `/sites/erstellen` nach bestandenem Vergleich ganz weg (Plan) oder als Schnellweg bleiben?

**Deploy:** API vor Web. Hocuspocus ist nicht betroffen.
