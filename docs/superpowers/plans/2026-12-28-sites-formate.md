# Linktrees und Grüne Visitenkarten in Sites: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sites bekommt neben der Website zwei Formen, Linktree und Grüne Visitenkarte, je in drei Designs, und eine Übersicht, auf der man ein Design auswählt.

**Architecture:** Eine Form ist eine Website mit dem optionalen Feld `sections.format`; fehlt es, bleibt alles wie heute. Das Feld läuft durch Entwurf, Y.Doc und Snapshot wie `nav`. `SiteBody` verzweigt einmal zu den Komponenten unter `site/formats/`, darum zeigen Editor, Vorschau und öffentliche Seite dasselbe. Artikel einer anderen Website lädt der Server und reicht sie fertig in den Renderer.

**Tech Stack:** Zod 4, Yjs, React 19 (`renderToStaticMarkup`), Tailwind v4 (`site:`), Express 5, `qrcode.react` 4, vitest, axe-core.

**Spec:** `docs/superpowers/specs/2026-12-28-sites-formate-design.md` (die Übergabe, wörtlich). Entwürfe: `docs/superpowers/specs/2026-12-28-sites-formate-entwurf/*.dc.html`, lokal und nicht eingecheckt; Original im Artefakt der Übergabe.

**Stand:** Branch `feat/sites-formats` auf `master` @ `2c2797fb2c`. Dieser Plan ist am Code geprüft, ausgeführt wurde noch nichts.

## Was der Code gegenüber der Übergabe ergänzt oder ändert

1. **Eine Station mehr.** Die Feldliste des Y.Docs steht in `packages/contracts/src/siteYdoc.ts` (`SITE_FIELD_KEYS`, `SiteFieldValues`), nicht in `siteDoc.ts`.
2. **`live` ist der einzige Schalter für Artikel.** Der Baustein `posts` wäre ein zweiter (löschen, ausblenden). Die Formen brauchen ihn deshalb nicht: immer die drei neuesten Artikel, `posts` wird im Editor der Formen nicht angeboten. *Abweichung von der Übergabe.*
3. **Österreich kommt vor der Übersicht.** Sonst sähen Menschen in Österreich die Formen, bevor du die Bilder freigegeben hast. Die Schritte 6 und 7 sind getauscht. *Abweichung.*
4. **Die Umdreh-Links täten im Editor nichts.** `keepLinksInFrame` scrollt nur und setzt kein `:target`.
5. **Raleway ginge in der Vorschau ins Leere.** `SitePreviewFrame` hält jede Schrift ohne Präfix `PTSans-` für eine Hausschrift.
6. **Die Liste kennt keine Artikel.** Damit „genau eine Website mit Artikeln“ vorbelegt werden kann, bekommt `SiteListItem` ein zusätzliches Feld `has_posts`.
7. **`add_page` aus Chat und MCP** würde auf einer Form unsichtbare Unterseiten anlegen und wird abgelehnt.
8. **Kurztext über 80 Zeichen bei „Plakat“:** Der Text bleibt beim Designwechsel erhalten, das Veröffentlichen meldet ihn.
9. **Adresse auf der Karte** führt auf die OpenStreetMap-Suche; der Entwurf lässt das Ziel offen.
10. **Kachel „Website“** aus `CProfil` entfällt: Der Snapshot hat kein Feld dafür. Kacheln zeigt `social_links`, Mail und Telefon.

## Global Constraints

- Fehlt `sections.format`, rendert die Seite Zeichen für Zeichen wie vorher.
- Kennungen nach dem ersten Merge F0: `kind` `links|card`, `design` `klar|plakat|kacheln` und `karte|bild|plakat`, Felder `live`, `postsFrom`, `intro`, `address`.
- Kein `style="…"`, kein Inline-Skript. Farben nur als Tokens in `styles/tokens.css`. `site:`-Klassen, logische Richtungen, `min-h-dvh` statt `100vh`.
- Zwei Spalten ab 860 px, bei „Karte“ ab 1000 px.
- Kurztext: Karte und Bild ≤ 160, Plakat ≤ 80 Zeichen. Leer heißt weggelassen, ohne Lücke.
- „Artikel“, nie „Beiträge“. Adresse nie aus `legal` vorbelegen. `noindex` bleibt.
- „Triff mich vor Ort“ ist ein normaler Link. Titelbild, Baum, Aktuell, Porträt-V2, `VKarte` und Termine werden nicht gebaut.
- Klickziele ≥ 44 px, Fokus sichtbar, 200 % Zoom ohne Abschneiden. Alles außer Teilen läuft ohne JavaScript.
- `.tsx` in `sites-design` beginnt mit `/** @jsxRuntime automatic @jsxImportSource react */`, relative Importe enden auf `.js`.
- Commits, Branches und PRs auf Englisch, ohne Attribution. Checks paketweise und nacheinander, nie `pnpm run ci`.
- API und Hocuspocus zusammen ausrollen, Web danach.

## Review Focus

