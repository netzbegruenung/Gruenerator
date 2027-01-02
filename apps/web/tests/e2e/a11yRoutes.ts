/**
 * Welche Routen aus `src/config/routes.ts` die Barrierefreiheits-Lane misst —
 * und, für jede andere, warum nicht.
 *
 * Bis 12/2026 stand in `a11y.spec.ts` eine handverlesene Liste von 28 Adressen.
 * Neue Seiten kamen dazu, wenn jemand daran dachte; `routes.ts` hatte zu dem
 * Zeitpunkt 207 Einträge. Seitdem gilt: jede Route ist entweder in `GEMESSEN`
 * oder in `AUSGENOMMEN`, mit einem Grund. Der Wächter dafür ist
 * `a11yRoutes.vitest.ts` — er liest die echte Routen-Konfiguration und wird rot,
 * sobald eine Route in keiner der beiden Listen steht oder ein Eintrag auf eine
 * Route zeigt, die es nicht mehr gibt.
 *
 * Reine Daten, ohne Playwright und ohne React: die Datei wird vom Playwright-
 * Prozess UND vom vitest-Wächter geladen.
 */

export interface GemesseneRoute {
  /** Der Pfad, wie er in `routes.ts` steht (`path`). */
  muster: string;
  /** Die besuchte Adresse; bei Mustern mit Parametern eine Adresse aus `apiFixtures.ts`. */
  url: string;
  /**
   * Ein Text aus dem festen Datenstand, der sichtbar sein muss, bevor axe läuft
   * (auch als Wert eines Eingabefelds). Pflicht für jedes Muster mit Parametern:
   * ohne passende Fixture zeigt eine solche Seite „nicht gefunden" oder einen
   * Leerzustand, und axe meldet über den brav null Verstöße.
   */
  inhalt?: string;
  /** Nur für Instanz-Admins sichtbar: der Bypass-Nutzer bekommt `is_admin`. */
  admin?: true;
  /**
   * Nur ohne Sitzung zu sehen (Angemeldete werden weitergeleitet). Gemessen
   * unter `gast.localhost`: dort greift der Bypass nicht (`isE2EBypassAllowedHost`).
   */
  ausgeloggt?: true;
}

export type Ausnahme =
  /**
   * Die Route leitet weiter. `url` wird im Block „Weiterleitungen" besucht, und
   * die Prüfung verlangt, dass sie auf einer gemessenen Route landet (hier oder
   * in einem anderen Block) — eine Weiterleitung auf eine ungemessene Seite
   * wäre sonst eine stille Lücke.
   */
  | { art: 'weiterleitung'; url: string }
  /** Gemessen, aber in einem eigenen Block, weil die Seite einen Zustand braucht. */
  | { art: 'anderer-block'; warum: string }
  /** Kanal `internal`: nur in der Entwicklung sichtbar, nie für Nutzer*innen ausgeliefert. */
  | { art: 'intern'; warum: string }
  /** Hängt an etwas, das die Lane nicht nachstellen kann. */
  | { art: 'externe-ressource'; warum: string }
  /** Rendert nichts, was ein Mensch bedient. */
  | { art: 'ohne-oberflaeche'; warum: string };

