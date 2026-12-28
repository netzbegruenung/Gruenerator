# Übergabe: Linktrees und Grüne Visitenkarten in Sites

**Stand:** 28.12.2026 · gelesen gegen `master` @ `af1d1ad5` · Entwurf: https://claude.ai/artifact/3y5dwxu8j5fsXCBELqjVWk

## Auftrag in einem Satz

Sites bekommt neben der Website zwei weitere Formen, **Linktree** und **Grüne Visitenkarte**, jeweils in drei Designs, dazu eine Übersichtsseite, auf der man ein Design auswählt.

Lies vorher `CLAUDE.md`, den Abschnitt „Sites“ in `docs/CLAUDE-monorepo.md`, `docs/CLAUDE-naming.md` und `docs/CLAUDE-a11y.md`.

## Was im Paket liegt

| Ordner | Inhalt |
|---|---|
| `bilder/` | Vergleichsbilder, Dateinamen stehen über jedem Ausschnitt |
| `entwurf/` | Quellen der Designs. Maße, Farben und Abstände daraus übernehmen |
| `zeichnungen/` | Sechs SVGs: Landschaft, Kartenmotiv hoch und quer, drei Ersatzbilder für Artikel |

Die `.dc.html` sind Entwurfsdateien, kein Produktionscode. Sie nutzen `style="…"` und ein eigenes Skript; beides ist auf den öffentlichen Seiten verboten (siehe „Fallen“).

## Was gebaut wird

### Linktree

| Design | Datei | Regel |
|---|---|---|
| **Klar** | `AKlar`, `ALive` | Für Personen und Verbände. Farben Sand, Eukalyptus, Tanne |
| **Plakat** | `EPlakat`, `ELive` | GrueneTypeNeue, ohne Foto. Farben Grün, Sand, Nacht |
| **Kacheln** | `CProfil` | Nur für Profile: Porträt, Name, Kanäle. Keine Artikel, keine Farbwahl |

Klar und Plakat haben zwei Zustände:

- **Live:** Es gibt veröffentlichte Artikel. Der neueste groß, die zwei davor klein, „Alle Artikel“, darunter die ersten festen Links (Klar zwei, Plakat einer).
- **Feste Links:** Es gibt keine Artikel oder Live ist aus.

Der Wechsel passiert von selbst, sobald es Artikel gibt. Im Editor lässt er sich abschalten. *(Mein Vorschlag, siehe Frage 1.)*

### Grüne Visitenkarte

Immer statisch, nie mit Artikeln.

| Design | Datei | Regel |
|---|---|---|
| **Karte** | `VKarteVoll` | Handy: der ganze Bildschirm ist die Karte, hochkant. Desktop: Karte im Verhältnis 85:55, **alle Knöpfe und auch Impressum/Datenschutz liegen auf der Karte**. „QR-Code“ dreht sie um, die Knöpfe bleiben dabei stehen |
| **Bild** | `VFullscreen` | Eigenes Foto bildschirmfüllend, ohne Foto die gezeichnete Landschaft. Am Desktop liegt der Text auf einer halbtransparenten Fläche |
| **Plakat** | `VPlakat` | Name groß, vier Farbstreifen, QR-Code immer sichtbar |

Jede Karte gibt es mit und ohne **Kurztext**: Karte und Bild bis 160 Zeichen, Plakat ein Satz bis 80 Zeichen. Leer heißt weglassen, ohne Lücke. Die Obergrenzen sind geschätzt; teste sie mit wirklich 160 bzw. 80 Zeichen und einem langen Namen.

### Übersichtsseite

Datei `Uebersicht`. Überschrift, Filter „Alle / Linktrees / Visitenkarten“, je Design eine Reihe mit Vorschauen und einem Knopf „Verwenden“.

### Nicht bauen

Verworfen sind Titelbild, Baum, Aktuell, das alte Porträt-V2 und die aufklappbaren Termine. Die erste V1 (kleine Karte mit Kontaktliste darunter) steht noch auf dem Canvas, ist aber durch „Karte“ abgelöst.