1. **Quelle der Artikel geht nach dem Veröffentlichen offline, wird gelöscht oder gesperrt:** feste Links, keine toten Artikel-Links. → Task 9
2. **Verband statt Person oder Name mit Adelspartikel, Komma, Zeilenumbruch in der vCard:** ein sauberer Kontakt, kein eingeschleustes Feld. → Task 5
3. **Aktion ohne brauchbares Ziel** (leer, `#kontakt`, `page:…`): Eine Form hat keine Anker und Unterseiten, der Link fehlt. → Task 8
4. **Fast leere Form** (nur ein Name): keine leeren Listen, Überschriften oder Rahmen. → Tasks 4, 7, 8, 10
5. **Designwechsel hin und zurück:** Kurztext, Adresse, `postsFrom` und Bausteine bleiben. → Task 6

## Dateien

| Datei | Aufgabe |
|---|---|
| `packages/contracts/src/schemas/siteFormat.ts` (neu) | Schema, Grenzen, erlaubte Bausteine, Startseite einer neuen Form |
| `packages/sites-design/src/site/formats/` (neu) | `SiteFormatBody.tsx` (Verteiler), `FormatPage.tsx` (Sprunglink, `main`, Fußzeile), `CardKarte`, `CardBild`, `CardPlakat`, `LinksKlar`, `LinksPlakat`, `LinksKacheln`, `QrCode.tsx`, `drawings.tsx` |
| `packages/sites-design/src/model/format.ts` (neu) | Aufbereitung: Links, Kanäle, Name in Zeilen, Schriftbedarf |
| `packages/sites-design/src/client/siteShare.ts` (neu) | Teilen |
| `apps/api/services/sites/vcard.ts`, `formatArticles.ts` (neu) | vCard; Artikel der eigenen oder der Quell-Website |
| `packages/sites/src/create/pickHandle.ts`, `formats/FormatOverviewPage.tsx`, `formats/formatSamples.ts` (neu) | Freie Adresse; Übersicht |

---

## PR 1 · Das Feld (nichts sichtbar)

### Task 1: `sections.format` durch alle Stationen

**Files:**
- Create: `packages/contracts/src/schemas/siteFormat.ts`, `packages/contracts/src/richtext/siteFormat.vitest.ts`
- Modify: `packages/contracts/src/schemas/sites.ts` (`siteSectionsSchema` 743, `sections` in `snapshotSchemaFor`, `snapshotCandidate`, `siteListPreviewSchema`), `schemas/siteDraft.ts`, `siteYdoc.ts`, `richtext/siteDoc.ts` (88, 186, 436, 563), der Schema-Export, `apps/api/services/sites/siteMapper.ts`

**Interfaces — Produces:**
```ts
export const siteFormatSchema: z.ZodDiscriminatedUnion<…>; // wie in der Spec, postsFrom mit .guid() wie group_id
export type SiteFormat = z.infer<typeof siteFormatSchema>;
export type SiteLinksFormat = Extract<SiteFormat, { kind: 'links' }>;
export type SiteCardFormat = Extract<SiteFormat, { kind: 'card' }>;
export const SITE_CARD_INTRO_MAX: Record<SiteCardFormat['design'], number>; // karte 160, bild 160, plakat 80
/** null = alle Bausteine (Website). */
export function formatBlockTypes(format: SiteFormat | null | undefined): readonly SiteBlockType[] | null;
// links klar|plakat: ['actions', 'themes'] · links kacheln: [] · card: []
export function defaultFormatPages(format: SiteFormat, newId: () => string): SitePage[];
// hero, bei klar|plakat dazu actions und themes
```
`SiteDraft.format?: SiteFormat`, `SiteFieldValues.format: SiteFormat | null`, `SiteListPreview.format?: SiteFormat`.

- [ ] **Step 1: Rundlauf-Test schreiben.** Tabelle mit allen sechs Designs, Karten mit `intro` und `address`, Links mit `live: false` und `postsFrom`:
```ts
const row = rowWith({ sections: { pages, format } });
const seeded = new Y.Doc();
Y.applyUpdate(seeded, encodeSiteSeed(siteDraftFromSite(row), '2026-12-28T00:00:00Z'));
const draft = decodeSiteDraft(seeded);
expect(draft.format).toEqual(format);
const columns = siteDraftToRowColumns(draft);
expect(siteSectionsSchema.parse(columns.sections).format).toEqual(format);
const built = buildSiteSnapshot(siteDraftToSnapshotSource(draft, legal), 'de-DE');
expect(built.ok && built.snapshot.sections.format).toEqual(format);
```
  Dazu: ohne `format` fehlt der Schlüssel in Entwurf, Zeile und Snapshot (`not.toHaveProperty('format')`); `buildSitePreviewSnapshot` mit `design: 'neu'` liefert kein `format` und wirft nicht; Plakat-Karte mit 81 Zeichen `intro` gibt beim Veröffentlichen das Issue `{ path: 'sections.format.intro', message: 'Beim Plakat höchstens 80 Zeichen' }`, in der Vorschau keins; `snapshotDiffers` ist nach einem Designwechsel `true`.