export const GEMESSEN: GemesseneRoute[] = [
  // Öffentliche Startseite: Angemeldete landen auf `/start`, deshalb ohne Sitzung.
  { muster: '/', url: '/', ausgeloggt: true },
  { muster: '/startseite', url: '/startseite', ausgeloggt: true },
  { muster: '/testsommer', url: '/testsommer' },
  { muster: '/login', url: '/login' },
  { muster: '/register', url: '/register', ausgeloggt: true },
  { muster: '/datenschutz', url: '/datenschutz' },
  { muster: '/impressum', url: '/impressum' },
  { muster: '/nutzungsbedingungen', url: '/nutzungsbedingungen' },
  { muster: '/ki-transparenz', url: '/ki-transparenz' },
  { muster: '/support', url: '/support' },

  // Chat-Einstieg; bis 08/2026 lag diese Seite auf `/workplace`.
  { muster: '/start/:tab?', url: '/start' },
  { muster: '/chat/:threadSlug?', url: '/chat' },
  {
    muster: '/chat/geteilt/:threadSlug',
    url: '/chat/geteilt/pruef-chat-abc123',
    inhalt: 'Wir fordern mehr Geld für Bus und Bahn.',
  },
  // Ein System-Agent kommt ohne API aus (`packages/shared/src/agents`).
  {
    muster: '/agents/:slug',
    url: '/agents/antrag',
    inhalt: 'Womit kann ich dir kommunalpolitisch helfen?',
  },
  { muster: '/agents/:identifier/edit', url: '/agents/pruef-agent/edit', inhalt: 'Prüf-Agent' },
  { muster: '/apps', url: '/apps' },
  { muster: '/suche', url: '/suche' },
  { muster: '/kommunal', url: '/kommunal' },

  // Grüneratoren, Marktplatz, Rezepte.
  { muster: '/grueneratoren', url: '/grueneratoren' },
  { muster: '/marktplatz', url: '/marktplatz' },
  {
    muster: '/marktplatz/landesverband/:slug',
    url: '/marktplatz/landesverband/gruene-berlin',
    inhalt: 'Grüne Berlin',
  },
  { muster: '/agentura/agent/:slug', url: '/agentura/agent/antrag', inhalt: 'Kommunalpolitik' },
  {
    muster: '/agentura/rezept/:mention',
    url: '/agentura/rezept/antrag',
    inhalt: 'Antrag für Stadt- oder Gemeinderat',
  },
  { muster: '/projekte/rezept/neu', url: '/projekte/rezept/neu' },
  {
    muster: '/projekte/rezept/:mention/bearbeiten',
    url: '/projekte/rezept/pruef-rezept/bearbeiten',
    inhalt: 'Prüf-Rezept',
  },
  { muster: '/wiederkehrend', url: '/wiederkehrend' },
  { muster: '/wiederkehrend/neu', url: '/wiederkehrend/neu' },
  {
    muster: '/wiederkehrend/:id/bearbeiten',
    url: '/wiederkehrend/task-1/bearbeiten',
    inhalt: 'Wöchentlicher Pressespiegel',
  },
  { muster: '/vorlagen', url: '/vorlagen' },
  { muster: '/vorlagen/v/:id', url: '/vorlagen/v/pruef-vorlage', inhalt: 'Prüf-Vorlage' },

  // Projekte.
  { muster: '/projekte', url: '/projekte' },
  {
    muster: '/projekte/:idOrSlug',
    url: '/projekte/88888888-8888-4888-8888-888888888888',
    inhalt: 'Prüf-Projekt',
  },
  { muster: '/rolle/:key', url: '/rolle/gruene-berlin', inhalt: 'Neuer Chat mit Rezept' },
  { muster: '/join-group/:joinToken', url: '/join-group/pruef-join', inhalt: 'Prüf-Projekt' },

  // Notebooks und Dokumente.
  { muster: '/notebooks/neu', url: '/notebooks/neu' },
  {
    muster: '/notebooks/:id/bearbeiten',
    url: '/notebooks/pruef-notebook-abc123/bearbeiten',
    inhalt: 'Prüf-Notebook',
  },
  {
    muster: '/notebooks/:idOrSlug/uebersicht',
    url: '/notebooks/parteitage/uebersicht',
    inhalt: '120 Dokumente',
  },
  // System-Notebooks lösen ohne API auf (`config/notebookPagesConfig.ts`).
  {
    muster: '/notebooks/:idOrSlug',
    url: '/notebooks/parteitage',
    inhalt: 'Parteitage',
  },
  {
    muster: '/documents/:documentId',
    url: '/documents/ffffffff-ffff-4fff-8fff-fffffffffff1',
    inhalt: 'Prüf-Beschluss',
  },
  { muster: '/papierkorb', url: '/papierkorb' },

  // Lage, Monitor, Transparenz.
  { muster: '/friends', url: '/friends', inhalt: 'Flyer freigeben' },
  {
    muster: '/themen/:topic',
    url: '/themen/mobilitaet',
    inhalt: 'Verkehrswende: Länder fordern mehr Geld für den Nahverkehr',
  },
  { muster: '/umfragen', url: '/umfragen' },
  { muster: '/umfragen/:land', url: '/umfragen/bayern', inhalt: 'Bayern' },
  { muster: '/transparenz', url: '/transparenz' },
  { muster: '/gruen-o-mat', url: '/gruen-o-mat' },
  { muster: '/experiments', url: '/experiments' },
  { muster: '/reisekosten', url: '/reisekosten' },
  { muster: '/reisekosten/neu', url: '/reisekosten/neu' },
  { muster: '/reisekosten/:slug', url: '/reisekosten/pruef-reise-abc123', inhalt: 'Düsseldorf' },

  // Werkzeuge.
  { muster: '/uebersetzer', url: '/uebersetzer' },
  { muster: '/vertonen', url: '/vertonen' },
  { muster: '/zeichenzaehler', url: '/zeichenzaehler' },
  { muster: '/scanner', url: '/scanner' },
  { muster: '/reel', url: '/reel' },
  { muster: '/voice-agent', url: '/voice-agent' },

  // Workplace (Designs, Medien und Office in einer Bibliothek) und Studio-Werkzeuge.
  { muster: '/workplace', url: '/workplace' },
  { muster: '/studio/profilbild', url: '/studio/profilbild' },
  { muster: '/studio/sticker', url: '/studio/sticker' },
  { muster: '/studio/sticker/neu', url: '/studio/sticker/neu' },
  { muster: '/studio/sticker/gestalten', url: '/studio/sticker/gestalten' },
  { muster: '/studio/video', url: '/studio/video' },
  { muster: '/video', url: '/video' },
  { muster: '/studio/ki-schnitt', url: '/studio/ki-schnitt', admin: true },
  {
    muster: '/studio/ki-schnitt/:slug',
    url: '/studio/ki-schnitt/pruef-schnitt-abc123',
    inhalt: 'Prüf-Schnitt',
    admin: true,
  },
  {
    muster: '/studio/ki-schnitt/:slug/:step',
    url: '/studio/ki-schnitt/pruef-reel-def123/teilen',
    inhalt: 'Prüf-Text für den Radweg',
    admin: true,
  },
  { muster: '/parteitage', url: '/parteitage', admin: true },
  {
    muster: '/sites/erstellen/formate',
    url: '/sites/erstellen/formate',
    inhalt: 'Dreht sich zum QR-Code, braucht kein Foto',
    admin: true,
  },
  { muster: '/mail-eingang', url: '/mail-eingang', inhalt: 'Prüf-Mail', admin: true },
  {
    muster: '/mail-eingang/:ref',
    url: '/mail-eingang/pruefm',
    inhalt: 'Wann wird der Radweg gebaut?',
    admin: true,
  },
  { muster: '/meetings', url: '/meetings', inhalt: 'Prüf-Meeting', admin: true },
  { muster: '/meetings/kalender', url: '/meetings/kalender', inhalt: 'Prüf-Termin', admin: true },
  {
    muster: '/meetings/kalender/mein',
    url: '/meetings/kalender/mein',
    inhalt: 'Prüf-Termin',
    admin: true,
  },
  {
    muster: '/meetings/kalender/:projekt',
    url: '/meetings/kalender/88888888-8888-4888-8888-888888888888',
    inhalt: 'Prüf-Projekt',
    admin: true,
  },
  {
    muster: '/meetings/aufnahmen',
    url: '/meetings/aufnahmen',
    inhalt: 'Prüf-Meeting',
    admin: true,
  },
  {
    muster: '/meetings/:slug',
    url: '/meetings/pruef-meeting-abcd23',
    inhalt: 'Wir prüfen den Kontrast.',
    admin: true,
  },
  {
    muster: '/meetings/:slug/pruefen',
    url: '/meetings/pruef-meeting-abcd23/pruefen',
    inhalt: 'Farben messen',
    admin: true,
  },
  {
    muster: '/meetings/auswertung/:recordingId',
    url: '/meetings/auswertung/pruef-aufnahme',
    inhalt: 'Stimmen unterscheiden',
    admin: true,
  },
  {
    muster: '/meetings/termine',
    url: '/meetings/termine',
    inhalt: 'Prüf-Terminumfrage',
    admin: true,
  },
  {
    muster: '/meetings/reisekosten',
    url: '/meetings/reisekosten',
    inhalt: 'Prüf-Reise',
    admin: true,
  },
  { muster: '/meetings/termine/neu', url: '/meetings/termine/neu', admin: true },
  {
    muster: '/termine/:token',
    url: '/termine/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    inhalt: 'Passt am besten',
  },
  {
    muster: '/termine/:token/bearbeiten',
    url: '/termine/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/bearbeiten',
    inhalt: 'Terminumfrage bearbeiten',
    admin: true,
  },
  {
    muster: '/parteitage/:slug',
    url: '/parteitage/pruef-parteitag',
    inhalt: 'Landesdelegiertenkonferenz Prüf-Land',
    admin: true,
  },

  // Boards. Das Kanban liegt auf `/boards/:id` — `/boards` ist eine
  // Weiterleitung. Die Routen-Prüfung sieht ein leeres Board (die Karten kommen
  // per Hocuspocus); die Karten misst `Barrierefreiheit: Board mit Karten`.
  {
    muster: '/boards/:id',
    url: '/boards/11111111-1111-4111-8111-111111111111',
    inhalt: 'Prüf-Board',
  },
  {
    muster: '/boards/public/:id',
    url: '/boards/public/11111111-1111-4111-8111-111111111111',
    inhalt: 'Prüf-Board',
  },

  // Geteilte und eigene Inhalte. Jede Route rendert mit den Fixtures in
  // apiFixtures.ts echten Inhalt (#6267).
  {
    muster: '/erklaert/:slug',
    url: '/erklaert/pruef-erklaerung-abc123',
    inhalt: 'Die Verkehrswende einfach erklärt',
  },
  {
    muster: '/e/:token',
    url: '/e/0123456789abcdef0123456789abcdef',
    inhalt: 'Die Verkehrswende einfach erklärt',
  },
  {
    muster: '/podcast/:slug',
    url: '/podcast/die-verkehrswende-abc123',
    inhalt: 'Die Verkehrswende',
  },
  { muster: '/share/:shareToken', url: '/share/pruef-token', inhalt: 'Prüf-Sharepic' },
  {
    muster: '/subtitler/share/:shareToken',
    url: '/subtitler/share/pruef-token',
    inhalt: 'Prüf-Reel',
  },

  // Nur für Instanz-Admins (adminToolsGate, RequireAdmin, sitesGate).
  { muster: '/next', url: '/next', inhalt: 'KI-Schnitt', admin: true },
  { muster: '/wrapped', url: '/wrapped', admin: true },
  { muster: '/wrapped/:lvId', url: '/wrapped/berlin', inhalt: 'Berlin', admin: true },
  { muster: '/admin/:section?/:documentId?', url: '/admin', admin: true },
  {
    muster: '/admin/landesverband/:lvId/:tab',
    url: '/admin/landesverband/berlin/nutzer',
    inhalt: 'Lena Hoffmann',
    admin: true,
  },
  { muster: '/voice-agent-test', url: '/voice-agent-test', admin: true },
];