**Achtung bei „Triff mich vor Ort“:** Der Entwurf zeigt daran ein Plus bzw. einen Pfeil nach unten. Sites kennt keine Termine, und die Terminvarianten hat Moritz gestrichen. Baue es als normalen Link ohne Aufklappen.

## Datenmodell: kein neues System, ein neues Feld

Eine neue Form ist eine Website mit anderem Gesicht. Adresse, Rechte, Veröffentlichen, Impressum, eigene Domain und Papierkorb bleiben, wie sie sind. Keine neue Tabelle, keine Migration.

Neues optionales Feld in `siteSectionsSchema` (`packages/contracts/src/schemas/sites.ts`); **fehlt es, ist es eine Website**:

```ts
export const siteFormatSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('links'),
    design: z.enum(['klar', 'plakat', 'kacheln']),
    live: z.boolean().optional(),              // fehlt = an
    postsFrom: z.string().uuid().optional(),   // Artikel einer anderen eigenen Website
  }),
  z.object({
    kind: z.literal('card'),
    design: z.enum(['karte', 'bild', 'plakat']),
    intro: z.string().max(160).optional(),
    address: z.string().max(160).optional(),
  }),
]);
```

Die Kennungen sind nach dem Merge F0. Prüfe die Namen deshalb vorher.

**Farben brauchen kein Feld.** Nimm `variant` (`hell`, `leuchtend`, `dunkel`):

| | hell | leuchtend | dunkel |
|---|---|---|---|
| Klar | Sand | Eukalyptus | Tanne |
| Linktree Plakat | Sand | Grün | Nacht |

Beim Anlegen setzen: Klar `hell`, Plakat `leuchtend`. Der allgemeine Standard ist `dunkel` und passt hier nicht.

**Inhalte kommen aus vorhandenen Feldern und Bausteinen:**

| Im Design | Quelle |
|---|---|
| Name, Funktion, Porträt | `site_title` (durch `stripGreeting`), `tagline`, `profile_image` + `profileImageFocus` |
| Feste Links | Baustein `actions`, höchstens 6; der erste ist der grüne Hauptlink |
| „Meine Themen“ | Baustein `themes`, zum Aufklappen |
| Artikel | Baustein `posts`, `count: 3` |
| Kanäle | `social_links` (6 Plattformen) |
| Telefon, Mail | `contact_phone`, `contact_email` |
| Adresse auf der Karte | `format.address`, **nie** aus `legal` vorbelegen: im Impressum steht oft die Privatadresse |

Fehlt ein Wert, verschwindet sein Link. Bei Kacheln ist der erste vorhandene Kanal die breite Kachel. Der `hero` bleibt als erster Baustein Pflicht (`checkSitePages`), er wird hier nur anders gezeichnet.

### Das Feld muss durch alle Stationen

Zod wirft unbekannte Schlüssel still weg. Fehlt eine Station, wird aus einer Visitenkarte beim nächsten Speichern eine leere Website, ohne Fehlermeldung.

1. `sites.ts`: `siteSectionsSchema`, `sections` in `snapshotSchemaFor` (lenient in der Vorschau), `snapshotCandidate`
2. `siteDraft.ts`: `SiteDraft`, `siteDraftFromSite`, `siteDraftToRowColumns`
3. `packages/contracts/src/richtext/siteDoc.ts`: `SiteFieldValues`, `defaultFieldValues`, `readField`, das Schreiben (um Zeile 441) und das Lesen (um Zeile 564)
4. `toSiteListPreview` in `apps/api/services/sites/siteMapper.ts` und `siteListPreviewSchema`, damit Listen die Form kennen

Schreibe zuerst einen Rundlauf-Test: Zeile → Entwurf → Y.Doc → Entwurf → Zeile → Snapshot, für jede Form. **Hocuspocus gleichzeitig mit der API ausrollen.**

## Artikel aus einer anderen Website (`postsFrom`)