- [ ] **Step 2:** `pnpm --filter @gruenerator/contracts exec vitest run src/richtext/siteFormat.vitest.ts` → FAIL (`format` ist `undefined`).
- [ ] **Step 3: Implementieren** nach dem Vorbild von `nav` an jeder Station; in `snapshotSchemaFor` mit `lenient(siteFormatSchema.optional(), undefined)`, die 80er-Grenze nur im Modus `publish`. `toSiteListPreview` gibt `format` aus.
- [ ] **Step 4:** Test aus Step 2 → PASS. Danach alle Tests von `contracts` und `services/hocuspocus`, `apps/api/services/sites/siteMapper*` → PASS.
- [ ] **Step 5:** `git commit -m "feat(sites): carry a format field from the row to the snapshot"`

### Task 2: Wer Formen anders behandeln muss

**Files:**
- Modify: `packages/contracts/src/richtext/siteDoc.ts` (`runOps`, Fall `add_page`), `apps/api/services/sites/languages/languageVersions.ts:59`, `apps/api/services/sites/generation/createGeneratedSite.ts:98`, `apps/api/services/sites/siteService.ts` (`listSitesFor`), `packages/contracts/src/schemas/sites.ts` (`siteListItemSchema`)
- Test: `siteOps.vitest.ts`, `languageVersions.db.vitest.ts`, `siteTools.vitest.ts` (Chat), `sitesRoutes.db.vitest.ts`

**Interfaces — Produces:** `SiteListItem.has_posts?: boolean` (mindestens ein veröffentlichter Artikel, optional wegen älterer Server).

- [ ] **Step 1: Tests.** `add_page` auf einer Form → `{ ok: false, code: 'invalid' }` mit „Ein Linktree oder eine Visitenkarte hat nur eine Seite“, das Y.Doc bleibt unverändert; `hasLanguageVersions` ist für beide Formen `false`; `sites_lesen` gibt `page.format` aus; `site_neu_aufbauen` antwortet „Das ist ein Linktree oder eine Visitenkarte, keine Website. Ändere einzelne Inhalte mit site_bearbeiten.“, und die Modell-Attrappe wurde **nicht** aufgerufen; `listSitesFor` liefert `has_posts: true` nur bei Artikeln mit `status = 'published'` und `deleted_at IS NULL`.
- [ ] **Step 2:** Tests laufen lassen → FAIL.
- [ ] **Step 3: Implementieren.** `rebuildSiteFromDescription` prüft `before.outline.page.format` vor `generate` und gibt `generation_failed` mit der Meldung zurück; so gilt es für Chat und MCP. `has_posts` als `EXISTS` in der vorhandenen Listen-Abfrage, ohne `${…}` im SQL.
- [ ] **Step 4:** Tests → PASS, dazu `trashReaders.vitest.ts` und `sqlPrepare.db.vitest.ts` (nur gegen eine leere Wegwerf-Datenbank).
- [ ] **Step 5:** `git commit -m "feat(sites): refuse website-only operations on other formats"`

---

## PR 2 · Visitenkarte „Karte“, von Anfang bis Ende

### Task 3: Gerüst, Farben, Schrift

**Files:**
- Create: `packages/sites-design/src/site/formats/{SiteFormatBody,FormatPage}.tsx`, `src/model/format.ts`, `assets/fonts/Raleway-Bold.woff2` (Kopie aus `apps/web/src/assets/fonts/`) samt `Raleway-OFL.txt`
- Modify: `src/site/SiteBody.tsx`, `src/model/fonts.ts`, `src/model/root.ts`, `src/styles/tokens.css`, `src/document/SiteDocument.tsx`, `src/server.ts`, `scripts/renderFixtures.tsx`, `src/testing/fixtures.ts`, `apps/api/routes/sites/public/siteAssets.ts`, `packages/sites/src/preview/SitePreviewFrame.tsx`
- Test: `fonts.vitest.ts`, `tokens.vitest.ts`, `siteAssets.vitest.ts`, `site/formats/formatPage.vitest.tsx`

**Interfaces — Produces:**
```ts
export interface SiteFormatArticles {
  posts: readonly PublicSitePost[];          // höchstens 3, neueste zuerst
  indexHref: string;
  postHref: (slug: string) => string;
}
export interface SiteFormatData {
  canonicalUrl: string;                      // Ziel von QR-Code und Teilen
  vcardHref: string;
  articles: SiteFormatArticles | null;       // null = feste Links
}
// SiteBody bekommt formatData?: SiteFormatData; RenderSitePageInput: articles?: SiteFormatArticles, shareScriptSrc?: string
export function formatUsesRaleway(format: SiteFormat | undefined, locale: SupportedLocale): boolean;
// nur de-DE: klar, kacheln, karte, bild
export function siteFontFaceCss(locale, fontUrl, language?, raleway?: boolean): string;
export function siteFontPreloads(locale, language?, raleway?: boolean): readonly SiteFontFile[];
// SiteAssets.styleHash(locale, language?, raleway?: boolean): string
export function nameLines(siteTitle: string): readonly string[]; // stripGreeting, Umbruch vor dem Nachnamen
export function formatSnapshot(format: SiteFormat, patch?: Partial<PublishedSiteSnapshot>): PublishedSiteSnapshot; // testing/fixtures.ts
```
`FormatPage({ snapshot, links, tone, children })`: `SKIP_LINK`, `<main id="inhalt" data-format-tone={tone}>`, `<footer>` mit Impressum, Datenschutz und `links.report`. Die Karte setzt die Fußzeile selbst auf die Kartenfläche, deshalb ist `FormatFooter` einzeln exportiert.

