/**
 * Every row the settings surfaces render, in one place.
 *
 * Before this, each row carried its own `title`/`description` as literal JSX in
 * whichever tab happened to render it, so the wording of the settings surface
 * lived in four files and nothing could enumerate it — not a search, not the
 * documentation. `<SettingsRow id="…">` on web and `settingsRow(id)` on mobile
 * now look their labels up here, which keeps the wording consistent and lets
 * the docs embed it (documentation/scripts/generate-settings.mjs reads this
 * file; the article fails its audit when a row appears here without being
 * described).
 *
 * It lives in `@gruenerator/shared` rather than in `apps/web` because mobile
 * shows a deliberate subset of the same settings. When the catalog sat next to
 * the web dialog, a setting added on web was simply invisible on mobile and
 * nothing said so — the exact drift that left the chat composer's "+" menu
 * without Rezepte, Funktionen and Konnektoren for months.
 *
 * A row whose label is inherently dynamic (a connected service's name, a
 * document title) does not belong here — those stay in their component.
 */

import { type FriendId } from '@gruenerator/contracts';

/**
 * Tabs of the web settings dialog. Mobile groups the same ids differently.
 *
 * Ein Reiter-Schlüssel ist nicht frei umbenennbar: `/settings/:tab` löst über
 * ihn auf. Wird einer zusammengelegt, bleibt der alte Name als Alias in
 * `SETTINGS_TAB_MAP` (apps/web … settings/SettingsRedirect.tsx) stehen — hier
 * verschwindet er.
 *
 * `barrierefreiheit` ist am 28.08.2026 in `datenschutz` aufgegangen und steht
 * seit 17.11.2026 als „Bedienungshilfen" in `allgemein`; die Zeilen-ids
 * `barrierefreiheit.*` sind davon unberührt (apps/mobile liest zwei davon über
 * `getSettingsEntry`). `konto` ist ein eigener Bereich (Grüner Login,
 * Papierkorb, Konto löschen); die Zeilen-ids `allgemein.konto` und
 * `allgemein.papierkorb` behalten ihren Namen.
 *
 * `baeume` ist in `nutzung` aufgegangen (das Kontingent steht über dem
 * Verbrauch, der es aufbraucht). `tagesbriefing` war vom 11.11. bis 03.12.2026
 * ein eigener Bereich, dann eine Zeile in `allgemein`; seit 24.12.2026 schreibt
 * Groala das Briefing, eingestellt wird es bei den Friends.
 *
 * `antragsgruen` und `nuudel` sind am 03.12.2026 als Abschnitte in `wolke`
 * („Wolke & Grüne Tools") aufgegangen.
 *
 * `websites` („Meine Websites") ist am 21.12.2026 aus den Einstellungen
 * herausgewandert: Websites verbindest du direkt im Notebook (Hub →
 * WordPress). Der alte Pfad `/settings/websites` leitet dorthin um
 * (PAGE_REDIRECTS in apps/web … settings/SettingsRedirect.tsx).
 *
 * `briefe` ist am 21.12.2026 mit `reisekosten` zu „Reisen & Briefe" zusammengelegt;
 * der Schlüssel bleibt `reisekosten`, `/settings/briefe` leitet dorthin.
 */
export type SettingsTab =
  | 'onboarding'
  | 'allgemein'
  | 'konto'
  | 'hintergrund'
  | 'datenschutz'
  | 'friends'
  | 'personalisierung'
  | 'rollen'
  | 'landesverband'
  | 'reisekosten'
  | 'erinnerungen'
  | 'modelle'
  | 'benachrichtigungen'
  | 'wolke'
  | 'konnektoren'
  | 'nutzung'
  | 'support';

export type SettingsPlatform = 'web' | 'mobile';

export interface SettingsCatalogEntry {
  /** Stable id, `<tab>.<row>`. Referenced by the platforms' row components. */
  id: string;
  tab: SettingsTab;
  title: string;
  description?: string;
  /**
   * Where this row exists. Omitted means web-only — the safe default, since
   * mobile is the deliberate subset and every entry predating this field was
   * written for the web dialog.
   *
   * This is what makes "what does web have that mobile doesn't?" a question the
   * code answers instead of a judgement call.
   */
  platforms?: readonly SettingsPlatform[];
  /**
   * Die Zeile gehört zu diesem Friend (experimentell). Die Suche zeigt sie nur
   * mit Zugang zu ihm, die Doku führt sie nicht.
   */
  friend?: FriendId;
}