Artikel gehören in `site_posts` zu genau einer Website. Wer schon eine Website mit Blog hat und einen Linktree dazu anlegt, hätte dort einen leeren Blog, also nie „Live“. Das ist aber der Hauptzweck.

- Der Editor bietet die eigenen Websites mit Artikeln zur Auswahl an. Hat jemand genau eine, wird sie beim Anlegen gesetzt.
- Setzen darf es nur, wer dort mindestens `editor` ist. Prüfe das beim Veröffentlichen auf dem Server, nicht nur in der Oberfläche.
- Speichere die Id, nicht die Adresse: Adressen gelöschter Websites werden wieder frei.
- `publicPosts` in `services/sites/blog/publicBlog.ts` nimmt eine Adresse und prüft selbst **nicht**, ob die Website online ist. Löse die Id erst auf und lies nur, wenn die Quelle veröffentlicht, nicht gelöscht und nicht durch die Moderation gesperrt ist. Sonst gilt der Zustand „Feste Links“.
- Die Links führen auf die Artikel der Quelle, mit deren eigener Domain, falls sie eine hat.

## Rendering

- Neue Komponenten in `packages/sites-design/src/site/formats/`, je Design eine Datei. Verzweigt wird an einer Stelle: in `SiteBody`, bevor die Bausteine gezeichnet werden. Dann zeigen Editor, Vorschau und öffentliche Seite dasselbe.
- Diese Seiten haben keinen Website-Header und keinen großen Footer, nur Impressum und Datenschutz. `SiteShell` bringt beides mit, also nicht verwenden; Sprunglink und `<main id="inhalt">` aber behalten.
- `SiteFooter` trägt auch den Melde-Link (`links.report`). Er fehlt im Entwurf und muss mit in die Fußzeile.
- Impressum, Datenschutz und Blogseiten bleiben, wie sie sind.
- Nur eine Seite: Unterseiten im Editor ausblenden.
- `hasLanguageVersions` für beide Formen zunächst `false`. Der Chatbot-Knopf erscheint nicht auf Visitenkarten.
- `100vh` aus dem Entwurf wird `min-h-dvh`. Die Container-Abfragen werden normale Breakpoints: Editor und Vorschau rendern im iframe (`SitePreviewFrame`).
- Umbruch auf zwei Spalten ab 860 px, bei „Karte“ erst ab 1000 px. Tablets im Hochformat bekommen die Handy-Fassung.
- `site:`-Klassen und logische Richtungen (`ms-`, `end-`) wie überall in dem Paket.

### Farben der Entwürfe

| Name | Hex | | Name | Hex |
|---|---|---|---|---|
| Sand | `#F5F1E9` | | Mint | `#B1E0C9` |
| Tanne | `#1A332A` | | Mint hell | `#D8F0E6` |
| Dunkelgrün | `#285040` | | Klee hell | `#8AC9B0` |
| Grün | `#316049` | | Klee | `#52907A` |
| Eukalyptus dunkel | `#445F54` | | | |

Lege sie als Tokens in `styles/tokens.css` an, nicht als Hex-Werte in den Komponenten. Sie weichen von der heutigen Sites-Palette (`#005538`, `#00261a`, `#00cc4f`) ab, siehe Frage 3.

**Österreich ist nicht gestaltet.** Leite es aus der vorhandenen AT-Palette und Gotham Narrow ab; GrueneTypeNeue und Raleway gibt es dort nicht. Prüfe die Kontraste neu und zeig Moritz Bilder, bevor es live geht.

### Schrift

Überschriften in Klar, Kacheln, Karte und Bild stehen in **Raleway 700**. Sites liefert heute nur GrueneTypeNeue und PT Sans aus. Für Deutschland `Raleway-Bold.woff2` (liegt in `apps/web/src/assets/fonts/`) nach `packages/sites-design/assets/fonts/` legen und in `SITE_BUNDLED_FONT_FILES` und `FACES` eintragen. Der CSP-Hash wird aus `siteFontFaceCss` berechnet und zieht mit. Nur auf diesen Formen vorladen.

## Neue Teile

