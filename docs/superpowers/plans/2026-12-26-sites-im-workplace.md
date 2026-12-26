# Websites im Workplace: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Übersicht `/sites` entfällt; Websites stehen in „Deine Inhalte“ des Workplace, Chatbots im Filter „Websites“.

**Architecture:** `GET /api/content/mediathek` liefert mit `sites=1` die neue Art `site`; die Ids kommen aus `listSitesFor`, die SQL-Union sortiert und blättert. Das Web zeichnet die Art mit der vorhandenen `SiteTile` (nachgeladen) und leitet `/sites` auf `/workplace?typ=site` um.

**Tech Stack:** Zod/ts-rest, PostgreSQL, React 19, TanStack Query, React Router, Vitest, MSW, Playwright.

**Spec:** [2026-12-26-sites-im-workplace-design.md](../specs/2026-12-26-sites-im-workplace-design.md)

## Global Constraints

- Gelesen gegen `origin/master` `1f85a91b32`. Eigener Worktree von `origin/master`, Branch `feat/sites-in-workplace`; nichts im Haupt-Checkout.
- Ein PR gegen `master`, die Aufgaben als Commits. Commits und PR auf Englisch, Oberfläche und Doku auf Deutsch, keine Attributionszeilen.
- Filterwert `site`, Beschriftung „Websites“. Im Fließtext „Website“, nie „Webseite“.
- Pfade unter `/sites/…`, Registry-Id `sites` und Such-Id `tool-sites` bleiben.
- Ohne `sites=1` ändert sich die Antwort der API nicht.
- Chatbots nur bei `typ=site`.
- `apps/mobile` behält sein Verhalten; geändert werden dort nur Typen.
- Checks nacheinander und paketweise, nie `pnpm run ci`. DB-Tests nie gegen die Dev-Datenbank.

## Review Focus

1. Website auf der Karte umbenennen oder löschen: Die Workplace-Liste zieht nach (Aufgabe 3).
2. Nicht freigeschaltete Person öffnet `/workplace?typ=site`: Sie sieht „Alle“, keinen leeren Filter (Aufgabe 4).
3. Ausgelieferte App fragt ohne `sites=1`: keine `site`-Einträge, `listSitesFor` läuft nicht (Aufgabe 1).
4. „Zurück“ auf der Chatbot-Seite in der App-WebView: verlässt die WebView (Aufgabe 3).
5. Angeheftetes „Sites“ in der Seitenleiste: bleibt auflösbar (Aufgabe 5).

---

### Task 1: API liefert Websites in der Mediathek

**Files:**
- Modify: `packages/contracts/src/schemas/content.ts` (`mediathekFilterSchema`, `mediathekItemSchema`, `mediathekQuerySchema`)
- Modify: `apps/api/routes/content/mediathekQueries.ts`
- Modify: `packages/shared/src/media-library/mediathek.ts`, `packages/shared/src/media-library/index.ts`
- Modify: `apps/mobile/hooks/useMediathek.ts`, `apps/mobile/hooks/mediathekItems.ts`, `apps/mobile/components/studio/LibrarySection.tsx` (nur Typen)
- Test: `apps/api/routes/content/mediathekQueries.vitest.ts`, `mediathekQueries.db.vitest.ts`, `packages/shared/src/media-library/mediathek.vitest.ts`

**Interfaces:**
- Consumes: `listSitesFor(userId): Promise<SiteListItem[]>` und `publicSiteOrigin(): string | null` (`services/sites/siteService.ts`), `isUserSitesEntitled(userId): Promise<boolean>` (`services/user/sitesEntitlement.ts`)
- Produces:
  - `mediathekSiteItemSchema = siteListItemSchema.extend({ kind: z.literal('site'), public_origin: z.string().nullable() })`, Typ `MediathekSiteItem`
  - `mediathekFilterSchema` mit `'site'`; `mediathekQuerySchema` mit `sites: z.enum(['1']).optional()`
  - Shared: `type EditableMediathekItem = Exclude<MediathekItem, { kind: 'site' }>`; `MediathekQuery` bekommt `sites?: boolean`

- [ ] **Step 1: Unit-Tests schreiben.** `vi.hoisted`-Mocks für `listSitesFor`, `publicSiteOrigin` (`'https://grsites.de'`) und `isUserSitesEntitled`, neuer Block `listMediathek with sites=1`:

