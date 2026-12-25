# Notebook-Priorisierung Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Personen markieren Dateien in eigenen Notebooks als Hoch/Normal/Niedrig, LV-Admins dasselbe je Kategorie für ihr LV-Notebook; die Stufe sortiert Treffer um und steht im Prompt (Notebook-Seite und Chat).

**Architecture:** Stufe am Qdrant-Verknüpfungspunkt (eigene Notebooks) bzw. in einer Postgres-Tabelle je LV und `content_type`. `NotebookQAService` löst die Stufe je Treffer auf und setzt `priority` am `ExpandedChunkResult`; `filterAndSortResults` addiert einen kleinen Bonus nur in die Sortierung; ein gemeinsamer Helfer rendert die Markierung in alle Prompt-Pfade.

**Tech Stack:** Express 5 + ts-rest, Zod (`@gruenerator/contracts`), Drizzle + Raw-SQL-Migration, Qdrant, React 19 + TanStack Query + Radix (shadcn), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-notebook-priorisierung-design.md`

## Global Constraints

- Stufen-Enum exakt `['high', 'normal', 'low']`, exportiert als `notebookSourcePrioritySchema` + `type NotebookSourcePriority` aus `@gruenerator/contracts` (F0 ab Merge).
- `normal` wird nie gespeichert (fehlend = normal).
- Bonus: `high +0.02`, `normal 0`, `low −0.01`; wirkt **nur** in der Sortierung (`effective()`), nie im Schnitt `dense_similarity ?? similarity`.
- Prompt-Markierung: `[maßgeblich]` für high, `[nachrangig]` für low, normal ohne Markierung. Regeltext nur, wenn ≥ 1 markierte Quelle im Prompt steht: „Als [maßgeblich] markierte Quellen gehen bei Widersprüchen vor und werden zuerst zitiert; [nachrangig] markierte nur ergänzend.“
- UI-Texte: „Priorität“, „Hoch“ / „Normal“ / „Niedrig“, Abzeichen „Maßgeblich“ / „Nachrangig“; Reiter „Notebook“.
- LV-Priorität gilt nur für `{lvId}-system`-Sammlungen aus `LANDESVERBAENDE` (inkl. `oesterreich`), nicht für `parteitage-system`.
- TS: `import { type Foo }`, nie `undefined` als Wert, Typen aus Zod/Drizzle ableiten.
- Commits: Conventional Commits auf Englisch, Subject klein. Checks paketweise (`pnpm --filter … exec tsc --noEmit`, `npx vitest run <datei>`), nie `pnpm run ci`.
- Arbeit in einem Worktree auf Branch `feat/notebook-source-priority`; Spec und Plan werden im ersten Commit mit `git add -f` aufgenommen (`/docs/` ist gitignored).

## Review Focus

1. **Notebook speichern mit `replaceDocuments`** (`notebookCollectionsContractRouter.ts:920-935` löscht und legt alle Verknüpfungen neu an) — Prioritäten müssen erhalten bleiben. Test in Task 2.
2. **Dokument erneut hinzufügen** (`addDocumentsToCollection` upsertet denselben Punkt) — eine bestehende Priorität darf nicht verschwinden. Test in Task 2.
3. **Treffer ohne `content_type` in einem LV-Notebook** — gilt als normal, kein Fehler. Test in Task 4.
4. **Mehrfach-Suche über eigenes Notebook + LV-Notebook** — jeder Treffer bekommt die Stufe seiner eigenen Sammlung, keine Vermischung. Test in Task 4.
5. **LV-Admin von LV A schreibt für LV B** bzw. unbekannter `contentType` — 403 bzw. 400, nichts geschrieben. Test in Task 5.

---

### Task 1: Stufe im Contract und Bonus im Ranking

**Files:**
- Modify: `packages/contracts/src/schemas/notebookCollections.ts` (Enum + `priority` an `documentRecordSchema`)
- Create: `apps/api/services/search/priority.ts`
- Modify: `apps/api/services/search/types.ts` (`ExpandedChunkResult`, `ReferenceData`)
- Modify: `apps/api/services/search/SearchResultProcessor.ts` (`expandResultsToChunks`, `buildReferencesMap`, `filterAndSortResults`)
- Test: `apps/api/services/search/priority.vitest.ts`, `apps/api/services/search/SearchResultProcessor.vitest.ts`

**Interfaces:**
- Produces:
  - `notebookSourcePrioritySchema`, `type NotebookSourcePriority` (contracts)
  - `documentRecordSchema.priority: notebookSourcePrioritySchema.nullish()`
  - `priorityBoost(p: NotebookSourcePriority | null | undefined): number` in `priority.ts`, Konstanten `PRIORITY_BOOST_HIGH = 0.02`, `PRIORITY_BOOST_LOW = -0.01`
  - `ExpandedChunkResult.priority?: NotebookSourcePriority | null`, `ExpandedChunkResult.content_type?: string | null`
  - `ReferenceData.priority?: NotebookSourcePriority | null`

- [ ] **Step 1: Failing tests**
  - `priority.vitest.ts`: `priorityBoost('high') === 0.02`, `priorityBoost('low') === -0.01`, `priorityBoost('normal') === 0`, `priorityBoost(null) === 0`.
  - `SearchResultProcessor.vitest.ts`, `describe('filterAndSortResults priority')`:
    - `'high sorts above a slightly stronger normal hit'`: A `similarity 0.80, priority 'high'`, B `similarity 0.81` → Reihenfolge `[A, B]`.
    - `'priority never rescues a hit below the threshold'`: `similarity 0.34, priority 'high'`, threshold 0.35 → leer.
    - `'no priority keeps the old order'`: zwei Treffer ohne `priority` → Reihenfolge nach `similarity` wie bisher.
  - `'expandResultsToChunks carries content_type from top_chunks[0]'` und `'buildReferencesMap carries priority'`.
- [ ] **Step 2:** `cd apps/api && npx vitest run services/search/priority.vitest.ts services/search/SearchResultProcessor.vitest.ts` → FAIL.
- [ ] **Step 3: Implement.** `effective(r) = r.similarity + recencyBoost(...) + priorityBoost(r.priority)`; Filter unverändert. `expandResultsToChunks` setzt `content_type: r.top_chunks?.[0]?.content_type ?? null` an jedem expandierten Chunk; `buildReferencesMap` kopiert `priority`.
- [ ] **Step 4:** Tests erneut → PASS; `pnpm --filter @gruenerator/contracts exec tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(notebook): add source priority enum and ranking boost` (mit Spec + Plan per `git add -f`).

### Task 2: Priorität an Notebook-Verknüpfungen speichern

**Files:**
- Modify: `apps/api/database/services/NotebookQdrantHelper.ts` (`CollectionDocument`, `getCollectionDocuments`, `getCollectionDocumentsForCollections`, `addDocumentsToCollection`, neu `setDocumentPriority`)
- Modify: `apps/api/routes/notebook/notebookCollectionsContractRouter.ts` (`enrichNotebookCollection`, `replaceDocuments`-Zweig, neuer Handler)
- Modify: `packages/contracts/src/contracts/notebookCollectionsContract.ts` (Route `setDocumentPriority`)
- Test: `apps/api/routes/notebook/notebookCollectionsPriority.vitest.ts` (neu, Helper gemockt wie in bestehenden Router-Tests)

**Interfaces:**
- Consumes: `notebookSourcePrioritySchema` (Task 1)
- Produces:
  - `CollectionDocument.priority: NotebookSourcePriority | null`
  - `NotebookQdrantHelper.setDocumentPriority(collectionId: string, documentId: string, priority: NotebookSourcePriority): Promise<void>` — `setPayload` auf Punkt-Id `generateNumericId(\`${collectionId}_${documentId}\`)`; `normal` setzt `priority: null`.
  - Contract `PUT /api/auth/notebook-collections/:id/documents/:documentId/priority`, Body `{ priority: notebookSourcePrioritySchema }`, Antworten 200 `simpleSuccessMessageSchema`, 401/403/404/500 `notebookErrorResponseSchema`.

- [ ] **Step 1: Failing tests**
  - `'PUT priority requires notebook edit rights'`: `requireNotebookEdit` liefert 403 → 403, `setDocumentPriority` nicht gerufen.
  - `'PUT priority 404 when document not linked'`: `isDocumentInCollection` false → 404.
  - `'PUT priority writes high'` → `setDocumentPriority(cid, did, 'high')`.
  - `'replaceDocuments keeps existing priorities'`: vorher `[{document_id:'a', priority:'high'}]`, neu `['a','b']` → danach wird `'a'` wieder auf `'high'` gesetzt, `'b'` nicht.
  - `'addDocumentsToCollection does not clear an existing priority'` (Helper-Test): bereits verknüpftes Dokument wird übersprungen bzw. per `setPayload` ohne `priority` geschrieben — Implementierung wählt, Test prüft, dass `priority` danach noch `'high'` ist.
  - `'enrichNotebookCollection exposes priority per document'`.
- [ ] **Step 2:** `npx vitest run routes/notebook/notebookCollectionsPriority.vitest.ts` → FAIL.
- [ ] **Step 3: Implement.** Handler: `requireNotebookEdit` → `isDocumentInCollection` → `setDocumentPriority`. `getCollectionDocuments*` lesen `priority` aus dem Payload (`null` wenn fehlend). `replaceDocuments`: Prioritäten vor dem Löschen merken, nach dem Neuanlegen für verbliebene IDs zurückschreiben. `enrichNotebookCollection` setzt `priority` je Dokument aus `links`.
- [ ] **Step 4:** Tests → PASS; `pnpm --filter @gruenerator/api exec tsc --noEmit`; `npx vitest run services/trash/trashReaders.vitest.ts` (kein neuer ungefilterter Leser).
- [ ] **Step 5: Commit** `feat(notebook): store source priority on notebook links`.

### Task 3: LV-Kategorie-Prioritäten (Tabelle + Admin-Routen)

**Files:**
- Create: `apps/api/database/postgres/migrations/zz_20261210b_landesverband_category_priorities.sql`
- Modify: `apps/api/database/postgres/schema.sql`, `apps/api/database/schema/landesverbaende.ts`
- Create: `apps/api/services/landesverband/categoryPriorities.ts`
- Modify: `packages/contracts/src/contracts/landesverbandAdminContract.ts`, `apps/api/routes/admin/landesverbandAdminContractRouter.ts`
- Test: `apps/api/services/landesverband/categoryPriorities.vitest.ts`, Router-Test neben bestehenden des Routers

**Interfaces:**
- Consumes: `notebookSourcePrioritySchema` (Task 1), `facetValueCounts` aus `services/notebook/collectionFacets.ts`, `LANDESVERBAENDE` aus `@gruenerator/shared`
- Produces:
  - Tabelle `landesverband_category_priorities (landesverband_id TEXT REFERENCES landesverbaende(id) ON DELETE CASCADE, content_type TEXT, priority TEXT CHECK (priority IN ('high','low')), updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (landesverband_id, content_type))`; Drizzle `landesverbandCategoryPriorities` + `InferSelectModel`.
  - `getCategoryPriorityMap(lvId: string): Promise<Map<string, NotebookSourcePriority>>`
  - `listCategoryPriorities(lvId: string): Promise<Array<{ contentType: string; documentCount: number; priority: NotebookSourcePriority }>>` — Kategorien aus `facetValueCounts` auf `{lvId}-system` (mit dessen `defaultFilter`), Stufe aus der Tabelle, sonst `normal`.
  - `setCategoryPriority(lvId: string, contentType: string, priority: NotebookSourcePriority, userId: string): Promise<void>` — `normal` löscht die Zeile.
  - `lvIdForSystemCollection(collectionId: string): string | null` — über `LANDESVERBAENDE` (`{id}-system`), `null` für alles andere inkl. `parteitage-system`.
  - Contract `GET …/landesverband/:landesverbandId/category-priorities`, `PUT …/category-priorities/:contentType` Body `{ priority }`; 400 bei unbekanntem `contentType`.

- [ ] **Step 1: Failing tests**
  - `'lvIdForSystemCollection maps berlin-system to berlin'`, `'… oesterreich-system to oesterreich'`, `'… parteitage-system to null'`.
  - `'setCategoryPriority normal deletes the row'`.
  - Router: `'PUT returns 403 for admin of another LV'`, `'PUT returns 400 for unknown contentType'`, `'GET lists categories with counts and stored priority'`.
- [ ] **Step 2:** Tests → FAIL.
- [ ] **Step 3: Implement.** Handler-Muster der Datei: erste Zeile `requireLandesverbandAdmin(authedUser.id, landesverbandId, authedUser.email)`, `landesverbandId` nur aus `args.params`, jede Query mit `WHERE landesverband_id = $1`. Migration ohne `BEGIN/COMMIT`, `CREATE TABLE IF NOT EXISTS`.
- [ ] **Step 4:** Tests → PASS; `npx vitest run database/postgres/migrations.db.vitest.ts sqlPrepare.db.vitest.ts` (lokales Postgres), `tsc --noEmit` für api + contracts.
- [ ] **Step 5: Commit** `feat(landesverband): category priorities for lv notebooks`.

### Task 4: Stufe in der Notebook-Suche auflösen und in die Prompts bringen

**Files:**
- Create: `apps/api/services/notebook/resolvePriorities.ts`
- Modify: `apps/api/services/notebook/NotebookQAService.ts` (alle vier Stellen vor `filterAndSortResults`/`selectAcrossQueryGroups`: heute `:246`, `:462`, `:718`, `:884`; `_generateDraft`; Fast-Mode-Kontext)
- Modify: `apps/api/services/search/contextSummary.ts` (`buildContextSummary`)
- Test: `apps/api/services/notebook/resolvePriorities.vitest.ts`, `apps/api/services/search/contextSummary.vitest.ts`

**Interfaces:**
- Consumes: Task 1–3 (`CollectionDocument.priority`, `getCollectionDocumentsForCollections`, `getCategoryPriorityMap`, `lvIdForSystemCollection`)
- Produces:
  - `applyPriorities(results: ExpandedChunkResult[], deps: { userLinks: (collectionIds: string[]) => Promise<Array<CollectionDocument & { collection_id: string }>>; lvMap: (lvId: string) => Promise<Map<string, NotebookSourcePriority>> }): Promise<ExpandedChunkResult[]>` — setzt `priority` je Treffer nach `collection_id`: eigene Sammlung → Link-Priorität per `document_id`; LV-System-Sammlung → `lvMap(lvId).get(content_type)`; sonst unverändert. Ein Lesefehler loggt und lässt die Treffer ohne Stufe (nie die Antwort abbrechen).
  - `sourcePriorityPart(ref: { priority?: NotebookSourcePriority | null }): string` in `contextSummary.ts` → `'[maßgeblich] '`, `'[nachrangig] '` oder `''`.
  - `PRIORITY_RULE: string` (Regeltext aus Global Constraints) und `hasMarkedSources(refs: Iterable<{ priority?: … }>): boolean` in `contextSummary.ts`.

- [ ] **Step 1: Failing tests**
  - `'own notebook hit gets its link priority'`.
  - `'lv hit gets category priority by content_type'`.
  - `'lv hit without content_type stays normal'` (Review Focus 3).
  - `'multi search resolves each hit by its own collection'` (Review Focus 4): Dokument `d1` in eigenem Notebook `n1` (high) und Treffer aus `berlin-system` mit `content_type 'presse'` (low) → `[high, low]`.
  - `'lookup failure leaves results unprioritized'`.
  - `contextSummary`: `'buildContextSummary prefixes [maßgeblich]'`; `'no marked source → no rule'` / `'marked source → rule appended'` (über `hasMarkedSources`).
- [ ] **Step 2:** Tests → FAIL.
- [ ] **Step 3: Implement.** `applyPriorities` vor jedem Sortieraufruf einhängen; die Markierung via `sourcePriorityPart` vor dem Titel in `buildContextSummary`, `_generateDraft` und dem Fast-Mode-Kontext; `PRIORITY_RULE` an den System-Prompt anhängen, wenn `hasMarkedSources(referencesMap)` (in `getSearchContext` für `SearchContext.systemPrompt` und in `_generateDraft`). Die Markierung steht im Quellen-Label, nicht im zitierfähigen Text.
- [ ] **Step 4:** Tests → PASS; `npx vitest run services/notebook/ services/search/` einzeln je berührter Datei; `tsc --noEmit` api.
- [ ] **Step 5: Commit** `feat(notebook): resolve source priority and mark it in answer prompts`.

### Task 5: Stufe im Chat sichtbar machen

**Files:**
- Modify: `apps/api/routes/chat/agents/directSearchExecutors.ts` (`DirectSearchResult.results[].priority?`)
- Modify: `apps/api/routes/chat/agents/notebookCollectionSearch.ts` (Stufe aus `sortedResults` übernehmen)
- Modify: `apps/api/routes/chat/agents/toolCatalog.ts` (Mapping auf `SearchResult`)
- Modify: `apps/api/routes/chat/services/agenticLoop/sourceRegistry.ts` (`snippetLine`: Markierung vor dem Titel)
- Modify: Chat-Loop-Systemprompt (die Stelle, an der der Loop seine Regeln zusammensetzt; `PRIORITY_RULE` aus Task 4 nur, wenn ein registrierter Treffer des Turns markiert ist)
- Test: `sourceRegistry.vitest.ts`, `notebookCollectionSearch.vitest.ts`

**Interfaces:**
- Consumes: `sourcePriorityPart`, `PRIORITY_RULE`, `hasMarkedSources` (Task 4)
- Produces: `SearchResult.priority?: NotebookSourcePriority | null`

- [ ] **Step 1: Failing tests**
  - `'snippetLine prefixes [maßgeblich] for a high source'`, `'normal source line unchanged'` (bestehender Snapshot bleibt).
  - `'searchCollectionAsNotebook carries priority into results'`.
  - Das Werkzeug `notebook` (eigene Notebooks) läuft über `askSingleCollection` und ist mit Task 4 abgedeckt — kein eigener Test nötig.
- [ ] **Step 2:** Tests → FAIL.
- [ ] **Step 3: Implement** wie in Files beschrieben.
- [ ] **Step 4:** Tests → PASS; Golden-Tests `routes/chat/__integration__` lokal (keine Änderung ohne markierte Quelle); `tsc --noEmit` api.
- [ ] **Step 5: Commit** `feat(chat): show notebook source priority to the chat model`.

### Task 6: UI — Priorität in der Quellenliste

**Files:**
- Modify: `apps/web/src/features/notebook/components/hub/SourceTable.tsx` (Abzeichen; `RowAction` um Untermenü erweitern oder eigenes Untermenü-Element)
- Modify: `apps/web/src/features/notebook/components/hub/UploadPanel.tsx`, `DocsPanel.tsx` (Aktion „Priorität“ an alle Zeilen, Mutation)
- Create: `apps/web/src/features/notebook/hooks/useSetSourcePriority.ts` (contracts client, optimistisch, Fehler-Toast)
- Test: `apps/web/src/features/notebook/components/hub/SourceTable.vitest.tsx`

**Interfaces:**
- Consumes: Contract-Route aus Task 2, `documentRecordSchema.priority`
- Produces: `useSetSourcePriority(collectionId: string): { mutate(input: { documentId: string; priority: NotebookSourcePriority }): void }`

- [ ] **Step 1: Failing tests** (RTL + axe)
  - `'shows Maßgeblich badge for high'`, `'shows no badge for normal'`.
  - `'priority submenu checks the current level and calls onSetPriority'` (`role="menuitemradio"`, `aria-checked`).
  - `'axe: no violations with badge and open submenu'`.
- [ ] **Step 2:** `cd apps/web && npx vitest run src/features/notebook/components/hub/SourceTable.vitest.tsx` → FAIL.
- [ ] **Step 3: Implement** mit shadcn `DropdownMenuSub` + `DropdownMenuRadioGroup`; Stufe gilt für alle Quelltypen; nur sichtbar, wenn die Person Quellen bearbeiten darf (dieselbe Bedingung wie „Entfernen“).
- [ ] **Step 4:** Tests → PASS; `pnpm --filter @gruenerator/web exec tsc --noEmit`; `npx eslint` auf die Dateien.
- [ ] **Step 5: Commit** `feat(web): set notebook source priority from the source table`.

### Task 7: UI — Reiter „Notebook“ für LV-Admins

**Files:**
- Modify: `apps/web/src/features/landesverband-admin/LandesverbandAdminPage.tsx` (Reiter „Notebook“)
- Create: `apps/web/src/features/landesverband-admin/CategoryPrioritiesTab.tsx`
- Modify: `apps/web/src/hooks/useLandesverbandAdminTyped.ts` (Query + Mutation)
- Test: `apps/web/src/features/landesverband-admin/CategoryPrioritiesTab.vitest.tsx` (MSW)

**Interfaces:**
- Consumes: Contract-Routen aus Task 3

- [ ] **Step 1: Failing tests**
  - `'lists categories with document count and current level'` (MSW: `[{contentType:'beschluss', documentCount:412, priority:'high'}]`).
  - `'changing a level sends PUT with the contentType'`.
  - `'error response shows a toast and restores the previous level'`.
  - `'axe: radiogroup per category has an accessible name'`.
- [ ] **Step 2:** Tests → FAIL.
- [ ] **Step 3: Implement.** Überschrift „Notebook · {LV-Name}“, Untertitel „Welche Quellen sollen in Antworten vorgehen?“, je Zeile Kategorie, „{n} Dok.“, Radiogruppe Hoch/Normal/Niedrig; LV aus dem `LandesverbandSwitcher`.
- [ ] **Step 4:** Tests → PASS; `tsc --noEmit` web; eslint.
- [ ] **Step 5: Commit** `feat(web): lv admins prioritize notebook categories`.

### Task 8: Messen, Doku, Dev-Bypass-Test, PR

**Files:**
- Create: `apps/api/evals/answer/` — Fälle „Wahlprogramm hoch vs. widersprechende PM“ und „Frage außerhalb des Wahlprogramms“
- Modify: `CLAUDE.md` (Sprachregelungen: „Priorität“ / „Maßgeblich“ / „Nachrangig“)

- [ ] **Step 1:** Antwort-Eval vor (master) und nach dem Branch fahren; Ergebnis als `answer-eval-2026-12-xx-priority.md` ablegen. Erwartung: im Widerspruchsfall stützt sich die Antwort auf das Wahlprogramm; im Außerhalb-Fall zitiert sie es nicht. Wenn nicht: Bonus/Regel anpassen, erneut messen.
- [ ] **Step 2:** Dev-Bypass: Notebook mit Wahlprogramm + PM anlegen, „Hoch“ setzen, Frage auf der Notebook-Seite und per `@Notebook` im Chat stellen; LV-Reiter mit Store-Patch öffnen und eine Kategorie setzen. Screenshots für den PR.
- [ ] **Step 3:** `pnpm check:internal && pnpm check:overlays`, dann typecheck/lint/test/format einzeln, gefiltert auf api, web, contracts.
- [ ] **Step 4: Commit + PR** (Englisch, ein PR für den ganzen Plan).