### Kontakt speichern (`/<name>/kontakt.vcf`)

- Route in `sitePages.ts` **vor** `/:handle/:slug`, über `openSite`, damit eigene Domains und Weiterleitungen funktionieren. Das Host-Gate lässt den Pfad schon durch.
- 404, wenn die Website keine Visitenkarte ist.
- vCard 3.0, UTF-8, CRLF, `text/vcard; charset=utf-8`. `FN`, `N`, `TITLE`, `ORG`, `TEL`, `EMAIL`, `ADR`, `URL`; nur gefüllte Felder.
- Texte maskieren (`\`, `,`, `;`, Zeilenumbruch) und lange Zeilen falten. Ein Name mit Zeilenumbruch darf kein zusätzliches Feld erzeugen; dafür einen Test.
- Auf echtem iPhone und Android testen, ob sich der Kontakt direkt öffnet, auch aus dem Browser von Instagram.

### QR-Code

- Beim Rendern auf dem Server als Inline-SVG. `qrcode.react` ist im Monorepo schon vorhanden und reicht dafür; prüfe, dass es kein `style`-Attribut ausgibt.
- Ziel ist die kanonische Adresse, bei eigener Domain also diese.
- Fehlerkorrektur M, dunkel auf hell, vier Module Rand. Mit zwei Handys scannen, auch vom Bildschirm bei halber Helligkeit.

### Aufklappen, Umdrehen, Teilen

- Themen: `<details>` und `<summary>`, ohne Skript.
- QR-Seite bei Karte und Bild: ohne Skript über Anker und `:target`, der Fokus landet auf der gezeigten Seite. Die verdeckte Seite ist `display: none`, damit niemand hineintabbt.
- Teilen: kleines eigenes Skript nach dem Vorbild `client/siteConsent.ts` (`navigator.share`, sonst Link kopieren). Ohne Skript bleibt der Knopf verborgen.

### Übersicht

- Route `/sites/erstellen/formate`. Zwei Segmente wie bei `/sites/erstellen/vorschau`, damit kein Name unter `/sites/<name>` verdeckt wird.
- Vorschauen nicht nachbauen: `ScaledSitePreview` rendert echte Snapshots, sie braucht dafür eine Handy-Breite (heute fest 1200). Es sind 18 Handy- und 6 Desktop-Vorschauen, also erst laden, wenn sie in Sicht kommen.
- `Button` und `Tabs` aus `@gruenerator/ui`. Jeder Knopf heißt für Screenreader „Klar verwenden“ usw., sonst gibt es sechsmal „Verwenden“.
- „Verwenden“ legt an und öffnet den Editor. Name aus dem Profil, freie Adresse über `pickHandle` in `CreateFlow.tsx` (dafür herausziehen); ist sie belegt, `-links` oder `-karte` anhängen.
- Einstieg: eigene Einträge in `STUDIO_FORMATS` (`packages/shared/src/studio/formats.ts`), `sitesOnly`. Die Id `visitenkarte` ist dort schon vergeben (Druck, 85×55), nimm eine andere und unterscheide auch die Beschriftung.

### Editor

Kein neuer Editor. In den Einstellungen kommen „Design“ (die drei Designs der Form) und bei Visitenkarten „Kurz über dich“ mit Zeichenzähler und „Adresse“ dazu. „Farben“ zeigt die Namen aus der Tabelle oben. Angeboten werden nur Bausteine, die die Form zeichnet. Der Wechsel zwischen Designs verliert keine Inhalte.

Chat und MCP: `sites_lesen` gibt die Form mit aus; `site_neu_aufbauen` lehnt sie mit einer klaren Meldung ab, sonst ersetzt es die Karte durch eine Website.

## Fallen

1. **Kein `style="…"` und kein Inline-Skript.** `siteCsp` erlaubt nur das eigene Stylesheet, den Schrift-Hash und eigene Skripte. Inline-Stile verschwinden im Browser ohne sichtbaren Fehler, im Editor fällt es womöglich nicht auf. Immer die ausgelieferte Seite ansehen.
2. **Kontrast auf Fotos.** Der dunkle Verlauf hängt am Textblock, nicht am Bild, und wächst mit dem Text. Wo Text beginnt, muss er mindestens 72 % decken. Auf reinem Weiß sind das rechnerisch 5,5:1. Erweitere `photoContrast.vitest.ts` um diesen Fall.
3. **Mehr Kontrast und weniger Transparenz:** Bei `prefers-contrast: more` und `prefers-reduced-transparency` werden die Flächen deckend, bei `prefers-reduced-motion` entfallen Drehen und Einblenden.
4. **Wortlaut:** „Artikel“, nie „Beiträge“. „Heute“ gilt in der Zeitzone der Website (`formatPostDate` nutzt sie schon).
5. **IDs in der Landschaft** (`vfHimmel`, `vfRad` …) dürfen je Seite nur einmal vorkommen.
6. **Alte Apps** kennen die Formen nicht und zeigen sie als Website an. Das ist in Ordnung, darf aber nicht abstürzen.
7. `noindex` bleibt.

## Reihenfolge

1. Feld, Rundlauf-Test, Snapshot. Sichtbar ändert sich nichts.
2. Visitenkarte „Karte“ mit vCard und QR-Code, von Anfang bis Ende.
3. Die anderen beiden Visitenkarten und der Kurztext.
4. Linktree Klar und Plakat, erst feste Links, dann Live mit `postsFrom`.
5. Kacheln.
6. Übersicht und Einstiege. Erst hier wird es für andere sichtbar.
7. Österreich, danach Freigabe durch Moritz.

Je Schritt ein eigener PR.

## Fertig, wenn

- [ ] Jedes Design sieht bei 320, 390, 768 und 1280 px aus wie in `bilder/`, ohne waagerechtes Scrollen
- [ ] Langer Doppelname, voller Kurztext, fehlendes Foto, fehlende Telefonnummer und nur ein Link sehen gut aus
- [ ] Mit Tastatur bedienbar, Fokus sichtbar, Ziele mindestens 44 px hoch, bei 200 % Zoom nichts abgeschnitten
- [ ] `axe`-Test je Design nach dem Vorbild `document/a11y.vitest.ts`, dazu einmal mit VoiceOver oder NVDA durchgegangen
- [ ] Alle Designs funktionieren ohne JavaScript, außer Teilen
- [ ] Geht die Quelle der Artikel offline, zeigt der Linktree feste Links
- [ ] Eine bestehende Website rendert Zeichen für Zeichen wie vorher
- [ ] Designs in `scripts/renderFixtures.tsx` aufgenommen, neue Route in `apps/web/tests/e2e/a11yRoutes.ts`
- [ ] Produktnamen in `docs/CLAUDE-naming.md`, neue Regeln in `docs/CLAUDE-monorepo.md`
- [ ] `pnpm run ci` ist grün

## Offene Fragen an Moritz

Ohne Antwort gilt der Vorschlag.

1. **Soll „Live“ von selbst angehen, sobald es Artikel gibt?** Vorschlag: ja, abschaltbar.
2. **Wie heißt der Linktree in der Oberfläche?** „Linktree“ ist der Name eines anderen Anbieters. Vorschlag: vor dem Start einen eigenen Namen festlegen, etwa „Linkseite“; bis dahin steht das Wort an genau einer Stelle im Code.
3. **Farben und Raleway wie im Entwurf oder in der heutigen Sites-Palette?** Vorschlag: wie im Entwurf, weil er so abgenommen ist.
4. **Bleibt „Plakat“ als Visitenkarte dabei?** Vorschlag: ja.

## Was geprüft ist und was nicht

Angesehen sind die Entwürfe bei 390 und 1280 px, gerechnet die Kontraste auf weißem Foto. Dateien und Funktionen sind im Repo nachgelesen. **Nicht** geprüft sind Tastatur, Screenreader, echte Handys, das Scannen der QR-Codes, der vCard-Import und Österreich. Im Repo wurde nichts geändert oder ausgeführt.
