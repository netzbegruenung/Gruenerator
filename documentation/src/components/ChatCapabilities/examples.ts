/**
 * The hand-written half of the "Was kann ich den Grünerator fragen?" article:
 * example questions per chat intent, plus the grouping and the plain-German
 * label used when a capability has no @-Mention of its own.
 *
 * The other half — which intents exist, what they are called and what they do —
 * comes from src/generated/chat-capabilities.json, generated from the app's own
 * registries. index.tsx joins the two; a capability missing here simply doesn't
 * appear on the page, and `capabilities:audit` files a GitHub issue naming it.
 * So a new chat capability doesn't break any build, but it doesn't stay
 * undocumented in silence either.
 *
 * Adding a new intent? Give it 2–3 questions a real user would actually type.
 */

export interface CapabilityExample {
  /** Intent id from the manifest (packages/contracts … searchIntentSchema). */
  intent: string;
  /** Which group of the article it belongs to (see GROUPS). */
  group: string;
  /** Fallback heading when the capability has no mentionable of its own. */
  label: string;
  /** Optional mentionable id — pulls title/description/@-Mention from the code. */
  mentionable?: string;
  /** Optional tool key from the Grüneratoren capability picker (userTools.ts). */
  userTool?: string;
  /** Fallback description when no mentionable is mapped. */
  hint?: string;
  /** 2–3 sample questions in the wording a user would type. */
  questions: string[];
}

export interface CapabilityGroup {
  id: string;
  title: string;
  intro: string;
}

export const GROUPS: CapabilityGroup[] = [
  {
    id: 'recherche',
    title: 'Recherchieren und nachschlagen',
    intro:
      'Fragen, bei denen der Grünerator erst nachsieht und dann antwortet — in grünen Programmen, im Web oder in deinen eigenen Inhalten.',
  },
  {
    id: 'politik',
    title: 'Politische Datenquellen',
    intro:
      'Offizielle Quellen, die der Grünerator direkt abfragt statt sie zu erraten. Antworten kommen mit Quellenangabe.',
  },
  {
    id: 'erstellen',
    title: 'Etwas erstellen lassen',
    intro:
      'Aus einer Anweisung wird ein fertiges Ergebnis: Text, Bild, Sharepic, Tabelle, Präsentation oder Dokument.',
  },
  {
    id: 'bearbeiten',
    title: 'Vorhandenes bearbeiten und teilen',
    intro:
      'Der Grünerator kann Dokumente und Boards ändern, die du per @ erwähnst oder gerade offen hast.',
  },
  {
    id: 'alltag',
    title: 'Alltagshilfen',
    intro:
      'Praktische Auskünfte rund um Termine und Reisen. Dahinter stecken externe Dienste, die pro Umgebung eingerichtet werden — ist einer davon gerade nicht angebunden, beantwortet der Grünerator die Frage über die normale Websuche, bei Zugverbindungen dann allerdings ohne Live-Daten.',
  },
];

/**
 * Intents that exist in code but are never something a user "asks for": routing
 * dispositions of the classifier. Listed here so the drift check stays complete
 * without inventing example questions for them.
 *
 * A RETIRED intent does not belong here, even to note that it retired. The
 * drift audit reads this object as "documented" and the manifest drops retired
 * intents that kept no mention, so an entry here would report itself as
 * "dokumentiert, aber im Code nicht mehr vorhanden" on every run, forever. The
 * five managed connectors set the precedent: they simply left the article. Where
 * a retired capability still EXISTS under another name, say so in the surviving
 * intent's line — `produktion` carries the social posts and press releases that
 * `social_post` and `pressemitteilung_examples` used to.
 */
export const INTERNAL_INTENTS: Record<string, string> = {
  produktion:
    'Schreiben, dessen Inhalt du selbst mitlieferst: eingefügter Text, Stichpunkte, ein Anhang — oder das Überarbeiten von vorhandenem Text. Hier entstehen auch Social-Media-Beiträge und Pressemitteilungen: sie werden nach dem passenden Rezept („Instagram", „Facebook", „X/Twitter", „LinkedIn", „Presse") geschrieben und stehen als normale Antwort im Verlauf.',
  direct:
    'Historischer Standardfall, wird seit 07/2026 nicht mehr neu vergeben. Alte Chats zeigen ihn weiterhin.',
  greeting:
    'Begrüßung, Dank oder kurzer Small Talk. Wird ohne KI-Modell erkannt und daher sofort beantwortet.',
  agentic:
    'Auffangwert: Ist unklar, welches Werkzeug passt, entscheidet das antwortende Modell selbst, ob es sucht.',
};