```ts
it('leaves sites out, and unread, unless the client asks for them', async () => {
  await listMediathek('u1', { typ: 'all', office: '1' });
  expect(pageSql()).not.toContain("SELECT 'site'");
  expect(m.listSitesFor).not.toHaveBeenCalled();
});
it('gives an account without Sites none', async () => {
  m.entitled.mockResolvedValue(false);
  await listMediathek('u1', { typ: 'site', sites: '1' });
  expect(m.listSitesFor).not.toHaveBeenCalled();
});
it('returns the sites listSitesFor allows, in page order', async () => {
  // page: site s1, media m1; listSitesFor: [site('s1')]
  const result = await listMediathek('u1', { sites: '1' });
  expect(mediathekResponseSchema.safeParse(result).success).toBe(true);
  expect(result.items.map((i) => `${i.kind}:${i.id}`)).toEqual(['site:s1', 'media:m1']);
  expect(result.items[0]).toMatchObject({ public_origin: 'https://grsites.de', role: 'admin' });
});
it('does not read sites for another filter or a format', async () => {
  await listMediathek('u1', { typ: 'doc', sites: '1' });
  await listMediathek('u1', { format: 'story-portrait', sites: '1' });
  expect(m.listSitesFor).not.toHaveBeenCalled();
});
```

- [ ] **Step 2:** `pnpm --filter @gruenerator/api exec vitest run routes/content/mediathekQueries.vitest.ts` → neue Fälle FAIL.
- [ ] **Step 3: Vertrag erweitern** wie unter Produces. Der Kommentar an `sites` nennt den Grund: Ausgelieferte Apps kennen die Art nicht.
- [ ] **Step 4: Abfrage erweitern.** `FILTER_WHERE.site = "kind = 'site'"`. Websites lesen, wenn `sites === '1'`, `typ` `all` oder `site` ist, kein `format` gesetzt ist und die Freischaltung vorliegt. Der Arm kommt nach dem Office-Arm und nur bei mindestens einer Id; fertige Einträge kommen aus dem Ergebnis von `listSitesFor`, ohne zweite Abfrage:

```sql
UNION ALL
SELECT 'site', us.id::text, COALESCE(us.updated_at, us.created_at), us.site_title,
       us.subdomain, NULL, NULL, NULL, NULL
FROM user_sites us
WHERE us.deleted_at IS NULL AND us.id = ANY($n::uuid[])
```

- [ ] **Step 5: DB-Test ergänzen** (Mocks für Entitlement und `listSitesFor`, dazu eine echte und eine getrashte `user_sites`-Zeile): `typ=site` liefert nur die lebende, `search` findet sie über Titel und über `subdomain`, `sites=1` neben `office=1` zählt sie in `total`. Lokal nur mit leerer Wegwerf-Datenbank in `MIGRATIONS_TEST_DATABASE_URL`, sonst entscheidet der CI-Job „Tests“.
- [ ] **Step 6: Shared.** Test: `fetchMediathekPage({ ...query, search: '', sites: true }, 0, 50)` sendet `sites: '1'`; ohne das Feld fehlt der Schlüssel. Danach umsetzen. `MediathekItemRef`, `duplicateMediathekItem` und `renameMediathekItem` auf `EditableMediathekItem` umstellen: Websites laufen über die Sites-API.
- [ ] **Step 7: Mobile-Typen.** `useMediathek` filtert `kind === 'site'` heraus und gibt `EditableMediathekItem[]` zurück; `toLibraryCard`, `mediathekEntryKey` und `LibrarySection` nehmen diesen Typ.
- [ ] **Step 8:** Tests aus Step 2 und `pnpm --filter @gruenerator/shared exec vitest run src/media-library/mediathek.vitest.ts` → PASS. `tsc --noEmit` nacheinander für `contracts`, `shared`, `api`, `mobile` → ohne Fehler. `web` wird erst mit Aufgabe 4 grün.
- [ ] **Step 9: Commit** `feat(content): list websites in the mediathek with sites=1`

### Task 2: Höchstzahl im Creator

**Files:**
- Modify: `packages/sites/src/create/CreateFlow.tsx`
- Test: `packages/sites/src/create/CreateFlow.vitest.tsx`

**Interfaces:** Consumes: vorhandene `personalFull`, `adminProjects`. Produces: nichts für andere Aufgaben.

- [ ] **Step 1: Tests schreiben** (25 eigene Einträge in `m.sites`):

```ts
it('says the limit is reached before anything is sent', async () => {
  // m.projects = []
  expect(screen.getByText('Du hast die Höchstzahl an Websites erreicht. Lösche eine, um eine neue anzulegen.')).toBeInTheDocument();
  // nach Texteingabe:
  expect(screen.getByRole('button', { name: 'Absenden' })).toBeDisabled();
});
it('stays open at the limit for someone who administers a project', …) // Hinweis fehlt, Absenden aktiv
it('says nothing while the projects are loading', …)                    // data undefined → Hinweis fehlt
```