- [ ] **Step 1: Vergleichsstand sichern:** `pnpm --filter @gruenerator/sites-design exec tsx scripts/renderFixtures.tsx`, die Ausgabe nach `<scratchpad>/fixtures-before/` kopieren.
- [ ] **Step 2: Tests.** `siteFontFaceCss('de-DE', url)` ist unverändert und enthält kein „Raleway“; mit `raleway: true` kommt genau eine `@font-face`-Regel für `GrSite Heading` 700 dazu; `formatUsesRaleway(…, 'de-AT')` ist immer `false`; `styleHash('de-DE', null, true)` gleicht dem Hash des ausgelieferten `<style>`, und `fontPath('Raleway-Bold.woff2')` existiert; `FormatPage` hat genau ein `main`, einen Sprunglink darauf, die drei Fußzeilen-Links und kein `header nav`; Impressum und Blog einer Form rendern wie bei einer Website und ohne Raleway.
- [ ] **Step 3:** Tests → FAIL.
- [ ] **Step 4: Implementieren.** Farben aus der Tabelle der Spec als `--site-format-sand`, `-tanne`, `-dunkelgruen`, `-gruen`, `-eukalyptus`, `-mint`, `-mint-hell`, `-klee-hell`, `-klee`; darauf je Fläche `[data-format-tone='…']` mit den vorhandenen Rollen (`--site-color-ground`, `-ink`, `-heading`, `-action`, `-action-ink`, `-focus`). `SitePreviewFrame` erkennt Hausschriften über `brandFontFileSchema.safeParse` und lädt Raleway per `?url`-Import aus `@gruenerator/sites-design/fonts/`.
- [ ] **Step 5:** Tests → PASS. Fixtures neu rendern, `diff -r <scratchpad>/fixtures-before <neu>` ist für alle alten Dateien leer. **Diesen Vergleich nach jeder weiteren Task in `sites-design` wiederholen.**
- [ ] **Step 6:** `git commit -m "feat(sites): add the page frame, colours and font of the new formats"`

### Task 4: „Karte“ mit QR-Code, Umdrehen und Teilen

**Files:**
- Create: `site/formats/{CardKarte,QrCode,drawings}.tsx`, `client/siteShare.ts` + `.vitest.ts`, `site/formats/cards.vitest.tsx`
- Modify: `packages/sites-design/package.json` (`qrcode.react` ^4.2.0, Export `./share.js`), `SiteDocument.tsx`, `src/styles/base.css`, `document/a11y.vitest.ts`, `scripts/renderFixtures.tsx`, `packages/sites/src/preview/keepLinksInFrame.ts`

**Interfaces:**
- Consumes: Task 3.
- Produces: `QrCode({ url, label, className })`; `CardActions({ data, back })`; `initSiteShare(doc: Document, nav: Pick<Navigator, 'share' | 'clipboard'>): void`; Zeichnungen `CardMotif({ shape: 'hoch' | 'quer' })`.

- [ ] **Step 1: Tests.** Gerendert über `renderSitePage`:
  - `html` enthält kein `style=`; das QR-SVG hat `role="img"`, `aria-label="QR-Code zu grsites.de/anna"`, einen `viewBox` mit 4 Modulen Rand und dekodiert zu `canonicalUrl` (auch mit eigener Domain, `atRoot: true`).
  - Fehlende Telefonnummer, Mail, Adresse, leerer Kurztext: Das jeweilige Element ist nicht im DOM. Nur ein Name: kein leeres `address`.
  - `data-field` für `site_title`, `tagline`, `contact_phone`, `contact_email` ist gesetzt, sonst öffnet ein Klick im Editor nichts.
  - `initSiteShare`: Knopf trägt `hidden` bis zum Skript; mit `share` wird `{ title, url }` geteilt; ohne wird kopiert und „Link kopiert“ in `role="status"` gemeldet; ein `AbortError` meldet nichts; ohne beides bleibt der Knopf verborgen.
  - `keepLinksInFrame`: Ein Klick auf einen Link mit `data-site-flip` setzt `doc.location.hash`, jeder andere Ankerlink scrollt wie bisher.
  - axe je Fall in `a11y.vitest.ts`: Karte leer, mit Kurztext.
- [ ] **Step 2:** Tests → FAIL.
- [ ] **Step 3: Implementieren** nach `VKarteVoll.dc.html`. Zwei Seiten `#vorn` und `#qr` mit `tabIndex={-1}`; CSS in `base.css`: `#qr` ist `display:none`, bei `main:has(#qr:target)` tauschen beide, und statt „QR-Code“ steht „Umdrehen“. Die Drehung ist eine Einblende-Animation der gezeigten Seite, nur unter `prefers-reduced-motion: no-preference`. Umbruch bei 1000 px mit `min-[62.5rem]`, Karte `aspect-ratio: 85/55`, Knöpfe und Fußzeile auf der Karte.
- [ ] **Step 4:** Tests und Fixture-Vergleich → PASS. Fixture bei 320, 390, 768, 1280 px gegen den Entwurf ansehen, dazu Doppelname plus 160 Zeichen: nichts läuft über, kein waagerechtes Scrollen.
- [ ] **Step 5:** `git commit -m "feat(sites): draw the Karte business card with QR code and sharing"`