export const EXAMPLES: CapabilityExample[] = [
  // ---------------------------------------------------------------- Recherche
  {
    intent: 'search',
    group: 'recherche',
    label: 'Grüne Programme und Beschlüsse',
    mentionable: 'search',
    userTool: 'search',
    questions: [
      'Was steht im Grundsatzprogramm zum Thema Mieten?',
      'Welche Beschlüsse gibt es zur Kindergrundsicherung?',
      '@dokumente Wie positionieren wir uns zum Verbrenner-Aus?',
    ],
  },
  {
    intent: 'web',
    group: 'recherche',
    label: 'Websuche',
    mentionable: 'research',
    userTool: 'web',
    questions: [
      'Was ist diese Woche beim EU-Renaturierungsgesetz passiert?',
      'Wie viele Windräder wurden 2025 in Bayern genehmigt?',
    ],
  },
  {
    intent: 'research',
    group: 'recherche',
    label: 'Recherche in der Tiefe',
    userTool: 'web',
    hint: 'Dieselbe Funktion wie „Recherche" — bei aufwendigen Fragen wertet der Grünerator von sich aus mehrere Quellen aus und belegt die Antwort mit nummerierten Fundstellen. Umstellen musst du nichts, ausführliche Formulierungen genügen.',
    questions: [
      'Recherchiere ausführlich, wie andere Kommunen die Wärmeplanung finanzieren.',
      'Mach mir eine gründliche Recherche zum Stand der Krankenhausreform mit Quellen.',
    ],
  },
  {
    intent: 'compare',
    group: 'recherche',
    label: 'Positionen vergleichen',
    hint: 'Zwei oder mehr Quellen werden gegenübergestellt statt nacheinander zusammengefasst.',
    questions: [
      'Vergleiche unsere Position zum Klimageld mit der im Bundestagswahlprogramm.',
      'Was unterscheidet das Wahlprogramm Bayern vom Grundsatzprogramm beim Thema Landwirtschaft?',
    ],
  },
  {
    intent: 'examples',
    group: 'recherche',
    label: 'Beispiel-Posts aus dem Fundus',
    userTool: 'examples',
    hint: 'Zeigt echte Social-Media-Beiträge zu einem Thema als Vorlage oder Inspiration.',
    questions: [
      'Zeig mir Beispiel-Posts zum Thema Radverkehr.',
      'Wie haben andere über den Kohleausstieg gepostet?',
    ],
  },
  {
    intent: 'pressemitteilung_examples',
    group: 'recherche',
    label: 'Beispiel-Pressemitteilungen',
    hint: 'Sucht bestehende Pressemitteilungen als Muster für Aufbau und Tonalität.',
    questions: [
      'Gibt es Beispiel-Pressemitteilungen zum Thema ÖPNV-Ausbau?',
      'Zeig mir, wie andere Kreisverbände eine PM zum Haushalt geschrieben haben.',
    ],
  },
  {
    intent: 'scrape_url',
    group: 'recherche',
    label: 'Webseite lesen',
    userTool: 'scrape',
    hint: 'Der Grünerator ruft eine Adresse auf, die du nennst, und arbeitet mit deren Inhalt weiter.',
    questions: [
      'Lies https://www.gruene.de/artikel/… und fasse es in fünf Punkten zusammen.',
      'Was steht auf dieser Seite? https://…',
    ],
  },
  {
    intent: 'hilfe',
    group: 'recherche',
    label: 'Hilfe zum Grünerator',
    mentionable: 'hilfe',
    hint: 'Fragen zum Grünerator selbst werden in dieser Dokumentation nachgeschlagen und mit Link auf den passenden Artikel beantwortet.',
    questions: [
      'Wie erstelle ich ein Sharepic?',
      'Wie verbinde ich meine Grüne Wolke?',
      '@doku Was kann der Untertitler?',
    ],
  },
  {
    intent: 'chat_history',
    group: 'recherche',
    label: 'Frühere Chats und eigene Inhalte',
    userTool: 'search_threads',
    hint: 'Durchsucht deine bisherigen Unterhaltungen und deine gespeicherten Texte, Dokumente und Notizen.',
    questions: [
      'Worüber haben wir letzte Woche zum Thema Haushalt gesprochen?',
      'Finde meinen Entwurf für die Rede zum Stadtfest.',
    ],
  },

  // ------------------------------------------------------------------ Politik
  {
    intent: 'bundestag',
    group: 'politik',
    label: 'Bundestag',
    mentionable: 'bundestag',
    questions: [
      'Welche Drucksachen gibt es zum Gebäudeenergiegesetz?',
      'Was hat unsere Fraktion in der letzten Debatte zum Klimaschutz gesagt?',
    ],
  },
  {
    intent: 'abgeordnetenhaus',
    group: 'politik',
    label: 'Abgeordnetenhaus Berlin',
    mentionable: 'abgeordnetenhaus',
    questions: [
      'Wie viele Anträge haben die Grünen im Abgeordnetenhaus 2026 gestellt?',
      'Was hat der Senat auf Anfragen zur Elsenbrücke geantwortet?',
      'Welche Gesetzentwürfe hat der Senat seit September eingebracht?',
    ],
  },
  {
    intent: 'abgeordnetenwatch',
    group: 'politik',
    label: 'Abgeordnetenwatch',
    mentionable: 'abgeordnetenwatch',
    questions: [
      'Wie hat die Union beim Lieferkettengesetz abgestimmt?',
      'Welche Nebentätigkeiten hat diese Abgeordnete gemeldet?',
    ],
  },
  {
    intent: 'antragsgruen',
    group: 'politik',
    label: 'Antragsgrün NRW',
    mentionable: 'antragsgruen',
    questions: [
      'Welche Anträge zur Verkehrswende gab es auf dem letzten Landesparteitag in NRW?',
      'Was hat der NRW-Parteitag zum Kohleausstieg beschlossen?',
    ],
  },
  {
    intent: 'umfragen',
    group: 'politik',
    label: 'Umfragen',
    mentionable: 'umfragen',
    userTool: 'meinungsbild',
    questions: [
      'Wie stehen wir aktuell in der Sonntagsfrage?',
      'Was sagen die Umfragen zur Landtagswahl in Sachsen-Anhalt?',
    ],
  },

  // ---------------------------------------------------------------- Erstellen
  {
    intent: 'image',
    group: 'erstellen',
    label: 'Bild erzeugen',
    mentionable: 'image',
    userTool: 'image',
    questions: [
      'Erstelle ein Bild von einem Lastenrad vor einem Rathaus.',
      'Generiere ein Hintergrundbild mit Windrädern im Sonnenaufgang.',
    ],
  },
  {
    intent: 'image_edit',
    group: 'erstellen',
    label: 'Bild bearbeiten',
    mentionable: 'image_edit_universal',
    userTool: 'image_edit',
    hint: 'Hänge ein Bild an und beschreibe die Änderung. Für den Sonderfall „mehr Grün in die Stadt" gibt es zusätzlich `@stadtbegruenen`.',
    questions: ['Mach den Hintergrund auf diesem Bild heller.', 'Entferne das Auto links im Bild.'],
  },
  {
    intent: 'sharepic',
    group: 'erstellen',
    label: 'Sharepic',
    mentionable: 'sharepic',
    hint: 'Aus einer Kernaussage wird im Chat eine Grafik im grünen Design. Im Browser kannst du auch `@sharepic` auswählen.',
    questions: [
      'Mach ein Sharepic mit der Aussage „Wärmepumpe statt Gasheizung".',
      'Erstelle ein Sharepic zum Ausbau der Kinderbetreuung.',
    ],
  },
  {
    intent: 'create_sheet',
    group: 'erstellen',
    label: 'Tabelle',
    mentionable: 'sheet-erstellen',
    questions: [
      'Erstelle eine Tabelle mit unseren Wahlkampfterminen und Verantwortlichen.',
      'Leg eine Kalkulation für das Budget des Sommerfests an.',
    ],
  },
  {
    intent: 'create_presentation',
    group: 'erstellen',
    label: 'Präsentation',
    mentionable: 'praesentation-erstellen',
    questions: [
      'Mach mir eine Präsentation über unser Mobilitätskonzept, zehn Folien.',
      'Erstelle Folien für den Rechenschaftsbericht der Fraktion.',
    ],
  },
  {
    intent: 'save_as_doc',
    group: 'erstellen',
    label: 'Als Dokument speichern',
    mentionable: 'dokument-erstellen',
    questions: [
      'Speichere das als Dokument.',
      'Schreib daraus ein Dokument, das ich weiterbearbeiten kann.',
    ],
  },
  {
    intent: 'create_pdf',
    group: 'erstellen',
    label: 'PDF erstellen',
    mentionable: 'pdf-erstellen',
    hint: 'Fertige, barrierefreie PDFs zum Herunterladen — als Dokument, Brief mit Briefkopf oder ausfüllbares Formular.',
    questions: [
      'Mach aus diesem Text ein PDF zum Ausdrucken.',
      'Schreib einen Brief an die Bürgermeisterin als PDF mit Briefkopf.',
      'Erstelle ein ausfüllbares Anmeldeformular für unser Sommerfest als PDF.',
    ],
  },
  {
    intent: 'create_explainable',
    group: 'erstellen',
    label: 'Explainable',
    mentionable: 'explainable-erstellen',
    hint: 'Ein Thema einfach erklärt, mit Erklärbildern. Startet über die Erwähnung `@explainable-erstellen`.',
    questions: [
      '@explainable-erstellen Wie funktioniert eine Wärmepumpe?',
      '@explainable-erstellen Erklär das Klimageld so, dass es jede*r versteht.',
    ],
  },
  {
    intent: 'chart',
    group: 'erstellen',
    label: 'Diagramm',
    hint: 'Zahlen werden als Balken-, Linien- oder Kreisdiagramm dargestellt.',
    questions: [
      'Stell die Umfragewerte der letzten sechs Monate als Diagramm dar.',
      'Mach ein Balkendiagramm aus diesen Mitgliederzahlen.',
    ],
  },
  {
    intent: 'artifact',
    group: 'erstellen',
    label: 'Interaktive Darstellung',
    hint: 'Kleine anzeigbare Ergebnisse wie Grafiken, Zeitstrahle oder Übersichten direkt im Chat.',
    questions: [
      'Bau mir einen Zeitstrahl der Beschlüsse zur Wärmewende.',
      'Zeig die Struktur unseres Kreisverbands als Schaubild.',
    ],
  },
  {
    intent: 'create_recurring_task',
    group: 'erstellen',
    label: 'Wiederkehrende Aufgabe',
    // Seit die Fähigkeit `@wiederkehrend` trägt, ziehen Titel, Beschreibung und
    // Mention aus der Registry — der `hint` war die Krücke für genau deren
    // Fehlen.
    mentionable: 'create_recurring_task',
    questions: [
      'Schick mir jeden Montag eine Zusammenfassung der Nachrichten zur Klimapolitik.',
      'Erinnere mich monatlich daran, die Umfragewerte zu prüfen.',
    ],
  },

  // --------------------------------------------------------------- Bearbeiten
  {
    intent: 'summary',
    group: 'bearbeiten',
    label: 'Zusammenfassen',
    mentionable: 'summary',
    questions: [
      'Fass dieses PDF in zehn Stichpunkten zusammen.',
      'Worum ging es in unserem Gespräch bisher?',
    ],
  },
  {
    intent: 'compute',
    group: 'bearbeiten',
    label: 'Rechnen und auszählen',
    hint: 'Rechnungen, Umrechnungen, Datums- und Zählaufgaben werden tatsächlich gerechnet statt geschätzt.',
    questions: [
      'Wie viele Tage sind es noch bis zur Kommunalwahl?',
      'Rechne aus, was 12.000 Euro auf 18 Monate pro Monat bedeuten.',
    ],
  },
  {
    intent: 'modify_doc',
    group: 'bearbeiten',
    label: 'Ein erwähntes Dokument ändern',
    hint: 'Erwähne das Dokument mit @ und sag, was geändert werden soll.',
    questions: [
      '@Antrag Radwege kürze den Text auf eine Seite.',
      'Ergänze in @Pressemitteilung ein Zitat der Fraktionsvorsitzenden.',
    ],
  },
  {
    intent: 'edit_sheet',
    group: 'bearbeiten',
    label: 'Eine erstellte Tabelle ändern',
    hint: 'Direkt nach dem Erstellen weiterschreiben — der Grünerator merkt sich die zuletzt erstellte Tabelle.',
    questions: ['Mach die erste Zeile fett.', 'Ergänze eine Summenzeile am Ende der Tabelle.'],
  },
  {
    intent: 'edit_current_doc',
    group: 'bearbeiten',
    label: 'Das offene Dokument ändern',
    hint: 'Im Editor mit geöffneter Chat-Seitenleiste bezieht sich jede Anweisung auf das Dokument vor dir.',
    questions: [
      'Formuliere den zweiten Absatz sachlicher.',
      'Füg am Ende eine Zusammenfassung in drei Punkten an.',
    ],
  },
  {
    intent: 'modify_board',
    group: 'bearbeiten',
    label: 'Ein erwähntes Board ändern',
    mentionable: 'board-erstellen',
    hint: 'Aufgabenkarten auf einem Board anlegen, verschieben oder umbenennen.',
    questions: [
      'Leg in @Wahlkampf-Board Karten für alle Infostand-Termine an.',
      'Verschieb die erledigten Aufgaben in @Projektboard nach „Fertig".',
    ],
  },
  {
    intent: 'edit_current_board',
    group: 'bearbeiten',
    label: 'Das offene Board ändern',
    hint: 'Wie oben, nur ohne Erwähnung — es gilt das Board, das gerade offen ist.',
    questions: ['Erstell aus dieser Liste Aufgabenkarten.', 'Ordne die Karten nach Fälligkeit.'],
  },
  {
    intent: 'share_doc',
    group: 'bearbeiten',
    label: 'Dokument teilen',
    hint: 'Ein Dokument mit einer Gruppe teilen, in der du Mitglied bist.',
    questions: [
      'Teil das Dokument mit meiner Kreisverbands-Gruppe.',
      'Gib @Wahlprogramm-Entwurf für die Vorstandsgruppe frei.',
    ],
  },
];