- [ ] **Step 2:** `pnpm --filter @gruenerator/sites exec vitest run src/create/CreateFlow.vitest.tsx` → FAIL.
- [ ] **Step 3: Umsetzen.** `limitReached = personalFull && projects.data !== undefined && adminProjects.length === 0`; `canSubmit` verlangt `!limitReached`; Hinweis über dem Eingabefeld, nur in Phase `empty`.
- [ ] **Step 4:** Test → PASS.
- [ ] **Step 5: Commit** `feat(sites): say in the creator when the website limit is reached`

### Task 3: Sites-Paket ohne eigene Übersicht

**Files:**
- Modify: `packages/sites/src/SitesContext.tsx`, `src/index.ts`, `src/hooks/useSite.ts`, `src/pages/ChatbotPage.tsx`
- Modify: `apps/web/src/features/sites/SitesProviderWeb.tsx`, `SitesEditPage.tsx`
- Create: `packages/sites/src/chatbots/ChatbotsSection.vitest.tsx`, `packages/sites/src/pages/ChatbotPage.vitest.tsx`
- Test: `packages/sites/src/hooks/useSite.vitest.tsx` (Mutationen)

**Interfaces:**
- Consumes: `MEDIATHEK_QUERY_KEY` aus `@gruenerator/shared/media-library`
- Produces: `SitesProviderProps.overviewPath: string` (Pflicht), daraus `useSitesPaths().overview`; Exporte `SiteTile` und `ChatbotsSection`; `ChatbotPage({ slug, onExit?: () => void })`

- [ ] **Step 1: Tests schreiben:**

```ts
it.each(['renameSite', 'deleteSite', 'duplicateSite', 'togglePublish', 'createSite'])(
  '%s refreshes the Workplace list', …) // invalidateQueries mit { queryKey: MEDIATHEK_QUERY_KEY }
it('leaves through onExit where the host gives one', …) // „Zurück zu deinen Websites“ ruft onExit, kein navigate
it('goes to the overview path without onExit', …)       // Link zeigt auf /workplace?typ=site
```

  Aus `SitesOverviewPage.vitest.tsx` die Chatbot-Fälle (Liste, Anlegen, geschlossen, voll) nach `ChatbotsSection.vitest.tsx` umziehen.

- [ ] **Step 2:** Tests laufen lassen → FAIL.
- [ ] **Step 3: Umsetzen.** Alle Mutationen, die `SITE_LIST_KEY` oder `SITES_QUERY_KEY` erneuern, erneuern auch `MEDIATHEK_QUERY_KEY`, über einen gemeinsamen Helfer in `useSiteMutations`. `SitesProviderWeb` übergibt `overviewPath="/workplace?typ=site"`. `SitesEditPage` gibt `ChatbotPage` nur bei `isEmbedded()` `onExit={back}`; alle drei Rückwege der Seite (Link, nicht gefunden, nach dem Löschen) nutzen ihn.
- [ ] **Step 4:** `pnpm --filter @gruenerator/sites exec vitest run` → PASS. Bricht ein Test, weil er `@gruenerator/shared/media-library` ersetzt, dort `MEDIATHEK_QUERY_KEY` ergänzen.
- [ ] **Step 5: Commit** `refactor(sites): let the host name the overview and refresh the workplace list`

### Task 4: Workplace zeigt Websites und Chatbots

**Files:**
- Create: `apps/web/src/features/sites/SiteLibraryCard.tsx`, `apps/web/src/features/sites/SiteChatbots.tsx`
- Modify: `apps/web/src/features/studio/WorkplacePage.tsx`, `apps/web/src/features/studio/useEntryActions.tsx`
- Modify: `apps/web/src/features/media-library/hooks/useMediathek.ts`, `hooks/useMediaLibraryFilters.ts`, `components/MediaToolbar.tsx`, `components/LinkedEntryCard.tsx`
- Modify: `packages/shared/src/studio/formats.ts` (Kachel `website`: `path: '/sites/erstellen'`)
- Test: `WorkplacePage.vitest.tsx`, `formatGroups.vitest.ts`

**Interfaces:**
- Consumes: `MediathekSiteItem`, `EditableMediathekItem` (Aufgabe 1); `SiteTile`, `ChatbotsSection` (Aufgabe 3); `useCanSeeSites()`
- Produces: Default-Exporte `SiteLibraryCard({ entry }: { entry: MediathekSiteItem })` und `SiteChatbots()`, beide in `SitesProviderWeb`, beide per `React.lazy` geladen