const BOTH: readonly SettingsPlatform[] = ['web', 'mobile'];

export const SETTINGS_CATALOG: readonly SettingsCatalogEntry[] = [
  {
    // In the app the Konto page is where logging out and deleting the account
    // live; name and e-mail are read-only there, as on the web.
    id: 'allgemein.konto',
    tab: 'konto',
    title: 'Konto',
    description:
      'Name, Benutzername und E-Mail stammen aus deinem Grünen Login und werden dort geändert',
    platforms: BOTH,
  },
  {
    id: 'allgemein.aussehen',
    tab: 'allgemein',
    title: 'Aussehen',
    description: 'Farbschema der Oberfläche',
    platforms: BOTH,
  },
  {
    // Eigener Bereich statt einer Zeile in Allgemein: die Auswahl ist eine
    // Fläche aus Vorschau-Kacheln, keine Steuerung, die rechts neben eine
    // Beschriftung passt.
    //
    // „Startseite" meint die Fläche, auf der man nach dem Anmelden steht — den
    // Chat-Start. Der alte Name „Chat-Hintergrund" las sich, als ginge es um
    // die Fläche hinter einem laufenden Gespräch; gemeint war immer die
    // Startfläche.
    id: 'hintergrund.startseite',
    tab: 'hintergrund',
    title: 'Startseiten-Hintergrund',
    description: 'Färbt den Schimmer hinter dem Chat-Start und den Senden-Button darauf',
    platforms: BOTH,
  },
  {
    id: 'allgemein.sprache',
    tab: 'allgemein',
    title: 'Sprache & Region',
    description: 'Wortwahl und Inhalte für Deutschland oder Österreich',
    platforms: BOTH,
  },
  {
    // Web-only: the app has its own start screen and ignores `start_layout`.
    id: 'allgemein.startlayout',
    tab: 'allgemein',
    title: 'Aufbau der Startseite',
    description: 'Alles auf einer Seite oder Chat und Arbeiten als Tabs',
  },
  {
    // Web-only until mobile actually acts on `default_startpage`. Nothing in the
    // app reads it today, so offering the row would be a control that visibly
    // does nothing on the device you set it on.
    id: 'allgemein.startseite',
    tab: 'allgemein',
    title: 'Startseite',
    description: 'Welcher Bereich sich auf der Startseite zuerst zeigt',
  },
  {
    // Web-only for now: the choice is applied server-side, so the app speaks
    // with it too — it just has no row to change it yet.
    id: 'allgemein.stimme',
    tab: 'allgemein',
    title: 'Stimme',
    description: 'Mit welcher Stimme dir der Grünerator Texte vorliest',
  },
  {
    id: 'allgemein.feedbackButton',
    tab: 'allgemein',
    title: 'Support-Button',
    description:
      'Darstellung des schwebenden Support-Buttons: mit Text, nur als Icon oder ganz ausgeblendet — er lässt sich in jede Bildschirmecke ziehen',
  },
  {
    // Web-only: beide Schalter schreiben in den localStorage bzw. das Profil des
    // Browsers, in dem Umami überhaupt läuft. Die App lädt kein Umami.
    id: 'datenschutz.reichweitenmessung',
    tab: 'datenschutz',
    title: 'Reichweitenmessung',
    description:
      'Anonyme Statistik mit Umami (eigene Server, EU). Nur nach Einwilligung — jederzeit widerrufbar',
  },
  {
    // Auf beiden Plattformen, anders als die Reichweitenmessung darüber: die
    // Einwilligung hängt am Profil und gilt geräteübergreifend, also muss sie
    // auch dort widerrufbar sein, wo man gerade ist.
    id: 'datenschutz.ki-einwilligung',
    tab: 'datenschutz',
    title: 'Einwilligung in die KI-Verarbeitung',
    description:
      'Ausdrückliche Einwilligung nach Art. 9 DSGVO, weil sich aus deinen Eingaben politische Meinungen ergeben können',
    platforms: BOTH,
  },
  {
    // Die ältere Einwilligung: gezeigt nur, wo sie noch gilt, damit man sie
    // widerrufen kann. Neu gefragt wird nach `friends.community`.
    id: 'datenschutz.sharepic-qualitaet',
    tab: 'datenschutz',
    title: 'Sharepics zur Qualitätskontrolle',
    description:
      'Kopien deiner Chat-Sharepics ohne Gesichter, nur für die Admins sichtbar und ohne deinen Namen, 90 Tage lang. Ausschalten löscht alle Kopien',
  },
  // „Deine Daten": was gespeichert ist, was geteilt ist, und es mitnehmen
  // (Art. 15/20 DSGVO). Nur der Export auch in der App: wer nur die App nutzt,
  // braucht einen Weg, seine Daten mitzunehmen (#6709).
  {
    id: 'datenschutz.export',
    tab: 'datenschutz',
    title: 'Daten exportieren',
    description:
      'Deine Chats, Erinnerungen, Dokumente, Agents, Rezepte und Vorlagen als ZIP. Medien lädst du in der Mediathek herunter',
    platforms: BOTH,
  },
  {
    id: 'datenschutz.geteilt',
    tab: 'datenschutz',
    title: 'Geteilte Inhalte',
    description:
      'Alles, was du per Link oder öffentlich teilst. Hier kannst du jede Freigabe beenden',
  },
  {
    id: 'datenschutz.dateien',
    tab: 'datenschutz',
    title: 'Hochgeladene Dateien',
    description: 'Dateien, die du in Chats angehängt hast',
  },
  {
    id: 'datenschutz.gedaechtnis',
    tab: 'datenschutz',
    title: 'Gedächtnis',
    description: 'Was sich der Grünerator über dich merkt',
  },
  {
    id: 'datenschutz.konto',
    tab: 'datenschutz',
    title: 'Konto',
    description:
      'Gelöschtes aus dem Papierkorb zurückholen oder dein Konto mit allen Daten löschen',
  },
  {
    id: 'barrierefreiheit.animationen',
    tab: 'allgemein',
    title: 'Animationen reduzieren',
    description:
      'Schaltet dekorative Animationen und Übergänge ab — folgt sonst automatisch der Einstellung deines Betriebssystems',
    platforms: BOTH,
  },
  {
    id: 'barrierefreiheit.transparenz',
    tab: 'allgemein',
    title: 'Transparenz reduzieren',
    description:
      'Entfernt durchscheinende Flächen und Unschärfe-Effekte — folgt sonst automatisch der Einstellung deines Betriebssystems',
    platforms: BOTH,
  },
  {
    // Web-only: the canvas editor's reading-order list; the app's editor has no sidebar list.
    id: 'barrierefreiheit.seitenelemente',
    tab: 'allgemein',
    title: 'Seitenelemente im Editor',
    description:
      'Zeigt im Sharepic- und Folien-Editor die Liste „Seitenelemente“: alle Elemente der Seite in der Reihenfolge, in der ein Screenreader sie vorliest (auch mit Alt+Umschalt+E)',
    platforms: ['web'],
  },
  {
    // Web-only: this resets the driver.js tours through Workplace, Dokumente,
    // Tabellen, Präsentationen, Projekte und Sharepic-Studio — surfaces the app doesn't
    // have. The app's "Einführung erneut ansehen" opens its own onboarding and is
    // a different thing, not this row.
    id: 'allgemein.touren',
    tab: 'allgemein',
    title: 'Einführungs-Touren zurücksetzen',
    description:
      'Zeigt die Touren durch Workplace, Dokumente, Tabellen, Präsentationen, Projekte und das Sharepic-Studio beim nächsten Öffnen wieder an.',
  },
  {
    // Web-only: der Schalter steht in Allgemein; die Aufgaben selbst laufen unabhängig davon.
    id: 'allgemein.geplanteAufgaben',
    tab: 'allgemein',
    title: 'Geplante Aufgaben',
    description:
      'Der Grünerator führt eine Aufgabe regelmäßig von selbst aus, etwa jeden Montag. Experimentell. Aus: keine neuen Aufgaben, weder im Chat noch in den Grüneratoren oder Projekten. Bestehende Aufgaben laufen weiter und lassen sich unter /wiederkehrend verwalten.',
  },
  {
    // Web-only, wie der Bereich selbst: die Einrichtung stellt Rolle, Friend und
    // Hintergrund ein, und die Rollen legt man laut Katalog ohnehin am Rechner
    // an. Die Zeile steht in Allgemein, weil der Bereich „Onboarding" nach dem
    // Abschluss verschwindet — ohne sie gäbe es keinen Weg zurück.
    id: 'allgemein.onboarding',
    tab: 'allgemein',
    title: 'Einrichtung erneut starten',
    description:
      'Holt den Bereich „Onboarding" zurück und führt noch einmal durch Rolle, Friend und Hintergrund.',
  },
  {
    // Web-only, und nur ein Einstieg: der Papierkorb ist eine eigene Seite
    // (/papierkorb), kein Bereich des Dialogs.
    id: 'allgemein.papierkorb',
    tab: 'konto',
    title: 'Papierkorb',
    description: 'Gelöschte Inhalte 30 Tage lang wiederherstellen oder vorher endgültig löschen',
  },
  {
    // Web-only: die App kann noch nichts hochladen und zeigt weiter den Friend.
    id: 'konto.profilbild',
    tab: 'konto',
    title: 'Profilbild',
    description:
      'Dein Friend oder ein eigenes Bild. So sehen dich andere in Projekten, Boards und Kommentaren.',
  },
  {
    // Die Id bleibt (F1, Suche und App kennen sie); seit 12/2026 ist der Friend
    // vom Profilbild getrennt (`konto.profilbild`).
    id: 'friends.avatar',
    tab: 'friends',
    title: 'Dein Friend',
    description:
      'Begleitet dich durch den Grünerator. Ohne eigenes Profilbild ist er auch dein Profilbild.',
    platforms: BOTH,
  },
  {
    // Web-only for now: the question comes up in the web chat, so the place to
    // change it is there too. The app neither asks nor changes it.
    id: 'friends.community',
    tab: 'friends',
    title: 'Mit der Friends-Community teilen',
    description:
      'Sharepics, die du im Chat erstellst, und Social-Media-Texte, die du kopierst. Soli soll daraus allgemein lernen und Trends erkennen, gibt deine Texte und Details aber nicht an andere weiter. Admins können die Inhalte ohne deinen Namen sehen. Nach 90 Tagen wird alles gelöscht, beim Ausschalten sofort',
  },
  {
    id: 'friends.lernen',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Was der Friend von dir lernt',
    description:
      'Der Friend lernt aus dem, was du mit seinen Vorschlägen machst — antworten, bearbeiten, kopieren, herunterladen, posten. Wann du seinen Chat öffnest, wird gespeichert, damit er aufhört zu schreiben, wenn du länger nicht hineinschaust. Andere sehen davon nur Summen ab fünf Personen. Die Sharepic-Entwürfe des Friends sehen Instanz-Admins ohne Angabe, von wem sie stammen, um zu erkennen, was gut ankommt; deine eigenen Änderungen daran nicht.',
  },
  // Grünerator Friends (Zugang je Friend): die Einstellungen
  // des Social-Media-Friends, in Web und App. Nur die Vorgaben für alle im
  // Projekt setzt man am Rechner.
  {
    id: 'friends.social.proaktiv',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Meldet sich von selbst',
    description: 'Einmal am Tag nachsehen, ob es einen Anlass zum Posten gibt — sonst schweigt er',
  },
  {
    id: 'friends.social.uhrzeit',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Uhrzeit',
    description: 'Frühestens ab dieser Stunde',
  },
  {
    id: 'friends.social.sharepic',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Sharepic-Entwurf mitschicken',
    description: 'Der Nachricht liegt gleich ein Sharepic bei, das du im Chat weiterbearbeitest',
  },
  {
    id: 'friends.social.mail',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Auch per Mail',
    description: 'Die Nachricht kommt zusätzlich an deine E-Mail-Adresse',
  },
  {
    id: 'friends.social.projekt',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Projekt',
    description:
      'Seine Anweisungen, Dateien und das Projekt-Gedächtnis gelten im Chat und in der Nachricht',
  },
  {
    id: 'friends.social.projekt_vorgaben',
    tab: 'friends',
    friend: 'social',
    title: 'Für alle im Projekt',
    description:
      'Als Admin des Projekts legst du fest, was für alle gilt, die nichts Eigenes eintragen',
  },
  {
    id: 'friends.social.postet_fuer',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Wofür postest du?',
    description: 'Zum Beispiel „Ratsfraktion Hennef“ — landet in Nachricht und Sharepic',
  },
  {
    id: 'friends.social.account',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Dein Account',
    description: 'Dein eigener Account-Name, als Hintergrund',
  },
  {
    id: 'friends.social.landesverband',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Landesverband',
    description: 'Dessen Posts der Friend neben Bund und Fraktion liest',
  },
  {
    id: 'friends.social.plattformen',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Plattformen',
    description: 'Welche Posts der Friend liest',
  },
  {
    id: 'friends.social.jahrestage',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Jahrestage',
    description: 'Auch an Posts von heute vor einem Jahr erinnern',
  },
  {
    id: 'friends.social.boards',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Boards und Projekt',
    description:
      'Für die tägliche Nachricht: deine Karten und Karten ohne Zuständige auf eigenen Boards, die in den nächsten Tagen fällig sind, und neue Beiträge im gewählten Projekt',
  },
  {
    id: 'friends.social.ordner',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Ordner',
    description:
      'Für die tägliche Nachricht: neue Dateien in höchstens fünf Ordnern. Gelesen werden nur Name und Datum, nicht der Inhalt',
  },
  {
    id: 'friends.social.kalender',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Kalender',
    description:
      'Für die tägliche Nachricht: Termine der nächsten drei Tage aus deinen verbundenen Kalendern',
  },
  {
    id: 'friends.social.konnektor',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Konnektor im Chat',
    description:
      'Den nutzt er im Chat, solange du keinen anderen mit @ erwähnst. Die tägliche Nachricht liest keine Konnektoren',
  },
  {
    id: 'friends.social.ton',
    tab: 'friends',
    friend: 'social',
    platforms: BOTH,
    title: 'Ton',
    description: 'Wie der Friend dir schreibt',
  },
  {
    id: 'friends.social.instagram_export',
    tab: 'friends',
    friend: 'social',
    title: 'Instagram-Export',
    description:
      'Deine eigenen Posts, Reels und Stories, damit der Friend sie auswerten kann. Gelesen werden nur Texte, Daten und Kennzahlen, keine Bilder und keine Nachrichten',
  },
  // Groala: das Tagesbriefing und was darin steht.
  {
    id: 'friends.assistenz.tagesbriefing',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Tagesbriefing',
    description: 'Morgens steht da, was bei dir ansteht. Gibt es nichts, schreibt Groala nicht',
  },
  {
    id: 'friends.assistenz.uhrzeit',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Uhrzeit',
    description: 'Öffnest du den Grünerator früher, bekommst du das Briefing schon dann (ab 5 Uhr)',
  },
  {
    id: 'friends.assistenz.wochentage',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Wochentage',
    description: 'An diesen Tagen bekommst du das Briefing',
  },
  {
    id: 'friends.assistenz.push',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Push aufs Handy',
    description: 'Nur die Anzahl, keine Titel. Geht nur, wenn die App Mitteilungen senden darf',
  },
  {
    id: 'friends.assistenz.mail',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Auch per Mail',
    description: 'Die Mail nennt nur Anzahlen und einen Link, keine Titel',
  },
  {
    id: 'friends.assistenz.boards',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Boards und Projekte',
    description:
      'Deine offenen Karten, Karten mit Datum ohne Namen auf deinen eigenen Boards und neue Beiträge in deinen Projekten',
  },
  {
    id: 'friends.assistenz.kalender',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Kalender',
    description: 'Deine Termine von heute und morgen aus Grünerator, Google und Outlook',
  },
  {
    id: 'friends.assistenz.ordner',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Ordner',
    description: 'Neue Dateien in höchstens fünf Ordnern. Gelesen werden nur Name und Datum',
  },
  {
    id: 'friends.assistenz.lage',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Lage des Tages',
    description: 'Was heute politisch wichtig ist',
  },
  {
    id: 'friends.assistenz.parteinews',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Neues von den Grünen',
    description: 'Aktuelle Meldungen deiner Partei',
  },
  {
    id: 'friends.assistenz.rueckblick',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Rückblick und Vorschläge',
    description: 'Woran du zuletzt gearbeitet hast und wie du weitermachen kannst',
  },
  {
    id: 'friends.assistenz.ton',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Ton',
    description: 'Wie Groala dir schreibt',
  },
  {
    id: 'friends.assistenz.konnektor',
    tab: 'friends',
    friend: 'assistenz',
    platforms: BOTH,
    title: 'Konnektor im Chat',
    description:
      'Den nutzt Groala im Chat, solange du keinen anderen mit @ erwähnst. Das Briefing liest keine Konnektoren',
  },
  {
    // Web-only: the app has no Reisekosten form yet.
    id: 'reisekosten.angaben',
    tab: 'reisekosten',
    title: 'Angaben für Abrechnungen',
    description:
      'Funktion, Wahl/Beschluss, Anschrift und Telefon. Der Grünerator trägt sie in jede Reisekostenabrechnung ein, auch im Chat.',
  },
  {
    id: 'reisekosten.bankverbindung',
    tab: 'reisekosten',
    title: 'Bankverbindung',
    description:
      'IBAN und BIC bleiben nur in diesem Browser. Im Chat bleibt die IBAN leer und wird auf dem Ausdruck von Hand eingetragen.',
  },
  {
    id: 'reisekosten.abrechnungen',
    tab: 'reisekosten',
    title: 'Deine Abrechnungen',
    description: 'Alle gespeicherten Abrechnungen, auch die im Chat erstellten',
  },
  {
    id: 'reisekosten.briefkoepfe',
    tab: 'reisekosten',
    title: 'Briefköpfe',
    description: 'Absender, Versandweg und eigenes Briefpapier für den PDF-Export von Briefen',
  },
  {
    // Der Schalter auch in der App (#6709); die Liste der Erinnerungen und
    // „Von selbst merken" bleiben im Web, die App hat keine Verwaltung dafür.
    id: 'erinnerungen.gedaechtnis',
    tab: 'erinnerungen',
    title: 'Gedächtnis',
    description:
      'Der Grünerator merkt sich, was du ihm ausdrücklich sagst („merk dir …") — und berücksichtigt es in jedem Chat. Aus: nichts wird gespeichert oder verwendet.',
    platforms: BOTH,
  },
  {
    id: 'erinnerungen.von_selbst_merken',
    tab: 'erinnerungen',
    title: 'Von selbst merken',
    description:
      'Der Grünerator liest ab und zu mit, was du selbst in den Chat schreibst, und merkt sich Dauerhaftes über dich. Anhänge und lange eingefügte Texte liest er dafür nicht. Hat er etwas behalten, steht unter der Antwort „Gedächtnis aktualisiert“. Die Einträge findest du unten mit dem Filter „Automatisch“; dort kannst du sie ändern oder löschen.',
  },
  {
    id: 'modelle.standard',
    tab: 'modelle',
    title: 'Standardmodell',
    description:
      'Mit welchem Tier ein neuer Chat startet. Eine Wahl im Chat gilt weiter, bis du die Seite neu lädst.',
  },
  {
    id: 'modelle.stufen',
    tab: 'modelle',
    title: 'Stufen',
    description:
      'Welches Modell hinter Supergrün, Speed und Ultra steht, ob es vor der Antwort nachdenkt und welche Tiere im Chat zur Wahl stehen. Automatisch denkt es bei Recherchen, Vergleichen und ausführlichen Aufträgen, Gründlich bei jeder Antwort (10 bis 30 Sekunden länger), Schnell so wenig wie möglich. Bienenelfe denkt nie, weil es sonst die Antwort nicht rechtzeitig schafft. Ausgewogen ist immer dabei; Panda und Test erscheinen nur nach Freischaltung.',
  },
  {
    id: 'modelle.sharepics',
    tab: 'modelle',
    title: 'Sharepic-Modell',
    description:
      'Welches Modell deine Sharepics entwirft. Mistral 5 Flash ist die Vorgabe und meist schneller fertig.',
  },
  {
    id: 'modelle.bilder',
    tab: 'modelle',
    title: 'Bildmodell',
    description: 'Womit der Grünerator Bilder malt, wenn du nichts anderes sagst.',
  },
  {
    // Die Id stammt aus der Zeit, als die Rollen unter „Personalisierung“
    // standen; die App liest sie, deshalb bleibt sie.
    id: 'personalisierung.rollen',
    tab: 'rollen',
    title: 'Rollen',
    description:
      'Deine Ämter und Ebenen — der Grünerator richtet Ansprache und Inhalte danach aus. Anlegen und Ändern am Rechner.',
    platforms: BOTH,
  },
  {
    // Die Stufe gilt kontoweit für die Glocke und E-Mails; die App stellt sie
    // auf ihrer Seite „Benachrichtigungen" ein (#6708).
    id: 'benachrichtigungen.stufe',
    tab: 'benachrichtigungen',
    title: 'Wie viel wir melden',
    description:
      'Wenig meldet nur Kritisches und Persönliches, Mittel die wichtigen Ereignisse, Viele alles.',
    platforms: BOTH,
  },
  {
    id: 'benachrichtigungen.testmail',
    tab: 'benachrichtigungen',
    title: 'E-Mail-Zustellung testen',
    description:
      'Sendet dir sofort eine Test-E-Mail an deine Profil-Adresse, um die Zustellung zu prüfen.',
  },
  {
    // Web-only: Verbinden läuft über einen OAuth-Umweg im Browser, den die App
    // nicht abschließt. Eine reine Leseliste ohne den Schritt, der sie füllt,
    // wäre eine Zeile, die auf den Rechner verweist.
    id: 'konnektoren.server',
    tab: 'konnektoren',
    title: 'Konnektoren',
    description: 'Verbundene Dienste, die im Chat als eigene Quelle ansprechbar sind',
  },
  {
    // Web-only: der Fortschrittsbalken und die Newsletter-Karte sind eine
    // eigene Fläche, keine Zeile, wie bei der Nutzungsübersicht.
    id: 'nutzung.baeume',
    tab: 'nutzung',
    title: 'Bäume',
    description:
      'Dein tägliches Kontingent für Bilder, Sprachausgabe, Übersetzungen und Tiefenrecherche',
  },
  {
    // Web-only: die Übersicht ist eine Tabelle über Zeiträume hinweg. Sie
    // sinnvoll auf ein Sheet zu bringen ist eine eigene Fläche, keine Zeile.
    id: 'nutzung.uebersicht',
    tab: 'nutzung',
    title: 'Nutzung',
    description:
      'Was du erstellt hast und wie viele Anfragen, Bilder und Recherchen auf dein Konto gehen',
  },
  {
    // Web-only: die App hat keine Support-Fläche. Der Weg dorthin führt
    // ohnehin nach außen (Doku, Feedback, Mail), nicht in eine App-Einstellung.
    id: 'support.kontakt',
    tab: 'support',
    title: 'Support',
    description: 'Wo du Hilfe bekommst und Rückmeldung loswirst',
  },
] as const;

const BY_ID = new Map(SETTINGS_CATALOG.map((entry) => [entry.id, entry]));

export function getSettingsEntry(id: string): SettingsCatalogEntry {
  const entry = BY_ID.get(id);
  if (!entry) {
    throw new Error(
      `Unbekannte Einstellung "${id}" — trag sie in packages/shared/src/settings/catalog.ts ein, ` +
        `damit Oberfläche und Dokumentation dieselbe Beschriftung nutzen.`
    );
  }
  return entry;
}

/** Every row a platform is expected to render. The drift check compares against this. */
export function settingsForPlatform(platform: SettingsPlatform): SettingsCatalogEntry[] {
  return SETTINGS_CATALOG.filter((entry) => (entry.platforms ?? ['web']).includes(platform));
}