### Task 5: Ausliefern und Kontakt speichern

**Files:**
- Create: `apps/api/services/sites/vcard.ts`, `vcard.vitest.ts`
- Modify: `apps/api/routes/sites/public/{sitePages,siteAssets}.ts`, `packages/sites-design/src/model/paths.ts`, `packages/contracts/src/schemas/sites.ts` nur falls der Test zu reservierten Pfaden es verlangt
- Test: `sitePages.vitest.ts`, `siteAssets.vitest.ts`, `sitesHostGate.vitest.ts`

**Interfaces — Produces:** `buildVcard(snapshot: PublishedSiteSnapshot, url: string): string`; `sitePaths(...).vcard: string` (`<base>/kontakt.vcf`); `SiteAssets.share: SiteAsset`.

- [ ] **Step 1: Tests für `buildVcard`.**
```ts
expect(vcard({ site_title: 'Anna\r\nTEL:110' })).not.toMatch(/^TEL:110/m);
expect(vcard({ site_title: 'Hallo, ich bin Anna von der Au!' })).toContain('N:von der Au;Anna;;;\r\n');
expect(vcard({ site_title: 'Grüne' })).toContain('N:Grüne;;;;\r\n');
expect(vcard({ tagline: 'Rätin, Bau; Verkehr' })).toContain('TITLE:Rätin\\, Bau\\; Verkehr\r\n');
expect(vcard({ contact_phone: '' })).not.toContain('TEL');
expect(vcard({ address: null })).not.toContain('ADR'); // auch nicht bei gefülltem legal
for (const line of out.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
```
  Dazu: Falten trennt kein Umlaut-Byte, entfaltet ist der Text wieder gleich; `ORG` ist `siteCopy(locale).partyName`.
- [ ] **Step 2: Tests für die Route.** `/anna/kontakt.vcf` → 200, `text/vcard; charset=utf-8`; Website und Linktree → 404; mit eigener Domain liefert `/kontakt.vcf` mit `URL:https://www.anna.de`, der Sites-Host leitet dorthin um; das Host-Gate lässt beide Pfade durch. Die Seite einer Karte hat das Teilen-Skript und **keinen** Chatbot-Knopf, auch wenn einer antwortet; `/_site/share.<hash>.js` wird mit `immutable` ausgeliefert; der CSP-Hash passt zum `<style>` der Seite; dasselbe gilt für die Entwurfsvorschau.
- [ ] **Step 3:** Tests → FAIL.
- [ ] **Step 4: Implementieren.** Nachname = letztes Wort samt direkt davor stehender kleingeschriebener Wörter. Route vor `/:handle/:slug` über `openSite`. `ASSET_PATTERN` um `share` erweitern. In `sendPage` bei `kind === 'card'` keinen Chatbot laden.
- [ ] **Step 5:** Tests → PASS. Dann `pnpm --filter @gruenerator/sites-design build`, Karte im Dev-Bypass über `POST /api/sites/create` mit `sections.format` anlegen, veröffentlichen und die **ausgelieferte** Seite ansehen: Konsole ohne CSP-Meldung, Umdrehen mit Tastatur und ohne JavaScript, Fokus auf der gezeigten Seite.
- [ ] **Step 6:** `git commit -m "feat(sites): serve business cards with a contact download"`

### Task 6: Editor

**Files:**
- Create: `packages/sites/src/components/editor/settings/FormatSettings.tsx` + `.vitest.tsx`
- Modify: `SettingsPanel.tsx`, `VariantPicker.tsx`, `editor/sidebar/BlocksPanel.tsx`, `stores/editorPrefsStore.ts` (`useMultiPage`), `editor/SiteNameMenu.tsx`, `editor/canvas/*` (Einfüge-Knöpfe), `editor/publish/usePublishControls.tsx`, `packages/sites-design/src/model/swatches.ts`

**Interfaces:**
- Consumes: `setSiteField(ydoc, 'format', …)`, `formatBlockTypes`, `SITE_CARD_INTRO_MAX`.
- Produces: `switchDesign(format: SiteFormat, design: SiteFormat['design']): SiteFormat`; `formatVariantLabels(format: SiteFormat | null): Record<SiteVariant, string> | null` (null = keine Farbwahl).