- [ ] **Step 1: Tests in `WorkplacePage.vitest.tsx`** (Freischaltung über `useAuthStore`, MSW für `/api/sites` und Chatbots; Pfade aus dem Sites-Contract):

```ts
it('asks for sites and shows one as a card that opens its editor', …)
  // listQueries[0].get('sites') === '1'; Link „Anna bearbeiten“ → /sites/anna
it('offers the filter „Websites“ only to unlocked accounts', …)
it('treats ?typ=site as „Alle“ for an account without Sites', …)      // listQueries[0].get('typ') === 'all'
it('shows the Chatbots only in the filter „Websites“', …)             // ?typ=site: Region „Chatbots“; ohne: keine
it('offers to create a website when there is none', …)                // „Noch keine Website“, Link „Website erstellen“ → /sites/erstellen
it('says „Nichts gefunden“ for a search without a match', …)          // ?typ=site plus Suche
it('has no axe violations with a site and its Chatbots', …)
```

  In `formatGroups.vitest.ts`: `Website: '/sites/erstellen'`.

- [ ] **Step 2:** `pnpm --filter @gruenerator/web exec vitest run src/features/studio` → FAIL.
- [ ] **Step 3: Daten.** `useMediathek` schickt immer `sites: true` (der Server entscheidet). `TRASH_KIND.site = 'user_site'`; `remove`, `rename` und `duplicate` nehmen keine `site`-Einträge an. `useMediaLibraryFilters` macht aus `site` ohne `useCanSeeSites()` ein `all`. `MediaToolbar` ergänzt `{ id: 'site', label: 'Websites' }` nach „Boards“, nur bei Freischaltung; `STUDIO_LIBRARY_FILTERS` bleibt unberührt.
- [ ] **Step 4: Karte und Chatbots.** `SiteLibraryCard` reicht `href=/sites/<subdomain>`, `publicOrigin=entry.public_origin`, `projectName=entry.group?.name ?? null` und die Locale der Person an `SiteTile`. Suspense-Fallback der Karte ist ein `GallerySkeleton` mit `count={1}`, der der Chatbots `null`. `SiteChatbots` steht nach „Mehr laden“ und nur bei `filters.type === 'site'`, auch bei leerer Liste.
- [ ] **Step 5: Leerzustand.** Bei `typ=site` ohne Suchtext Titel „Noch keine Website“, Hinweis „Erstelle eine Website für deine Kandidatur oder dein Projekt.“, Knopf „Website erstellen“. `isFiltered` ist hier bereits wahr, der Fall steht also davor.
- [ ] **Step 6:** Tests aus Step 2 → PASS; `tsc --noEmit` für `shared` und `web` → ohne Fehler.
- [ ] **Step 7: Commit** `feat(workplace): show websites and their chatbots in the library`

### Task 5: `/sites` leitet weiter, alte Übersicht und Einstiege fallen weg

**Files:**
- Delete: `packages/sites/src/pages/SitesOverviewPage.tsx`, `SitesOverviewPage.vitest.tsx`, `packages/sites/src/components/SitesSearch.tsx`
- Modify: `packages/sites/src/index.ts`, `apps/web/src/features/sites/SitesEditPage.tsx`, `apps/web/src/config/routes.ts`
- Modify: `apps/web/src/config/toolRegistry.ts`, `workplaceToolsConfig.ts`, `sidebarFavouritesConfig.ts`, `apps/web/src/components/layout/Header/menuData.tsx`, `Sidebar/Sidebar.tsx`, `Sidebar/SidebarMoreMenu.tsx`, `features/global-search/featureIndex.ts`
- Modify: `apps/web/src/components/utils/liveRegions.vitest.ts` (Eintrag der gelöschten Seite)
- Test: `routes.vitest.ts`, `sitesRoute.vitest.tsx`, `sidebarFavouritesConfig.vitest.ts`, `toolRegistry.vitest.ts`, `featureIndex.vitest.ts`, `tests/e2e/sites.spec.ts`, `tests/e2e/a11yRoutes.ts`, `tests/e2e/a11y.spec.ts`, `tests/e2e/fixtures/apiFixtures.ts`

**Interfaces:** Consumes: Workplace-Filter aus Aufgabe 4. Produces: nichts.

- [ ] **Step 1: Tests anpassen:**

```ts
// sitesRoute.vitest.tsx
it('sends an unlocked account to the Workplace, filtered to websites', …) // /workplace?typ=site
it('shows the not-found page when the account is not unlocked', …)        // bleibt
// sidebarFavouritesConfig.vitest.ts
expect(ids).toEqual(['canvas', 'projekte', 'marktplatz', 'briefing', 'admin']);
it('keeps an old Sites pin resolvable', () =>
  expect(getFavouriteItemsById(['sites'], 'production')[0]?.path).toBe('/sites'));
// featureIndex.vitest.ts: genau ein Treffer mit Pfad /sites, nur bei canSeeSites
```