const weiter = (url: string): Ausnahme => ({ art: 'weiterleitung', url });

export const AUSGENOMMEN: Record<string, Ausnahme> = {
  // Weiterleitungen. Jede wird besucht; sie muss auf einer gemessenen Route landen.
  '/texte/*': weiter('/texte/pressemitteilung'),
  '/workplace/wissen': weiter('/workplace/wissen'),
  '/wissen': weiter('/wissen'),
  '/studio': weiter('/studio'),
  '/office': weiter('/office'),
  '/workplace/arbeiten': weiter('/workplace/arbeiten'),
  // Die Übersicht der Websites ist der Filter `typ=site` im Workplace.
  '/sites': weiter('/sites'),
  '/agentura/rezept/neu': weiter('/agentura/rezept/neu'),
  '/agentura/rezept/:mention/bearbeiten': weiter('/agentura/rezept/pruef-rezept/bearbeiten'),
  '/agentura/skill/:mention': weiter('/agentura/skill/antrag'),
  '/agentura': weiter('/agentura'),
  '/agents': weiter('/agents'),
  // Neue Agents gibt es nicht mehr (AGENT_CREATION_CLOSED); beide Pfade führen zum Rezept-Editor.
  '/agents/new': weiter('/agents/new'),
  '/agents/new/manual': weiter('/agents/new/manual'),
  '/desk': weiter('/desk'),
  '/recherche': weiter('/recherche'),
  '/skills': weiter('/skills'),
  '/gruppen': weiter('/gruppen'),
  '/gruppen/:idOrSlug': weiter('/gruppen/88888888-8888-4888-8888-888888888888'),
  '/research': weiter('/research'),
  '/experiments/reisekosten': weiter('/experiments/reisekosten'),
  '/themen': weiter('/themen'),
  '/briefing': weiter('/briefing'),
  '/trends': weiter('/trends'),
  '/watcher': weiter('/watcher'),
  '/feed': weiter('/feed'),
  '/monitor': weiter('/monitor'),
  '/monitor/themen': weiter('/monitor/themen'),
  '/monitor/watcher': weiter('/monitor/watcher'),
  '/monitor/feed': weiter('/monitor/feed'),
  '/experiments/monitor': weiter('/experiments/monitor'),
  '/experiments/monitor/themen': weiter('/experiments/monitor/themen'),
  '/experiments/monitor/watcher': weiter('/experiments/monitor/watcher'),
  '/experiments/monitor/feed': weiter('/experiments/monitor/feed'),
  '/monitor/themen/:topic': weiter('/monitor/themen/mobilitaet'),
  '/experiments/monitor/themen/:topic': weiter('/experiments/monitor/themen/mobilitaet'),
  '/monitor/umfragen': weiter('/monitor/umfragen'),
  '/experiments/monitor/umfragen': weiter('/experiments/monitor/umfragen'),
  '/admin/skills': weiter('/admin/skills'),
  '/admin/bgst': weiter('/admin/bgst'),
  // Ohne Reiter leitet die LV-Verwaltung auf die Einstellungen weiter; nur der
  // Reiter `nutzer` ist eine Seite.
  '/admin/landesverband/:lvId': weiter('/admin/landesverband/berlin'),
  '/vorlagen/meine': weiter('/vorlagen/meine'),
  '/datenbank/vorlagen': weiter('/datenbank/vorlagen'),
  '/notebooks': weiter('/notebooks'),
  '/notebooks/meine': weiter('/notebooks/meine'),
  '/notebooks/meine/neu': weiter('/notebooks/meine/neu'),
  '/gruene-notebook': weiter('/gruene-notebook'),
  '/gruene-bundestag': weiter('/gruene-bundestag'),
  '/gruenerator-notebook': weiter('/gruenerator-notebook'),
  '/gruene-oesterreich': weiter('/gruene-oesterreich'),
  '/gruene-hamburg': weiter('/gruene-hamburg'),
  '/gruene-schleswig-holstein': weiter('/gruene-schleswig-holstein'),
  '/gruene-thueringen': weiter('/gruene-thueringen'),
  '/gruene-bayern': weiter('/gruene-bayern'),
  '/gruene-berlin': weiter('/gruene-berlin'),
  '/gruene-mecklenburg-vorpommern': weiter('/gruene-mecklenburg-vorpommern'),
  '/gruene-brandenburg': weiter('/gruene-brandenburg'),
  '/gruene-sachsen-anhalt': weiter('/gruene-sachsen-anhalt'),
  '/gruene-sachsen': weiter('/gruene-sachsen'),
  '/gruene-hessen': weiter('/gruene-hessen'),
  '/gruene-saarland': weiter('/gruene-saarland'),
  '/gruene-nrw': weiter('/gruene-nrw'),
  '/kommunalwiki': weiter('/kommunalwiki'),
  '/boell-stiftung': weiter('/boell-stiftung'),
  '/gruenblog': weiter('/gruenblog'),
  '/notebook': weiter('/notebook'),
  '/notebook/:id': weiter('/notebook/parteitage'),
  '/document/:id': weiter('/document/22222222-2222-4222-8222-222222222222'),
  '/reel/beta': weiter('/reel/beta'),
  '/reel/studio': weiter('/reel/studio'),
  '/voice': weiter('/voice'),
  '/transfer': weiter('/transfer'),
  '/transkription': weiter('/transkription'),
  '/gruenerator/erstellen': weiter('/gruenerator/erstellen'),
  '/gruenerator/:slug': weiter('/gruenerator/pressemitteilung'),
  '/agent/:slug': weiter('/agent/antrag'),
  '/prompt/:slug': weiter('/prompt/pressemitteilung'),
  '/ask': weiter('/ask'),
  '/dein-gruenerator': weiter('/dein-gruenerator'),
  '/chat/settings': weiter('/chat/settings'),
  '/app': weiter('/app'),
  '/media-library': weiter('/media-library'),
  '/image-studio': weiter('/image-studio'),
  '/image-studio/:category': weiter('/image-studio/templates'),
  '/image-studio/:category/:type': weiter('/image-studio/templates/dreizeilen'),
  '/bild-editor': weiter('/bild-editor'),
  '/imagine': weiter('/imagine'),
  '/imagine/:type': weiter('/imagine/pure'),
  '/canvas': weiter('/canvas'),
  '/studio/bild': weiter('/studio/bild'),
  '/studio/erweitern': weiter('/studio/erweitern'),
  '/studio/freistellen': weiter('/studio/freistellen'),
  '/studio/mediathek': weiter('/studio/mediathek'),
  '/studio/sticker/entdecken': weiter('/studio/sticker/entdecken'),
  '/studio/templates/profilbild': weiter('/studio/templates/profilbild'),
  '/studio/ki': weiter('/studio/ki'),
  '/studio/ki/:type': weiter('/studio/ki/pure'),
  '/studio/gallery': weiter('/studio/gallery'),
  '/studio/freitext': weiter('/studio/freitext'),
  '/studio/:category': weiter('/studio/templates'),
  '/studio/:category/:type': weiter('/studio/templates/dreizeilen'),
  '/docs': weiter('/docs'),
  '/docs/:id': weiter('/docs/22222222-2222-4222-8222-222222222222'),
  '/sheets': weiter('/sheets'),
  '/presentations': weiter('/presentations'),
  '/boards': weiter('/boards'),
  '/sites/login': weiter('/sites/login'),
  '/sites/demo': weiter('/sites/demo'),
  '/sites/edit': weiter('/sites/edit'),

  // In einem eigenen Block gemessen.
  '/office/:id': {
    art: 'anderer-block',
    warum:
      'Die Editoren brauchen einen Collab-Server; `Barrierefreiheit: Office-Editoren` misst alle vier mit dem Hocuspocus-Ersatz.',
  },
  '/mobile-editor': {
    art: 'anderer-block',
    warum:
      'Wird per postMessage befüllt wie in der App-WebView; `Barrierefreiheit: Canvas-Editor` misst ihn so.',
  },
  '*': {
    art: 'anderer-block',
    warum: 'Die Nicht-gefunden-Seite misst `Barrierefreiheit: Nicht-gefunden-Seite`.',
  },
  '/settings': {
    art: 'anderer-block',
    warum: 'Öffnet den Einstellungsdialog über `/start`; jeden Bereich misst `Zustände`.',
  },
  '/settings/:tab': {
    art: 'anderer-block',
    warum: 'Öffnet den Einstellungsdialog über `/start`; jeden Bereich misst `Zustände`.',
  },
  '/profile': {
    art: 'anderer-block',
    warum: 'Alter Pfad des Einstellungsdialogs; die Bereiche misst `Zustände`.',
  },
  '/profile/:tab': {
    art: 'anderer-block',
    warum: 'Alter Pfad des Einstellungsdialogs; die Bereiche misst `Zustände`.',
  },
  '/profile/:tab/*': {
    art: 'anderer-block',
    warum: 'Alter Pfad des Einstellungsdialogs; die Bereiche misst `Zustände`.',
  },
  '/sites/erstellen': {
    art: 'anderer-block',
    warum:
      'Der Website-Creator ist ein Gespräch mit dem Modell; `sites.spec.ts` (create, edit, publish) spielt Skizze und Anlegen über die Fenster-Events und misst ihn mit axe.',
  },
  '/sites/chatbots/:slug': {
    art: 'anderer-block',
    warum:
      'Der Chatbot-Editor ist das Formular `ChatbotSettings`, dasselbe wie unter Einstellungen → Chatbot im Website-Editor; `packages/sites/src/components/editor/settings/ChatbotSettings.vitest.tsx` misst es mit axe.',
  },
  '/sites/:handle/*': {
    art: 'anderer-block',
    warum:
      'Der Website-Editor samt Blog (`blog`) braucht einen Hocuspocus mit Entwurf; `sites.spec.ts` (Rollen im Editor) misst den Editor, `packages/sites/src/blog/BlogPages.vitest.tsx` die Artikelliste mit axe.',
  },

  // Kanal `internal`.
  '/icon-test': { art: 'intern', warum: 'Testseite für Icon-Animationen.' },
  '/kugel-test': { art: 'intern', warum: 'Testseite für die Sprachsynthese.' },
  '/labor/bundestag': { art: 'intern', warum: 'Laborseite für Bundestagsfragen.' },
  '/voice-agent-test/mobil': { art: 'intern', warum: 'Mobile Testfassung des Voice-Agents.' },

  // Nicht nachstellbar.
  '/meetings/aufnahme': {
    art: 'externe-ressource',
    warum:
      'Zeigt nur eine laufende Aufnahme und braucht dafür ein Mikrofon, sonst führt sie zu /meetings. Rollen und Bedienung prüft recording.vitest.tsx mit axe.',
  },
  '/studio/videoeditor': {
    art: 'externe-ressource',
    warum:
      'Bettet den Video Editor aus dem privaten Repo `gruenerator-videoeditor` per iframe ein (`/videoeditor/app/`); das Bundle liegt nicht in diesem Repo.',
  },
  '/studio/videoeditor/:slug': {
    art: 'externe-ressource',
    warum: 'Wie `/studio/videoeditor`: das iframe zeigt eine App, die nicht in diesem Repo liegt.',
  },
  '/studio/canvas/:id': {
    art: 'externe-ressource',
    warum:
      'Lädt ein ggraphic-Dokument (Dokumentversion 4) über Hocuspocus; der Ersatz in dieser Lane spricht nur Office- und Board-Dokumente. Am echten Stack: canvas-context-menu.spec.ts. Die Editor-Oberfläche misst der Block „Canvas-Editor“ über `/mobile-editor`.',
  },
  '/studio/sharepic/neu': {
    art: 'externe-ressource',
    warum:
      'Legt per `POST /api/canvas` eine Leinwand an und springt auf `/studio/canvas/:id` (siehe dort); eine eigene Oberfläche hat die Route nicht.',
  },
  '/studio/vorlage/:id': {
    art: 'externe-ressource',
    warum:
      'Wie `/studio/sharepic/neu`: legt aus der Vorlage eine Leinwand an und springt auf `/studio/canvas/:id`.',
  },
  '/studio/druck/:id': {
    art: 'externe-ressource',
    warum:
      'Wie `/studio/sharepic/neu`: legt ein Print-Format an und springt auf `/studio/canvas/:id`.',
  },
  '/oauth/consent': {
    art: 'externe-ressource',
    warum:
      'Zeigt nur eine laufende OAuth-Autorisierung eines MCP-Clients an; die Anfrage dazu entsteht auf dem Better-Auth-Server.',
  },

  // Ohne Bedienoberfläche.
  '/mobile-render': {
    art: 'ohne-oberflaeche',
    warum: 'Unsichtbarer Sharepic-Renderer für die versteckte WebView der App.',
  },
  '/render-host': {
    art: 'ohne-oberflaeche',
    warum: 'Unsichtbarer Sharepic-Renderer für den Server-Dienst `services/canvas-render`.',
  },
};

/** `/notebooks/:idOrSlug` → `^/notebooks/[^/]+$`; `?` macht ein Segment optional, `*` nimmt den Rest. */
export function musterRegex(muster: string): RegExp {
  if (muster === '*') return /^.*$/;
  const teile = muster
    .split('/')
    .filter(Boolean)
    .map((seg) => {
      if (seg === '*') return '(?:/.*)?';
      if (seg.startsWith(':')) return seg.endsWith('?') ? '(?:/[^/]+)?' : '/[^/]+';
      return `/${seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`;
    });
  return new RegExp(`^${teile.join('') || '/'}/?$`);
}