- [ ] **Step 1: Tests.** „Design“ zeigt als Radiogruppe nur die drei Designs der eigenen Form; Karte → Plakat → Karte ergibt dasselbe `format`-Objekt, ebenso Klar → Kacheln → Klar mit `live: false` und `postsFrom`, und `pages` ist unverändert; der Zähler zeigt bei Plakat „95 von 80 Zeichen“ und den Fehlertext, ohne zu kürzen; „Adresse“ hat den Hinweis „Steht öffentlich auf der Karte“ und ist leer, auch wenn das Impressum gefüllt ist; „Farben“ heißt bei Klar Sand, Eukalyptus, Tanne, bei Plakat Sand, Grün, Nacht und fehlt bei Kacheln und Karten; Menü, Unterseiten, Blog, Sprachen und bei Karten der Chatbot fehlen; `BlocksPanel` bietet bei Klar nur Aktionen und Themen; ein Problem an `sections.format.intro` öffnet die Einstellungen. Ohne `format` bestehen alle vorhandenen Tests unverändert.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** Implementieren. **Step 4:** Tests von `packages/sites` → PASS.
- [ ] **Step 5:** Im Dev-Bypass eine Karte bearbeiten, zweiter Tab offen: Beide zeigen den Designwechsel. Der Umdreh-Link funktioniert in der Vorschau.
- [ ] **Step 6:** `git commit -m "feat(sites): edit design, short text and address of a card"`

---

## PR 3 · „Bild“ und „Plakat“

### Task 7

**Files:** Create `site/formats/{CardBild,CardPlakat}.tsx`. Modify `drawings.tsx`, `tokens.css`, `base.css`, `photoContrast.vitest.ts`, `cards.vitest.tsx`, `a11y.vitest.ts`, `renderFixtures.tsx`.

**Interfaces — Consumes:** `CardActions`, `QrCode`, `FormatPage`. **Produces:** `Landscape()` (IDs `vfHimmel`, `vfRad` …, einmal je Seite).

- [ ] **Step 1: Tests.** `photoContrast`: `--site-format-scrim-text` ≥ 0.72, und Weiß auf dieser Deckung über einem weißen Foto hat ≥ 4,5:1. Bild ohne Foto zeigt die Landschaft, mit Foto nicht; keine doppelte `id` im ganzen Dokument; ein Unsplash-Foto trägt seinen Bildnachweis. Plakat hat den QR-Code ohne Ziel sichtbar, keinen Umdreh-Link, vier Streifen und bei fehlender Telefonnummer drei. axe je Design mit und ohne Kurztext.
- [ ] **Step 2:** Tests → FAIL.
- [ ] **Step 3: Implementieren** nach `VFullscreen` und `VPlakat`. Der Verlauf ist Hintergrund des Textblocks. Bei `prefers-contrast: more` und `prefers-reduced-transparency: reduce` wird die Fläche deckend Tanne.
- [ ] **Step 4:** Tests und Fixture-Vergleich → PASS. Ansehen wie in Task 4, zusätzlich mit sehr hellem Foto und vollem Kurztext (160 bzw. 80 Zeichen).
- [ ] **Step 5:** `git commit -m "feat(sites): draw the Bild and Plakat business cards"`

---

## PR 4 · Linktree „Klar“ und „Plakat“

### Task 8: Feste Links

**Files:** Create `site/formats/{LinksKlar,LinksPlakat}.tsx`, `links.vitest.tsx`. Modify `model/format.ts`, `tokens.css`, `a11y.vitest.ts`, `renderFixtures.tsx`.

**Interfaces — Produces:**
```ts
export interface FormatLink { id: string; label: string; href: string }
export function formatLinks(snapshot: PublishedSiteSnapshot): FormatLink[]; // höchstens 6
```

- [ ] **Step 1: Tests.** `formatLinks` lässt Einträge ohne Text, ohne Ziel, mit `#…`, `page:…` und unsicherem Schema weg; der erste Link ist der Hauptlink, auch wenn die erste Aktion wegfällt. „Meine Themen“ ist `<details>` und fehlt ohne Themen mit Titel. Klar ohne Foto hat keinen leeren Rahmen. Nur ein Link, kein Link, sechs Links. Je `variant` die Fläche Sand/Eukalyptus/Tanne bzw. Sand/Grün/Nacht. axe für beide Designs in allen drei Farben.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** Implementieren nach `AKlar`, `EPlakat`; „Triff mich vor Ort“ ohne Plus und ohne Termine. **Step 4:** Tests, Fixture-Vergleich, Ansehen → PASS.
- [ ] **Step 5:** `git commit -m "feat(sites): draw the Klar and Plakat link pages"`

### Task 9: Live mit Artikeln

**Files:**
- Create: `apps/api/services/sites/formatArticles.ts` + `.db.vitest.ts`, `packages/sites/src/components/editor/settings/ArticleSourceField.tsx`
- Modify: `LinksKlar.tsx`, `LinksPlakat.tsx`, `model/blog.ts`, `sitePages.ts`, `apps/api/server.ts`, `siteService.ts` (`checkSitePublish`), `siteDraftOps.ts` (Aufruf), `FormatSettings.tsx`, `SitePreviewFrame.tsx`, `SiteEditor.tsx`

**Interfaces — Produces:**
```ts
export async function loadFormatArticles(
  site: { handle: string; atRoot: boolean; origin: string }, format: SiteFormat | undefined
): Promise<SiteFormatArticles | null>;
export function formatPostDay(iso: string, locale: SupportedLocale, now: Date): string; // „Heute“ | formatPostDate
checkSitePublish(userId: string, site: Site, draft: SiteDraft, owner: …)
```