- [ ] **Step 2:** Betroffene Dateien mit `vitest run` → FAIL.
- [ ] **Step 3: Route.** `workplaceOfType` nimmt auch `'site'`; die Route `/sites` bekommt `withSitesGate` um diese Weiterleitung. `/sites/login`, `/sites/demo` und `/sites/edit` bleiben. `SitesEditPage` verliert den Zweig ohne `handle`.
- [ ] **Step 4: Einstiege.** `tile` von `sites` in der Registry und den Eintrag in `WORKPLACE_TOOLS` entfernen, `sites` aus `MORE_MENU_IDS` und `getDirectMenuItems`, dazu nur die dadurch ungenutzten Parameter `canSeeSites`. In `MORE_ONLY_ITEMS` kommt `sites` über `toolLink('sites')`, damit alte Pins auflösbar bleiben. Suche und ihr Gate bleiben.
- [ ] **Step 5: E2E.** `sites.spec.ts`: Der Anlege-Ablauf startet auf `/sites/erstellen`, der Editor-Ablauf öffnet `/sites`, erwartet `/workplace?typ=site` und klickt die Karte. `a11yRoutes.ts`: `/sites` wird `weiter('/sites')`, statt der alten Messung kommt `{ muster: '/workplace', url: '/workplace?typ=site', inhalt: 'Prüf-Site', admin: true }` dazu. Der Block „Weiterleitungen“ in `a11y.spec.ts` läuft heute ohne Freischaltung; `/sites` und `/sites/login|demo|edit` blieben dort auf der Nicht-gefunden-Seite stehen. Er braucht ein Konto, das Sites sieht. `mediathekResponse` bekommt die Website `Prüf-Site`; den Kommentar an `eigeneSites` anpassen.
- [ ] **Step 6:** Unit-Tests → PASS. In `apps/web`: `VITE_E2E_AUTH_BYPASS=true pnpm exec playwright test sites.spec.ts` danach `a11y.spec.ts -g "workplace|Weiterleitungen"` → PASS.
- [ ] **Step 7: Commit** `feat(sites): replace the overview with the workplace filter`

### Task 6: Doku, generierte Dateien, Abnahme

**Files:**
- Modify: `documentation/docs/guides/texte-dokumente/kandidatur-website-veroeffentlichen.md`, `docs/CLAUDE-naming.md` (Eintrag „Sites“), `docs/CLAUDE-monorepo.md` (Abschnitt `packages/sites`)
- Regenerate: `documentation/src/generated/tools.json`, `ui-labels.json`, `apps/api/services/docs/docsIndex.generated.ts`

- [ ] **Step 1: Texte.** Anleitung: Eine neue Website beginnt im Workplace mit der Kachel „Website“, bestehende stehen unter „Deine Inhalte“ mit dem Filter „Websites“, Chatbots darunter. Interne Doku: „Übersicht im Workplace, `/workplace?typ=site`; Editor unter `/sites/<name>`“. `docs/` ist gitignored, neue Dateien dort brauchen `git add -f`.
- [ ] **Step 2: Generieren und prüfen.** In `documentation`: `tools:generate`, `labels:generate`, `docs:index`, danach alle `*:check`-Skripte → ohne Abweichung.
- [ ] **Step 3: Checks nacheinander.** `pnpm check:internal`, `check:overlays`, `check:lookbehind`, dann `typecheck`, `lint` und `test` mit `--filter` für `contracts`, `shared`, `sites`, `web`, `api`, `mobile`, zuletzt `pnpm format:check` → grün.
- [ ] **Step 4: Von Hand im Dev-Bypass**, je einmal freigeschaltet und nicht, hell und dunkel, 375 px und Desktop: `/sites` leitet um; Karte öffnen und zurück; umbenennen, duplizieren, löschen und aus dem Papierkorb holen, die Liste folgt jedes Mal; Chatbot anlegen und zurück; Suche nach der Adresse.
- [ ] **Step 5: Commit** `docs(sites): describe websites in the workplace`, dann PR gegen `master`. Die PR-Beschreibung nennt: API und Web zusammen deployen.

---

## Danach: App

Eigener Plan nach dem Deploy, Umfang in Abschnitt 7 des Designs. Vorher zu entscheiden: ob die App Sites weiter nur Instanz-Admins oder allen Freigeschalteten zeigt.