- [ ] **Step 1: DB-Tests.** `null`, wenn: `live: false`; Kacheln; Karte; keine Artikel; Quelle offline, im Papierkorb, `moderation != 'ok'` oder ihr Projekt im Papierkorb. Sonst die drei neuesten der Quelle, Links absolut auf den Sites-Host oder auf die eigene Domain der Quelle; ohne `postsFrom` relative Links auf den eigenen Blog. **Quelle veröffentlicht, dann offline genommen:** Derselbe Snapshot zeigt beim nächsten Abruf feste Links.
- [ ] **Step 2: Tests fürs Veröffentlichen.** Ohne Rolle `editor` auf der Quelle → 422 mit `{ path: 'sections.format.postsFrom', message: 'Du kannst die Artikel dieser Website nicht verwenden.' }`; dieselbe Meldung für eine unbekannte Id (kein Hinweis, ob es sie gibt); `sites_lesen` meldet dasselbe unter `publish.issues`.
- [ ] **Step 3: Tests fürs Rendern.** Klar zeigt mit Artikeln einen großen, zwei kleine, „Alle Artikel“ und zwei feste Links, Plakat einen festen Link; ein Artikel allein ergibt keine leere Reihe; ohne Titelbild eins der drei Ersatzbilder; `formatPostDay` um 23:30 UTC gilt in Berlin als der nächste Tag; „Beiträge“ kommt nirgends vor.
- [ ] **Step 4:** Tests → FAIL.
- [ ] **Step 5: Implementieren.** Die Id über die Bedingungen von `publishedSiteQuery` zur Adresse auflösen, dann `publicPosts(handle, { limit: 3 })` und `customHostnameForHandle`. Injiziert in `SitePagesOptions`, genutzt von Seite und Entwurfsvorschau. Editor: Schalter „Neue Artikel zeigen“ und Auswahl „Artikel aus“ (diese Website und alle mit `has_posts` und Rolle ab `editor`).
- [ ] **Step 6:** Tests → PASS; im Dev-Bypass Quelle offline nehmen und den Linktree neu laden.
- [ ] **Step 7:** `git commit -m "feat(sites): show the newest articles on link pages"`

---

## PR 5 · „Kacheln“

### Task 10

**Files:** Create `site/formats/LinksKacheln.tsx`. Modify `links.vitest.tsx`, `a11y.vitest.ts`, `renderFixtures.tsx`.

- [ ] **Step 1: Tests.** Der erste vorhandene Kanal ist die breite Kachel, bei Instagram mit `@name`; 0, 1, 2 und 8 Kanäle ohne Loch im Raster; ohne Foto die vorhandene `PortraitPlaceholder`-Fläche; `variant` und Artikel ändern nichts am HTML; axe.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** Implementieren nach `CProfil`, Kanäle über `contactEntries`. **Step 4:** Tests, Fixture-Vergleich, Ansehen → PASS.
- [ ] **Step 5:** `git commit -m "feat(sites): draw the Kacheln profile page"`

---

## PR 6 · Österreich, mit deiner Freigabe

### Task 11

**Files:** Modify `tokens.css` (`:root[data-site-locale='de-AT'] [data-format-tone=…]`), `tokens.vitest.ts`, `photoContrast.vitest.ts`, `a11y.vitest.ts`, `renderFixtures.tsx`.

- [ ] **Step 1: Tests.** Für jede Fläche und beide Länder: Text ≥ 4,5:1, große Schrift und Fokusring ≥ 3:1, gerechnet aus den Tokens. Keine AT-Seite enthält Raleway, GrueneType oder ein deutsches Format-Hex.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** Flächen aus der AT-Palette (`#257639`, `#1b6630`, `#56af31`, `#fcec00`) ableiten. **Step 4:** Tests → PASS.
- [ ] **Step 5:** `git commit -m "feat(sites): derive the Austrian look of the new formats"`
- [ ] **Step 6: Halt.** Bilder aller sechs Designs in AT bei 390 und 1280 px an Moritz schicken. PR 7 erst nach dem OK.

---

## PR 7 · Übersicht und Einstiege (ab hier für andere sichtbar)

### Task 12: Übersicht und Anlegen

**Files:**
- Create: `packages/sites/src/create/pickHandle.ts` + `.vitest.ts`, `packages/sites/src/formats/{FormatOverviewPage.tsx,formatSamples.ts,FormatOverviewPage.vitest.tsx}`
- Modify: `CreateFlow.tsx`, `ScaledSitePreview.tsx`, `packages/sites/src/index.ts`, `apps/web/src/config/routes.ts`, `SitesEditPage.tsx`, `a11yRoutes.ts`, `tests/e2e/sites.spec.ts`, `apps/mobile/services/webview/hostChrome.ts` (`NOT_EDITORS`)

**Interfaces — Produces:**
```ts
export async function pickHandle(base: string, own: readonly string[], suffix?: 'links' | 'karte'): Promise<string>;
// anna → anna-links → anna-links-2 …; ohne suffix wie heute
// ScaledSitePreview: viewport?: { width: number; height: number } (Standard 1200 × 1600), formatData?: SiteFormatData
```

- [ ] **Step 1: Tests.** `pickHandle` mit und ohne Suffix, auch bei 30 Zeichen Länge. Überschrift „Linktrees und Visitenkarten“, Tabs filtern, sechs Knöpfe mit den Namen „Klar verwenden“, „Plakat-Linktree verwenden“, „Kacheln verwenden“, „Karte verwenden“, „Bild verwenden“, „Plakat-Visitenkarte verwenden“ (zweimal „Plakat verwenden“ wäre nicht zu unterscheiden). Vorschauen rendern erst, wenn der `IntersectionObserver` sie meldet. „Klar verwenden“ schickt `theme: 'hell'`, Plakat `leuchtend`, `sections.format`, `defaultFormatPages`, Namen und Mail aus dem Profil, **keine** Adresse; genau eine Website mit `has_posts` und Rolle ab `editor` → `postsFrom` gesetzt, bei null oder zwei nicht. Doppelklick legt einmal an. Volles Kontingent (25) zeigt die Meldung des Servers. axe.
- [ ] **Step 2:** Tests → FAIL. **Step 3:** Implementieren nach `Uebersicht.dc.html`: 18 Handy-Vorschauen (390 × 844), 6 Desktop-Vorschauen (1280 × 760), Beispieltexte mit „Jonas Berger“ aus dem Entwurf. Route vor `/sites/:handle/*`, `layoutMode: 'sidebarOnly'`.
- [ ] **Step 4:** Tests → PASS; im Dev-Bypass alle sechs Designs anlegen, das neue Ding öffnet sich im Editor.
- [ ] **Step 5:** `git commit -m "feat(sites): choose a link page or business card design"`

### Task 13: Einstiege, Namen, Doku

**Files:** Modify `packages/shared/src/studio/formats.ts`, `apps/web/src/features/studio/formatGroups.ts`, `apps/web/src/features/studio/components/formatIcons.ts`, `apps/mobile/components/studio/{formatIcons.ts,studioFormatsApp.ts}`, `docs/CLAUDE-naming.md`, `docs/CLAUDE-monorepo.md`, `CLAUDE.md` (eine Zeile). Create zwei SVGs (120 × 92) in `packages/shared/assets/format-icons/`.

- [ ] **Step 1: Tests.** `STUDIO_FORMATS` hat `linkseite` (Detail „Sites“) und `visitenkarte-digital` („Grüne Visitenkarte“, Detail „Digital“), beide `sitesOnly`, `toolId: 'sites'`, Ziel `/sites/erstellen/formate?art=links` bzw. `?art=karten`; `visitenkarte` (Druck) ist unverändert; ohne Sites-Freischaltung fehlen beide; Web- und App-Symbole sind vollständig; `?art=` wählt den Tab.
- [ ] **Step 2:** Tests → FAIL.
- [ ] **Step 3: Implementieren.** Der sichtbare Name des Linktrees steht nur in `LINK_PAGE_NAME` (`formats.ts`), alle anderen Stellen lesen ihn. In der App öffnen beide Kacheln den Web-Viewer.
- [ ] **Step 4:** Tests → PASS. Doku: Produktnamen; Regeln zu Feld, `live`, `postsFrom`, „neues Design = eine Datei plus Eintrag in Fixtures und axe“.
- [ ] **Step 5:** `git commit -m "feat(sites): offer link pages and business cards in the Workplace"`

### Task 14: Abnahme

- [ ] Typecheck, Lint, Tests, `format:check`, `check:internal`, `overrides:check` nacheinander und nur für berührte Pakete.
- [ ] Jedes Design ausgeliefert bei 320, 390, 768, 1280 px und 200 % Zoom, ohne JavaScript, mit `prefers-contrast` und `prefers-reduced-motion`.
- [ ] Lighthouse der Übersicht: Vorschauen außerhalb des Bildes laden nicht.
- [ ] **Nur mit echten Geräten, also mit Moritz:** QR-Code mit zwei Handys, auch bei halber Helligkeit; vCard auf iPhone und Android, auch aus dem Instagram-Browser; einmal VoiceOver.

## Ausrollen

API und Hocuspocus in einem Zug, dann Web. Mit altem Hocuspocus lehnt `site_bearbeiten` jede Seitenänderung an einer Form als „changed“ ab, weil die Prüfsumme das Feld nicht kennt. Mit alter API verliert das Veröffentlichen die Form. Keine Migration, kein Salt, kein neuer Env-Wert.

## Entscheidungen vor dem Start

Ohne Antwort gilt der Vorschlag.

1. **PRs:** sieben, wie in der Übergabe, aufeinander gestapelt. Alternative ist deine übliche Regel „ein PR pro Plan“. Vorschlag: sieben, weil PR 1 Kennungen für immer festlegt und PR 6 auf dein OK wartet.
2. **Kennungen** aus PR 1 (siehe Global Constraints). Vorschlag: so übernehmen.
3. **Name des Linktrees.** Nötig erst vor PR 7. Vorschlag: „Linkseite“.
4. **`live` als einziger Schalter** ohne Baustein `posts`. Vorschlag: ja.
5. Fragen 1, 3 und 4 der Übergabe: wie dort vorgeschlagen.
