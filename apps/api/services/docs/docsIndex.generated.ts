/**
 * GENERATED FILE — do not edit by hand.
 *
 * Source: documentation/docs (pnpm docs:index)
 * Regenerate: pnpm docs:index
 *
 * The chat's searchable view of the user documentation. `pages` backs the
 * page map injected into the system prompt; `sections` is the BM25 corpus
 * behind the `gruenerator_docs_search` tool. See ./docsIndex.ts.
 */

export interface DocPage {
  /** Site-relative URL path, e.g. `/docs/guides/chat/texte-im-chat-schreiben`. */
  url: string;
  title: string;
  category: string;
  /** First paragraph after the H1 — the page-map summary. */
  lead: string;
}

export interface DocSection {
  url: string;
  /** Page title, for citation labels ("KI-Chat · Modelle wechseln"). */
  pageTitle: string;
  /** Heading text; equals `pageTitle` for the page-intro section. */
  heading: string;
  /** `#slug` anchor, or '' for the page-intro section. */
  anchor: string;
  category: string;
  text: string;
}

/** Absolute base prepended to every `url` when a citation link is built. */
export const DOCS_SITE_URL = "https://doku.gruenerator.eu";

export const DOCS_PAGES: readonly DocPage[] = [
  {
    "url": "/docs/basics/barrierefreiheit",
    "title": "Barrierefreiheit",
    "category": "Basics",
    "lead": "Was im Grünerator mit Tastatur, Screenreader, Vergrößerung und auf dem Handy funktioniert, wo du auf Barrieren stößt und wie du sie umgehst."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "title": "Grünerator Pro-EU",
    "category": "Basics",
    "lead": "Wenn Parteien, Abgeordnete und Ehrenamtliche KI-Werkzeuge nutzen, fließen politische Inhalte durch fremde Infrastruktur – Kampagnentexte, Pressemitteilungen, interne Strategien. Bei den meisten KI-To…"
  },
  {
    "url": "/docs/basics/intro",
    "title": "Grünerator – die Grüne KI",
    "category": "Basics",
    "lead": "Der Grünerator ist ein speziell für Bündnis 90/Die Grünen entwickeltes KI-Tool. Er erstellt Texte wie Pressemitteilungen, Social-Media-Beiträge, Anträge für kommunale Parlamente und viele weitere. Au…"
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "title": "Wie nachhaltig ist der Grünerator?",
    "category": "Basics",
    "lead": "Künstliche Intelligenz braucht Strom, Wasser und Hardware. Das lässt sich nicht wegreden. Der Grünerator ist deshalb so gebaut, dass er Ressourcen spart, europäische Infrastruktur bevorzugt und die v…"
  },
  {
    "url": "/docs/basics/open-source",
    "title": "Worauf der Grünerator aufbaut",
    "category": "Basics",
    "lead": "Der Grünerator steht auf den Schultern vieler freier Open-Source-Projekte – Software, die offen entwickelt wird und die alle nutzen, einsehen und weiterentwickeln dürfen. Das passt zu unserer Haltung…"
  },
  {
    "url": "/docs/bildnachweise",
    "title": "Bildnachweise & Lizenzen",
    "category": "Allgemein",
    "lead": "Im Sharepic- und Canvas-Editor findest du Icons und Illustrationen aus den folgenden Sammlungen. Für jedes Set gelten die Bedingungen der jeweiligen Lizenz."
  },
  {
    "url": "/docs/guides",
    "title": "Guides",
    "category": "Guides",
    "lead": "Kurze Schritt-für-Schritt-Anleitungen für eine bestimmte Aufgabe. Sie sind nach dem sortiert, was du erledigen willst."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "title": "Wie erstelle ich KI-Bilder?",
    "category": "Guides",
    "lead": "Erstelle oder bearbeite KI-Bilder direkt im Grünerator-Chat. Das Ergebnis erscheint in der Antwort. Du kannst es als Bilddatei speichern oder im Workplace als Grundlage für ein Sharepic verwenden."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "title": "Sharepics erstellen und bearbeiten",
    "category": "Guides",
    "lead": "Erstelle ein einzelnes Bild oder ein Karussell im deutschen oder österreichischen Grünen-Design. Im Chat beschreibst du deine Idee. Im Studio kannst du jede Seite selbst gestalten."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "title": "Wie schneide und exportiere ich ein Video?",
    "category": "Guides",
    "lead": "Im Video-Editor kannst du Clips schneiden, Text einblenden und Untertitel gestalten. Das fertige Video kannst du als MP4 exportieren. Der Editor ist in der Beta."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "title": "Wie untertitele ich ein Video automatisch?",
    "category": "Guides",
    "lead": "Mit Auto-Untertitel machst du aus einem oder mehreren aufgenommenen Clips ein Video mit eingebrannten Untertiteln. Das funktioniert zum Beispiel für ein Reel, eine Einladung oder einen kurzen Mitschn…"
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "title": "Wie erstelle ich Erinnerungen?",
    "category": "Guides",
    "lead": "Speichere wiederkehrende Informationen wie deine Funktion oder eine gewünschte Schreibweise. Der Grünerator kann sie dann in späteren Gesprächen berücksichtigen. Entscheide zuerst, wo die Information…"
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "title": "Texte im Chat schreiben",
    "category": "Guides",
    "lead": "Öffne den Chat und beschreibe im Eingabefeld, was du schreiben willst. Gib die wichtigsten Fakten mit. Anschließend kannst du den Entwurf im selben Chat überarbeiten."
  },
  {
    "url": "/docs/guides/einrichten/app-installieren",
    "title": "Wie installiere ich die Grünerator-App?",
    "category": "Guides",
    "lead": "In wenigen Minuten installierst du die Grünerator-App direkt über den App Store auf einem iPhone oder iPad oder über Google Play auf einem Android-Gerät."
  },
  {
    "url": "/docs/guides/einrichten/gruenerator-personalisieren",
    "title": "Wie personalisiere ich den Grünerator?",
    "category": "Guides",
    "lead": "Am Ende berücksichtigt der Grünerator deine wiederkehrenden Hinweise bei jeder Antwort — zum Beispiel Ansprache, Ton und die Perspektive, aus der du arbeitest. Du musst sie dann nicht mehr in jeden A…"
  },
  {
    "url": "/docs/guides/einrichten/inhalte-wiederherstellen",
    "title": "Wie stelle ich gelöschte Inhalte wieder her?",
    "category": "Guides",
    "lead": "Was du im Grünerator löschst, ist nicht sofort weg: Es liegt zunächst 30 Tage im Papierkorb. Bis dahin kannst du es wiederherstellen; danach wird es endgültig gelöscht."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "title": "Wie stelle ich die KI-Modelle ein?",
    "category": "Guides",
    "lead": "Im Chat wählst du eine Stufe: Supergrün, Ausgewogen, Speed oder Ultra. In den Einstellungen legst du fest, welches Modell hinter jeder Stufe antwortet und ob es vor der Antwort nachdenkt. Schulnoten…"
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "title": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "category": "Guides",
    "lead": "Wenn du in einer Landesgeschäftsstelle arbeitest, kann der Grünerator mehr als generisch-grün schreiben: Er kennt die Pressemitteilungen, Beschlüsse und Wahlprogramme deines Landesverbands, schreibt…"
  },
  {
    "url": "/docs/guides/marktplatz/marktplatz-nutzen",
    "title": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "category": "Guides",
    "lead": "Im Marktplatz kannst du einen Grünerator-Agent oder ein Rezept zuerst ausprobieren und dann für spätere Aufgaben speichern. Dort findest du auch öffentliche Vorlagen, Sticker, Hintergründe und Notebo…"
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "title": "Wie nehme ich ein Meeting auf und werte es aus?",
    "category": "Guides",
    "lead": "Du nimmst eine Sitzung auf oder lädst eine vorhandene Aufnahme hoch. Der Grünerator schreibt das Transkript, unterscheidet die Stimmen und stellt Zusammenfassung, Beschlüsse und Aufgaben zusammen. Da…"
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "title": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "category": "Guides",
    "lead": "Du schlägst mehrere Termine vor und verschickst einen Link. Alle tippen an, wann sie können. Der Grünerator zeigt dir, welcher Termin am besten passt."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "title": "Eigenes Notebook",
    "category": "Guides",
    "lead": "In wenigen Minuten legst du ein eigenes Notebook an, das Dokumente wie Anträge, Beschlüsse und Programme bündelt. Mit Magic Search findest du passende Originalquellen oder stellst Fragen zu ihren Inh…"
  },
  {
    "url": "/docs/guides/notebooks/podcast-aus-notebook-erstellen",
    "title": "Wie erstelle ich aus meinem Notebook einen Podcast?",
    "category": "Guides",
    "lead": "Aus einer Antwort deines Notebooks wird ein kurzes Gespräch zweier KI-Stimmen: Eine Stimme moderiert, die andere erklärt. So kannst du Wissen aus euren Quellen anhören oder an Menschen weitergeben, d…"
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "title": "Wie erstelle ich ein eigenes Rezept?",
    "category": "Guides",
    "lead": "Ein Rezept ist eine Schreibvorgabe für eine bestimmte Textsorte: Aufbau, Ton und Länge, einmal festgelegt und danach per @mention auf jeden Agenten anwendbar. Anders als ein Agent ist ein Rezept kein…"
  },
  {
    "url": "/docs/guides/projekte/im-projekt-chatten",
    "title": "Wie nutze ich Projektwissen im Chat?",
    "category": "Guides",
    "lead": "Im Projektchat kannst du aus gemeinsamen Beschlüssen, Dateien oder Notebooks einen Entwurf machen."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "title": "Wie erstelle ich ein Projekt und lade andere ein?",
    "category": "Guides",
    "lead": "Am Ende hast du ein Projekt, in dem du Dateien und Notebooks ablegst, mit Chats darauf zugreifst und bei Bedarf andere Menschen einlädst. Es gibt nur eine Art von Projekt: Du legst es immer auf demse…"
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "title": "Wie plane ich Aufgaben mit einem Board?",
    "category": "Guides",
    "lead": "Mit einem Board plant ihr Aufgaben für eine Kampagne oder Redaktion. Spalten zeigen den Stand, Karten enthalten die Aufgaben. Der Grünerator kann bei Recherche und Entwürfen mitarbeiten."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-importieren",
    "title": "Wie importiere ich ein Board von Trello, Nextcloud Deck & Co. in den Grünerator?",
    "category": "Guides",
    "lead": "In wenigen Minuten machst du aus einem Board-Export oder einer Aufgabenliste ein neues Kanban-Board im Grünerator. Dort kannst du die Karten weiterbearbeiten und das Board mit deinem Projekt teilen."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "title": "Wie bearbeite ich ein Dokument?",
    "category": "Guides",
    "lead": "Lege im Workplace ein Dokument an, bearbeite den Text und teile ihn mit deinem Team. Im Änderungsmodus könnt ihr manuelle Änderungen einzeln prüfen."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "title": "Wie erstelle und exportiere ich eine Präsentation?",
    "category": "Guides",
    "lead": "Erstelle einen Foliensatz mit Sprechernotizen, um ihn vorzutragen oder zu exportieren. Du kannst im Chat mit einem Entwurf beginnen oder im Workplace unter „Office“ eine neue „Präsentation“ anlegen.…"
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "title": "Wie bearbeite und exportiere ich eine Tabelle?",
    "category": "Guides",
    "lead": "Lege eine Tabelle an, prüfe deine Daten und lade sie als Excel-Datei herunter. Du kannst im Workplace unter „Office“ mit „Tabelle“ anfangen oder im Chat mit einem Entwurf starten. In der App öffnet s…"
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "title": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "category": "Guides",
    "lead": "Eine Anmeldung fürs Sommerfest, eine Workshop-Abfrage oder ein kurzes Feedbackformular: Beschreibe im Grünerator, was du brauchst, und lass den verbundenen Formulardienst einen Entwurf anlegen. Ansch…"
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "title": "Wie binde ich die Grüne Wolke ein?",
    "category": "Guides",
    "lead": "Verbinde einen Ordner aus der Grünen Wolke, damit du seine Dateien im Chat verwenden oder in ein Notebook importieren kannst. Der Grünerator liest die Dateien über einen Freigabe-Link. Wenn du es erl…"
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "title": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "category": "Guides",
    "lead": "Über den MCP-Server kannst du Funktionen des Grünerators auch in anderen KI-Chats verwenden. Der externe Chat kann dann zum Beispiel Parteiprogramme durchsuchen oder – nach deiner Zustimmung – auf ei…"
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "title": "Wie richte ich Konnektoren für den Chat ein?",
    "category": "Guides",
    "lead": "Mit Konnektoren kann der Grünerator-Chat Werkzeuge externer Dienste verwenden – etwa eine Seite in Notion anlegen oder Daten aus einem verbundenen Dienst abrufen."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "title": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "category": "Guides",
    "lead": "Du hast den Grünerator mit deinem KI-Chat verbunden — aber was kannst du damit eigentlich alles machen? Hier erfährst du, welche Fähigkeiten dir zur Verfügung stehen und wie du sie am besten nutzt."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "title": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "category": "Guides",
    "lead": "Die Sitzung ist vorbei – aber das Protokoll und die Aufgabenliste fehlen noch? Sally übernimmt die Aufzeichnung und Transkription. Im Grünerator verarbeitest du die Gesprächsinhalte weiter, etwa zu e…"
  },
  {
    "url": "/docs/guides/videos",
    "title": "Videoguides",
    "category": "Guides",
    "lead": "Jedes Video dauert etwa eine Minute und zeigt eine Funktion am echten Bildschirm. Die Videos haben eingeblendete Untertitel, die Stimme ist mit Grünerator Voice KI-generiert."
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "title": "Wie vertone ich einen Text?",
    "category": "Guides",
    "lead": "Mit Grünerator Voice verwandelst du Text in eine Audiodatei. Du kannst damit eine Vorlesefassung, eine Ansage für den Anrufbeantworter oder eine Audiodeskription erstellen. Am Ende kannst du das Erge…"
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "title": "Wie übersetze ich Texte und Dokumente?",
    "category": "Guides",
    "lead": "Der Übersetzer überträgt eingegebenen Text oder eine vollständige Datei mit DeepL in eine andere Sprache. Das Grünen-Glossar wird automatisch verwendet, wenn für das gewählte Sprachpaar eines hinterl…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-03-gruugo",
    "title": "März 2025: Kennst du schon Gruugo?",
    "category": "Archiv",
    "lead": "Zugegeben, der Betreff klingt wie aus dem letzten Jahrhundert, hat es aber in sich. Denn: Das Grünerator-Universum hat Zuwachs bekommen. Darf ich vorstellen? Gruugo."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-05-testlabor",
    "title": "Mai 2025: Komm ins Testlabor!",
    "category": "Archiv",
    "lead": "Alles neu macht der Mai? Für den Grünerator gilt das zumindest ein bisschen. Eine Reihe von neuen Features ist unterwegs, die den Grünerator grundsätzlich ändern. Um diese zu testen, möchte ich in Zu…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "title": "Oktober 2025: Grünerator Reimagined",
    "category": "Archiv",
    "lead": "Tausende Seiten an Anträgen, Pressemitteilungen & Co werden jeden Monat mit dem Grünerator grüneriert. Und er kann jetzt noch mehr: Er sieht besser aus, kann Sharepics kreieren, deine Bilder veränder…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-12-weihnachtszeit",
    "title": "Dezember 2025: Grünerator zur Weihnachtszeit",
    "category": "Archiv",
    "lead": "Hast du schon alle Weihnachtsgeschenke besorgt? Im privaten Stress kann es schnell mal untergehen, Weihnachtsgrüße für deinen Orts- oder Kreisverband zu erstellen. Aber keine Sorge: Dafür gibt's den…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-01-jahr-der-daten",
    "title": "Januar 2026: Jahr der Daten",
    "category": "Archiv",
    "lead": "Was hast du dir dieses Jahr vorgenommen? Mehr Sport, mehr Zeit für die Familie oder einfach weniger Stress? Für den Grünerator soll das kommende Jahr entscheidend werden. Und beginnt direkt besonders…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-03-ki-chat-launch",
    "title": "März 2026: Grünerator Chat",
    "category": "Archiv",
    "lead": "Während du das hier liest, befinden sich die USA und Israel mit dem Iran in einer militärischen Auseinandersetzung. Eigentlich ist das kein Grund für einen Grünerator-Newsletter. Doch es gibt etwas,…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "title": "April 2026: Das große Work-Update",
    "category": "Archiv",
    "lead": "Wir müssen alle mehr arbeiten, heißt es. Wie es selten heißt: Wir müssen effizienter arbeiten. Aber warum eigentlich nicht? Mit einem KI-assistierten Arbeitsplatz können wir schneller und effizienter…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-05-erstelle-dein-notebook",
    "title": "Mai 2026: Das Notebook-Update",
    "category": "Archiv",
    "lead": "ab sofort kannst du im Grünerator deine eigenen Notebooks erstellen – mit eigenen Quellen, eigenen Fragen, eigenen Antworten."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "title": "Juli 2026: Der XXL-Testsommer",
    "category": "Archiv",
    "lead": "normalerweise stelle ich dir ein neues Feature vor. Heute sind es gleich vier – und alle auf einmal."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "title": "August 2026: Das große Sommer-Update",
    "category": "Archiv",
    "lead": "vielleicht liest du diese Mail gerade am Strand, auf dem Sofa oder beim Wandern. Denn: Es ist Sommerpause! Wo nicht Wahlkampf ist, wird es etwas ruhiger, die Mails nehmen ab, die Abwesenheitsnotizen…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-09-herbst-update",
    "title": "September 2026: Das Herbst-Update",
    "category": "Archiv",
    "lead": "Jacob Coxon hat Anfang September seinen Job bei Anthropic gekündigt. Führende KI-Unternehmen würden trotz möglicher existenzieller Gefahren immer leistungsfähigere Systeme entwickeln und damit mit un…"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-10-neue-sharepics",
    "title": "Oktober 2026: Neue Sharepics & Europa ist zurück",
    "category": "Archiv",
    "lead": "unser Newsletter beginnt heute in einem gehobenen Restaurant in San Francisco. Am Tisch sitzen Führungskräfte des KI-Unternehmens Anthropic und religiöse Gelehrte. Doch statt über Gott diskutieren si…"
  },
  {
    "url": "/docs/sonstiges/archiv/signal-nachrichten/2026-05-erstelle-dein-notebook",
    "title": "Mai 2026: Das Notebook-Update",
    "category": "Archiv",
    "lead": "Verschickt am 19. Mai 2026 als Signal-Broadcast · Kurzfassung zum Newsletter Mai 2026."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "title": "Einstellungen",
    "category": "Sonstiges",
    "lead": "Alles, was du am Grünerator für dich einstellen kannst, liegt in einem Fenster: Einstellungen. Du öffnest es über dein Profilbild unten in der Seitenleiste oder direkt über die Adresse /settings. Es…"
  },
  {
    "url": "/docs/sonstiges/inhaltsdatenbank",
    "title": "Inhaltsdatenbank",
    "category": "Sonstiges",
    "lead": "Der Grünerator durchsucht und indexiert Inhalte aus verschiedenen Quellen der Grünen Partei. Insgesamt sind 1.627.585 Vektoren in der Datenbank gespeichert."
  },
  {
    "url": "/docs/sonstiges/Kennzeichnungs-Guide",
    "title": "Kennzeichnung grünerierter Inhalte",
    "category": "Sonstiges",
    "lead": "Bei KI-Inhalten unterscheiden sich die Transparenzpflichten je nach Inhalt und Verwendung. Die Anforderungen für Anbieter und für Menschen oder Organisationen, die solche Inhalte veröffentlichen, sin…"
  },
  {
    "url": "/docs/sonstiges/notebook",
    "title": "Deine Daten im Grünerator",
    "category": "Sonstiges",
    "lead": "Landesverbände und Abgeordnetenbüros können über dieses Angebot ein Notebook für ihre Organisation anfragen. Damit stellt ihr beispielsweise eigene Beschlüsse oder Positionspapiere für die Recherche…"
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "title": "Risiken und Gefahren",
    "category": "Sonstiges",
    "lead": "Sprachmodelle helfen beim Entwerfen, Zusammenfassen und Recherchieren. Auch ein flüssig geschriebener Text kann falsche Zahlen, verzerrte Darstellungen oder erfundene Quellen enthalten. Für die polit…"
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "title": "Wie diese Doku entsteht",
    "category": "Sonstiges",
    "lead": "Diese Dokumentation beschreibt ein Werkzeug, das sich fast wöchentlich ändert. Damit die Beschreibung nicht still veraltet, entsteht sie größtenteils direkt am Quellcode des Grünerators — die Aufzähl…"
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "title": "Wie LLMs funktionieren",
    "category": "Sonstiges",
    "lead": "Ein großes Sprachmodell (LLM, englisch large language model) verarbeitet Sprache und kann zum Beispiel Texte entwerfen, zusammenfassen oder übersetzen. ChatGPT und der Grünerator sind Anwendungen, di…"
  },
  {
    "url": "/docs/webinare",
    "title": "Webinare",
    "category": "Allgemein",
    "lead": "Erweitere dein Wissen über Künstliche Intelligenz und den Grünerator mit unseren interaktiven Online-Seminaren. Alle Webinare sind kostenlos und speziell auf die Bedürfnisse grüner Kommunalpolitik zu…"
  }
];

export const DOCS_SECTIONS: readonly DocSection[] = [
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Barrierefreiheit",
    "anchor": "",
    "category": "Basics",
    "text": "Was im Grünerator mit Tastatur, Screenreader, Vergrößerung und auf dem Handy funktioniert, wo du auf Barrieren stößt und wie du sie umgehst. Stand: 21. Dezember 2026."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Bekannte Barrieren und Auswege",
    "anchor": "#bekannte-barrieren-und-auswege",
    "category": "Basics",
    "text": "Zeichenflächen (Sharepics, Whiteboards) bekommt ein Screenreader nur als Kurzfassung, nicht ihr Aussehen. Den Inhalt erreichst du über die Element-Listen oben. Freihand-Zeichnen geht nur mit Maus, Finger oder Stift. Notizen, Formen, Text und Verbinder legst du ohne Zeichnen an. Bei Videos aus Auto-Untertitel kannst du in der Vorschau und auf der geteilten Seite eine Untertitelspur einschalten, wenn ein Transkript vorliegt. Die exportierte Videodatei zeigt die Untertitel fest im Bild. Für ein eigenes Video in der Mediathek wählst du im Kartenmenü Untertiteln. Der Gruenerator Video Editor kommt von einem externen Anbieter und ist nicht geprüft. Barrierefrei bedienbar ist Simple Reel (/studio/video). Widgets fremder Konnektoren im Chat können wir nicht prüfen. Mobil-App: Bei der größten Systemschrift brechen einzelne lange Wörter noch mitten im Wort um. Wie VoiceOver und TalkBack auf echten Geräten vorlesen, ist noch nicht geprüft. Seiten außerhalb unserer automatischen Prüfung können einzelne Farbpaare mit zu wenig Kontrast haben."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Eine Barriere melden",
    "anchor": "#eine-barriere-melden",
    "category": "Basics",
    "text": "Wenn dich etwas blockiert, auch wenn es hier schon steht: 📧 info@moritz-waechter.de Hilfreich ist: welche Seite, was du tun wolltest und womit du arbeitest (Browser, Screenreader, Vergrößerung). Wir antworten innerhalb von zwei Wochen. Lässt sich eine Barriere nicht schnell beheben, sagen wir dir, wie du sie bis dahin umgehst."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Einstellungen, die du selbst setzen kannst",
    "anchor": "#einstellungen-die-du-selbst-setzen-kannst",
    "category": "Basics",
    "text": "Unter Einstellungen → Allgemein → Bedienungshilfen: Einstellung | Wirkung | ------------------------------------ | ---------------------------------------------------------------------- | Animationen reduzieren | Bewegung und Übergänge werden abgeschaltet. | Transparenz und Unschärfe reduzieren | Durchscheinende Flächen werden deckend. | Seitenelemente im Editor | Zeigt im Sharepic-Editor alle Elemente einer Seite in Lesereihenfolge. | Hell oder dunkel stellst du ebenfalls dort ein; sonst folgt der Grünerator deinem System."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Exporte",
    "anchor": "#exporte",
    "category": "Basics",
    "text": "Am zugänglichsten: PDFs aus Chat, Dokumenten, Briefen und Explainables. Sie sind getaggt, mit Struktur, Sprache und Titel, und bestehen die automatische Prüfung nach PDF/UA-1. Brauchst du ein zugängliches PDF, nimm diesen Weg. PDFs aus dem Sharepic-Editor sind ebenfalls getaggt und in Lesereihenfolge. Fotos lesen sich nur vor, wenn du ihnen im Editor eine Bildbeschreibung gibst, sonst gelten sie als Schmuck. PowerPoint und Word tragen Folientitel und Bildbeschreibungen. Linien- und Balkendiagramme in PowerPoint aus dem Sharepic-Editor unterscheiden ihre Reihen nur über die Farbe. Eingeschränkt: PDFs aus dem PDF-Editor sind nur getaggt, wenn du lediglich ein Formular ausgefüllt hast. Ältere Whiteboards kommen als Bild ohne Text ins PDF. Den Alternativtext zum Posten eines Sharepics kannst du im Editor über Teilen → Beschreibung pro Seite eintragen. Unter Tools → Alt-Texte kannst du Beschreibungen vorschlagen lassen und kopieren. In der Seitenleiste im Chat gibt es dafür Alt-Text vorschlagen."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Kurz gesagt",
    "anchor": "#kurz-gesagt",
    "category": "Basics",
    "text": "Der Grünerator ist teilweise barrierefrei. Unser Ziel ist WCAG 2.2, Stufe AA nach der europäischen Norm EN 301 549. Tastatur: Fast alles geht ohne Maus. Was du sonst ziehen müsstest (Karten, Folien, Seiten, Elemente in Editoren), geht auch über Knöpfe, Menüs oder Zahlenfelder. Ausnahme: Freihand-Zeichnen. Screenreader: Bedienelemente haben vorlesbare Namen, Meldungen wie „gespeichert“ oder „fertig“ werden angesagt. Einen vollständigen Durchgang mit NVDA, JAWS oder VoiceOver haben wir noch nicht gemacht. Sehen und Vergrößern: Hell und dunkel erreichen die geforderten Kontraste. Bei 200 % Zoom und auf 320 Pixel schmalen Bildschirmen musst du nicht seitlich scrollen. Diagramme und Karten zeigen ihre Werte auf Knopfdruck auch als Tabelle. Mobil-App: Im iOS-Simulator geprüft, noch nicht auf einem echten Gerät."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Rechtlicher Status",
    "anchor": "#rechtlicher-status",
    "category": "Basics",
    "text": "Diese Seite ist eine freiwillige Selbstauskunft, keine Erklärung zur Barrierefreiheit im Rechtssinn. Nach unserer Einschätzung (keine Rechtsberatung) gilt weder das deutsche BFSG noch das österreichische BaFG: Der Grünerator ist kostenlos und nur für Parteimitglieder, es kommt also kein Verbrauchervertrag zustande, und der Betreiber netzbegrünung fällt unter die Ausnahme für Kleinstunternehmen (§ 3 Abs. 3 BFSG, § 6 Abs. 1 BaFG). Ändert sich das, prüfen wir neu. Unabhängig davon halten wir uns freiwillig an WCAG 2.2 AA."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Tastatur",
    "anchor": "#tastatur",
    "category": "Basics",
    "text": "Tab und Umschalt+Tab wandern durch die Bedienelemente, Enter und Leertaste lösen aus, Escape schließt Dialoge und Einblendungen. In Listen (Segmente, Ebenen, Folien) wechseln die Pfeiltasten innerhalb der Liste, Tab führt hinaus. Für die Werkzeuge mit Zeichenfläche gilt zusätzlich: Sharepic- und Canvas-Editor: Der Sprunglink „Zu den Ebenen“ öffnet eine Liste aller Elemente. Enter oder F2 bearbeitet Text oder tauscht ein Bild, Alt+Pfeiltaste verschiebt (mit Umschalt zehnmal so weit), Escape beendet die Bearbeitung. Drehen, Größe und Zuschnitt gehen über Zahlenfelder und Knöpfe. Whiteboards: Neben der Fläche steht eine Liste aller Elemente, dort setzt du Position, Größe und Verbindungen per Feld. Auf der Fläche verschieben die Pfeiltasten das gewählte Element, Enter bearbeitet seinen Text, Entf löscht es. Tabellen: Ein Screenreader sagt Zelle und Inhalt an („B3, 42“). F6 führt aus dem Raster hinaus. Boards: Karten verschiebst du über den Ziehgriff oder die Menüpunkte „Nach oben“ und „Nach unten“. Chatbots auf Websites (Sites): Der Knopf öffnet den Chat und setzt den Fokus ins Fragefeld. Escape schließt ihn und führt zurück zum Knopf."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Tastatur",
    "anchor": "#tastatur",
    "category": "Basics",
    "text": "Ein Screenreader sagt an, dass eine Antwort geschrieben wird, und liest die fertige Antwort vor. Unter einer Antwort erklärt „Einfacher erklären“ dasselbe noch einmal in einfacher Sprache."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Wie wir geprüft haben",
    "anchor": "#wie-wir-geprüft-haben",
    "category": "Basics",
    "text": "Es ist eine Selbstbewertung, kein Test durch eine unabhängige Prüfstelle. Bei jeder Änderung prüfen wir rund 30 Seiten und wichtige Zustände (Menüs, Dialoge, Formularfehler, Chat, Editoren) automatisch mit axe, hell und dunkel, bei 320 Pixel Breite und 200 % Zoom. Dazu kommen Tastatur-Durchläufe, Tests für Ansagen und Fokus, die Mobil-App im iOS-Simulator und die PDF-Exporte mit veraPDF. Automatische Prüfungen finden erfahrungsgemäß nur 30 bis 40 Prozent der Barrieren. Deshalb sagen wir nicht zu, dass der Grünerator mit Screenreader gut bedienbar ist."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Politische Kommunikation gehört in europäische Hände",
    "anchor": "#politische-kommunikation-gehört-in-europäische-hände",
    "category": "Basics",
    "text": "Wenn Parteien, Abgeordnete und Ehrenamtliche KI-Werkzeuge nutzen, fließen politische Inhalte durch fremde Infrastruktur – Kampagnentexte, Pressemitteilungen, interne Strategien. Bei den meisten KI-Tools landen diese Daten auf US-Servern, verarbeitet von Unternehmen, die weder europäischem Recht noch demokratischer Kontrolle unterliegen. Der Grünerator setzt für Text, Bild, Sprache und Suche auf europäische Anbieter. Die Liste unten nennt die jeweiligen Verarbeitungswege, einschließlich des globalen Ausweichwegs bei der Bilderzeugung."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "Mistral AI (Frankreich) — Mistral 5 Flash (mistral-5-flash) für die Stufe Ultra, für Rechenschritte und seit dem 22.12.2026 für Sharepic-Entwürfe (unter Einstellungen → KI-Modelle auf Gemma 4 umstellbar), Mistral 5 Nano (mistral-5-nano) für die Stufe Speed, für das Einordnen von Anfragen, kurze Zwischenschritte und KI-Änderungen an Tabellen, Präsentationen und Boards sowie als Ausweichweg, wenn Gemma 4 ausfällt (beide seit Dezember 2026, Mistral Large 4 wird seitdem nicht mehr genutzt; antwortet Mistral nicht, schreibt Gemma 4 über Melious), Suche und Notebooks mit mistral-embed, Transkription mit Voxtral (Standard, außer im Öko-Modus und bei Untertiteln; dort als Ausweichweg) KugelAudio (Berlin, Deutschland) — Sprachausgabe mit kugel-3.5 (seit November 2026, davor kugel-3): das Vorlesen von Antworten und die Stimme im Sprachdialog, ausschließlich über den EU-Endpunkt api.eu.kugelaudio.com. Seit September 2026 anstelle von Mistral Speech. Keine dauerhafte Speicherung der Inhalte, kein Training; jede erzeugte Audiodatei trägt ein Wasserzeichen nach Art."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "50 KI-VO Black Forest Labs (Freiburg, Deutschland) — Bilderzeugung und -bearbeitung mit FLUX 3 (flux-3-image, seit Oktober 2026 anstelle von FLUX 2 Pro/Max) und FLUX 2 Klein, über den EU-Endpunkt api.eu.bfl.ai — nur wenn dieser gar nicht erreichbar ist, über den globalen Endpunkt api.bfl.ai, der auch in den USA rechnet; die Websuche des Modells (grounding) ist abgeschaltet Cortecs (Vermittler, EU) — vermittelt Gemma 4 (gemma-4-31b-it) an Infercom SCS (Luxemburg, Verarbeitung in Deutschland). Von August bis Oktober 2026 der Hauptweg für Gemma 4, seit dem 28.10.2026 der Ausweichweg, wenn Melious nicht antwortet; außerdem wertet Gemma 4 hier hochgeladene Flyer für Websites aus. Seit Dezember 2026 vermittelt Cortecs auch Inkling 2 Small (inkling-2-small) an Nebius (Niederlande; den Serverstandort nennt Nebius nicht), wenn du es in den Einstellungen für die Stufe Ultra auswählst."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "Cortecs bekommt bei jeder Anfrage die Weisung, nur in der EU ansässige Anbieter mit Zero Data Retention einzusetzen; welcher Anbieter tatsächlich gerechnet hat, steht in jeder Antwort und wird protokolliert GreenPT (Utrecht, Niederlande; Verarbeitung in Paris, Frankreich) — das Sortieren von Suchergebnissen (Reranking) sowie die Transkription im Öko-Modus (im Werkzeug „Transkription“ voreingestellt, solange keine Sprecherinnen erkannt werden sollen) und für Untertitel, weil nur GreenPT die Zeit jedes Worts liefert, 100 % erneuerbare Energie Melious (Saarbrücken, Deutschland; Gemma 4 läuft teils auf Melious-Knoten in Frankreich (bis November 2026 in Finnland), teils bei Infercom in Deutschland, für die Modellstufe Supergrün bei Berget in Schweden) — seit dem 28.10.2026 der Hauptweg für Gemma 4 (gemma-4-31b:balanced), das Modell, das die meisten Chat-Antworten und fertigen Texte schreibt, lange Dokumente zusammenfasst, Notebook-Antworten gibt, Dateien (PDFs, Präsentationen, Tabellen, Dokumente) erzeugt und Bilder liest, seit dem 07.11.2026 auch in der Modellstufe Supergrün; außerdem Bilderzeugung mit FLUX 2 Klein, unter anderem für „KI-Bild erstellen“ im Sharepic-Editor, sowie Gemma"
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "4 für die experimentellen Boxen im Bild-Editor (Bildelemente erkennen, Layout planen); seit dem 19.11.2026 außerdem die Werkzeug-Planung im Chat mit Gemma 4 (Ausweichweg: Mistral 5 Nano bei Mistral) DeepL (Köln) — maschinelle Übersetzung von Texten und Dokumenten im Übersetzer und im Chat-Werkzeug textuebersetzen; Dokumente werden nach dem Abruf bei DeepL gelöscht verdigado eG (Deutschland / Finnland) — Infrastruktur und Datenbank. Die selbst gehostete Modell-Instanz bediente bis zum 29.08.2026 auch Sprachmodell-Anfragen; sie tut es nicht mehr (siehe Nachhaltigkeit) Staan (European Perspective SAS, Paris; Hosting bei OVH in Frankreich) — Websuche im Chat und in der Recherche auf Basis des europäischen Suchindex, den Qwant und Ecosia gemeinsam entwickelt haben. Suchanfragen werden dort 25 Monate gespeichert; fällt Staan aus, sucht GreenPT Hetzner (Deutschland) — Hosting, an deutschen Standorten mit 100 % Strom aus erneuerbaren Energien (EMAS-registriert) Wer europäische Werte vertritt, sollte europäische Werkzeuge nutzen. Der Grünerator zeigt, dass das ohne Qualitätsverlust möglich ist. Wie nachhaltig diese Partner arbeiten, zeigt Wie nachhaltig ist der Grünerator?."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "Details zu allen Anbietern findest du in unserer Datenschutzerklärung."
  },
  {
    "url": "/docs/basics/intro",
    "pageTitle": "Grünerator – die Grüne KI",
    "heading": "Grünerator – die Grüne KI",
    "anchor": "",
    "category": "Basics",
    "text": "Der Grünerator ist ein speziell für Bündnis 90/Die Grünen entwickeltes KI-Tool. Er erstellt Texte wie Pressemitteilungen, Social-Media-Beiträge, Anträge für kommunale Parlamente und viele weitere. Außerdem kann er Sharepics \"grünerieren\" und beim Erstellen von Untertiteln helfen."
  },
  {
    "url": "/docs/basics/intro",
    "pageTitle": "Grünerator – die Grüne KI",
    "heading": "Datenschutz per Design",
    "anchor": "#datenschutz-per-design",
    "category": "Basics",
    "text": "Anders als andere Seiten trackt der Grünerator nicht und kann völlig anonym verwendet werden. Er verwendet überwiegend europäische Server zur Verarbeitung der KI-Eingaben und bietet mit offenen Modellen bei europäischen Anbietern zusätzliche Datensouveränität. Der Grünerator setzt dabei bewusst auf europäische Technologieanbieter wie Mistral AI (Frankreich) und Black Forest Labs (Deutschland), um die digitale Souveränität Europas zu stärken."
  },
  {
    "url": "/docs/basics/intro",
    "pageTitle": "Grünerator – die Grüne KI",
    "heading": "Denkt und spricht Grün",
    "anchor": "#denkt-und-spricht-grün",
    "category": "Basics",
    "text": "Der Grünerator wurde anhand grüner Sprache antrainiert. Wenn er einen Beitrag für Instagram oder eine Pressemitteilung erstellt, klingt dieser grün und fühlt sich grün an."
  },
  {
    "url": "/docs/basics/intro",
    "pageTitle": "Grünerator – die Grüne KI",
    "heading": "Einfache UI & modernste Technik",
    "anchor": "#einfache-ui--modernste-technik",
    "category": "Basics",
    "text": "Der Grünerator verwendet eine stark vereinfachte Benutzeroberfläche, die fast jede:r auf Anhieb versteht. Er wurde so designt, dass er von allen Ehrenamtlichen aller Altersklassen verwendet werden kann. Die UI orientiert sich stark an Seiten, die die Nutzer:innen kennen und lieben. Er nutzt modernste KI-Modelle – du kannst zwischen mehreren KI-Modellen wählen, vom europäischen Mistral AI bis zu offenen Modellen (Open Weights) bei europäischen Anbietern. Standardmäßig wählt der Grünerator automatisch das passende Modell für deine Aufgabe."
  },
  {
    "url": "/docs/basics/intro",
    "pageTitle": "Grünerator – die Grüne KI",
    "heading": "Mit Herz für Open-Source",
    "anchor": "#mit-herz-für-open-source",
    "category": "Basics",
    "text": "Der Grünerator wurde auf Basis von Open-Source-Software entwickelt und liegt auf den Servern der verdigado eG. Direkt zum Grünerator: gruenerator.eu"
  },
  {
    "url": "/docs/basics/intro",
    "pageTitle": "Grünerator – die Grüne KI",
    "heading": "Plus für Barrierefreiheit",
    "anchor": "#plus-für-barrierefreiheit",
    "category": "Basics",
    "text": "Der Grünerator hilft beim Erstellen von Untertiteln für Instagram Reels & TikToks und kreiert Alt-Texte für Sharepics. Beides ist essenziell für mehr Barrierefreiheit im Netz, aber auch viel Aufwand, den viele Ehrenamtliche kaum schaffen. Mit automatischen Untertiteln im Studio und Alt-Text-Vorschlägen im Sharepic-Editor nimmt der Grünerator diese Aufgaben fast vollständig ab."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Wie nachhaltig ist der Grünerator?",
    "anchor": "",
    "category": "Basics",
    "text": "Künstliche Intelligenz braucht Strom, Wasser und Hardware. Das lässt sich nicht wegreden. Der Grünerator ist deshalb so gebaut, dass er Ressourcen spart, europäische Infrastruktur bevorzugt und die verbleibenden Auswirkungen transparent macht."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Europäische Infrastruktur und Anbieter",
    "anchor": "#europäische-infrastruktur-und-anbieter",
    "category": "Basics",
    "text": "Unsere eigene Plattform – Web-Oberfläche, Datenbanken und Suche – läuft bei Hetzner in Deutschland. Hetzner bezieht nach eigenen Angaben 100 % seines Stroms in Deutschland aus erneuerbaren Energien; die deutschen Standorte sind seit 2025 nach EMAS registriert, die Umwelterklärung prüft also ein staatlich zugelassener Gutachter. Den durchschnittlichen PUE-Wert gibt Hetzner mit 1,13 an. Der PUE beschreibt, wie viel zusätzliche Energie ein Rechenzentrum neben der eigentlichen Rechenarbeit benötigt: Je näher er an 1 liegt, desto effizienter ist die Infrastruktur. Für KI-Anfragen arbeiten wir mit europäischen Anbietern. Sie verarbeiten die jeweiligen Inhalte innerhalb Europas; Details zu den Auftragsverarbeitern und den Datenflüssen stehen in unserer Datenschutzerklärung. Welche Technik im Hintergrund eingesetzt wird, kann sich ändern – deshalb veröffentlichen wir hier bewusst keine kurzlebigen Listen einzelner Modelle."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Quellen und Weiteres",
    "anchor": "#quellen-und-weiteres",
    "category": "Basics",
    "text": "Hetzner: Nachhaltigkeit GreenPT: Sustainability Melious: Environmental impact Umweltbundesamt: Vergleich der durchschnittlichen Emissionen im Personenverkehr 2024 (TREMOD 6.71B) Umweltbundesamt: Vergleich im Fernverkehr 2023 ADEME AGRIBALYSE: gemahlener Kaffee GHG Protocol: Scope 2 Guidance Grünerator Pro-EU Auch KI mit erneuerbarer Energie verbraucht Ressourcen. Nachhaltigkeit bedeutet für uns nicht „folgenlos“, sondern: möglichst sparsam bauen, nachvollziehbar messen und bei neuen Daten besser werden."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "So entsteht eine Zahl",
    "anchor": "#so-entsteht-eine-zahl",
    "category": "Basics",
    "text": "Die Transparenz-Seite veröffentlicht die Eingaben und das Ergebnis je Anbieter. Damit lässt sich nachvollziehen, wie eine Summe zustande kommt, ohne technische Modellnamen kennen zu müssen. Vom Anbieter gemeldete Anfragen: Wir übernehmen die Energie und CO₂-Werte aus der Antwort des Anbieters. Gemessen sind sie nicht: Melious etwa rechnet je Anfrage die Nennleistung einer GPU mal die Dauer der Anfrage mal den PUE. Bei ausgelasteten Servern, die viele Anfragen gleichzeitig bearbeiten, liegt das eher zu hoch, und ein langsamerer Server wirkt auf derselben Hardware teurer. 1 kWh = 1.000 Wh; die CO₂-Angabe wird unverändert in Gramm ausgewiesen. Geschätzte Textanfragen: Für jede Anfrage rechnen wir Energie = Eingabe-Tokens × Eingabe-Faktor + Ausgabe-Tokens × Ausgabe-Faktor + Anfragen × Grundwert. Ausgabe-Tokens zählen deutlich stärker, weil das Erzeugen einer Antwort mehr Rechenzeit benötigt als das Einlesen einer Anfrage. Rechenzentrum: Der geschätzte Energiebedarf wird mit dem PUE des Rechenzentrums korrigiert. Ist kein PUE veröffentlicht, kennzeichnen wir den standortbasierten Ersatzwert als Schätzung. CO₂: CO₂ = Energie in kWh × Netzintensität in g CO₂/kWh."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "So entsteht eine Zahl",
    "anchor": "#so-entsteht-eine-zahl",
    "category": "Basics",
    "text": "Die Transparenz-Seite zeigt für jeden Anbieter die verwendete Netzintensität und den PUE direkt neben dessen Anteil. Für gemeldete Anfragen treffen wir keine eigenen Annahmen, übernehmen aber die des Anbieters. Für geschätzte Anfragen zeigt die Transparenz-Seite getrennt, welcher Anteil vom Anbieter gemeldet, mit einem kalibrierten Faktor geschätzt oder noch nicht bewertbar ist. Wo die Einordnung nur eine plausible Bandbreite zulässt, veröffentlichen wir Untergrenze, Mittelwert und Obergrenze statt einer einzelnen scheinpräzisen Zahl. Die Methode bleibt bei einem Wechsel der eingesetzten Technik gleich: Neue Systeme liefern entweder eigene Messwerte oder erhalten vor dem Einsatz ein versioniertes Berechnungsprofil. Die Seite zeigt immer die aktuellen Summen und Annahmen aus dem laufenden System – nicht eine von Hand gepflegte Modellliste."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Transparenz statt individuellem CO₂-Konto",
    "anchor": "#transparenz-statt-individuellem-co₂-konto",
    "category": "Basics",
    "text": "Unter Einstellungen → Nutzung siehst du deine Aktivitäten und einen Vergleich mit einer vergleichbaren Nutzung von ChatGPT. Eine persönliche Gramm-Zahl zeigen wir bewusst nicht: Die entscheidenden Architektur- und Routing-Entscheidungen treffen wir, nicht einzelne Nutzer:innen. Die absolute Wirkung der Plattform veröffentlichen wir auf der Transparenz-Seite. Dort zeigen wir Energie und CO₂ über den gesamten Grünerator, nach Bereichen aufgeschlüsselt und mit erkennbaren Unsicherheiten. Das hilft uns, die Infrastruktur und das Routing laufend zu verbessern."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Vergleichswerte zur Einordnung",
    "anchor": "#vergleichswerte-zur-einordnung",
    "category": "Basics",
    "text": "Vergleiche sollen eine Größenordnung vermitteln, nicht eine zweite Bilanz behaupten. In der Oberfläche verwenden wir deshalb nur den klar abgegrenzten Vergleich Pkw im deutschen Durchschnitt: 164 g CO₂e pro Personenkilometer. Das entspricht bei durchschnittlich 1,4 Personen pro Pkw etwa 6,1 Metern Pkw-Fahrt pro Gramm CO₂e. Der UBA-Wert enthält die Bereitstellung und Umwandlung der Energieträger; er ist kein Wert pro Fahrzeugkilometer. Umgerechnet wären das rund 230 g CO₂e je Fahrzeugkilometer. Weitere Vergleichswerte helfen bei der Einordnung, werden aber nicht in eine individuelle KI-Bilanz eingerechnet: Vergleich | Wert | Abgrenzung | ------------------------------------------------------- | ------------------------------------------: | ----------------------------------------------------------------------------------- | Pkw, Benzin / Diesel / Elektro | 165 / 175 / 70 g CO₂e pro Personenkilometer | Deutschland, durchschnittlicher Strommix bzw."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Vergleichswerte zur Einordnung",
    "anchor": "#vergleichswerte-zur-einordnung",
    "category": "Basics",
    "text": "Energievorkette enthalten (UBA, 2024) | Zug im Fernverkehr / Fernlinienbus / Flugzeug im Inland | 30 / 30 / 297 g CO₂e pro Personenkilometer | Deutschland, Bezugsjahr 2023 (UBA) | Kaffee mit 7 g / 10 g gemahlenem Kaffee | 58,8 / 84 g CO₂e pro Tasse | nur Kaffeepulver; ohne Zubereitungsstrom, Milch oder Becher (ADEME AGRIBALYSE) | Die Werte haben unterschiedliche Systemgrenzen. Besonders der Kaffeewert ist kein Vergleich für ein fertiges Getränk, und Verkehrswerte gelten pro transportierter Person. Deshalb nennen wir jeweils Einheit, Jahr und Auslassungen direkt mit."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Was die Zahlen abdecken – und was nicht",
    "anchor": "#was-die-zahlen-abdecken--und-was-nicht",
    "category": "Basics",
    "text": "Unsere Bilanz erfasst vor allem den Strombedarf während der Nutzung. Nicht vollständig enthalten sind: Herstellung und Entsorgung von Hardware Training der KI-Systeme Grundverbrauch von Infrastruktur, die unabhängig von einer einzelnen Anfrage läuft Bereiche, für die uns noch keine belastbaren Messwerte vorliegen, etwa Teile von Suche und Transkription. Diese zählen wir als Aktivität, aber nicht stillschweigend als „null CO₂“. Die ausgewiesenen Werte sind daher eine Untergrenze, keine vollständige Lebenszyklusbilanz."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Weniger Rechenaufwand, wo er keinen Nutzen bringt",
    "anchor": "#weniger-rechenaufwand-wo-er-keinen-nutzen-bringt",
    "category": "Basics",
    "text": "Nicht jede Aufgabe braucht dieselbe Rechenleistung. Der Grünerator ordnet Anfragen ein und setzt für einfache Schritte kleinere, schnellere KI ein. Anspruchsvollere Aufgaben erhalten nur dann mehr Rechenleistung, wenn sie davon wirklich profitieren. Auch Werkzeuge wie Suche oder Dokumentenerstellung werden gezielt eingesetzt. Das spart Zeit, Kosten und Energie – ohne Nutzer:innen dazu zu drängen, ihre Arbeit künstlich kurz zu halten."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Wir messen, statt nur zu behaupten",
    "anchor": "#wir-messen-statt-nur-zu-behaupten",
    "category": "Basics",
    "text": "Wo Anbieter die Umweltwirkung einer Anfrage direkt zurückmelden, übernehmen wir diese Werte. Das gilt für GreenPT und Melious: Beide liefern Energieverbrauch und CO₂-Emissionen zu jeder Antwort, Melious seit Oktober 2026 auch zu gestreamten Chat-Antworten. Meldet Melious für einen Aufruf keinen Wert, schätzen wir den Verbrauch mit einem Faktor, den wir aus Melious’ eigenen Messwerten abgeleitet haben. Für Anfragen ohne solche Messwerte schätzen wir den Verbrauch anhand der tatsächlich erzeugten und eingelesenen Tokens. Die verwendeten Faktoren beruhen auf eigenen Messreihen vergleichbarer KI-Systeme. Standort, Rechenzentrum und technische Auslastung können wir dabei nicht immer vollständig sehen. Deshalb behandeln wir Schätzungen als Schätzungen und zeigen Unsicherheit nicht als Scheingenauigkeit. Unsere Hauptzahl orientiert sich am Strommix am Ort des Rechenzentrums. Zusätzlich berücksichtigen wir, wenn ein Anbieter nachweislich erneuerbaren Strom beschafft. Beides ist relevant: Ein Ökostromvertrag unterstützt den Ausbau erneuerbarer Energien, der lokale Strommix beschreibt jedoch die physische Versorgung zum Zeitpunkt der Anfrage."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "Zwei Begriffe, die unsere Rechnung beeinflussen",
    "anchor": "#zwei-begriffe-die-unsere-rechnung-beeinflussen",
    "category": "Basics",
    "text": "PUE (Power Usage Effectiveness) beschreibt die Effizienz eines Rechenzentrums. Ein PUE von 1,0 hieße: Jeder Watt Strom versorgt direkt die IT. Bei einem PUE von 1,25 kommen auf 100 Watt Rechenarbeit weitere 25 Watt für Kühlung, Stromversorgung und andere Infrastruktur hinzu. Darum rechnen wir den PUE in die Energie einer Anfrage ein. Netzintensität meint hier nicht die Auslastung des Internets, sondern den CO₂-Gehalt des Stromnetzes: Wie viele Gramm CO₂ bei einer Kilowattstunde Strom am Rechenzentrumsstandort entstehen. Dieser Wert kann je Land, Region und Tageszeit schwanken – etwa wenn viel Wind- oder Solarstrom verfügbar ist. GreenPT erklärt diesen Ansatz und seine PUE-Werte auf seiner Nachhaltigkeitsseite; dort werden für einzelne Rechenzentren auch stündliche CO₂-Daten genutzt. Wo wir einen Wert vom Anbieter erhalten, übernehmen wir ihn. Andernfalls verwenden wir die dokumentierte standortbasierte Netzintensität und weisen die Unsicherheit aus."
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Worauf der Grünerator aufbaut",
    "anchor": "",
    "category": "Basics",
    "text": "Der Grünerator steht auf den Schultern vieler freier Open-Source-Projekte – Software, die offen entwickelt wird und die alle nutzen, einsehen und weiterentwickeln dürfen. Das passt zu unserer Haltung: Politische Werkzeuge sollten transparent und überprüfbar sein, nicht in einer Blackbox verschwinden. Hier findest du die wichtigsten Bausteine, was sie im Grünerator tun und was technisch dahintersteckt."
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Anbindung an KI-Assistenten: Model Context Protocol",
    "anchor": "#anbindung-an-ki-assistenten-model-context-protocol",
    "category": "Basics",
    "text": "Das Model Context Protocol (MCP) ist ein offener Standard, über den KI-Assistenten wie Claude auf externe Werkzeuge und Inhalte zugreifen können. Der Grünerator nutzt das offizielle MCP-SDK, um seine Programm- und Beschlusssuche sowie deine eigenen Inhalte als MCP-Server bereitzustellen – damit du sie auch aus anderen KI-Assistenten heraus verwenden kannst. GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Boards: Kibo UI & dnd-kit",
    "anchor": "#boards-kibo-ui--dnd-kit",
    "category": "Basics",
    "text": "Die verschiedenen Board-Ansichten – Kanban, Tabelle, Kalender, Gantt und Liste – stammen von Kibo UI. Das ist eine quelloffene Sammlung fertiger, anpassbarer React-Komponenten (im Stil von shadcn/ui), die direkt in den Grünerator übernommen und an unser Design angepasst werden. Das eigentliche Verschieben der Karten übernimmt darunter dnd-kit, eine schlanke Bibliothek für flüssiges und barrierefreies Drag-and-drop. Zusammen sorgen sie dafür, dass du Aufgaben einfach mit der Maus von einer Spalte in die nächste ziehst, neu sortierst und an der passenden Stelle ablegst. Kibo UI: GitHub dnd-kit: GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Das Fundament",
    "anchor": "#das-fundament",
    "category": "Basics",
    "text": "Unter all diesen Funktionen liegt ein Fundament aus bewährten Open-Source-Bausteinen: React ist die Grundlage der gesamten Benutzeroberfläche – im Web wie in der App. Die von Meta entwickelte Bibliothek setzt aus einzelnen Komponenten zusammen, was du auf dem Bildschirm siehst, und aktualisiert Inhalte automatisch, sobald sich etwas ändert. GitHub · NPM Tauri verwandelt den Grünerator in eine echte Desktop-App für Windows, Mac und Linux. Anders als ältere Lösungen ist Tauri in der Programmiersprache Rust geschrieben und nutzt den im Betriebssystem vorhandenen Browser – dadurch werden die Programme deutlich kleiner und sparsamer. Es kümmert sich außerdem um Dinge wie automatische Updates und Benachrichtigungen. GitHub · NPM Expo & React Native sind die Grundlage der mobilen App für iPhone und Android. React Native erlaubt es, die App einmal zu schreiben und auf beiden Systemen als echte App laufen zu lassen; Expo liefert dazu die Werkzeuge und den Zugriff auf Funktionen wie Kamera, Mikrofon und Mitteilungen. Expo: GitHub · NPM React Native: GitHub · NPM Express ist der Server, der im Hintergrund alle Anfragen entgegennimmt."
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Das Fundament",
    "anchor": "#das-fundament",
    "category": "Basics",
    "text": "Das schlanke Standard-Framework für Node.js leitet jede Anfrage an die richtige Stelle weiter – egal ob du etwas grünerierst, eine Datei hochlädst oder eine Recherche startest. GitHub · NPM Vercel AI SDK ist der KI-Motor des Grünerators. Es verbindet den Grünerator mit den Sprachmodellen, liefert ihre Antworten Wort für Wort aus, während du zuschaust, und steuert auch die mehrstufigen Abläufe dahinter – etwa wenn der Chat erst recherchiert und dann eine Antwort formuliert oder eine Tiefenrecherche Teilfragen an mehrere Helfer verteilt. GitHub · NPM PostgreSQL ist die Datenbank, in der der Grünerator deine Inhalte sicher speichert – von Dokumenten über Boards bis zu deinen Einstellungen. Sie ist seit Jahrzehnten erprobt und gilt als eine der zuverlässigsten Open-Source-Datenbanken überhaupt. GitHub Redis ist der schnelle Zwischenspeicher im Hintergrund. Er hält Anmeldesitzungen, merkt sich häufig gebrauchte Daten und begrenzt die Zahl der Anfragen pro Person, damit der Dienst für alle stabil bleibt. GitHub · NPM Better Auth kümmert sich um die Anmeldung. Die quelloffene Authentifizierungs-Bibliothek verwaltet Konten und Sitzungen und fügt sich in den Server des Grünerators ein."
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Das Fundament",
    "anchor": "#das-fundament",
    "category": "Basics",
    "text": "GitHub · NPM Drizzle ORM, Zod & ts-rest halten Daten und Schnittstellen zusammen. Drizzle beschreibt die Datenbanktabellen als Code, Zod prüft, ob eingehende Daten die erwartete Form haben, und ts-rest legt die Schnittstelle zwischen App und Server einmal fest – beide Seiten teilen sich dieselben Typen, Abweichungen fallen schon beim Entwickeln auf. Drizzle: GitHub · NPM Zod: GitHub · NPM ts-rest: GitHub · NPM Vite, Tailwind CSS & shadcn/ui formen die Weboberfläche. Vite baut die Seite und liefert sie schnell aus, Tailwind CSS stellt das Gerüst fürs Styling bereit, und shadcn/ui liefert zugängliche Bausteine wie Dialoge und Menüs, die auf Radix UI und Base UI aufbauen. Vite: GitHub · NPM Tailwind CSS: GitHub · NPM shadcn/ui: GitHub Zustand & TanStack Query steuern, was die App weiß. Zustand hält den Zustand auf deinem Gerät, etwa geöffnete Menüs oder Einstellungen. TanStack Query lädt Daten vom Server, merkt sie sich zwischen und aktualisiert sie, wenn sich etwas ändert. Zustand: GitHub · NPM TanStack Query: GitHub · NPM pdf.js, pdf-lib & docx lesen und erzeugen Dateien."
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Das Fundament",
    "anchor": "#das-fundament",
    "category": "Basics",
    "text": "pdf.js liest den Inhalt hochgeladener PDFs aus, pdf-lib und docx erstellen die PDF- und Word-Dateien, die du aus Dokumenten herunterladen kannst. pdf.js: GitHub · NPM pdf-lib (gepflegter Fork von Cantoo): GitHub · NPM docx: GitHub · NPM Recharts zeichnet die Diagramme und Auswertungen. GitHub · NPM TypeScript ist die Programmiersprache, in der fast der gesamte Grünerator geschrieben ist. Die von Microsoft entwickelte Erweiterung von JavaScript prüft den Code schon beim Entwickeln auf Fehler, bevor sie bei dir ankommen – das macht den Grünerator stabiler und zuverlässiger. GitHub · NPM All diese Projekte werden offen und gemeinschaftlich entwickelt und stehen damit allen zur Verfügung. Genau wie bei der europäischen Infrastruktur setzt der Grünerator damit bewusst auf Transparenz statt Blackbox."
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Dokumentation: Docusaurus",
    "anchor": "#dokumentation-docusaurus",
    "category": "Basics",
    "text": "Diese Dokumentation selbst entsteht mit Docusaurus. Das quelloffene Framework macht aus einfachen Textdateien eine durchsuchbare, übersichtliche Webseite mit Navigation – so bleibt die Doku nah am Code und lässt sich gemeinsam pflegen. GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Dokumente: BlockNote",
    "anchor": "#dokumente-blocknote",
    "category": "Basics",
    "text": "BlockNote ist der Editor hinter den Dokumenten im Grünerator. Er funktioniert wie ein modernes Schreibprogramm im Stil von Notion: Du baust deinen Text aus einzelnen Bausteinen – sogenannten Blöcken – wie Überschriften, Listen und Bildern auf und formatierst alles direkt beim Schreiben. Technisch setzt BlockNote auf der etablierten Editor-Grundlage ProseMirror auf, ergänzt sie aber um dieses blockbasierte Konzept und eine fertige Oberfläche. So kannst du Dokumente außerdem mit einem Klick als PDF-, Word- oder OpenDocument-Datei herunterladen. BlockNote: GitHub · NPM ProseMirror: GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "KI-Chat: assistant-ui",
    "anchor": "#ki-chat-assistant-ui",
    "category": "Basics",
    "text": "assistant-ui ist die Grundlage des KI-Chats im Grünerator. Es ist eine quelloffene React-Bibliothek, die genau die Chat-Oberfläche bereitstellt, die du von ChatGPT kennst – mit Nachrichtenverläufen, Antworten, die Wort für Wort erscheinen, und der Einbindung von Werkzeugen wie der Web-Recherche. Technisch ist assistant-ui bewusst „kopflos\" (headless) gehalten: Es liefert das Verhalten und die Bausteine eines Chats, das Aussehen gestaltet der Grünerator komplett selbst – damit sich der Chat grün anfühlt und nahtlos in die Oberfläche einfügt. GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Recherche & Dateiablage: Qdrant",
    "anchor": "#recherche--dateiablage-qdrant",
    "category": "Basics",
    "text": "Qdrant ist das Herzstück der Recherche und der Dateiablage. Es ist eine quelloffene „Vektor-Suchmaschine\": Anders als eine klassische Stichwortsuche findet Qdrant Inhalte nach ihrer Bedeutung. Dafür werden Texte in Zahlenreihen übersetzt, die ihren Sinn abbilden – Qdrant findet dann die Stellen, die inhaltlich am besten passen, auch wenn du andere Worte benutzt als im Originaltext. So findet der Grünerator in deinen hochgeladenen Dateien und recherchierten Quellen die richtigen Passagen wieder und kann sie in seinen Antworten korrekt zitieren. Qdrant: GitHub Ergänzend dazu durchforstet Crawlee für deine Recherche das Web: Es ruft Webseiten auf, liest ihre Inhalte aus und bereitet sie für die Suche auf. So fließen auch aktuelle Quellen aus dem Internet in deine Recherche ein. Crawlee: GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Sharepics & Canvas: Konva",
    "anchor": "#sharepics--canvas-konva",
    "category": "Basics",
    "text": "Konva ist die Zeichenfläche hinter dem Canvas-Editor, mit dem du Sharepics und Grafiken gestaltest. Die Bibliothek stellt Texte, Bilder und Formen als einzelne Ebenen auf einer Leinwand dar, die du frei verschieben, drehen und skalieren kannst. Über react-konva fügt sie sich nahtlos in die React-Oberfläche des Grünerators ein. Konva: GitHub · NPM react-konva: GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Sprachanalyse: spaCy & FastAPI",
    "anchor": "#sprachanalyse-spacy--fastapi",
    "category": "Basics",
    "text": "Für Monitor und Notebooks erkennt der Grünerator, worum es in einem Text geht: Themen, Schlagwörter, Emotionen und Personen. Das übernimmt spaCy, eine quelloffene Bibliothek zur Verarbeitung natürlicher Sprache, mit einem großen deutschen Sprachmodell. FastAPI stellt diese Analyse als eigenen kleinen Dienst bereit, den der Rest des Grünerators abfragen kann. spaCy: GitHub FastAPI: GitHub"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Tabellen: Univer",
    "anchor": "#tabellen-univer",
    "category": "Basics",
    "text": "Univer ist die Grundlage der Tabellen im Grünerator. Die quelloffene Bibliothek bringt eine vollwertige Tabellenkalkulation in den Browser – mit Formeln, bedingter Formatierung und Datenvalidierung, wie du es aus Excel oder Google Tabellen kennst. Technisch liefert Univer die Rechenlogik und die Oberfläche in einzelnen Bausteinen, die der Grünerator zusammensetzt und an sein Design anpasst. GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Texteingabe im Canvas: Tiptap",
    "anchor": "#texteingabe-im-canvas-tiptap",
    "category": "Basics",
    "text": "Tiptap ist ein quelloffener Editor-Baukasten auf Basis von ProseMirror. Im Grünerator sorgt er dafür, dass du Texte in Canvas-Grafiken und in gemeinsam bearbeiteten Inhalten direkt formatieren kannst – fett, kursiv, unterstrichen oder als Liste. Er ist zudem der Ursprung von Hocuspocus, dem Echtzeit-Server (siehe unten). GitHub · NPM"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Untertitel: FFmpeg",
    "anchor": "#untertitel-ffmpeg",
    "category": "Basics",
    "text": "FFmpeg ist das Allzweckwerkzeug für Video und Ton, das im Hintergrund der Untertitel-Funktion arbeitet. Es gilt seit Jahrzehnten als der Industriestandard für die Verarbeitung von Medien und steckt in unzähligen Programmen weltweit. Im Grünerator wandelt es deine Videos um, löst die Tonspur für die Transkription heraus und brennt die fertigen Untertitel fest ins Bild ein. Ohne FFmpeg gäbe es kein fertig untertiteltes Reel zum Herunterladen. GitHub"
  },
  {
    "url": "/docs/basics/open-source",
    "pageTitle": "Worauf der Grünerator aufbaut",
    "heading": "Zusammenarbeit in Echtzeit: Yjs & Hocuspocus",
    "anchor": "#zusammenarbeit-in-echtzeit-yjs--hocuspocus",
    "category": "Basics",
    "text": "Yjs und Hocuspocus arbeiten zusammen, damit mehrere Menschen gleichzeitig am selben Dokument oder Board arbeiten können. Yjs ist ein sogenanntes CRDT-Framework: eine Technik, die parallele Änderungen mehrerer Personen automatisch und ohne Konflikte zusammenführt – dieselbe Idee, die auch hinter Google Docs steckt. Hocuspocus ist der passende Server dazu (ursprünglich für den Editor Tiptap entwickelt): Er verbindet alle Beteiligten über eine dauerhafte Echtzeit-Verbindung und sichert den gemeinsamen Stand laufend in der Datenbank, damit keine Eingabe verloren geht. Yjs: GitHub · NPM Hocuspocus: GitHub · NPM"
  },
  {
    "url": "/docs/bildnachweise",
    "pageTitle": "Bildnachweise & Lizenzen",
    "heading": "Bildnachweise & Lizenzen",
    "anchor": "",
    "category": "Allgemein",
    "text": "Im Sharepic- und Canvas-Editor findest du Icons und Illustrationen aus den folgenden Sammlungen. Für jedes Set gelten die Bedingungen der jeweiligen Lizenz."
  },
  {
    "url": "/docs/bildnachweise",
    "pageTitle": "Bildnachweise & Lizenzen",
    "heading": "Danke",
    "anchor": "#danke",
    "category": "Allgemein",
    "text": "Freie und offene Design-Ressourcen machen Werkzeuge wie den Grünerator erst möglich. Vielen Dank an alle Urheber:innen für ihre großzügige Arbeit — bitte unterstützt sie, wenn ihr die Werke nützlich findet."
  },
  {
    "url": "/docs/bildnachweise",
    "pageTitle": "Bildnachweise & Lizenzen",
    "heading": "Fotos",
    "anchor": "#fotos",
    "category": "Allgemein",
    "text": "Bei Fotos aus Unsplash findest du im Teilen-Menü des Studio-Editors unter Beschreibung den Fotonachweis, sofern er für das Design hinterlegt ist. Die Nutzungsbedingungen für frei verfügbare Bilder findest du bei Unsplash. Unsplash-Lizenz"
  },
  {
    "url": "/docs/bildnachweise",
    "pageTitle": "Bildnachweise & Lizenzen",
    "heading": "Icons",
    "anchor": "#icons",
    "category": "Allgemein",
    "text": "Die sieben gebündelten Iconify-Sammlungen enthalten rund 18.000 Icons. Die Zahlen beziehen sich auf die im Grünerator eingesetzten Paketversionen und zählen die Aliasnamen im Editor nicht mit. Sammlung | Urheber:in | Anzahl | Lizenz | Quelle | ------------------- | ---------------------- | -----: | ---------- | ----------------------------------------------------------------------------------------- | Tabler Icons | Paweł Kuna & Community | 6.947 | MIT | Tabler Icons | Remix Icon | Remix Design | 3.229 | Apache 2.0 | Gebündelte Remix-Icon-Sammlung | Bootstrap Icons | Bootstrap | 2.084 | MIT | Bootstrap Icons | Lucide | Lucide Contributors | 2.095 | ISC | Lucide | Iconoir | Luca Burgio | 1.682 | MIT | Iconoir | Heroicons | Tailwind Labs | 1.288 | MIT | Heroicons | Flowbite Icons | Themesberg | 804 | MIT | Flowbite Icons |"
  },
  {
    "url": "/docs/bildnachweise",
    "pageTitle": "Bildnachweise & Lizenzen",
    "heading": "Illustrationen",
    "anchor": "#illustrationen",
    "category": "Allgemein",
    "text": "Sammlung | Urheber:in | Anzahl | Lizenz | Quelle | --------------------- | ----------------------------- | ------ | --------------------------------------------------------------------- | --------------------------------------------------------- | unDraw | Katerina Limpitsouni | 1.608 | unDraw-Lizenz (frei, ohne Namensnennung) | undraw.co | Open Peeps | Pablo Stanley | 189 | CC0 (Public Domain) | openpeeps.com | Free Gophers Pack | Maria Letta | 153 | CC0 (Public Domain) | GitHub | illlustrations.co | Vijay Verma | 131 | MIT | illlustrations.co | Transhumans | Pablo Stanley | 38 | Kostenlos (privat & kommerziell) | transhumans.xyz | Open Doodles | Pablo Stanley | 33 | CC0 (Public Domain) | opendoodles.com | Humaaans | Pablo Stanley | 32 | Kostenlos (privat & kommerziell) | humaaans.com | React Kawaii | Miuki Miu (Elizabet Oliveira) | 11 | MIT | reactkawaii.com | Für unDraw gelten besondere Bedingungen, unter anderem für die Weitergabe als Sammlung und für KI-Training. unDraw-Lizenz"
  },
  {
    "url": "/docs/guides",
    "pageTitle": "Guides",
    "heading": "Guides",
    "anchor": "",
    "category": "Guides",
    "text": "Kurze Schritt-für-Schritt-Anleitungen für eine bestimmte Aufgabe. Sie sind nach dem sortiert, was du erledigen willst. Lieber zuschauen? In den Videoguides findest du alle Erklärvideos auf einer Seite."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Wie erstelle ich KI-Bilder?",
    "anchor": "",
    "category": "Guides",
    "text": "Erstelle oder bearbeite KI-Bilder direkt im Grünerator-Chat. Das Ergebnis erscheint in der Antwort. Du kannst es als Bilddatei speichern oder im Workplace als Grundlage für ein Sharepic verwenden."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Ausgabe",
    "anchor": "#ausgabe",
    "category": "Guides",
    "text": "Im Browser speichern. Klicke unter dem Bild auf Herunterladen. In der App speichern oder weitergeben. Tippe unter dem Bild auf Speichern für die Fotomediathek oder auf Teilen für das Teilen-Menü deines Geräts. Im Workplace wiederfinden. Die Bilder landen automatisch unter Workplace → Deine Inhalte. Wähle den Filter KI-Bilder, um sie schneller zu finden. Ein Sharepic gestalten. Mit Im Editor öffnen übernimmt der Studio-Editor das Bild als Hintergrund. Dort kannst du Text, Absender und weitere Gestaltungselemente ergänzen."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Bild bearbeiten",
    "anchor": "#bild-bearbeiten",
    "category": "Guides",
    "text": "Möchtest du am zuletzt erzeugten Bild etwas ändern, schreibe im selben Chat einen Folgeauftrag. Benenne die Stelle möglichst genau und sag, was erhalten bleiben soll. Zum Beispiel „Ersetze das Auto links im Bild durch ein Lastenrad. Lass die Gebäude und die Perspektive unverändert.“ Die neue Fassung erscheint in einer eigenen Antwort. Für eine frühere Fassung kannst du das Bild aus der entsprechenden Antwort erneut anhängen."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Bild prüfen und kennzeichnen",
    "anchor": "#bild-prüfen-und-kennzeichnen",
    "category": "Guides",
    "text": "Prüfe vor der Veröffentlichung, ob Menschen, Schilder und andere Details plausibel sind. Kennzeichne fiktive oder veränderte Szenen so, dass sie nicht für Aufnahmen eines realen Ereignisses gehalten werden. Verwende nur Ausgangsfotos, die du bearbeiten und für deinen Zweck verwenden darfst. Die Originaldatei aus dem Chat enthält eine maschinenlesbare KI-Kennzeichnung in den Metadaten. Beim Export aus dem Studio-Editor können diese Metadaten verloren gehen. Ergänze zur Veröffentlichung einen sichtbaren Hinweis wie „KI-generiert mit dem Grünerator“ im Motiv oder im Begleittext."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Eigenes Foto bearbeiten",
    "anchor": "#eigenes-foto-bearbeiten",
    "category": "Guides",
    "text": "Hänge das Foto im Browser über + → Vom Gerät hochladen an. In der App findest du unter + die Optionen Fotos und Kamera. Weitere Anhänge sind in der Anleitung zu Dateien im Chat beschrieben. Beschreibe, was am Foto geändert werden soll. Mit @bildbearbeiten wählst du das Werkzeug direkt. Mit @stadtbegruenen kannst du gezielt eine Begrünung für ein Straßenfoto ausprobieren. Wenn du mehrere Fotos anhängst, benenne sie im Auftrag in der Reihenfolge des Uploads. Zum Beispiel „Nutze Bild 1 als Ausgangsfoto und orientiere dich bei den Farben an Bild 2.“"
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Format und Größe einstellen",
    "anchor": "#format-und-größe-einstellen",
    "category": "Guides",
    "text": "Der Chat erstellt neue Bilder im Hochformat 4:5. Für ein anderes Ausgabeformat kannst du das Bild im Browser mit Im Editor öffnen als Design anlegen. Über Größe ändern stellst du dort beispielsweise ein Story-Format ein und kannst den Bildausschnitt anpassen."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Öffne den Chat im Browser oder in der Grünerator-App. Schreibe, welches Bild du erstellen möchtest. Mit @bildgenerieren kannst du das Werkzeug Bildgenerierung direkt auswählen. Beschreibe das Motiv und gib dem Bild einen Stil. Konkrete Angaben zu Perspektive, Licht und Farben helfen, etwa „aus der Vogelperspektive“, „warmes Abendlicht“ oder „als Aquarell“. Ohne Stilvorgabe erstellt der Grünerator ein fotorealistisches Motiv. Sende die Nachricht. Sobald das Bild fertig ist, kannst du es im Chat anklicken oder antippen, um es größer anzusehen."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Sharepics erstellen und bearbeiten Kennzeichnungs-Guide Bildnachweise & Lizenzen"
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Der Chat antwortet mit Text? Wähle @bildgenerieren für ein neues Bild oder @bildbearbeiten für ein vorhandenes. Der Chat bearbeitet das falsche Bild? Hänge die gewünschte Fassung an die neue Nachricht an und beschreibe die Änderung direkt dazu. Das Bild fehlt im Workplace? Aktualisiere die Übersicht und prüfe den Filter KI-Bilder. Du kannst das Ergebnis auch direkt in der Chat-Antwort herunterladen."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Sharepics erstellen und bearbeiten",
    "anchor": "",
    "category": "Guides",
    "text": "Erstelle ein einzelnes Bild oder ein Karussell im deutschen oder österreichischen Grünen-Design. Im Chat beschreibst du deine Idee. Im Studio kannst du jede Seite selbst gestalten. Sharepic erstellen · Bestehendes Sharepic bearbeiten · Herunterladen und teilen"
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Form wählen",
    "anchor": "#form-wählen",
    "category": "Guides",
    "text": "Was möchtest du zeigen? | Welche Form passt? | ------------------------------------------------ | -------------------------------------------------------------------------------------------- | Eine Aussage, ein Zitat oder ein Gespräch | Einzelbild, Zitat oder Interview | Mehrere Aussagen in einer Geschichte | Karussell mit zwei bis acht Folien | Einen Ablauf, eine Kennzahl oder ihre Berechnung | Infografik, Große Zahl oder Rechnung | Mehrere Werte oder ein Motiv mit Daten | Diagramm oder Faktenbild | Zwei Positionen oder verbreitete Behauptungen | Vergleich oder Faktencheck | Eine Meldung, ein Spiel oder einen Termin | Schlagzeile, Bingo, Veranstaltung für einen oder Termine für mehrere Termine | Eine Person oder ein Teammitglied | Vorstellung, zum Beispiel als Steckbrief | Zwei Beispiele für den Chat Erstelle ein Karussell für Deutschland mit drei Gründen für mehr Radwege. Zeige pro Folie einen Vorteil für Familien. Nutze nur Farbflächen und schließe mit „Jetzt mitmachen“. Gestalte ein Einzelbild für Die Grünen Graz im österreichischen Design. Lade zum Nachbarschaftstreffen am 18. Oktober um 18 Uhr im Stadtteilzentrum ein. Verwende mein Foto als Hintergrund."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Form wählen",
    "anchor": "#form-wählen",
    "category": "Guides",
    "text": "Gib bei Zahlen Quelle und Zeitraum an. Die Diagramme zeigen dieselben Beispieldaten im deutschen und österreichischen Design."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Format ändern",
    "anchor": "#format-ändern",
    "category": "Guides",
    "text": "Wähle unter Größe ändern das neue Format. Die Größe dieses Designs anpassen ändert alle Seiten. Mit Kopieren & Größe ändern bleibt das Original erhalten. Unter Seiten für die Kopie kannst du einzelne Seiten auswählen. Prüfe danach Bildausschnitte und Textumbrüche."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Häufige Probleme",
    "anchor": "#häufige-probleme",
    "category": "Guides",
    "text": "Element lässt sich nicht bewegen? Löse das Schloss in der Werkzeugleiste. Bei Nur Ansicht brauchst du Bearbeitungsrechte. Versehentlich etwas geändert? Klicke oben auf den Rückwärtspfeil. Verbindung getrennt? Verbinde dich erneut und warte vor dem Schließen, bis alle Änderungen synchronisiert sind. Seitenelemente per Tastatur erreichen Aktiviere im Browser unter Einstellungen → Allgemein → Bedienungshilfen die Option Seitenelemente im Editor. Alt + Umschalt + E öffnet die Elemente der aktuellen Seite in Vorlesereihenfolge. Weiterlesen · KI-Bilder erstellen · Kennzeichnungs-Guide · Bildnachweise & Lizenzen"
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Herunterladen",
    "anchor": "#herunterladen",
    "category": "Guides",
    "text": "Im Chat speicherst du ein Einzelbild über Herunterladen als PNG, ein Karussell über Als ZIP oder Alle als ZIP. Im Editor öffnest du Teilen → Download. Was brauchst du? | Was wählst du? | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | Einzelbild | PNG, JPG oder WebP und Aktuelle Seite. Nur hier kannst du die Auflösung wählen (1× oder 2×) und bei PNG oder WebP den Hintergrund transparent machen. | Alle Folien als Bilder | Bildformat und Seiten auswählen → Alle … Seiten (ZIP) | Alle Seiten in einer Datei | PDF | Skalierbare Grafik | SVG (Vektor) für die aktuelle Seite oder alle Seiten als ZIP |"
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Im Chat überarbeiten",
    "anchor": "#im-chat-überarbeiten",
    "category": "Guides",
    "text": "Klicke beim Einzelbild auf Bearbeiten, beim Karussell auf Im Chat bearbeiten. Die Seitenleiste zeigt den aktiven Entwurf. Schreib etwa „Tausche Folie 2 und 3“. Für eine gezielte Änderung wähle die Folie und zeige mit Bereich markieren die gewünschte Stelle. Bei Einzelbildern kannst du je nach Entwurf direkt Text bearbeiten, den Hintergrund tauschen oder die Größe ändern."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Im Editor weiterarbeiten",
    "anchor": "#im-editor-weiterarbeiten",
    "category": "Guides",
    "text": "Öffne im Workplace unter Deine Inhalte dein Design. Aus dem Chat kommst du über Bearbeiten → Im Studio öffnen dorthin, beim Karussell direkt über Studio. Jede Folie wird zu einer Seite. Text ändern. Wähle unten die Seite und doppelklicke auf den Text. Klicke zum Abschließen außerhalb des Textfelds. Unter Text ergänzt du neue Textfelder. Gestaltung anpassen. Wähle ein Element, um Farbe oder Schriftgröße in der Werkzeugleiste zu ändern. Ziehe es an seinen Platz oder ändere die Größe an den Griffen. Bilder einfügen. Unter Elemente findest du Formen, Icons und Fotos, unter Uploads eigene Bilder. Per Rechtsklick änderst du die Reihenfolge überlappender Elemente."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "Du erstellst im Chat eine Einladung zur Fahrradtour und korrigierst den Treffpunkt. Im Studio gestaltest du mit einer Vorlage und einem Fahrradsymbol die zweite Folie zur Strecke. Für die Anmeldung duplizierst du die Folie und fügst einen QR-Code mit einem Beispiellink ein. Du siehst auch, wie du die Farben anpasst, alle drei Bilder als ZIP herunterlädst und nur die Einladung als Story im Format 9:16 kopierst. Das Video hat eingeblendete Untertitel und eine mit Grünerator Voice erzeugte KI-Stimme."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "In der App",
    "anchor": "#in-der-app",
    "category": "Guides",
    "text": "Hänge Fotos im Chat über + → Fotos an. Tippst du auf ein Vorlagenbeispiel, startet der Auftrag sofort. Wische durch die Folien und halte ein Bild gedrückt. Wähle Teilen oder In Galerie speichern. Im Studio bearbeiten öffnet das ganze Design."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Karussell-Seiten ordnen",
    "anchor": "#karussell-seiten-ordnen",
    "category": "Guides",
    "text": "Für eine zweite Folie klicke links unter Vorlagen auf ein Layout. Es wird als neue Seite hinter der aktuellen eingefügt. Über die Miniaturen unten wechselst du zwischen den Seiten. Mit den Pfeilen oberhalb einer Seite verschiebst du sie. Seite duplizieren übernimmt die Gestaltung, + ergänzt eine leere Seite und Seite löschen entfernt die ausgewählte Seite."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Mit dem Chat bearbeiten",
    "anchor": "#mit-dem-chat-bearbeiten",
    "category": "Guides",
    "text": "Falls Chat verfügbar ist, beschreibe die Änderung, etwa „Kürze die Überschrift auf Seite 2 und behalte die Farben bei.“ Prüfe die betroffenen Seiten und wähle Behalten oder Verwerfen."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Sharepic erstellen",
    "anchor": "#sharepic-erstellen",
    "category": "Guides",
    "text": "Öffne den Chat und nenne Form, Zielgruppe und Kernaussage. Steht dein Beitrag schon im Chat, genügt „Mach daraus ein Karussell mit drei Folien“. Im Browser kannst du das Werkzeug auch mit @sharepic auswählen. Hänge bei Bedarf bis zu vier Fotos über + → Vom Gerät hochladen an. Schreib dazu, wo sie erscheinen sollen. Schicke den Auftrag ab. Prüfe den Entwurf direkt in der Antwort, bei einem Karussell Folie für Folie. Mit einer Vorlage beginnen. Suche unter Vorlagen nach Thema oder Form. Kopie bearbeiten öffnet eine eigene Kopie. Über Im Chat erstellen kannst du den Auftrag vor dem Absenden anpassen. Schlägt der Chat eine Vorlage vor, wähle Mit meinem Text erstellen, um deinen Beitrag einzusetzen. Mit einer leeren Seite beginnen. Öffne das Workplace und wähle unter „Social Media“ ein Format wie Instagram-Beitrag (4:5) oder Instagram-Story (9:16). Füge im Editor Texte, Bilder und Formen hinzu."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Teilen",
    "anchor": "#teilen",
    "category": "Guides",
    "text": "Gehört dir das Design, legst du unter Teilen fest, wer es ansehen oder bearbeiten darf. Ziel | So geht’s | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | Personen einladen | Bei Link aus die Berechtigung Ansehen oder Bearbeiten wählen und Link kopieren. Wer ihn angemeldet öffnet, erscheint in der Zugriffsliste. Dort kannst du Rechte ändern oder entziehen. | Gemeinsam am Design arbeiten | Projekt hinzufügen wählen und die Rechte für das Projekt festlegen. | Nur die aktuelle Seite als Bild posten | Ins Projekt wählen, ein Team-Projekt auswählen und auf Posten klicken. | Alle Seiten als PNG per E-Mail erhalten | Per Mail senden → An mich senden | Design wiederverwenden | Vorlage öffnen, Titel eingeben und Für mich speichern wählen. Das Design steht unter Meine Vorlagen bereit. |"
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Sharepics erstellen und bearbeiten",
    "heading": "Vor dem Veröffentlichen prüfen",
    "anchor": "#vor-dem-veröffentlichen-prüfen",
    "category": "Guides",
    "text": "Stimmen Namen, Zahlen, Termine und Zitate mit deinen Quellen überein? Darfst du die Bilder verwenden? Prüfe Bildquelle und Fotonachweis im Chat. Ist die erforderliche KI-Kennzeichnung auch nach dem Export sichtbar? Sind alle Texte vollständig und gut lesbar? Hast du für jede Folie einen Alt-Text? Lass ihn in der Chat-Seitenleiste oder im Editor unter Tools → Alt-Texte vorschlagen. Prüfe ihn und kopiere ihn beim Veröffentlichen ins Alternativtext-Feld."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Wie schneide und exportiere ich ein Video?",
    "anchor": "",
    "category": "Guides",
    "text": "Im Video-Editor kannst du Clips schneiden, Text einblenden und Untertitel gestalten. Das fertige Video kannst du als MP4 exportieren. Der Editor ist in der Beta."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Ein Projekt öffnen",
    "anchor": "#ein-projekt-öffnen",
    "category": "Guides",
    "text": "Öffne Neues Video, wähle Video Editor und füge einen oder mehrere Clips hinzu. Über Im Editor öffnen landest du mit automatisch erzeugten Untertiteln im Projekt. Du kannst auch Ohne Video starten: leeres Projekt öffnen wählen und deine Clips unter Uploads hinzufügen. Hast du bereits ein Video mit Auto-Untertitel bearbeitet, wähle auf der Fertig-Seite Bearbeiten → Im Video Editor schneiden. Die Untertitel kommen als bearbeitbare Spur mit. Ein bereits hochgeladenes Video öffnest du im Workplace unter Deine Inhalte über das Drei-Punkte-Menü Im Video-Editor öffnen."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Exportieren und später weiterarbeiten",
    "anchor": "#exportieren-und-später-weiterarbeiten",
    "category": "Guides",
    "text": "Klicke auf Video exportieren und lass den Tab geöffnet, bis der Export fertig ist. Öffne dann die Glocke neben dem Exportknopf. Unter Letzte Exporte lädst du die MP4-Datei über das Download-Symbol herunter. Spiele sie vor dem Veröffentlichen einmal ab. Dein bearbeitbares Projekt findest du unter Workplace → Deine Inhalte, mit dem Filter Videos. Dort kannst du es öffnen, duplizieren oder über Herunterladen einen neuen Export im Editor starten."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "In der App",
    "anchor": "#in-der-app",
    "category": "Guides",
    "text": "Öffne im Workplace den Video-Editor. Auf dem iPhone und iPad ist dafür iOS beziehungsweise iPadOS 26 oder neuer nötig. Auf Android hängt der Export davon ab, ob das Gerät den benötigten Video-Encoder unterstützt. Lass die App beim Export im Vordergrund."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Parteitagsrede weiterverwenden",
    "anchor": "#parteitagsrede-weiterverwenden",
    "category": "Guides",
    "text": "Wenn du Instanz-Admin bist, öffne unter Parteitage den gewünschten Parteitag. Benötigst du dafür ein Passwort, bekommst du es von den Verantwortlichen. Spiele die Rede bis zur gewünschten Stelle ab und wähle Bearbeiten → Im Editor schneiden. Der Editor öffnet sich an dieser Stelle. Über Bearbeiten → Nur untertiteln kannst du die gesamte Rede automatisch untertiteln."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Schneiden und kontrollieren",
    "anchor": "#schneiden-und-kontrollieren",
    "category": "Guides",
    "text": "Ziehe den Abspielkopf in der Zeitleiste an die gewünschte Schnittstelle. Klicke mit der rechten Maustaste auf den Clip und wähle An Abspielposition teilen. Wähle das überflüssige Stück aus und lösche es. Für eine Kürzung am Anfang oder Ende kannst du auch den jeweiligen Clip-Rand ziehen. Spiele die Schnittstelle ab. Kontrolliere die Untertitel auf ihrer eigenen Spur. Über Untertitel links kannst du die Darstellung ändern oder über Untertitel erzeugen erstmals eine Untertitelspur anlegen. Über Text fügst du zum Beispiel einen Titel hinzu."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Videoprojekt teilen",
    "anchor": "#videoprojekt-teilen",
    "category": "Guides",
    "text": "Wähle im Drei-Punkte-Menü des Videoprojekts Teilen. Du kannst einer Person mit Grünerator-Konto Zugriff per Link geben oder das Videoprojekt für ein Projekt freigeben. Lege fest, ob die anderen das Videoprojekt ansehen oder bearbeiten dürfen. Wenn du das fertige Video als Datei weitergeben willst, nutze den MP4-Export."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie untertitele ich ein Video automatisch? Kennzeichnungs-Guide"
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Wie untertitele ich ein Video automatisch?",
    "anchor": "",
    "category": "Guides",
    "text": "Mit Auto-Untertitel machst du aus einem oder mehreren aufgenommenen Clips ein Video mit eingebrannten Untertiteln. Das funktioniert zum Beispiel für ein Reel, eine Einladung oder einen kurzen Mitschnitt."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Fertiges Video teilen",
    "anchor": "#fertiges-video-teilen",
    "category": "Guides",
    "text": "Wenn Teilen auf der Fertig-Seite verfügbar ist, kannst du am Rechner über Link erstellen einen Freigabelink erzeugen. Liegt ein Transkript vor, lässt sich die Untertitelspur im Player auf der geteilten Seite einschalten. Zum Herunterladen über den Link ist ein Grünerator-Konto nötig. Auf unterstützten Mobilgeräten öffnet Teilen das Teilen-Menü des Geräts mit der Videodatei."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "In der App",
    "anchor": "#in-der-app",
    "category": "Guides",
    "text": "Öffne Workplace → Auto-Untertitel, tippe auf Neues Reel und wähle ein Video aus der Galerie oder nutze Aufnehmen. Tippe auf Reel erstellen. Nach der Transkription erscheint „Dein Reel ist fertig!“. Mit Bearbeiten öffnest du die Untertitelbearbeitung. Wenn du direkt exportieren möchtest, tippe auf Teilen. Mit Neues Reel startest du ein weiteres Reel. Im Menü Teilen wählst du Exportieren, um das Video mit Untertiteln zu erstellen. Das Menü erreichst du auch aus der Untertitelbearbeitung. Nach dem Export kannst du es über Speichern in der Galerie ablegen oder über Teilen weitergeben."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Text oder Darstellung korrigieren",
    "anchor": "#text-oder-darstellung-korrigieren",
    "category": "Guides",
    "text": "Öffne auf der Fertig-Seite Bearbeiten. Wenn ein Auswahlmenü erscheint, wähle Untertitel anpassen. Über Im Video Editor schneiden öffnest du das Video mit seiner bearbeitbaren Untertitelspur im Video-Editor. Klicke auf eine Untertitel-Karte. Die Vorschau springt an die passende Stelle. Ändere den Text und drücke Enter oder klicke außerhalb des Feldes. Öffne bei Bedarf Einstellungen (Zahnrad). Dort änderst du Stil, Position und Qualität. Tiefer ist die Standardposition. Mittig setzt die Untertitel weiter nach oben. Mit Projekt speichern sicherst du deine Bearbeitung für später. Download (1080p) oder Download (HD) rendert das Video mit deinen Änderungen."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Video hochladen und herunterladen",
    "anchor": "#video-hochladen-und-herunterladen",
    "category": "Guides",
    "text": "Öffne Neues Video und wähle Untertitel. Wähle ein oder mehrere Videos aus. Unterstützt werden MP4, MOV, AVI, MKV und WebM bis 500 MB je Datei. Bei mehreren Clips legst du unter Reihenfolge fest, wie sie aneinandergefügt werden. Du kannst sie mit den Pfeilknöpfen nach oben und unten verschieben. Klicke auf Untertitel erstellen. Der Grünerator lädt die Videos hoch, transkribiert die Tonspur und rendert das Video. Lass den Tab geöffnet, bis „Dein Video ist fertig!“ erscheint. Spiele das Ergebnis ab und prüfe bei mehreren Clips auch die Übergänge. Wenn die Untertitel stimmen, klicke auf Herunterladen. Wenn ein Transkript vorliegt, kannst du in der Vorschau zusätzlich eine Untertitelspur einschalten. In der heruntergeladenen Videodatei sind die Untertitel ins Bild gerendert. Für ein bereits hochgeladenes Video öffne im Workplace unter Deine Inhalte das Drei-Punkte-Menü am Video und wähle Untertiteln."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie schneide und exportiere ich ein Video? Eine Parteitagsrede weiterverwenden Barrierefreiheit Kennzeichnungs-Guide"
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Ein Name oder eine Zahl ist falsch. Korrigiere die Stelle in Bearbeiten und prüfe sie vor der Veröffentlichung noch einmal im Video. Der Upload schlägt fehl. Prüfe Format und Größe. Bei einer problematischen Datei hilft häufig ein erneuter Export als MP4. Der Download startet nicht. Warte auf die Fertig-Seite und klicke dort auf Herunterladen."
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Wie erstelle ich Erinnerungen?",
    "anchor": "",
    "category": "Guides",
    "text": "Speichere wiederkehrende Informationen wie deine Funktion oder eine gewünschte Schreibweise. Der Grünerator kann sie dann in späteren Gesprächen berücksichtigen. Entscheide zuerst, wo die Information gelten soll. Für mehrere Chats. Lege eine persönliche Erinnerung an. Sie kann auch in Projektchats einfließen. Für ein bestimmtes Projekt. Lege die Information in deinem Projekt-Gedächtnis ab. Automatisch aus Nachrichten. Aktiviere Von selbst merken, damit der Grünerator wiederkehrende Informationen erkennen kann. Für ein Gespräch ohne Gedächtnis. Starte einen temporären Chat. Separat gespeicherte Ergebnisse wie Dokumente und Sharepics bleiben erhalten."
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Erinnerungen importieren",
    "anchor": "#erinnerungen-importieren",
    "category": "Guides",
    "text": "Öffne unter Verwalten den Bereich Erinnerungen importieren und wähle Importieren. Du kannst einen früheren JSON-Export des Grünerators hochladen oder Text einfügen. Über Prompt kopieren bekommst du eine Frage, mit der du Erinnerungen aus einem anderen Assistenten als Text vorbereiten kannst. Wähle in der Vorschau die gewünschten Einträge und prüfe jeweils, ob es ein Fakt oder eine Anweisung ist. Vorhandene Einträge sind als Schon gespeichert markiert. Erst mit Importieren speicherst du deine Auswahl als persönliche Erinnerungen."
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Projekt-Gedächtnis",
    "anchor": "#projekt-gedächtnis",
    "category": "Guides",
    "text": "Schreibe im Projektchat „Merk dir, dass …“. So gespeicherte Einträge gelten standardmäßig nur in diesem Projekt und sind nur für dich sichtbar. Wenn du im Chat ausdrücklich um Geltung überall bittest, speichert der Grünerator die Information als persönliche Erinnerung. In den Einstellungen unter Erinnerungen kannst du deine Einträge bearbeiten und löschen. Wenn du das Projekt verlässt, löscht der Grünerator deine Einträge für dieses Projekt."
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Öffne über dein Profilbild Einstellungen → Erinnerungen. Schalte Gedächtnis ein und klicke im Abschnitt Erinnerungen auf Hinzufügen. Wähle Fakt für eine Information, die bei passenden Fragen einfließt, oder Anweisung für eine Vorgabe, die der Grünerator bei seinen Antworten berücksichtigen soll. Trage eine einzelne Aussage mit bis zu 400 Zeichen ein und klicke auf Speichern. Deine neue Erinnerung steht anschließend in der Liste. Eine Rolle wie „Ich bin Sprecherin des Kreisverbands Beispielstadt“ ist ein Fakt. „Schreib Pressemitteilungen in kurzen Absätzen“ ist eine Anweisung. Speichere beides als zwei Einträge. So kannst du später jeden einzeln ändern. In der Liste kannst du Erinnerungen bearbeiten und einzeln löschen. Über Verwalten lädst du sie als JSON-Datei herunter. Mit Alle löschen entfernst du deine gespeicherten Erinnerungen nach einer Sicherheitsabfrage."
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Temporärer Chat",
    "anchor": "#temporärer-chat",
    "category": "Guides",
    "text": "Wähle im Browser unter dem Eingabefeld eines neuen Chats Temporärer Chat. Der Hinweis über dem Chat zeigt dir, dass der Modus aktiv ist. Der Grünerator verwendet in diesem Chat keine Erinnerungen und legt keine neuen an. Der Chat bleibt außerhalb von Verlauf und Suche. Er lässt sich nicht teilen. Frühestens 24 Stunden nach der letzten Nachricht löscht der Grünerator den Chat automatisch und endgültig. Willst du den Chat doch aufheben, klicke im Hinweis über dem Chat auf Chat behalten. Er bekommt einen Titel und steht ab dann wie jeder andere Chat in deinem Verlauf. Was du bis dahin geschrieben hast, wertet der Grünerator weiterhin nicht für Erinnerungen aus. Separat gespeicherte Ergebnisse bleiben erhalten. Ein im Chat erstelltes Dokument oder Sharepic findest du weiterhin an der gewohnten Stelle. Wenn du es entfernen willst, lösche es dort."
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Von selbst merken",
    "anchor": "#von-selbst-merken",
    "category": "Guides",
    "text": "Bei eingeschaltetem Gedächtnis kannst du im normalen Chat „Merk dir, dass …“ schreiben, um eine Erinnerung anzulegen. Wenn du zusätzlich Von selbst merken einschaltest, kann der Grünerator auch ohne diese Aufforderung wiederkehrende Informationen aus deinen eigenen Nachrichten speichern. Der Schalter ist anfangs ausgeschaltet und setzt ein eingeschaltetes Gedächtnis voraus. Die Auswertung sucht nach dauerhaften Angaben über dich und deine Arbeitsweise. Sensible Angaben, Passwörter und Informationen über andere Personen soll sie auslassen. Anhänge und längere eingefügte Texte bleiben bei dieser Auswertung außen vor. Die automatische Auswertung lässt temporäre und geteilte Chats aus. In der App ist Von selbst merken für Chats nicht aktiv. Du findest automatisch gespeicherte Einträge in der Liste unter Automatisch. Dort kannst du sie ändern oder löschen."
  },
  {
    "url": "/docs/guides/chat/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Den Grünerator personalisieren Alle Einstellungen im Überblick"
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Texte im Chat schreiben",
    "anchor": "",
    "category": "Guides",
    "text": "Öffne den Chat und beschreibe im Eingabefeld, was du schreiben willst. Gib die wichtigsten Fakten mit. Anschließend kannst du den Entwurf im selben Chat überarbeiten. Das passende Rezept für die Textsorte wählt der Grünerator meist selbst, du siehst es über der Antwort. Wenn du einen bestimmten Stil oder Aufbau brauchst, wähle per @ selbst ein Rezept, etwa @presse für eine Pressemitteilung. Du kannst im selben Auftrag eine Quelle angeben, zum Beispiel @presse @at Klimaticket. Die Rezept-Bibliothek erreichst du auch über + im Eingabefeld. Eigene, geteilte und öffentliche Rezepte findest du in der @-Liste."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Antrag für den Gemeinderat schreiben",
    "anchor": "#antrag-für-den-gemeinderat-schreiben",
    "category": "Guides",
    "text": "Anlass, Zuständigkeit und Frist angeben. Nenne die konkrete Maßnahme, die Finanzierung und die Abschnitte, die dein Gremium erwartet. Verwende die Begriffe deines Gremiums. Schreib in Österreich etwa Gemeinderat und Budget oder Voranschlag in den Auftrag. Beschlussvorschlag prüfen. Der Teil, über den abgestimmt wird, muss für sich verständlich sein. Er soll festlegen, wer was bis wann tut. Erläuterungen kommen in den Sachverhalt oder die Begründung. Entwurf verfeinern. Bitte im Chat etwa um einen präziseren Beschlussvorschlag oder einen ergänzenden Prüfauftrag zur Barrierefreiheit. Prüfe vor dem Einreichen alle Zahlen, die Finanzierung und die zitierten Paragrafen anhand der für deine Gemeinde geltenden Regeln. Wenn der Entwurf auf euren lokalen Beschlüssen oder Vereinbarungen aufbauen soll, hinterlege sie in einem Notebook."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Antwort als Datei herunterladen",
    "anchor": "#antwort-als-datei-herunterladen",
    "category": "Guides",
    "text": "Klicke im Browser unter der Antwort auf das Blatt-Symbol Als Dokument. Du kannst die einzelne Antwort als Word (.docx) oder PDF herunterladen. Unter Weitere Formate findest du Markdown, Text, CSV für enthaltene Tabellen und PDF mit Briefkopf … (mit Empfängeranschrift als Brief nach DIN 5008; prüfe die Anschrift vor dem Export). Angezeigte Quellen werden bei Word, PDF, Markdown und Text als Quellenliste ergänzt. Sind Dienste verbunden, kannst du die Antwort auch als Word-Datei in Google Drive, OneDrive oder Teams ablegen oder als Text in Slack posten."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Antwort als Erklärseite weitergeben",
    "anchor": "#antwort-als-erklärseite-weitergeben",
    "category": "Guides",
    "text": "Bitte im Chat mit @explainable-erstellen um eine Erklärseite oder wähle unter einer Notebook-Antwort Als Explainable öffnen. Prüfe den Text und die Erklärbilder. Unter Teilen kannst du einen Freigabelink für angemeldete Personen oder die Öffentlichkeit erstellen. Öffentliche Links sind auch ohne Konto zugänglich. Alternativ lädst du die Seite als PDF herunter."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Antwort als Podcast oder Rezept nutzen",
    "anchor": "#antwort-als-podcast-oder-rezept-nutzen",
    "category": "Guides",
    "text": "Als Podcast anhören macht aus der Antwort ein Gespräch mit zwei KI-Stimmen. Mehr dazu in der Podcast-Anleitung. Als Rezept speichern öffnet den Rezept-Ersteller mit der Antwort als Vorlage."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Antwort im Editor öffnen",
    "anchor": "#antwort-im-editor-öffnen",
    "category": "Guides",
    "text": "Wähle im selben Menü Im Editor bearbeiten, um aus der Antwort ein eigenes Dokument im Workplace anzulegen. Wie du es direkt oder mit dem Chat überarbeitest, teilst und exportierst, steht unter Dokument bearbeiten. In der App findest du Als Word herunterladen und Im Editor öffnen unter Weitere Optionen (drei Punkte)."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Dateien anhängen",
    "anchor": "#dateien-anhängen",
    "category": "Guides",
    "text": "Material musst du nicht abtippen. Klicke im Eingabefeld auf + und wähle Vom Gerät hochladen oder Vorhandene Datei für Material aus der Wolke, deinen Dokumenten oder einem Notebook. Gespeicherte Dokumente erreichst du auch über @docs. Schreib dann, was der Grünerator daraus machen soll, etwa „Mach aus dieser Studie eine Pressemitteilung mit den wichtigsten Zahlen.“ Pro Nachricht kannst du bis zu Dateien anhängen, jede bis und alle zusammen bis . Möglich sind unter anderem: Eine angehängte Tabelle bleibt im Chat, damit Folgefragen darauf weiterrechnen können. Vergleiche Zahlen und Zitate mit der Datei, bevor der Text nach außen geht."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "In anderthalb Minuten siehst du, wie du einen Instagram-Beitrag schreibst und verfeinerst, eine Datei anhängst, einen Antrag entwirfst und ein Rezept wählst. Das Video enthält Untertitel, die Stimme ist mit Grünerator Voice KI-generiert."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Rezepte auswählen",
    "anchor": "#rezepte-auswählen",
    "category": "Guides",
    "text": "Rezepte geben dem Chat eine feste Vorlage für eine Textsorte. Meist wählt der Grünerator das passende Rezept selbst, über der Antwort steht dann etwa „Rezept: Instagram-Post Ortsverband“. Willst du ein bestimmtes, tippe im Chat @ und wähle es aus der Liste. Alle Rezepte findest du auch im Eingabefeld unter + → Rezepte."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Social-Media-Beitrag schreiben",
    "anchor": "#social-media-beitrag-schreiben",
    "category": "Guides",
    "text": "Plattform und Anlass nennen. Schreib direkt in deinen Auftrag, ob du etwa einen Instagram-Beitrag, einen Post für Facebook, LinkedIn oder X oder einen Text für ein Reel brauchst. Gib an, wen du erreichen willst. Bei einer Einladung helfen Datum, Uhrzeit, Adresse und Programm. Entwurf verfeinern. „Kürzer“, „weniger Emojis“ oder „anderer Einstieg“ genügt. Die Angaben aus dem Auftrag musst du im selben Chat nicht wiederholen. Bei Bedarf ein Sharepic erstellen. Schreib „Mach ein Sharepic daraus“. Das Bild erscheint im Chat. Wähle Bearbeiten, um es zu ändern, oder Im Studio öffnen, um die Elemente einzeln anzupassen. Die Sharepic-Anleitung zeigt die Schritte. Prüfe vor dem Veröffentlichen vor allem Termine, Namen, Zahlen und Zitate. Wie du KI-generierte Beiträge kennzeichnest, steht im Kennzeichnungs-Guide. In Chats von vor August 2026 können Social-Media-Beiträge als Karte mit der Kennzeichnung Experimentell erscheinen. Diese Karten kannst du weiterhin im Chat überarbeiten. Neue Beiträge erscheinen als gewöhnliche Chat-Antwort."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Von einer Antwort aus neu ansetzen",
    "anchor": "#von-einer-antwort-aus-neu-ansetzen",
    "category": "Guides",
    "text": "Willst du eine zweite Richtung ausprobieren, ohne den bisherigen Verlauf zu verändern, klicke im Browser unter der Antwort auf Ab hier neuer Chat. Es öffnet sich eine Kopie mit allem bis einschließlich dieser Antwort. Angehängte Dateien und das Projekt kommen mit, der ursprüngliche Chat bleibt, wie er ist."
  },
  {
    "url": "/docs/guides/chat/texte-im-chat-schreiben",
    "pageTitle": "Texte im Chat schreiben",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Risiken & Gefahren erklärt, warum du KI-generierte Angaben selbst prüfen solltest."
  },
  {
    "url": "/docs/guides/einrichten/app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App?",
    "heading": "Wie installiere ich die Grünerator-App?",
    "anchor": "",
    "category": "Guides",
    "text": "In wenigen Minuten installierst du die Grünerator-App direkt über den App Store auf einem iPhone oder iPad oder über Google Play auf einem Android-Gerät. Die App kann noch Fehler enthalten und sich kurzfristig ändern. Installiere angebotene Updates deshalb zeitnah und melde Probleme möglichst mit Gerätetyp und Betriebssystem-Version."
  },
  {
    "url": "/docs/guides/einrichten/app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App?",
    "heading": "Android",
    "anchor": "#android",
    "category": "Guides",
    "text": "Der Play Store prüft automatisch, ob dein Smartphone oder Tablet kompatibel ist. Store-Seite öffnen. Öffne auf deinem Android-Gerät die Seite Apps und tippe auf Bei Google Play öffnen. Du kannst auch direkt die Grünerator-App bei Google Play öffnen. App installieren. Prüfe, dass als App Grünerator und als Anbieter Moritz Wächter angezeigt werden. Tippe anschließend auf Installieren. Google Play lädt die passende Version und legt die App auf deinem Gerät ab. App öffnen und anmelden. Tippe nach der Installation auf Öffnen, gehe durch die kurze Einführung und melde dich mit deinem Grünerator-Zugang an. Bist du am Computer bei Google Play angemeldet, heißt die Schaltfläche Auf weiteren Geräten installieren. Wähle dort dein Android-Gerät aus. Dafür muss auf dem Gerät derselbe Google-Account verwendet werden; die Installation startet anschließend automatisch."
  },
  {
    "url": "/docs/guides/einrichten/app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App?",
    "heading": "Damit die App aktuell bleibt",
    "anchor": "#damit-die-app-aktuell-bleibt",
    "category": "Guides",
    "text": "App Store und Google Play aktualisieren die App normalerweise automatisch. Du kannst auf der Store-Seite auch selbst auf Aktualisieren tippen, sobald eine neue Version angeboten wird. Weil die App noch experimentell ist, können sich Oberfläche und Funktionen zwischen zwei Versionen verändern."
  },
  {
    "url": "/docs/guides/einrichten/app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App?",
    "heading": "iPhone und iPad",
    "anchor": "#iphone-und-ipad",
    "category": "Guides",
    "text": "Du benötigst iOS oder iPadOS 16.4 oder neuer und einen Apple Account. Store-Seite öffnen. Öffne auf deinem iPhone oder iPad die Seite Apps und tippe auf Im App Store öffnen. Du kannst auch direkt die Grünerator-App im App Store öffnen. App installieren. Prüfe, dass als App Grünerator angezeigt wird, und tippe auf Laden. Je nach Einstellung bestätigst du die Installation mit Face ID, Touch ID oder deinem Passwort. App öffnen und anmelden. Tippe nach der Installation auf Öffnen, gehe durch die kurze Einführung und melde dich mit deinem Grünerator-Zugang an. Die TestFlight-Beta wird nicht mehr weitergeführt. Installiere die App aus dem App Store; die TestFlight-Version kannst du danach löschen."
  },
  {
    "url": "/docs/guides/einrichten/app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "„Laden“ fehlt oder die App ist auf dem iPhone nicht kompatibel: Prüfe unter Einstellungen → Allgemein → Info, ob mindestens iOS oder iPadOS 16.4 installiert ist. „Installieren“ fehlt bei Google Play: Prüfe, ob du im Play Store mit einem Google-Account angemeldet bist und ob die Seite dein Gerät als kompatibel anzeigt. Das falsche Android-Gerät wird ausgewählt: Öffne die Store-Seite direkt auf dem gewünschten Gerät oder wähle es am Computer unter Auf weiteren Geräten installieren aus. Die App startet nicht oder verhält sich unerwartet: Installiere zuerst das neueste Update. Bleibt der Fehler bestehen, nutze den Support-Button im Grünerator und nenne Gerätetyp, Betriebssystem-Version und die Schritte bis zum Fehler. Weitere Hinweise zur Installation unter Android enthält Google Play-Hilfe: Apps und digitale Inhalte herunterladen."
  },
  {
    "url": "/docs/guides/einrichten/gruenerator-personalisieren",
    "pageTitle": "Wie personalisiere ich den Grünerator?",
    "heading": "Wie personalisiere ich den Grünerator?",
    "anchor": "",
    "category": "Guides",
    "text": "Am Ende berücksichtigt der Grünerator deine wiederkehrenden Hinweise bei jeder Antwort — zum Beispiel Ansprache, Ton und die Perspektive, aus der du arbeitest. Du musst sie dann nicht mehr in jeden Auftrag schreiben."
  },
  {
    "url": "/docs/guides/einrichten/gruenerator-personalisieren",
    "pageTitle": "Wie personalisiere ich den Grünerator?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Einstellungen öffnen. Klicke unten in der Seitenleiste auf dein Profilbild und wähle Einstellungen. Alternativ öffnest du direkt /settings/personalisierung. Zu Anweisungen wechseln. Wähle links in der Gruppe Dein Grünerator den Bereich Anweisungen. Dort steht das Feld für deine dauerhaften Hinweise. Dauerhafte Anweisungen formulieren. Schreibe kurz, was der Grünerator immer beachten soll. Gute Anweisungen sind konkret und gelten für viele deiner Aufgaben, etwa: Namen, Fristen oder einmalige Aufträge gehören dagegen in den jeweiligen Chat. Speichern. Sobald du das Feld änderst, erscheint der Button Speichern. Klicke darauf. Die Anweisung gilt anschließend auf allen Geräten, auf denen du mit deinem Konto angemeldet bist. Rolle ergänzen (optional). Wechsle links zu Rollen (direkt: /settings/rollen). Über Erste Rolle hinzufügen legst du fest, aus welchem Arbeitskontext du schreibst — etwa für einen Kreisverband, eine Fraktion oder einen Landesverband. Der Grünerator kann seine Vorschläge dadurch besser auf deine Perspektive zuschneiden. Starte mit einer oder zwei Anweisungen. Wenn Antworten trotzdem nicht passen, ergänze eine konkrete Regel oder formuliere eine bestehende klarer."
  },
  {
    "url": "/docs/guides/einrichten/gruenerator-personalisieren",
    "pageTitle": "Wie personalisiere ich den Grünerator?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "So bleibt nachvollziehbar, warum der Grünerator auf eine bestimmte Weise schreibt."
  },
  {
    "url": "/docs/guides/einrichten/gruenerator-personalisieren",
    "pageTitle": "Wie personalisiere ich den Grünerator?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Erinnerungen im Grünerator erstellen — einzelne Fakten dauerhaft speichern und verwalten Einstellungen — alle persönlichen Einstellungen im Überblick"
  },
  {
    "url": "/docs/guides/einrichten/inhalte-wiederherstellen",
    "pageTitle": "Wie stelle ich gelöschte Inhalte wieder her?",
    "heading": "Wie stelle ich gelöschte Inhalte wieder her?",
    "anchor": "",
    "category": "Guides",
    "text": "Was du im Grünerator löschst, ist nicht sofort weg: Es liegt zunächst 30 Tage im Papierkorb. Bis dahin kannst du es wiederherstellen; danach wird es endgültig gelöscht. Du erreichst den Papierkorb über dein Konto-Menü unten in der Seitenleiste (Papierkorb) oder über Einstellungen → Konto → Papierkorb."
  },
  {
    "url": "/docs/guides/einrichten/inhalte-wiederherstellen",
    "pageTitle": "Wie stelle ich gelöschte Inhalte wieder her?",
    "heading": "Endgültig löschen",
    "anchor": "#endgültig-löschen",
    "category": "Guides",
    "text": "Endgültig löschen entfernt ihn sofort und ohne Rückweg. Papierkorb leeren löscht alles darin endgültig. Solange ein Inhalt im Papierkorb liegt, ist er für alle anderen unsichtbar: Er taucht in keiner Liste und keiner Suche auf, und öffentliche Links darauf funktionieren nicht mehr. Nach dem Wiederherstellen sind Freigaben wieder nutzbar. Eine gelöschte Website kommt als unveröffentlichter Entwurf zurück und muss erneut veröffentlicht werden."
  },
  {
    "url": "/docs/guides/einrichten/inhalte-wiederherstellen",
    "pageTitle": "Wie stelle ich gelöschte Inhalte wieder her?",
    "heading": "Im Papierkorb wiederherstellen",
    "anchor": "#im-papierkorb-wiederherstellen",
    "category": "Guides",
    "text": "Öffne den Papierkorb und grenze die Liste bei Bedarf nach Inhaltstyp ein. Suche den Eintrag. Das Datum zeigt dir, wann er endgültig gelöscht wird. Wähle Wiederherstellen. Du findest den Inhalt danach wieder am bisherigen Ort."
  },
  {
    "url": "/docs/guides/einrichten/inhalte-wiederherstellen",
    "pageTitle": "Wie stelle ich gelöschte Inhalte wieder her?",
    "heading": "Rückgängig direkt nach dem Löschen",
    "anchor": "#rückgängig-direkt-nach-dem-löschen",
    "category": "Guides",
    "text": "Nach dem Löschen erscheint kurz eine Meldung „… wurde in den Papierkorb verschoben.\" mit der Schaltfläche Rückgängig. Ein Klick darauf holt den Inhalt sofort zurück — der Umweg über den Papierkorb ist dann nicht nötig."
  },
  {
    "url": "/docs/guides/einrichten/inhalte-wiederherstellen",
    "pageTitle": "Wie stelle ich gelöschte Inhalte wieder her?",
    "heading": "Was nicht im Papierkorb landet",
    "anchor": "#was-nicht-im-papierkorb-landet",
    "category": "Guides",
    "text": "Leere Chats ohne eine einzige Nachricht werden sofort gelöscht — es gibt nichts wiederherzustellen. Der Chat an einem Dokument wird beim Löschen sofort geleert. Geschützt ist hier das Dokument selbst: Löschst du das Dokument, landet es im Papierkorb."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "pageTitle": "Wie stelle ich die KI-Modelle ein?",
    "heading": "Wie stelle ich die KI-Modelle ein?",
    "anchor": "",
    "category": "Guides",
    "text": "Im Chat wählst du eine Stufe: Supergrün, Ausgewogen, Speed oder Ultra. In den Einstellungen legst du fest, welches Modell hinter jeder Stufe antwortet und ob es vor der Antwort nachdenkt. Schulnoten zeigen dir dabei, was eine Antwort an CO₂ und Wasser kostet."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "pageTitle": "Wie stelle ich die KI-Modelle ein?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Einstellungen öffnen. Klicke unten in der Seitenleiste auf dein Profilbild und wähle Einstellungen. Wähle links in der Gruppe Dein Grünerator den Bereich KI-Modelle. Direkt geht es über /settings/modelle. Standardmodell wählen. Unter Chat legst du fest, mit welcher Stufe ein neuer Chat startet. Wählst du im Chat eine andere Stufe, gilt sie, bis du die Seite neu lädst. Modell je Stufe wählen. Unter Stufen wählst du in der ersten Auswahl jeder Zeile das Modell, das auf dieser Stufe antwortet: Stufe | Modelle zur Wahl | ---------- | -------------------------------- | Supergrün | Gemma 4 Eco, Bienenelfe 1 | Ausgewogen | Gemma 4 Balanced (fest) | Speed | Mistral 5 Nano, Gemma 4 Speed | Ultra | Mistral 5 Flash, Inkling 2 Small | Nachdenken je Modell einstellen. Die zweite Auswahl gilt für das Modell, das gerade in dieser Zeile steht: Automatisch: Das Modell denkt bei Recherchen, Vergleichen und ausführlichen Aufträgen nach, bei einfachen Fragen nicht. Gründlich: Das Modell denkt vor jeder Antwort nach. Eine Antwort dauert dann 10 bis 30 Sekunden länger. Maximal: Das Modell denkt so lange nach, wie es kann. Schwierige Aufgaben dauern damit noch einmal deutlich länger als mit Gründlich."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "pageTitle": "Wie stelle ich die KI-Modelle ein?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Diese Stufe gibt es nur bei Ultra und Panda, denn die anderen Modelle kennen keinen Unterschied zu Gründlich. Kurz: Das Modell denkt so wenig wie möglich. Mistral-Modelle denken auch dann noch kurz, ganz abschalten lässt es sich bei ihnen nicht. Wechselst du das Modell einer Stufe, behält jedes Modell seine eigene Einstellung. Bei Speed und Bienenelfe 1 steht statt der Auswahl „denkt nie“: Speed soll sofort antworten, und Bienenelfe 1 schafft die Antwort mit Nachdenken nicht rechtzeitig. Dieselbe Einstellung findest du auch direkt im Chat: Öffne die Modellauswahl unter dem Eingabefeld und wähle Nachdenken. In der App steht Nachdenken im +-Menü. Stufen im Chat zeigen oder ausblenden. Mit dem Schalter am Ende jeder Zeile legst du fest, ob die Stufe im Modellwähler des Chats erscheint. Ausgewogen ist immer dabei. Bildmodell wählen. Ganz unten, unter Bildmodelle, legst du fest, womit der Grünerator Bilder malt, wenn du im Auftrag nichts anderes sagst. Daneben steht, wie offen der Anbieter über Standort, Strom und Kühlung berichtet."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "pageTitle": "Wie stelle ich die KI-Modelle ein?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "![Der Abschnitt Bildmodelle mit dem Bildmodell FLUX.2 [klein] und der Transparenz-Note 3−](/img/guides/einrichten/ki-modelle-bildmodelle.webp) Alle Änderungen werden sofort gespeichert und gelten auf allen Geräten, auf denen du angemeldet bist."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "pageTitle": "Wie stelle ich die KI-Modelle ein?",
    "heading": "Was bedeuten die Noten?",
    "anchor": "#was-bedeuten-die-noten",
    "category": "Guides",
    "text": "Unter Textmodelle steht jedes Modell auf einer Karte, das mit der besten Note zuerst. Die Karte nennt auch, wer es betreibt und wo seine Server stehen. Die große Note oben rechts bewertet eine Antwort: wie viel CO₂ und Wasser 1000 Wörter kosten. Geschätzt wird aus der Größe des Modells, dem Rechenzentrum und dem Strommix am Standort. Die Note ist das Mittel aus CO₂ und Wasser. CO₂ und Wasser auf der Karte bewerten das Rechenzentrum selbst, unabhängig davon, wie viel das Modell rechnet: wie sauber der Strom ist und wie viel Wasser die Kühlung braucht. Steht eine Spanne wie „1–6“ da, ist offen, an welchem Standort das Modell gerade läuft. Transparenz sagt, wie viel der Anbieter über Standort, Strom und Kühlung veröffentlicht. Sie zählt nicht zur großen Note. Rechenaufwand ist keine Note. Er sagt nur, wie groß das Modell ist, von „sehr niedrig“ bis „sehr hoch“. Ein größeres Modell kostet mehr Strom, kann aber auch mehr. „?“ steht da, wo ein Wert fehlt. Der Grünerator rechnet dann nicht mit einer Annahme weiter."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "pageTitle": "Wie stelle ich die KI-Modelle ein?",
    "heading": "Was bedeuten die Noten?",
    "anchor": "#was-bedeuten-die-noten",
    "category": "Guides",
    "text": "Über das i neben dem Modellnamen siehst du, woraus die Note entsteht: Kühlung, Strom am Chip, PUE (der Faktor, um den das Rechenzentrum mehr Strom braucht als die Chips), Strommix sowie CO₂ und Wasser je 1000 Wörter. Darunter stehen die Quellen. Für kurze Texte und einfache Fragen reicht Supergrün oder Speed meist aus. Stell das Nachdenken bei Supergrün auf Automatisch oder Kurz. Gründlich lohnt sich für die Stufe, mit der du recherchierst oder lange Texte schreibst."
  },
  {
    "url": "/docs/guides/einrichten/ki-modelle-einstellen",
    "pageTitle": "Wie stelle ich die KI-Modelle ein?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Nachhaltigkeit – wie der Grünerator Strom und CO₂ misst und schätzt Grünerator personalisieren – dauerhafte Anweisungen und Rollen Einstellungen – alle persönlichen Einstellungen im Überblick"
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "anchor": "",
    "category": "Guides",
    "text": "Wenn du in einer Landesgeschäftsstelle arbeitest, kann der Grünerator mehr als generisch-grün schreiben: Er kennt die Pressemitteilungen, Beschlüsse und Wahlprogramme deines Landesverbands, schreibt in eurem Stil und schlägt eure Vorlagen vor. Dafür musst du ihm einmal sagen, wo du arbeitest. Das dauert eine Minute und ist alles, was nötig ist — danach passiert der Rest von allein."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Einen Landesverband fürs Projekt einstellen",
    "anchor": "#einen-landesverband-fürs-projekt-einstellen",
    "category": "Guides",
    "text": "Die Geschäftsstellen-Rolle schaltet Inhalte für dein persönliches Profil frei. Wenn ihr dieselben Rezepte und Quellen im Team verwenden wollt, kann ein Projekt-Admin auf der Projektseite Rezepte → Erweiterte Einstellungen öffnen und den Landesverband einstellen. Die Rezepte und das Notebook stehen dann in Projektchats auch Mitgliedern ohne Geschäftsstellen-Rolle zur Verfügung. Der Landesverband des Projekts hat dort Vorrang vor der aktiven Profilrolle. Für Österreich heißt der Eintrag in derselben Auswahl Österreich. Mehr dazu unter Im Projekt chatten."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Noch persönlicher",
    "anchor": "#noch-persönlicher",
    "category": "Guides",
    "text": "Drei Stellschrauben, die unabhängig vom Landesverband für dich arbeiten: Einstellungen → Anweisungen — kurze Hinweise, die bei jeder Antwort mitlaufen („Duze die Leser*innen und schreibe knapp.“). Einstellungen → Erinnerungen — was sich der Grünerator aus euren Gesprächen merken darf. Einstellungen → Hintergrund und Allgemein — Aussehen und Startseite. Alles gilt für dein Konto, also auf allen Geräten, an denen du angemeldet bist. Mehr dazu unter Einstellungen."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Rezepte nutzen",
    "anchor": "#rezepte-nutzen",
    "category": "Guides",
    "text": "Wähle auf der Seite deines Landesverbands oder per @ das passende Rezept. Ein Rezept durchsucht, soweit vorhanden, Pressemitteilungen, Beschlüsse und Wahlprogramme des Landesverbands. Nenne im Chat dein Anliegen und prüfe die Quellen, etwa: „Schreib eine Pressemitteilung zu unserem neuen Radverkehrskonzept.“ oder „Beantworte die eingefügten Wahlprüfsteine im selben Format.“ Für die Grünen Österreich findest du die passenden Rezepte. Wähle als Wissensquelle im Chat bei Bedarf @at. Nenne im Auftrag das zuständige Gremium, etwa Nationalrat oder Gemeinderat. Ob ein Rezept für Beschlussanträge oder das Wahlprogramm verfügbar ist, siehst du auf der jeweiligen Verbandsseite."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Schritt 1: Deine Rolle eintragen",
    "anchor": "#schritt-1-deine-rolle-eintragen",
    "category": "Guides",
    "text": "Öffne die Einstellungen — über dein Profilbild unten in der Seitenleiste oder direkt über /settings. Öffne Rollen. Wenn du den Grünerator zum ersten Mal benutzt, kannst du deine Rolle auch im ersten Schritt der Einrichtung angeben. Klicke auf Hinzufügen. Wähle nacheinander: Ebene: Land Bundesland: dein Landesverband Rolle: Mitarbeiter*in Landesgeschäftsstelle (in Österreich: Mitarbeiter*in Landesorganisation) Der Assistent zeigt dir zum Schluss die freigeschalteten Rezepte und das Notebook deines Landesverbands. Speichere die Rolle. Danach steht unter deinen Rollen ein Knopf „Zu deinem Landesverband“, der in den Einstellungen den Reiter deines Landesverbands öffnet (bei Hessen „Grüne Hessen“). Von dort kommst du zum Notebook, zu den Projekten und zu den Rezepten. Im eigenen Profil schaltet die Geschäftsstellen-Rolle die Rezepte und das Notebook des Landesverbands frei. Für gemeinsame Chats kann ein Projekt-Admin den Landesverband fürs Projekt einstellen. Du kannst mehrere Rollen anlegen (etwa Landesgeschäftsstelle und Kreisverband)."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Schritt 1: Deine Rolle eintragen",
    "anchor": "#schritt-1-deine-rolle-eintragen",
    "category": "Guides",
    "text": "Im Chat wählst du dann über das + links im Eingabefeld aus, in welcher Rolle du gerade schreibst; das Kürzel der aktiven Rolle steht als Chip daneben (z. B. LGS)."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Schritt 2: Was du jetzt hast",
    "anchor": "#schritt-2-was-du-jetzt-hast",
    "category": "Guides",
    "text": "Eine eigene Herkunft im Marktplatz. Sie trägt den Namen deines Landesverbands (bei Hessen also „Grüne Hessen“). Darunter stehen die Rezepte deines Verbands, etwa für Öffentlichkeitsarbeit, Bürger*innenanfragen und Wahlprüfsteine. Im Chat erreichst du die Rezepte außerdem über @ (siehe unten). Mit Zu meinen Grüneratoren fügst du Rezepte deiner Bibliothek hinzu. Du findest sie danach unter Projekte → Rezepte. Den Herkunftsfilter gibt es auch in der App. Eure Rezepte im Chat. Die Presse- und Instagram-Rezepte deines Landesverbands tauchen jetzt in der Rezept-Liste des Chats auf und lassen sich mit @ erwähnen, etwa @presse-hessen-partei oder @insta-hessen. Welche es für dich gibt, steht unter Rezepte nutzen. Euer Notebook. Die Wissensdatenbank deines Landesverbands (Pressemitteilungen, Beschlüsse, Wahlprogramme) erscheint in der Auswahl und lässt sich im Chat als Quelle erwähnen. Und die Automatik: Bittest du den Chat einfach um „eine Pressemitteilung zu …“, nimmt er von selbst eure Vorlage statt der allgemeinen. Du musst dafür nichts erwähnen und nichts einstellen — die Rolle in deinem Profil genügt."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Schritt 2: Was du jetzt hast",
    "anchor": "#schritt-2-was-du-jetzt-hast",
    "category": "Guides",
    "text": "Das gilt im normalen Chat genauso wie dann, wenn du gerade in einer Rolle aus der Auswahlliste schreibst. Rollen, die du selbst formuliert hast, statt sie aus der Liste zu wählen, bringen ihre eigene Beschreibung mit — und die hat dann Vorrang vor der Automatik. Solange so eine Rolle im Chat aktiv ist, schlägt der Grünerator von sich aus keine Vorlage vor, auch nicht die allgemeine. Erwähnst du eine ausdrücklich (@presse-hessen-partei), gilt sie trotzdem. Wenn du die Automatik willst, wählst du eine Rolle aus der Liste — oder „Ohne Rolle“. Unter der fertigen Antwort steht dann, welches Rezept gewirkt hat: Wo es zwei Presse-Rezepte gibt, schreibt das eine für den Landesverband, das andere für die Landtagsfraktion. Die Automatik nimmt die Partei-Variante. Willst du den Fraktionsstil, erwähne das Rezept ausdrücklich (@presse-hessen-fraktion) — eine ausdrückliche Wahl wird nie übersteuert."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Dein Bundesland ist nicht dabei. Die verfügbaren Rezepte und Notebooks unterscheiden sich je nach Landesverband. Welche Landesverbände abgedeckt sind, siehst du unter Rezepte nutzen. Die allgemeinen Rezepte (@presse, @instagram, @facebook, …) stehen dir wie allen anderen offen. Du hast die Rolle gerade erst angelegt. Der Einstieg zu deinem Landesverband erscheint, sobald die Einstellungen gespeichert sind; ein Neuladen der Seite hilft, wenn ein Tab schon länger offen stand. In der App genügt es, sie einmal neu zu starten."
  },
  {
    "url": "/docs/guides/marktplatz/marktplatz-nutzen",
    "pageTitle": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "heading": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "anchor": "",
    "category": "Guides",
    "text": "Im Marktplatz kannst du einen Grünerator-Agent oder ein Rezept zuerst ausprobieren und dann für spätere Aufgaben speichern. Dort findest du auch öffentliche Vorlagen, Sticker, Hintergründe und Notebooks."
  },
  {
    "url": "/docs/guides/marktplatz/marktplatz-nutzen",
    "pageTitle": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "heading": "Eigenes veröffentlichen",
    "anchor": "#eigenes-veröffentlichen",
    "category": "Guides",
    "text": "Wähle im Marktplatz + → Element hinzufügen, dann Art, Inhalt und Sichtbarkeit. Agents, Rezepte und Notebooks kannst du auch mit Projekten teilen. Für eine öffentliche Listung musst du die passenden Rechte bestätigen. Öffentliche Einträge werden für das Land deines Kontos gelistet, und eingereichte Vorlagen werden vorab geprüft. Über Privat nimmst du die Freigabe zurück."
  },
  {
    "url": "/docs/guides/marktplatz/marktplatz-nutzen",
    "pageTitle": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "heading": "Einen Eintrag melden",
    "anchor": "#einen-eintrag-melden",
    "category": "Guides",
    "text": "Öffne einen öffentlichen Eintrag einer anderen Person, klicke auf Melden und wähle den Grund. Das Grünerator-Team prüft die Meldung."
  },
  {
    "url": "/docs/guides/marktplatz/marktplatz-nutzen",
    "pageTitle": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "heading": "Merken und anheften",
    "anchor": "#merken-und-anheften",
    "category": "Guides",
    "text": "Für Vorlagen, Sticker, Hintergründe und Notebooks setzt du über Merken ein Lesezeichen. Du findest sie anschließend im jeweiligen Bereich wieder, etwa Notebooks unter Projekte → Notebooks. Der Stern heftet Agents an deine Seitenleiste und Rezepte an das +-Menü im Chat."
  },
  {
    "url": "/docs/guides/marktplatz/marktplatz-nutzen",
    "pageTitle": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "heading": "So geht’s",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Öffne im Browser Mehr → Marktplatz oder gehe direkt zum Marktplatz. In der App erreichst du ihn unter anderem über Grüneratoren oder Vorlagen. Wähle die Art des Eintrags und suche nach dem Namen oder Thema. Unter Herkunft kannst du auf Offiziell, Öffentlich oder deinen freigeschalteten Landesverband eingrenzen. Angezeigt werden Einträge für dein Land und für beide Länder. Öffne einen Agent oder ein Rezept und klicke auf Im Chat ausprobieren. Ein Agent bringt sein eigenes Wissen und eigene Werkzeuge mit. Ein Rezept gibt den Stil und Aufbau für eine einzelne Aufgabe vor. Beide kannst du auch per @ im Chat auswählen. Klicke auf Zu meinen Grüneratoren, um einen Agent oder ein Rezept für später hinzuzufügen. Deine Rezepte findest du unter Projekte → Rezepte."
  },
  {
    "url": "/docs/guides/marktplatz/marktplatz-nutzen",
    "pageTitle": "Wie finde und nutze ich etwas aus dem Marktplatz?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Eigenes Rezept erstellen oder ein mitgeliefertes anpassen Notebook teilen"
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Wie nehme ich ein Meeting auf und werte es aus?",
    "anchor": "",
    "category": "Guides",
    "text": "Du nimmst eine Sitzung auf oder lädst eine vorhandene Aufnahme hoch. Der Grünerator schreibt das Transkript, unterscheidet die Stimmen und stellt Zusammenfassung, Beschlüsse und Aufgaben zusammen. Danach machst du daraus ein Protokoll oder Karten auf einem Board. Meetings sehen derzeit nur Instanz-Admins. Das gilt auch für Meetings, die mit anderen geteilt sind."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Bevor du aufnimmst",
    "anchor": "#bevor-du-aufnimmst",
    "category": "Guides",
    "text": "Nimm nur auf, wenn alle Anwesenden davon wissen und einverstanden sind. Ohne das Häkchen dafür startet weder eine Aufnahme noch eine Auswertung. Sag am Anfang der Sitzung am besten auch laut, dass du aufnimmst und wofür."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Das Ergebnis prüfen",
    "anchor": "#das-ergebnis-prüfen",
    "category": "Guides",
    "text": "Die KI kann sich bei Namen, Beschlüssen und Aufgaben irren. Klicke deshalb auf Auswertung ansehen und geh das Ergebnis einmal durch: Stimmen benennen: Der Grünerator schlägt nur Namen vor, die in der Sitzung gefallen sind. Klicke bei den anderen auf Stimme … benennen. Ein Zitat hilft dir beim Zuordnen, du kannst es auch anhören. Bei deiner eigenen Stimme klickst du auf Das bin ich. Texte ändern: Titel und Zusammenfassung bearbeitest du direkt auf der Seite. Beschlüsse und Aufgaben: Klicke auf einen Eintrag, um ihn zu ändern, die Stelle anzuhören oder ihn zu entfernen. Bei Aufgaben legst du unter Zuständig fest, wer sich kümmert. Fehlt etwas, klickst du auf Beschluss ergänzen oder Aufgabe ergänzen. Deine Änderungen werden automatisch gespeichert. Mit Übernehmen schließt du die Prüfung ab. Dabei wird die Tonaufnahme auf dem Server gelöscht."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Die Auswertung abwarten",
    "anchor": "#die-auswertung-abwarten",
    "category": "Guides",
    "text": "Du siehst, welcher Schritt gerade läuft. Sobald „Aufnahme gespeichert“ abgehakt ist, kannst du die Seite schließen. Du bekommst eine Benachrichtigung, wenn alles fertig ist."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Ein Meeting aufnehmen",
    "anchor": "#ein-meeting-aufnehmen",
    "category": "Guides",
    "text": "Öffne in der Seitenleiste Meetings und klicke auf Neu → Aufnehmen. Setze das Häkchen bei „Alle Anwesenden wissen von der Aufnahme und sind einverstanden.“ und klicke auf Starten. Während der Aufnahme kannst du pausieren und weiter aufnehmen. Du kannst auch andere Seiten im Grünerator öffnen, die Aufnahme läuft weiter. Ein Hinweis führt dich zurück. Klicke am Ende auf Beenden. Die Auswertung startet von selbst. Im Browser nimmt der Grünerator nur dein Mikrofon auf. Lass das Gerät entsperrt, solange die Aufnahme läuft. Mit Verwerfen löschst du die laufende Aufnahme, das lässt sich nicht rückgängig machen."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Ein Meeting teilen",
    "anchor": "#ein-meeting-teilen",
    "category": "Guides",
    "text": "Klicke auf Teilen und wähle Projekte oder einzelne Personen aus. Sie können das Meeting lesen, dazu Fragen stellen und Aufgaben exportieren, aber nichts ändern. Prüfe die Auswertung am besten vorher. Löschst du das Meeting, liegt es im Papierkorb. Auch alle, mit denen du es geteilt hast, sehen es dann nicht mehr."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Eine Aufnahme hochladen",
    "anchor": "#eine-aufnahme-hochladen",
    "category": "Guides",
    "text": "Klicke unter Meetings auf Neu → Hochladen. Wähle deine Datei aus: Audio bis 500 MB oder Video bis 3 GB. Bestätige das Einverständnis und klicke auf Auswerten. In der App auf dem Handy kannst du Aufnahmen hochladen, aber nicht direkt aufnehmen. Lass die App offen, bis die Datei hochgeladen ist."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "Das Video zeigt den ganzen Weg: aufnehmen, auswerten lassen, prüfen, Protokoll erstellen und Aufgaben in ein Board übernehmen. Es enthält Untertitel, die Stimme ist mit Grünerator Voice KI-generiert. Die gezeigte Sitzung ist erfunden."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Mit dem Meeting weiterarbeiten",
    "anchor": "#mit-dem-meeting-weiterarbeiten",
    "category": "Guides",
    "text": "Protokoll erstellen: Wähle in der Karte Zusammenfassung ein Sitzungsprotokoll, Ergebnisprotokoll oder Verlaufsprotokoll. Es öffnet sich als Dokument, das du weiter bearbeiten und teilen kannst. Aufgaben in ein Board übernehmen: Klicke bei Aufgaben auf ⋯ → Aufgaben in Board exportieren und wähle ein neues oder vorhandenes Board. Aus jeder Aufgabe wird eine Karte. Mit Als Liste kopieren nimmst du die Aufgaben als Text mit. Nachfragen: Klicke unten links auf Chat und stell deine Frage, zum Beispiel „Was sind meine Aufgaben?“ oder „Was wurde beschlossen?“. Suchen: Oben durchsuchst du das ganze Meeting. Auf der Übersicht findest du Meetings nach Thema, Person oder Zitat."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Videokonferenzen mit der Mac-App",
    "anchor": "#videokonferenzen-mit-der-mac-app",
    "category": "Guides",
    "text": "Die Desktop-App für den Mac nimmt zusätzlich den Ton deines Macs auf, also auch die anderen in einer Videokonferenz. Du brauchst dafür macOS 14.4 oder neuer. Im Dialog findest du außerdem: Hinweis für den Chat kopieren: ein fertiger Text, mit dem du die anderen über die Aufnahme informierst. Tastenkürzel ⌃⌥⌘M: öffnet den Dialog und stoppt eine laufende Aufnahme. Bei Gesprächen fragen, ob ich aufnehmen will: Der Grünerator fragt nach, wenn ein Gespräch beginnt. Von selbst startet er nie eine Aufnahme."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Was mit der Tonaufnahme passiert",
    "anchor": "#was-mit-der-tonaufnahme-passiert",
    "category": "Guides",
    "text": "Auf dem Server bleibt der Ton, bis du auf Übernehmen klickst, höchstens aber 7 Tage. Danach kannst du Stellen nicht mehr anhören. Transkript und Auswertung bleiben. Anhören kannst nur du die Aufnahme, auch bei geteilten Meetings. Eine Aufnahme, die noch nicht ausgewertet ist, liegt auf deinem Gerät. Unter Meetings kannst du sie auswerten oder löschen. Nach 7 Tagen oder beim Abmelden wird sie gelöscht."
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Einen Termin finden für die nächste Sitzung Protokoll mit Sally, wenn ihr Videokonferenzen schon mit Sally aufzeichnet"
  },
  {
    "url": "/docs/guides/meetings-termine/meeting-aufnehmen",
    "pageTitle": "Wie nehme ich ein Meeting auf und werte es aus?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Meetings fehlt in der Seitenleiste: Die Funktion ist in der Testphase und nur für Instanz-Admins sichtbar. Das Mikrofon liefert keinen Ton: Erlaube dem Browser den Zugriff auf dein Mikrofon. Ist wieder eines da, läuft die Aufnahme von selbst weiter. In der Mac-App fehlen die anderen: Erlaube dem Grünerator den Systemton unter Systemeinstellungen → Datenschutz & Sicherheit → Bildschirm- & Systemaudioaufnahme. Die Auswertung ist gescheitert: Klicke auf Nochmal versuchen."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "anchor": "",
    "category": "Guides",
    "text": "Du schlägst mehrere Termine vor und verschickst einen Link. Alle tippen an, wann sie können. Der Grünerator zeigt dir, welcher Termin am besten passt. Terminumfragen erstellen und verwalten können derzeit nur Instanz-Admins. Antworten können alle, die den Link bekommen."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Auf eine Umfrage antworten",
    "anchor": "#auf-eine-umfrage-antworten",
    "category": "Guides",
    "text": "Öffne den Link. Tippe auf die Termine: einmal für Ja, zweimal für zur Not. Termine, an denen du nicht kannst, lässt du frei. Klicke auf Antwort speichern. Über Meine Antwort ändern passt du deine Antwort an oder ziehst sie zurück. Wer ohne Konto antwortet, kann das nur im selben Browser."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Den Link verschicken",
    "anchor": "#den-link-verschicken",
    "category": "Guides",
    "text": "Nach dem Erstellen öffnet sich das Fenster zum Teilen. Klicke auf Link kopieren und verschicke ihn per Mail oder Messenger. Mit In ein Projekt legen finden die Mitglieder die Umfrage auch in eurem Projekt. Mit dem Schalter Auch ohne Konto können auch Menschen antworten, die den Grünerator nicht nutzen. Sie geben nur ihren Namen ein. Gäste sehen deinen Namen und wie viele an einem Termin können, aber nicht, wer das ist."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Den Termin festlegen",
    "anchor": "#den-termin-festlegen",
    "category": "Guides",
    "text": "Sobald Antworten da sind, steht oben, welcher Termin am besten passt: der mit den meisten Zusagen, bei Gleichstand der mit den meisten „zur Not“. Darunter vergleichst du alle Termine. Klicke auf einen anderen, wenn du ihn lieber nehmen willst. Klicke auf Termin festlegen und bestätige mit Ja, festlegen. Danach kann niemand mehr antworten. Alle, die mit Konto geantwortet haben, bekommen eine Benachrichtigung. Gästen sagst du selbst Bescheid. Mit In Kalender speichern lädst du den Termin als Kalenderdatei herunter. Ändert sich etwas, machst du die Umfrage mit Wieder öffnen wieder auf."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Eine Terminumfrage erstellen",
    "anchor": "#eine-terminumfrage-erstellen",
    "category": "Guides",
    "text": "Öffne in der Seitenleiste Meetings und klicke auf Neu → Terminumfrage. Gib einen Titel ein. Bei Bedarf ergänzt du Beschreibung und Ort, zum Beispiel den Link zur Videokonferenz. Lege fest, wie lange neue Termine dauern, und klicke im Kalender auf alle Tage, die infrage kommen. Rechts änderst du die Uhrzeiten. Für alle Tage übernehmen überträgt sie auf die anderen Tage, Weitere Uhrzeit ergänzt einen zweiten Termin am selben Tag. Setze bei Bedarf unter Antworten bis eine Frist. Klicke auf Umfrage erstellen. Lieber in der Wochenansicht? Schalte oben rechts auf Woche um und klicke auf freie Zeiten. Ein zweiter Klick entfernt den Termin wieder. Eine Umfrage kann bis zu 50 Termine enthalten, höchstens zwei Jahre im Voraus."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Eine Umfrage ändern oder löschen",
    "anchor": "#eine-umfrage-ändern-oder-löschen",
    "category": "Guides",
    "text": "Klicke auf den Titel der Umfrage. Dort findest du Bearbeiten, Antworten verwalten und Löschen. Änderst oder entfernst du einen Termin, zu dem es schon Antworten gibt, gehen die Antworten zu diesem Termin verloren. Der Grünerator fragt vorher nach. Gelöschte Umfragen liegen im Papierkorb, der Link funktioniert dann nicht mehr. Ohne dein Zutun wird eine Umfrage 90 Tage nach dem letzten vorgeschlagenen Tag gelöscht. Das genaue Datum steht unten auf der Seite."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "Das Video zeigt, wie du eine Terminumfrage erstellst, den Link teilst, antwortest und den Termin festlegst. Es enthält Untertitel, die Stimme ist mit Grünerator Voice KI-generiert."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Terminumfragen im Chat",
    "anchor": "#terminumfragen-im-chat",
    "category": "Guides",
    "text": "Du kannst auch einfach schreiben, was du brauchst: „Erstell eine Terminumfrage für unser Aktiventreffen: 8., 9. oder 11. März, jeweils um 18 Uhr.“ „Wer hat bei der Umfrage zum Aktiventreffen schon geantwortet?“ Bevor der Grünerator für dich antwortet, eine Umfrage teilt, den Termin festlegt oder sie löscht, bestätigst du das im Chat. Hast du deinen Google- oder Outlook-Kalender verbunden, gleicht der Chat die Termine mit deinem Hauptkalender ab: „Schau in meinen Kalender und schlag mir vor, was ich bei der Umfrage zum Aktiventreffen antworte.“ In deinem Kalender ändert er dabei nichts."
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Meeting aufnehmen und auswerten, wenn der Termin steht"
  },
  {
    "url": "/docs/guides/meetings-termine/terminumfrage-erstellen",
    "pageTitle": "Wie finde ich mit einer Terminumfrage einen gemeinsamen Termin?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Terminumfrage fehlt im Menü: Die Funktion ist in der Testphase und nur für Instanz-Admins sichtbar. Beim Öffnen steht „Anmeldung nötig“: Die Umfrage ist nur für Menschen mit Konto freigegeben. Wer sie erstellt hat, kann unter Teilen den Schalter Auch ohne Konto einschalten. Die Frist ist vorbei: Verlängere sie über den Titel der Umfrage und Bearbeiten."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Eigenes Notebook",
    "anchor": "",
    "category": "Guides",
    "text": "In wenigen Minuten legst du ein eigenes Notebook an, das Dokumente wie Anträge, Beschlüsse und Programme bündelt. Mit Magic Search findest du passende Originalquellen oder stellst Fragen zu ihren Inhalten."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Ein eigenes Notebook anlegen",
    "anchor": "#ein-eigenes-notebook-anlegen",
    "category": "Guides",
    "text": "Öffne Projekte und klicke neben Notebooks auf das Plus (Neues Notebook). Der Editor öffnet ein unbenanntes Notebook. Vergib einen Namen. Optional kannst du eine Beschreibung und Labels hinzufügen. Ziehe deine Dateien in das Feld Noch keine Dateien oder klicke auf Dateien auswählen (PDF, DOCX, ODT, PPTX, TXT, MD, CSV, XLSX, XLS, ODS, PNG, JPG oder AVIF). Dein Notebook ist zunächst privat. Die Indexierung läuft im Hintergrund. Sobald ein Dokument den Status Bereit hat, ist es durchsuchbar. Pro Notebook sind bis zu 1.000 Dokumente mit jeweils bis zu 50 MB möglich."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Im Marktplatz listen",
    "anchor": "#im-marktplatz-listen",
    "category": "Guides",
    "text": "Aktiviere unter Mit Anmeldung die Option Auf „Öffentlich“ listen und bestätige deine Veröffentlichungsrechte. Dein Notebook ist dann im Marktplatz auffindbar."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "In gut anderthalb Minuten siehst du, wie du ein Notebook anlegst, Dateien hochlädst, mit Magic Search suchst, Fragen stellst und dein Notebook teilst. Das Video enthält Untertitel, die Stimme ist KI-generiert."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Magic Search nutzen",
    "anchor": "#magic-search-nutzen",
    "category": "Guides",
    "text": "Öffne dein Notebook unter Projekte → Notebooks oder wähle unter Notebooks ein vorhandenes Notebook, zum Beispiel das der Grünen Berlin. Wähle im Chat-Eingabefeld den Antwortmodus Magic Search (empfohlen). Gib einen Suchbegriff wie Hitzeschutz ein. Du erhältst passende Originalquellen direkt aus dem Notebook, ohne KI-Zusammenfassung. Öffne einen Treffer, um den Volltext mit markierten Fundstellen zu lesen. Mit Vorherige Stelle und Nächste Stelle springst du zwischen den Fundstellen. Im Web öffnen führt, sofern verfügbar, zur Originalquelle. Über Mit KI zusammenfassen oder Im Chat besprechen kannst du das Dokument direkt im Chat weiterverwenden; es bleibt auch für Folgefragen angehängt. Stelle stattdessen eine ausformulierte Frage wie „Was steht in den Beschlüssen zum Hitzeschutz?“. Magic Search erkennt die Frage automatisch: Aus Suchen wird Nachricht senden. Beim Absenden öffnet sich ein Chat in einem neuen Tab. Deine Trefferliste bleibt erhalten. Mit Filtern kannst du die Treffer nach Zeitraum, Suchart oder gegebenenfalls Personen eingrenzen. Prüfe Zahlen und Zitate aus KI-Antworten immer in den Originalquellen."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Notebook im Chat nutzen",
    "anchor": "#notebook-im-chat-nutzen",
    "category": "Guides",
    "text": "Tippe im normalen Chat @ und den Namen deines Notebooks, wähle es aus der Liste und schreib dazu, was du brauchst, zum Beispiel „Schreib einen Instagram-Beitrag zu unseren Plänen“. Der Grünerator nutzt dann die Inhalte deines Notebooks."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Notebook teilen",
    "anchor": "#notebook-teilen",
    "category": "Guides",
    "text": "Öffne dein Notebook unter Projekte → Notebooks → Bearbeiten und klicke auf Teilen. Wähle zwischen Privat, Mit Projekten geteilt und Mit Anmeldung (für angemeldete Personen deines Landes). Bei Projektfreigaben legst du zusätzlich die Bearbeitungsrechte fest."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Weitere Quellen einbinden",
    "anchor": "#weitere-quellen-einbinden",
    "category": "Guides",
    "text": "Über das Zahnrad Quellen im Notebook blendest du die Tabs Wolke, Docs und WordPress (Beta) ein. Du kannst einen Freigabelink aus der Grünen Wolke, Docs-Dokumente oder WordPress-Inhalte hinzufügen. Über Alle Quellen aktualisieren liest du sie erneut ein."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Marktplatz nutzen Ein gelöschtes Notebook wiederherstellen"
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Keine Treffer? Probiere andere Suchbegriffe, entferne Filter oder warte, bis deine Quellen indexiert sind. Falscher Suchmodus? Wähle Manuell, wenn du nur Quellen sehen willst. Quelle nicht durchsuchbar? Prüfe den angezeigten Grund und lade gegebenenfalls eine lesbare Datei erneut hoch."
  },
  {
    "url": "/docs/guides/notebooks/eigenes-notebook-erstellen",
    "pageTitle": "Eigenes Notebook",
    "heading": "Wichtige Dokumente priorisieren",
    "anchor": "#wichtige-dokumente-priorisieren",
    "category": "Guides",
    "text": "Öffne in der Quellenliste über die drei Punkte einer Datei Priorität und wähle Hoch, Normal oder Niedrig. Dokumente mit hoher Priorität tragen das Abzeichen Maßgeblich, solche mit niedriger Nachrangig. Die Priorität beeinflusst die Reihenfolge der Treffer und wie stark die KI ein Dokument in ihren Antworten berücksichtigt."
  },
  {
    "url": "/docs/guides/notebooks/podcast-aus-notebook-erstellen",
    "pageTitle": "Wie erstelle ich aus meinem Notebook einen Podcast?",
    "heading": "Wie erstelle ich aus meinem Notebook einen Podcast?",
    "anchor": "",
    "category": "Guides",
    "text": "Aus einer Antwort deines Notebooks wird ein kurzes Gespräch zweier KI-Stimmen: Eine Stimme moderiert, die andere erklärt. So kannst du Wissen aus euren Quellen anhören oder an Menschen weitergeben, die lieber zuhören als lesen."
  },
  {
    "url": "/docs/guides/notebooks/podcast-aus-notebook-erstellen",
    "pageTitle": "Wie erstelle ich aus meinem Notebook einen Podcast?",
    "heading": "Podcast erstellen",
    "anchor": "#podcast-erstellen",
    "category": "Guides",
    "text": "Stelle deinem Notebook eine Frage, zum Beispiel über Magic Search. Öffne unter der Antwort das Dokument-Menü und wähle Als Podcast anhören. Warte, bis das Gespräch im Player bereitsteht. Eine Folge dauert etwa zwei bis fünf Minuten. Höre sie vor der Weitergabe an und prüfe fachliche Aussagen und Namen. Die MP3 liegt auch in der Mediathek. Sie bleibt dort, wenn du den Podcast löschst. Dasselbe Menü gibt es auch unter Antworten im Chat."
  },
  {
    "url": "/docs/guides/notebooks/podcast-aus-notebook-erstellen",
    "pageTitle": "Wie erstelle ich aus meinem Notebook einen Podcast?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Eigenes Notebook erstellen Antwort als Erklärseite weitergeben Einen eigenen Text vertonen"
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Wie erstelle ich ein eigenes Rezept?",
    "anchor": "",
    "category": "Guides",
    "text": "Ein Rezept ist eine Schreibvorgabe für eine bestimmte Textsorte: Aufbau, Ton und Länge, einmal festgelegt und danach per @mention auf jeden Agenten anwendbar. Anders als ein Agent ist ein Rezept kein eigenständiges Gegenüber — es ist eine Vorlage, die du im Chat kurz aktivierst, etwa @presse für eine Pressemitteilung oder ein selbst gebautes @einladung für Einladungen zur Mitgliederversammlung. Unter Projekte kannst du dir eigene Rezepte für Textsorten anlegen, die du häufiger schreibst."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Als Standard-Rezept an einem eigenen Agenten hinterlegen",
    "anchor": "#als-standard-rezept-an-einem-eigenen-agenten-hinterlegen",
    "category": "Guides",
    "text": "Bei einem bestehenden eigenen Agent kannst du im Tab Grundlagen unter Standard-Rezept (optional) eines deiner Rezepte auswählen. Der Agent verwendet es dann automatisch, sobald du im Chat kein anderes Rezept per @mention wählst."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Ein mitgeliefertes Rezept anpassen",
    "anchor": "#ein-mitgeliefertes-rezept-anpassen",
    "category": "Guides",
    "text": "Rezepte, die der Grünerator mitbringt (z. B. Presse, Instagram, Facebook, Landesverbands-Rezepte), kannst du mit deinem eigenen Stil überschreiben, ohne sie neu zu bauen: Such das Rezept im Marktplatz (mitgelieferte Rezepte findest du dort über die Suche), öffne Alle Details und klicke auf seiner Detailseite auf Anpassen. Das öffnet denselben Editor — Name und @mention sind dabei fest vorgegeben, Anleitung und Beispiele füllst du selbst. Danach zeigt die Detailseite des Rezepts das Abzeichen „Du hast diesen Stil angepasst\", und die Schaltfläche heißt fortan „Angepassten Stil bearbeiten\"."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 1: Deine Rezepte öffnen",
    "anchor": "#schritt-1-deine-rezepte-öffnen",
    "category": "Guides",
    "text": "Öffne im Browser Mehr → Projekte in der Seitenleiste und klicke neben Rezepte auf Neues Rezept. Soll das Rezept sofort im Projekt liegen, öffne das Projekt und klicke unter Rezepte auf Hinzufügen. Nach dem Speichern wird es mit dem Projekt geteilt. Der Editor öffnet sich direkt mit leeren Feldern. Du kannst ein Rezept auch im Chat anlegen, etwa mit „Erstell mir ein Rezept für Einladungen zur Mitgliederversammlung\". Der Chat speichert es dann sofort und zeigt dir die Anleitung sowie einen Link zum Bearbeiten. Prüfe sie im Editor, wie ab Schritt 2 beschrieben. Auch Name, Beschreibung und Anleitung eines eigenen Rezepts kannst du im Chat ändern lassen."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 2: Grundlagen eintragen",
    "anchor": "#schritt-2-grundlagen-eintragen",
    "category": "Guides",
    "text": "Links siehst du das Formular, rechts die Vorschau. Im Formular legst du die folgenden Angaben fest. Name: So erscheint das Rezept unter Rezepte. Über die Schaltfläche daneben kannst du sein Symbol ändern. @mention: Der Name, mit dem du das Rezept im Chat aufrufst (z. B. @einladung). Er wird beim Anlegen aus dem Namen abgeleitet und lässt sich danach nicht mehr ändern. Wann soll der Grünerator es nutzen? Beschreibe in mindestens 30 Zeichen, für welche Anfragen das Rezept gedacht ist. Diese Angabe ist zum Speichern erforderlich."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 3: Die Anleitung schreiben",
    "anchor": "#schritt-3-die-anleitung-schreiben",
    "category": "Guides",
    "text": "Unter Anleitung trägst du die eigentliche Schreibvorgabe ein: Ton, Aufbau, Länge und alles, was das Ergebnis konsequent einhalten soll. Dieser Text wird dem Modell als Schreibvorgabe gegeben. Baue je Textsorte ein eigenes Rezept, statt mehrere Anlässe in eine Anleitung zu mischen — das hält die Vorgabe eindeutig und das Ergebnis vorhersehbar. Die Anleitung beschreibt Stil und Aufbau — nicht Inhalte. Konkrete Fakten, Namen oder Themen gibst du beim Aufruf im Chat mit (@einladung Klimaschutz-AG, 12. März), nicht fest in der Anleitung. So bleibt das Rezept für jeden Anlass wiederverwendbar."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 4: Optional aus Beispielen lernen",
    "anchor": "#schritt-4-optional-aus-beispielen-lernen",
    "category": "Guides",
    "text": "Statt die Anleitung selbst zu schreiben, kannst du sie aus vorhandenen Texten ableiten lassen. Öffne dazu unterhalb des Anleitungsfeldes die Klappe „Aus Beispielen lernen\": Füge mehrere Beispieltexte in das eine Textfeld ein — hintereinander, getrennt durch eine Zeile aus ---, eine Überschrift wie „Beispiel 2\", eine Nummerierung oder doppelte Leerzeilen. Alternativ lädst du PDF-, Word-, PowerPoint-, Bild- oder Textdateien hoch. Klicke auf Anleitung erstellen. Der Grünerator leitet daraus eine Anleitung ab und trägt sie in das Feld Anleitung darüber ein. Der Knopf bleibt gesperrt, solange das Rezept keinen Namen hat — der Name beschriftet den erkannten Stil. Prüfe und passe das Ergebnis dort an — die KI liefert einen Entwurf, keine endgültige Vorgabe. Steht schon eine Anleitung im Feld, fragt der Grünerator vorher nach: die Analyse schreibt sie komplett neu."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 5: Speichern und testen",
    "anchor": "#schritt-5-speichern-und-testen",
    "category": "Guides",
    "text": "Klicke unten rechts in der Leiste neben Abbrechen auf Speichern. Du kannst auch mit leeren Pflichtfeldern darauf klicken. Fehlen Name, Anleitung oder eine ausreichend lange Beschreibung, zeigt der Editor die Fehler direkt an den Feldern und setzt den Fokus auf das erste fehlerhafte Feld. Nach dem Speichern kannst du das Rezept über Weitere Aktionen (⋯) → Im Chat verwenden direkt ausprobieren. Teste dabei, ob Ton, Aufbau und Länge der Anleitung entsprechen — passt etwas nicht, passe die Anleitung an und speichere erneut."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Teilen",
    "anchor": "#teilen",
    "category": "Guides",
    "text": "Öffne bei einem gespeicherten eigenen Rezept unten im Editor das Menü Weitere Aktionen (⋯) und wähle Teilen …. Im Dialog kannst du die Sichtbarkeit einstellen. Über Projekt hinzufügen… wählst du ein Projekt aus. Seine Mitglieder können das Rezept im Chat nutzen. Das geht auch im Chat, etwa mit „Teile mein Rezept @einladung mit der Klima-AG“. Bestätige dort die Freigabe auf der Karte. Mit Alle mit Anmeldung können eingeloggte Personen mit dem Link das Rezept öffnen und im Chat verwenden. Ohne Projektfreigabe und bei ausgeschaltetem Schalter bleibt das Rezept privat. Mit Im Marktplatz listen erscheint dein Rezept unter Öffentlich. Bestätige dafür, dass du die nötigen Rechte hast oder dass die Inhalte öffentlich verfügbar sind. Der Schalter aktiviert auch Alle mit Anmeldung."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Tipps für die Nutzung",
    "anchor": "#tipps-für-die-nutzung",
    "category": "Guides",
    "text": "Ein Rezept je Textsorte — mische nicht mehrere Anlässe in eine Anleitung. Keine Fakten oder Namen in die Anleitung — die gibst du beim Aufruf im Chat mit. Kombiniere Rezept + Quelle + Thema im Chat, z. B. @presse @grundsatz Klimaschutz in Kommunen. Schau dir ähnliche Rezepte im Marktplatz an, bevor du eines neu baust — vielleicht reicht ein angepasster Stil eines mitgelieferten Rezepts."
  },
  {
    "url": "/docs/guides/projekte/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Marktplatz: mitgelieferte und öffentliche Rezepte finden Projekte: Rezepte gemeinsam nutzen"
  },
  {
    "url": "/docs/guides/projekte/im-projekt-chatten",
    "pageTitle": "Wie nutze ich Projektwissen im Chat?",
    "heading": "Wie nutze ich Projektwissen im Chat?",
    "anchor": "",
    "category": "Guides",
    "text": "Im Projektchat kannst du aus gemeinsamen Beschlüssen, Dateien oder Notebooks einen Entwurf machen."
  },
  {
    "url": "/docs/guides/projekte/im-projekt-chatten",
    "pageTitle": "Wie nutze ich Projektwissen im Chat?",
    "heading": "Entscheiden, wer den Chat sieht",
    "anchor": "#entscheiden-wer-den-chat-sieht",
    "category": "Guides",
    "text": "Unter dem Eingabefeld ist Im Projekt teilen beim Start eingeschaltet. So können die Projektmitglieder den Chat öffnen und darin weiterschreiben. Schalte die Freigabe vor dem Senden aus, wenn du den Entwurf zunächst für dich behalten willst. Dein privater Projektchat kann weiterhin Projektwissen verwenden. Geteilt: Privat:"
  },
  {
    "url": "/docs/guides/projekte/im-projekt-chatten",
    "pageTitle": "Wie nutze ich Projektwissen im Chat?",
    "heading": "Ergebnisse im Projekt ablegen",
    "anchor": "#ergebnisse-im-projekt-ablegen",
    "category": "Guides",
    "text": "Bitte im geteilten Projektchat zum Beispiel „Lege die Einladung als Doc an“. Das erstellte Doc erscheint im Chat und im Projekt. Im Beispiel steht die Einladung danach im Workplace. Für Aufgaben kannst du fragen „Welche offenen Karten gibt es auf unseren Boards?“. Der Projektchat sucht dann in den offenen Aufgaben der Projekt-Boards."
  },
  {
    "url": "/docs/guides/projekte/im-projekt-chatten",
    "pageTitle": "Wie nutze ich Projektwissen im Chat?",
    "heading": "Im Projekt chatten",
    "anchor": "#im-projekt-chatten",
    "category": "Guides",
    "text": "Öffne dein Projekt und klicke in das Eingabefeld unter dem Projektnamen. Die Projektanweisungen laufen mit. Entscheide vor dem Senden, wer das Gespräch sehen darf. Stelle eine Frage oder gib einen Schreibauftrag. Wähle bei Bedarf das genaue Notebook oder Rezept per @. Prüfe die Fundstellen und lege das Ergebnis bei Bedarf im Projekt ab."
  },
  {
    "url": "/docs/guides/projekte/im-projekt-chatten",
    "pageTitle": "Wie nutze ich Projektwissen im Chat?",
    "heading": "Mit Projektwissen arbeiten",
    "anchor": "#mit-projektwissen-arbeiten",
    "category": "Guides",
    "text": "Die Klima-AG hat ihre Beschlüsse als Notebook geteilt und ein Rezept für Einladungen hinterlegt. Eine mögliche Anfrage lautet: Fasse die Beschlüsse aus unserem Notebook „Klima-AG – Beschlüsse“ zusammen und entwirf daraus eine Einladung zum nächsten Treffen. Nenne die Quellen für die Beschlüsse. Du kannst das Notebook auch über @ und die Datei oder den gespeicherten Text über @docs („Dokument einfügen“) auswählen. Geteilte Notebooks findest du unter Notebooks → aus deinen Projekten. Bei einer fehlenden Quelle zeigt dir der Kontext, ob eine Datei bereits durchsuchbar ist. Wenn ein bestimmtes Rezept gelten soll, wähle es ausdrücklich per @. In einem Projekt mit eingestelltem Landesverband kannst du auch dessen Rezepte und Wissensdatenbank verwenden."
  },
  {
    "url": "/docs/guides/projekte/im-projekt-chatten",
    "pageTitle": "Wie nutze ich Projektwissen im Chat?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Projekt erstellen und andere einladen Dateien im Chat anhängen Erinnerungen im Projekt verwalten Landesverband fürs Projekt einstellen"
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Wie erstelle ich ein Projekt und lade andere ein?",
    "anchor": "",
    "category": "Guides",
    "text": "Am Ende hast du ein Projekt, in dem du Dateien und Notebooks ablegst, mit Chats darauf zugreifst und bei Bedarf andere Menschen einlädst. Es gibt nur eine Art von Projekt: Du legst es immer auf demselben Weg an, nutzt es allein oder mit anderen und kannst jederzeit Mitglieder einladen."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Austausch: Beiträge, Kommentare und Erwähnungen",
    "anchor": "#austausch-beiträge-kommentare-und-erwähnungen",
    "category": "Guides",
    "text": "Sobald außer dir noch andere im Projekt sind oder es bereits etwas zu besprechen gibt, erscheint auf der Projektseite das Widget Austausch. Dort schreibst du Beiträge, teilst Inhalte mit einer Notiz und kommentierst. Suchen kannst du im Austausch über „…“ → „Im Austausch suchen“. Klicke im Widget Austausch auf „Neuer Beitrag“. Der Beitragseditor öffnet sich. Schreibe deinen Text, hänge bei Bedarf über „Dateien“ Anhänge an und klicke auf „Posten“. Ein Beitrag darf bis zu 5.000 Zeichen und zehn Dateien mit jeweils höchstens 25 MiB enthalten; auch ein Beitrag nur mit Dateien ist möglich. Über „Aus meinen Inhalten“ hängst du einen vorhandenen Inhalt an deinen Entwurf. Mit „Posten“ veröffentlichst du ihn im Austausch. Über die Sprechblase unter einem Beitrag öffnest du die Kommentare. Schreibe ins Feld „Kommentieren …“ und klicke auf „Senden“. Auf vorhandene Kommentare kannst du antworten; Antworten werden als Thread zusammengefasst. Kommentare dürfen bis zu 2.000 Zeichen enthalten. Über das Stecknadel-Symbol können Admins bis zu drei Einträge anheften. Eine weitere Anheftung löst die älteste. Angeheftete Einträge stehen im Austausch oben."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Austausch: Beiträge, Kommentare und Erwähnungen",
    "anchor": "#austausch-beiträge-kommentare-und-erwähnungen",
    "category": "Guides",
    "text": "Die anderen Mitglieder bekommen eine Benachrichtigung, wenn jemand einen Beitrag schreibt oder einen Inhalt teilt. Tippe @ und wähle eine Person aus der Liste, um sie gezielt anzusprechen. Sie bekommt eine eigene Benachrichtigung. Mit @alle benachrichtigst du alle Mitglieder des Projekts. Antwortest du auf einen Kommentar, ist die Person, der du antwortest, schon erwähnt. Wie viele Benachrichtigungen du bekommst und welche auch per E-Mail kommen, stellst du in den Einstellungen unter Benachrichtigungen ein. Für ein einzelnes Projekt öffnest du dort Mitglieder und wählst unter E-Mails aus dem Projekt Nur Erwähnungen, Alle Neuigkeiten oder Keine E-Mails. In der Glocke erscheinen die Benachrichtigungen weiterhin."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Cloud-Quellen verbinden (experimentell)",
    "anchor": "#cloud-quellen-verbinden-experimentell",
    "category": "Guides",
    "text": "Als Admin eines Projekts kannst du Dateien aus einer Ablage mit dem Projekt verbinden. Sie erscheinen im Kontext und bleiben aktuell. Hole dafür über „Widgets anpassen“ das Widget Cloud auf die Seite, klicke dort auf „Hinzufügen“ und wähle eine Quelle. Über „Wolke-Ordner …“ fügst du den Freigabelink eines Nextcloud-Ordners ein. Den Link bekommst du in der Wolke über „Teilen“ und „Link kopieren“. Neue Dateien im Ordner kommen von selbst dazu, gelöschte verschwinden aus dem Projekt. Pro Ordner werden höchstens 200 Dateien übernommen; bei einem großen Ordner kommen sie über mehrere Abgleiche herein. In der App heißt der Knopf „+ Ordner“. Über „Dateien aus Google Drive …“ wählst du im Google-Dateiwähler eine oder mehrere Dateien aus. Dafür muss Google Drive in den Einstellungen unter Konnektoren verbunden sein. Der Grünerator darf in Google Drive nur ausgewählte Dateien lesen, keine ganzen Ordner. Neue Dateien musst du deshalb selbst nachwählen. Geänderte Dateien liest er neu ein. Gelöschte Dateien und solche, die du ihm entziehst, verschwinden aus dem Projekt. Dieser Weg geht nur im Browser, nicht in der App. Der Grünerator gleicht jede Quelle einmal pro Stunde ab."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Cloud-Quellen verbinden (experimentell)",
    "anchor": "#cloud-quellen-verbinden-experimentell",
    "category": "Guides",
    "text": "Gelesen wird mit dem Zugang der Person, die die Quelle verbunden hat. Verlässt sie das Projekt, pausiert der Abgleich, und die schon eingelesenen Dateien bleiben. Über das Menü an der Zeile kannst du „Jetzt abgleichen“ oder die Quelle „Trennen“. In der Wolke oder in Google Drive ändert keiner der beiden Schritte etwas."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Dateien und Notebooks hinzufügen",
    "anchor": "#dateien-und-notebooks-hinzufügen",
    "category": "Guides",
    "text": "Über „Kontext ansehen“ öffnest du den Dialog Kontext. Dort stehen Dateien, Texte, Links und Notebooks in einer gemeinsamen Liste. Docs, Tabellen, Präsentationen und Boards findest du im Workplace. Über die Lupe oben im Dialog suchst du nach Namen. Geteilte Rezepte haben ihren eigenen Abschnitt Rezepte. Wie der Chat darauf zugreift, zeigt der Artikel Im Projekt chatten. Klicke in der Zeile Kontext auf „Hinzufügen“. Im System-Projekt „Grünerator“ finden Instanz-Admins „Hinzufügen“ oben rechts auf der Projektseite. Wähle „Vorhandenes hinzufügen …“, um etwas aus deinen eigenen Inhalten zu übernehmen, zum Beispiel ein Notebook. Wähle im Auswahlfenster das Notebook aus, das du freigeben möchtest. Mitglieder des Projekts können das Notebook danach öffnen und lesen; durch das Hinzufügen erhalten sie keine Schreibrechte. Über das Menü in der Zeile Kontext kannst du auch eine Datei hochladen, Text einfügen oder als Admin einen Link hinzufügen. Neue Inhalte legst du im Widget Workplace über „Hinzufügen“ direkt im Projekt an, etwa mit „Neues Doc“ oder „Neues Board“. Unten im Dialog Kontext siehst du den Stand der Suche, zum Beispiel „3 von 4 durchsuchbar“."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Dateien und Notebooks hinzufügen",
    "anchor": "#dateien-und-notebooks-hinzufügen",
    "category": "Guides",
    "text": "Ein Punkt am Dateinamen zeigt dir den Status, wenn eine Datei etwa noch eingelesen wird."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Im Projekt chatten",
    "anchor": "#im-projekt-chatten",
    "category": "Guides",
    "text": "Starte ein Gespräch auf der Projektseite. Der Chat greift auf Anweisungen und durchsuchbares Projektwissen zu. Wie du Sichtbarkeit und Quellen einstellst, zeigt Im Projekt chatten."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "In gut einer Minute siehst du, wie du ein Projekt anlegst, Material und Anweisungen hinzufügst und im Projekt chattest. Das Video enthält Untertitel."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Inhalte wieder entfernen",
    "anchor": "#inhalte-wieder-entfernen",
    "category": "Guides",
    "text": "Die Einträge im Dialog Kontext haben je nach deinen Berechtigungen ein Menü „Weitere Aktionen für …“. Mit „Aus dem Projekt entfernen“ hebst du die Freigabe eines Notebooks für dieses Projekt auf. Ein Doc öffnest du im Workplace und klickst auf „Teilen“. Unter Projekte stellst du ein, ob Mitglieder es „Bearbeiten“ oder „Nur lesen“ dürfen, oder nimmst es mit dem Papierkorb-Symbol aus dem Projekt."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Menschen einladen",
    "anchor": "#menschen-einladen",
    "category": "Guides",
    "text": "Du kannst jederzeit einladen, auch wenn du das Projekt zunächst allein genutzt hast. Klicke auf der Projektseite in der Zeile Mitglieder auf „Einladen“ und wähle „Per E-Mail einladen“. Den Knopf sehen nur Admins. Auf dem Handy und in der App tippst du erst auf Mitglieder; „Einladen“ steht dann oben rechts. Gib im Dialog „Einladen“ E-Mail-Adressen ein (Platzhalter: name@beispiel.de) und bestätige jede mit Enter oder einem Komma. Eingeladene erhalten eine E-Mail mit einem Beitrittslink zu diesem Projekt. Klicke auf „Einladen“, um die E-Mails zu verschicken. Wenn du die Einladung selbst verschicken möchtest, wähle Einladen → Einladungslink kopieren. Ein Klick auf die Zeile Mitglieder öffnet die Mitgliederliste. In einem archivierten Projekt kannst du nicht einladen."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Projekt anlegen",
    "anchor": "#projekt-anlegen",
    "category": "Guides",
    "text": "Öffne im Browser Mehr → Projekte in der Seitenleiste oder gehe direkt zu gruenerator.eu/projekte. Klicke neben Deine Projekte auf das Plus (Neues Projekt). Du kannst auch im Feld oben einen Namen eingeben und „… als Projekt erstellen“ wählen. Es öffnet sich der Dialog „Neues Projekt“. Gib unter Name den Namen des Projekts ein. Er darf höchstens 100 Zeichen lang sein. Optional beschreibst du unter „Worum geht es in diesem Projekt?“ das Thema in ein bis zwei Sätzen. Optional hängst du über „Dateien auswählen“ gleich Dateien an. Optional gibst du E-Mail-Adressen ein, um Menschen einzuladen. Bestätige jede Adresse mit Enter oder einem Komma. Klicke auf „Projekt erstellen“. Hast du Adressen eingetragen, heißt der Knopf „Erstellen & einladen“. Das neue Projekt öffnet sich automatisch. Du bist Admin und kannst Mitglieder und Inhalte verwalten."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Projekt archivieren oder verlassen",
    "anchor": "#projekt-archivieren-oder-verlassen",
    "category": "Guides",
    "text": "Als Projekt-Admin klickst du auf den Namen des Projekts. Unter Erweiterte Einstellungen kannst du es Archivieren oder Löschen. In einem archivierten Projekt steht oben Wiederherstellen. Um ein Projekt zu verlassen, öffne Mitglieder und klicke auf Projekt verlassen. Wer das Projekt angelegt hat, kann es nicht verlassen, nur löschen. Archivierte Projekte stehen auf der Seite Projekte unter Archiviert. Du kannst ihre Inhalte lesen. Wiederkehrende Aufgaben des Projekts pausieren bis zur Wiederherstellung. Projekt-Admins können ein Projekt auch unter Mitglieder → Erweiterte Einstellungen → Sichtbarkeit öffentlich machen, damit Interessierte eine Beitrittsanfrage stellen können."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Was in einem Projekt liegt",
    "anchor": "#was-in-einem-projekt-liegt",
    "category": "Guides",
    "text": "Unter dem Feld für einen neuen Chat stehen die Bereiche des Projekts als Widgets. Workplace sammelt alles, was ihr gemeinsam erstellt habt: Dokumente, Tabellen, Präsentationen, Boards, Bilder und Videos. Aktivität zeigt, was zuletzt passiert ist. Eine Karte enthält Mitglieder, Anweisungen, Kontext und Rezepte. Dazu kommen Austausch, Aufgaben und Chats. Ein Klick auf den Titel öffnet einen Bereich ganz; „Übersicht“ in der Kopfleiste führt zurück. Wenn du Geplante Aufgaben unter Einstellungen → Allgemein aktiviert hast, kannst du das Widget Wiederkehrend dazunehmen und dort über Hinzufügen eine Aufgabe für das Projekt anlegen."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie erstelle ich ein eigenes Notebook? — Quellen sammeln und ein Notebook aufbauen"
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Kein „Einladen“-Knopf? Dann bist du kein Admin des Projekts, das Projekt ist archiviert, oder es ist das System-Projekt „Grünerator“. Kein „Austausch“? Er erscheint erst, wenn außer dir jemand im Projekt ist oder es Beiträge gibt. Lade zuerst jemanden ein. Notebooks fehlen im Auswahlfenster? Es zeigt nur Inhalte, die dir gehören. Erstelle dafür zuerst ein Notebook. „Hinzufügen“ fehlt? Im System-Projekt „Grünerator“ dürfen nur Instanz-Admins Inhalte teilen und Beiträge schreiben. In allen anderen Projekten dürfen Mitglieder Inhalte hinzufügen. Entfernen können sie ihre eigenen Freigaben. Projekt-Admins können auch Freigaben anderer entfernen."
  },
  {
    "url": "/docs/guides/projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Widgets anpassen",
    "anchor": "#widgets-anpassen",
    "category": "Guides",
    "text": "Am Computer ordnest du die Projektseite so an, wie du sie brauchst. Das gilt nur für dich; andere Mitglieder sehen weiter ihre eigene Anordnung. Auf dem Handy und in der App gilt dieselbe Reihenfolge. Klicke über den Widgets auf „Widgets anpassen“. Ziehe ein Widget an die gewünschte Stelle. Der grüne Pfeil schiebt es in die andere Spalte; mit den Pfeiltasten auf diesem Knopf geht es auch ohne Maus. Mit dem Minus entfernst du ein Widget, mit „Hinzufügen“ holst du es zurück. Der Inhalt bleibt dabei erhalten. Nur die Karte mit Mitglieder, Anweisungen, Kontext und Rezepte bleibt immer auf der Seite. Zur Auswahl stehen auch Cloud und Mitglieder. Klicke auf „Fertig“. Gespeichert wird jede Änderung sofort. „Standard wiederherstellen“ nimmt deine Anpassung zurück. Projekt-Admins können ihre Anordnung „Als Standard fürs Projekt speichern“. Sie gilt dann für alle, die selbst nichts angepasst haben."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Wie plane ich Aufgaben mit einem Board?",
    "anchor": "",
    "category": "Guides",
    "text": "Mit einem Board plant ihr Aufgaben für eine Kampagne oder Redaktion. Spalten zeigen den Stand, Karten enthalten die Aufgaben. Der Grünerator kann bei Recherche und Entwürfen mitarbeiten. Wenn du bereits ein Board in einem anderen Werkzeug pflegst, kannst du es in den Grünerator importieren."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Auf dem Handy",
    "anchor": "#auf-dem-handy",
    "category": "Guides",
    "text": "In der App öffnet ein Board den vollen Editor — dieselbe Oberfläche wie im Browser, nur ohne Menüleiste drumherum. Karten verschieben, Spalten anlegen, Grünerator-Spalten einrichten: alles geht direkt vom Handy aus."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Aufgaben im Projektchat finden",
    "anchor": "#aufgaben-im-projektchat-finden",
    "category": "Guides",
    "text": "Wenn ein Board mit deinem Projekt geteilt ist, kannst du im Projektchat fragen: „Welche offenen Karten gibt es auf unseren Boards?“ Der Chat sucht in den offenen Aufgaben der Boards dieses Projekts."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Das Board teilen",
    "anchor": "#das-board-teilen",
    "category": "Guides",
    "text": "Klicke oben rechts auf Teilen und wähle unter Mit Projekt teilen ein Projekt aus. Mit Bearbeiten können die Mitglieder Karten anlegen und ändern, mit Nur lesen sehen sie das Board nur. Zum Schluss klickst du noch einmal auf Teilen."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Den Grünerator in einer Karte fragen",
    "anchor": "#den-grünerator-in-einer-karte-fragen",
    "category": "Guides",
    "text": "Schreib in einem Kartenkommentar @Grünerator und dahinter deinen Auftrag. Die Antwort erscheint als Kommentar an derselben Karte — der Zusammenhang bleibt also dort, wo die Aufgabe steht. „@Grünerator recherchier den aktuellen Stand beim Radwegeausbau und fass das kurz zusammen.\" Standardmäßig antwortet er als Kommentar. Sagst du ausdrücklich, dass etwas anderes herauskommen soll, erzeugt er stattdessen ein eigenes Dokument und hängt es an die Karte, etwa mit „…und mach eine Tabelle daraus“. Genauso entstehen eine Präsentation, ein Dokument oder neue Karten („…leg daraus Aufgaben an“). Auch ein Entwurf zählt dazu: „@Grünerator schreib einen kurzen Entwurf für die Pressemitteilung“ legt ein Dokument an und verknüpft es unter Dateien mit der Karte. Tabellen, Präsentationen und Aufgabenlisten entstehen nur, wenn du sie ausdrücklich nennst. Das ist Absicht: Wer nur eine Frage stellt, soll eine Antwort bekommen und nicht ungefragt ein neues Dokument. Beim Erledigen bearbeitet er nur die Karten, die reine Text- und Recherchearbeit sind; Karten für Menschen (Termine, Druck, Absprachen) bleiben liegen."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Den Grünerator in einer Karte fragen",
    "anchor": "#den-grünerator-in-einer-karte-fragen",
    "category": "Guides",
    "text": "Baut ein Schritt auf einem anderen auf, wartet er, bis der vorige fertig ist, und liest dessen Ergebnis mit. Scheitert ein Schritt, brechen die darauf aufbauenden ab. Jedes Ergebnis landet an seiner eigenen Karte. Erzeugte Dokumente erben die Freigabe des Boards. Wer das Board sehen darf, sieht auch das Ergebnis — du musst nichts zusätzlich freigeben."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Die Ansicht wechseln",
    "anchor": "#die-ansicht-wechseln",
    "category": "Guides",
    "text": "Dieselben Karten kannst du auch als Tabelle, Liste, Kalender oder Gantt sehen. Klicke oben auf den Namen des Boards, dann auf Ansicht und auf die gewünschte Ansicht, zum Beispiel Kalender hinzufügen. Im Kalender stehen alle Karten, die einen Termin haben."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Fertige Aufgaben",
    "anchor": "#fertige-aufgaben",
    "category": "Guides",
    "text": "Reicht keine davon, gibst du stattdessen eine eigene Anweisung ein. Bei Recherche-Aufgaben sucht der Grünerator zuerst und formuliert danach — er schreibt nicht aus dem Gedächtnis. Bei zitierten Recherchen bekommst du die Quellen mitgeliefert; prüf sie, bevor etwas nach außen geht."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Grünerator-Spalten",
    "anchor": "#grünerator-spalten",
    "category": "Guides",
    "text": "Eine Grünerator-Spalte ist eine Spalte, die selbst arbeitet. Du richtest sie einmal ein, und danach durchläuft jede Karte drei Schritte: Quelle → KI-Schritt → Ergebnis. Klicke auf + neben der letzten Spalte und wähle „Neue Grünerator-Spalte“. Das geht nur, wenn du das Board bearbeiten darfst. Quelle — woher der Inhalt kommt: aus der Karte selbst, von einer Webadresse oder aus einem Social-Media-Beitrag. KI-Schritt — was damit geschehen soll. Entweder eine der fertigen Aufgaben (unten) oder eine eigene Anweisung. Ergebnis — was dabei herauskommt: ein Kommentar, ein Dokument, eine Tabelle, eine Präsentation oder eine E-Mail. Das Ganze lässt sich auch nach Zeitplan laufen lassen — etwa jeden Montagmorgen."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "In anderthalb Minuten siehst du, wie du ein Board anlegst, Karten ausfüllst, verschiebst und abhakst, den Grünerator in einer Karte um einen Entwurf bittest, zum Kalender wechselst und das Board mit einem Projekt teilst. Das Video enthält Untertitel, die Stimme ist mit Grünerator Voice KI-generiert."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen",
    "pageTitle": "Wie plane ich Aufgaben mit einem Board?",
    "heading": "So geht’s",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Klicke im Workplace auf Office und dann auf Board. Ein neues Board hat schon die Spalten Zu erledigen, In Arbeit und Erledigt. Den Namen änderst du, indem du oben auf den Titel klickst und Umbenennen wählst. Lege für jede Aufgabe über Karte hinzufügen eine Karte an. Ein Klick auf eine Karte öffnet sie. Ergänze eine Beschreibung, unter Zuständig wer sich kümmert und unter Termin bis wann. Ändert sich der Stand, ziehst du die Karte in die passende Spalte. Kleine Schritte sammelst du in der Karte unter Checkliste und hakst sie einzeln ab. Ist alles fertig, klickst du oben in der Karte auf Als erledigt markieren. Die Karte wandert dann in die Spalte Erledigt."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-importieren",
    "pageTitle": "Wie importiere ich ein Board von Trello, Nextcloud Deck & Co. in den Grünerator?",
    "heading": "Wie importiere ich ein Board von Trello, Nextcloud Deck & Co. in den Grünerator?",
    "anchor": "",
    "category": "Guides",
    "text": "In wenigen Minuten machst du aus einem Board-Export oder einer Aufgabenliste ein neues Kanban-Board im Grünerator. Dort kannst du die Karten weiterbearbeiten und das Board mit deinem Projekt teilen."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-importieren",
    "pageTitle": "Wie importiere ich ein Board von Trello, Nextcloud Deck & Co. in den Grünerator?",
    "heading": "So geht’s",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Exportiere das Board aus dem bisherigen Werkzeug. Du brauchst eine Datei mit maximal 50 MB. Trello: Öffne das Board-Menü, wähle Drucken, exportieren und teilen und dann den JSON-Export. Trello-Hilfe zum Export Nextcloud Deck: Öffne das Drei-Punkte-Menü neben dem Board-Namen, wähle den Export des Boards und speichere es als JSON. WeKan: Öffne rechts die Board-Einstellungen und wähle den WeKan-JSON-Export. WeKan-Dokumentation zum Export Asana, Jira, Microsoft Planner und andere Werkzeuge: Exportiere die Aufgabenliste als CSV oder Excel. Die erste Zeile sollte Spaltenüberschriften wie Titel und Status enthalten. Klicke auf der Grünerator-Startseite auf das + neben der Liste der zuletzt bearbeiteten Inhalte. Wähle Datei importieren …. Wähle die Exportdatei von deinem Gerät aus oder ziehe sie in den Dialog. Folge der Auswahl im Dialog. Eine JSON-Datei mit einem einzelnen Board öffnet das neue Board direkt. Enthält die Datei mehrere Boards, wähle eines aus. Bei CSV oder Excel prüfst du zuerst die Spaltenzuordnung. Ordne zum Beispiel Aufgabenname dem Kartentitel und Status der Board-Spalte zu. Leg das Board an, sobald die Vorschau die erwartete Anzahl an Karten und Spalten zeigt."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-importieren",
    "pageTitle": "Wie importiere ich ein Board von Trello, Nextcloud Deck & Co. in den Grünerator?",
    "heading": "Was kommt mit?",
    "anchor": "#was-kommt-mit",
    "category": "Guides",
    "text": "Beim JSON-Import werden Listen zu Spalten. Je nach Export kommen Kartenbeschreibungen, Labels, Fälligkeiten und Checklisten mit. Übernommene Namen von Zuständigen lassen sich auf den Karten durch Grünerator-Profile ersetzen. Ergänze benötigte Kommentare und Anhänge von Hand. Gib das neue Board im Grünerator für die Personen oder das Projekt frei, die damit weiterarbeiten sollen."
  },
  {
    "url": "/docs/guides/texte-dokumente/board-importieren",
    "pageTitle": "Wie importiere ich ein Board von Trello, Nextcloud Deck & Co. in den Grünerator?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Die Exportdatei wird abgelehnt. Falls der Export ein ZIP-Archiv ist, entpacke es und wähle die JSON-Datei des Boards aus. Bei anderen Werkzeugen kannst du eine Aufgabenliste als CSV oder Excel verwenden. In Nextcloud Deck fehlt der JSON-Export im Menü. Bitte die Nextcloud-Administration um einen Deck-Export. Die Datei kann mehrere Boards enthalten, aus denen du beim Import das gewünschte auswählst. Deck-Dokumentation zum Export Aus der Aufgabenliste wird eine Tabelle. Benenne die Spalten für Kartentitel und Listen zum Beispiel Titel und Status und importiere die Datei erneut."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Wie bearbeite ich ein Dokument?",
    "anchor": "",
    "category": "Guides",
    "text": "Lege im Workplace ein Dokument an, bearbeite den Text und teile ihn mit deinem Team. Im Änderungsmodus könnt ihr manuelle Änderungen einzeln prüfen."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Änderungen für andere vorschlagen",
    "anchor": "#änderungen-für-andere-vorschlagen",
    "category": "Guides",
    "text": "Mit „Änderungen nachverfolgen (Experimentell)“ arbeitest du ähnlich wie im Änderungsmodus einer Textverarbeitung: Deine Bearbeitungen werden markiert und können später angenommen oder abgelehnt werden. Klicke oben rechts auf das Stift-Symbol („Änderungen nachverfolgen (Experimentell)“). Auf einem kleinen Bildschirm steht es unten rechts. Ist das Symbol farbig hinterlegt, ist der Modus aktiv. Daneben erscheint das Häkchen-Symbol („Änderungen prüfen“). Bearbeite den Text wie gewohnt. Einfügungen, Löschungen und Formatierungen werden nun als Vorschläge markiert. Der Modus gilt für das ganze Dokument und wird auch mit anderen Bearbeiter*innen synchronisiert. Klicke auf eine markierte Änderung, um „Annehmen“ oder „Ablehnen“ direkt am Text zu wählen. In der Seitenleiste „Änderungen“ kannst du zu jedem Vorschlag springen und ihn einzeln prüfen. Mit „Alle annehmen“ oder „Alle ablehnen“ entscheidest du über sämtliche offenen Vorschläge auf einmal. Anschließend musst du die Auswahl noch bestätigen. Hast du die Seitenleiste geschlossen, öffnest du sie wieder mit dem Häkchen-Symbol („Änderungen prüfen“). Auf einem kleinen Bildschirm öffnet sie sich nicht von selbst."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Änderungen für andere vorschlagen",
    "anchor": "#änderungen-für-andere-vorschlagen",
    "category": "Guides",
    "text": "Tippe dort ebenfalls auf das Häkchen-Symbol. KI-Bearbeitung und Änderungsmodus können nicht gleichzeitig verwendet werden. Übernimm oder verwirf zuerst einen offenen KI-Vorschlag. Beende umgekehrt den Änderungsmodus, bevor du den Chat um eine Bearbeitung bittest."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Das Dokument mit dem Chat bearbeiten",
    "anchor": "#das-dokument-mit-dem-chat-bearbeiten",
    "category": "Guides",
    "text": "Im Browser kennt der Chat den Inhalt des geöffneten Dokuments. Du kannst Fragen dazu stellen oder Änderungen vorschlagen lassen. Klicke unten links auf Chat. Prüfe den Stift-Schalter am Eingabefeld: Mit An darf der Chat Änderungen vorschlagen, mit Aus nur lesen und Fragen beantworten. Beende vorher den Änderungsmodus, wenn du KI-Vorschläge nutzen möchtest. Markiere eine Textstelle, wenn nur dieser Abschnitt bearbeitet werden soll. Über dem Eingabefeld erscheint „Auswahl: …“. Ohne Auswahl bezieht sich der Chat auf das ganze Dokument. Schreib zum Beispiel: „Formuliere den ausgewählten Absatz kürzer und klarer.“"
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Dateien einlesen",
    "anchor": "#dateien-einlesen",
    "category": "Guides",
    "text": "Aus einer Datei wird im Browser ein neues, bearbeitbares Dokument. Klicke im Workplace neben „Deine Inhalte“ auf „Importieren“. Das geht mit PDF-, Word-, ODT-, PowerPoint-, Text- und Markdown-Dateien. Bei gescannten Seiten wird der Text erkannt. Dateien aus der Grünen Wolke holst du im selben Dialog über „Aus Wolke“."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Dokument anlegen",
    "anchor": "#dokument-anlegen",
    "category": "Guides",
    "text": "Öffne den Workplace und klicke oben auf „Dokument“. Unter „Office“ legst du auch Tabellen, Präsentationen und Boards an. Unter „Vorlagen“ findest du Vorlagen, etwa für Protokolle oder Einladungen. In der App findest du Dokumente ebenfalls im Workplace."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Dokument öffnen und direkt bearbeiten",
    "anchor": "#dokument-öffnen-und-direkt-bearbeiten",
    "category": "Guides",
    "text": "Öffne den Workplace, wähle den Filter Dokumente und klicke auf das gewünschte Dokument. Klicke an die Stelle im Dokument, die du ändern möchtest. Du kannst sofort schreiben, Text löschen oder neue Absätze mit Enter anlegen. Es gibt keinen Speichern-Button: Deine Änderungen werden automatisch synchronisiert. Markiere Text, um die schwebende Werkzeugleiste zu öffnen. Dort kannst du unter anderem den Absatztyp ändern, Text fett oder kursiv setzen, ausrichten, verlinken oder kommentieren. Für einen neuen Block kannst du auch / tippen und anschließend zum Beispiel eine Überschrift oder Liste auswählen. Den Dokumenttitel änderst du mit einem Klick auf den Titel oben links und „Umbenennen“. Deine letzte Bearbeitung nimmst du über das Uhr-Symbol mit „Rückgängig“ zurück, mit „Wiederholen“ stellst du sie wieder her. Das Symbol steht oben rechts, auf einem kleinen Bildschirm unten rechts. Auf der Tastatur funktionieren dafür auch Strg/⌘ + Z und Strg/⌘ + Umschalt + Z."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Dokument teilen",
    "anchor": "#dokument-teilen",
    "category": "Guides",
    "text": "Klicke oben rechts auf „Teilen“. Auf einem kleinen Bildschirm steht dort nur das Teilen-Symbol. Wähle unter „Zugriffsmodus“ die Sichtbarkeit. Privat gibt das Dokument nur für eingeladene Personen und Projekte frei. Mit Anmeldung erlaubt den Zugriff mit Link und Grünerator-Konto. Öffentlich erlaubt den Zugriff mit Link auch ohne Konto. Bei Mit Anmeldung und Öffentlich legst du unter „Link-Berechtigung“ fest, ob andere das Dokument „Kann bearbeiten“ oder nur „Kann ansehen“. Mit „Mit Projekt teilen“ gibst du es einem ganzen Projekt frei. Prüfe vor dem Teilen, ob Namen, Adressen oder interne Absprachen sichtbar würden. Klicke auf „Link kopieren“ und gib den Link an das Team weiter. Wer bearbeiten darf, kann gleichzeitig schreiben. Änderungen und farbige Positionsmarkierungen mit Namen erscheinen während der Arbeit. Tabellen und Präsentationen teilst du über denselben Dialog. Rechte nimmst du unter „Personen mit Zugriff“ mit „Berechtigung entziehen“ wieder zurück."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Frühere Fassungen und Export",
    "anchor": "#frühere-fassungen-und-export",
    "category": "Guides",
    "text": "Über das Uhr-Symbol und „Versionshistorie“ siehst du frühere Fassungen und kannst sie wiederherstellen. Über das Download-Symbol („Exportieren“) lädst du das Dokument als Word, PDF, ODT, Markdown oder Text herunter. Für einen Absender oder Brief wählst du Als PDF mit Briefkopf oder Brief …. Bei verbundenen Diensten stehen auch Google Drive, OneDrive, Teams und Slack zur Verfügung. Solange Änderungsvorschläge offen sind, ist der Export gesperrt: Übernimm oder verwirf den KI-Vorschlag und nimm die manuellen Vorschläge an oder lehne sie ab. Wenn du eine Website mit Sites hast, findest du dort auch „Als Blogbeitrag auf Website …“. Der Grünerator legt das Dokument als Entwurf im Blog deiner Website an und öffnet den Artikel. Dort prüfst du Titelbild, Kategorie und Kurzfassung und veröffentlichst ihn. Der Artikel ist eine Kopie: Spätere Änderungen am Dokument landen nicht darin. Bilder aus dem Dokument werden nicht übernommen, du fügst sie im Artikel hinzu."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Im Video",
    "anchor": "#im-video",
    "category": "Guides",
    "text": "In gut einer Minute siehst du, wie du ein Dokument anlegst, schreibst und formatierst, mit dem Chat überarbeitest, teilst, Änderungen nachverfolgst und exportierst. Das Video enthält Untertitel, die Stimme ist mit Grünerator Voice KI-generiert."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "KI-Vorschlag prüfen",
    "anchor": "#ki-vorschlag-prüfen",
    "category": "Guides",
    "text": "Warte, bis „KI schreibt …“ nicht mehr angezeigt wird. Prüfe die markierten Einfügungen und Löschungen. Mit Übernehmen speicherst du den Vorschlag im Dokument, mit Verwerfen bleibt der ursprüngliche Text erhalten. Beim Schließen oder Neuladen des Tabs kann ein offener KI-Vorschlag verloren gehen."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Du kannst nicht tippen? Prüfe, ob oben „Lesezugriff“ angezeigt wird. Dann fehlen dir Bearbeitungsrechte."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Wie erstelle und exportiere ich eine Präsentation?",
    "anchor": "",
    "category": "Guides",
    "text": "Erstelle einen Foliensatz mit Sprechernotizen, um ihn vorzutragen oder zu exportieren. Du kannst im Chat mit einem Entwurf beginnen oder im Workplace unter „Office“ eine neue „Präsentation“ anlegen. In der App öffnest du deine Präsentation im Workplace."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Aus einem Thema wird ein Foliensatz",
    "anchor": "#aus-einem-thema-wird-ein-foliensatz",
    "category": "Guides",
    "text": "Das ist der eigentliche Nutzen — du fängst nicht mit einer leeren Folie an: „Mach mir eine Präsentation über unsere Verkehrspolitik für die Mitgliederversammlung, etwa zehn Folien.\" Der Grünerator recherchiert, gliedert und legt die Folien an — mit Titeln, Inhalten und Notizen für den Vortrag. Danach überarbeitest du einzelne Folien ganz normal weiter. Genauso funktioniert der Anschluss an eine Recherche: Wenn du vorher etwas nachgeschlagen hast, genügt „Mach eine Präsentation daraus\"."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Exportieren",
    "anchor": "#exportieren",
    "category": "Guides",
    "text": "Unter Herunterladen in der Kopfzeile kannst du zwischen zwei Formaten wählen. Als PDF — öffnet die Präsentation in einem neuen Tab in einer druckfertigen Ansicht und dann den Druckdialog. Wähle dort als Ziel „Als PDF speichern\"; Hintergrundgrafiken sind bereits aktiviert, Querformat stellst du im Druckdialog selbst ein. Du bekommst eine Seite pro Folie, im selben Design wie im Vortragsmodus. Als PowerPoint (.pptx) — erzeugt eine bearbeitbare Datei für PowerPoint und LibreOffice Impress: Texte, Aufzählungen, Farben, Logo und Sprechernotizen bleiben erhalten. Die Datei verweist auf die Grünen-Hausschriften, kann sie aber nicht mitliefern. Auf einem Rechner ohne diese Schriften ersetzt PowerPoint sie durch eine ähnliche — der Text bleibt vollständig, das Schriftbild weicht ab. Wenn das Aussehen zählt, nimm den PDF-Weg. Wer die Präsentation nur über einen Freigabe-Link geöffnet hat, kann sie als PDF exportieren, aber nicht als .pptx."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Folien aufbauen",
    "anchor": "#folien-aufbauen",
    "category": "Guides",
    "text": "Jede Folie hat ein Layout, das bestimmt, wie Titel und Inhalt angeordnet sind — insgesamt gibt es davon, von der Titelfolie über zweispaltige Folien bis zum Zitat und zum Codebeispiel. Dazu kommen pro Folie: Sprechernotizen — dein Text zum Vortrag, für das Publikum unsichtbar Hintergrund — eine Farbe, ein Bild oder ein Verlauf Schriftgröße — normalerweise „Auto\": der Text verkleinert sich so weit, dass er auf die Folie passt, statt abgeschnitten zu werden. Wird es dir zu klein oder zu groß, legst du die Größe von XS bis XL selbst fest Schrittweise aufbauen — Aufzählungspunkte erscheinen nacheinander statt auf einmal Übergang — wie die Folie die vorherige ablöst Was für die ganze Präsentation gilt — Standardübergang, Akzentfarbe, Foliennummern, automatisches Weiterschalten — stellst du einmal zentral ein."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Tabellen und Bilder",
    "anchor": "#tabellen-und-bilder",
    "category": "Guides",
    "text": "Über der Folie liegt eine Leiste mit Tabelle und Bild. Eine eingefügte Tabelle bearbeitest du direkt auf der Folie; sobald der Cursor in einer Zelle steht, erscheinen die Knöpfe für Zeilen, Spalten, Kopfzeile und Löschen. Halte sie schmal — mehr als vier Spalten passen auf einer Folie nicht mehr lesbar nebeneinander. Bilder holst du aus deiner Mediathek oder lädst sie direkt hoch. Der Alternativtext ist Pflicht: ohne ihn bleibt das Bild für Screenreader stumm, und in einer veröffentlichten Präsentation ist das ein Barriere-Fehler. Auf dem Handy findest du beide Knöpfe im Bearbeiten-Fenster unter dem Textfeld."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Vortragen",
    "anchor": "#vortragen",
    "category": "Guides",
    "text": "Im Präsentationsmodus läuft die Präsentation bildschirmfüllend. Du blätterst mit den Pfeiltasten; deine Notizen bleiben dabei für das Publikum unsichtbar."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Was der Grünerator an der Präsentation ändern kann",
    "anchor": "#was-der-grünerator-an-der-präsentation-ändern-kann",
    "category": "Guides",
    "text": "Schreib in der Chat-Seitenleiste, was passieren soll. Folien sprichst du dabei über ihre Nummer an („Folie 3\") oder über ihren Inhalt („die Folie mit den Zahlen\"). Pro Auftrag führt der Grünerator bis zu Änderungen direkt an den Folien aus. Ein Auftrag mit mehreren Änderungen lässt sich in einem Schritt rückgängig machen. Wenn du „mach den Titel von Folie 2 kürzer\" sagst, bleibt alles andere an dieser Folie unangetastet — Inhalt, Notizen, Hintergrund. Du musst nie die ganze Folie neu beschreiben, nur weil du eine Kleinigkeit ändern willst."
  },
  {
    "url": "/docs/guides/texte-dokumente/praesentation-erstellen",
    "pageTitle": "Wie erstelle und exportiere ich eine Präsentation?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Zugriffsrechte für ein Dokument vergeben Barrierefreiheit"
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Wie bearbeite und exportiere ich eine Tabelle?",
    "anchor": "",
    "category": "Guides",
    "text": "Lege eine Tabelle an, prüfe deine Daten und lade sie als Excel-Datei herunter. Du kannst im Workplace unter „Office“ mit „Tabelle“ anfangen oder im Chat mit einem Entwurf starten. In der App öffnet sich die Tabelle aus dem Workplace im eingebetteten Editor."
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Bestehende Dateien importieren",
    "anchor": "#bestehende-dateien-importieren",
    "category": "Guides",
    "text": "Öffne im Bereich Arbeiten neben Zuletzt das Menü Neu erstellen und wähle Datei importieren …. Wähle dann deine Tabellendatei aus. Erkennt der Grünerator darin eine Aufgabenliste und schlägt ein Board vor, kannst du Als Tabelle importieren wählen. Unterstützt sind , bis pro Datei. Die Umwandlung passiert vollständig in deinem Browser — die Datei wird dafür nicht an einen Server geschickt. Aus dem Import entsteht eine neue Grünerator-Tabelle. Die Ursprungsdatei bleibt unberührt."
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Eine Tabelle mit Inhalt entstehen lassen",
    "anchor": "#eine-tabelle-mit-inhalt-entstehen-lassen",
    "category": "Guides",
    "text": "Der schnellste Weg zu einer gefüllten Tabelle führt über den Chat, nicht über das leere Blatt: „Erstell mir eine Tabelle mit allen Ortsverbänden im Kreis, je einer Spalte für Ansprechperson, E-Mail und Mitgliederzahl.\" Daraus entsteht eine fertige Tabelle, die du danach ganz normal weiterbearbeitest. Genauso funktioniert es im Anschluss an eine Recherche: „Mach mir daraus eine Tabelle\" nimmt die Ergebnisse des vorherigen Schritts als Grundlage."
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Exportieren",
    "anchor": "#exportieren",
    "category": "Guides",
    "text": "Über das Menü lädst du die Tabelle als .xlsx herunter. Dabei gilt eine Einschränkung, die du kennen solltest: Farben, Schriftschnitte, bedingte Formatierung und Auswahllisten gehen beim Export verloren. Die Zahlen und Formeln kommen vollständig in Excel an, das Aussehen musst du dort neu setzen. Wenn das Aussehen zählt, teile stattdessen die Grünerator-Tabelle selbst per Link — dort bleibt alles erhalten."
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Ordnung in großen Tabellen",
    "anchor": "#ordnung-in-großen-tabellen",
    "category": "Guides",
    "text": "Filter blenden Zeilen aus, ohne sie zu löschen — praktisch, um nur einen Ortsverband anzusehen. Sortieren bringt einen Bereich in Reihenfolge, etwa nach Datum oder Betrag. Auswahllisten legen fest, was in einer Spalte stehen darf. Statt frei getippter Status-Wörter gibt es dann ein Klappmenü mit „offen\", „in Arbeit\", „erledigt\" — das hält die Spalte auswertbar. Bedingte Formatierung färbt Zellen automatisch nach einer Regel. Die Farbe folgt dem Wert und aktualisiert sich mit, wenn sich die Zahl ändert. Kommentare und Notizen hängen an einzelnen Zellen, für Rückfragen an Mitschreibende."
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Rechnen",
    "anchor": "#rechnen",
    "category": "Guides",
    "text": "Formeln funktionieren wie gewohnt — =SUMME(B2:B20), =MITTELWERT(C:C) — und lassen sich auch diktieren: „Rechne in D2 die Summe der Spalte B\". Wichtig ist der Unterschied zwischen Wert und Darstellung: Eine Zahl als Euro-Betrag zu formatieren ändert nur, wie sie aussieht. Der gespeicherte Wert bleibt gleich, und Rechnungen darauf stimmen weiterhin. Tabellen wandeln „01067\" gern in die Zahl 1067 um und „2-2\" in ein Datum. Sag beim Eintragen dazu, dass es Text bleiben soll: „Trag die Postleitzahlen als Text ein.\" Dann bleiben führende Nullen erhalten."
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Was der Grünerator in der Tabelle ändern kann",
    "anchor": "#was-der-grünerator-in-der-tabelle-ändern-kann",
    "category": "Guides",
    "text": "Schreib in der Chat-Seitenleiste, was passieren soll. Du musst keine Fachbegriffe treffen — die Beispielsätze unten zeigen die Formulierungen, die zuverlässig funktionieren. Pro Auftrag führt der Grünerator bis zu Änderungen direkt in der Tabelle aus. Größere Umbauten teilst du besser auf. Änderungen des Grünerators landen im normalen Rückgängig-Verlauf. Ein Strg + Z (bzw. Cmd + Z ) nimmt sie zurück wie eine eigene Eingabe."
  },
  {
    "url": "/docs/guides/texte-dokumente/tabellen-bearbeiten",
    "pageTitle": "Wie bearbeite und exportiere ich eine Tabelle?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Dateien im Chat anhängen Zugriffsrechte für ein Dokument vergeben"
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "anchor": "",
    "category": "Guides",
    "text": "Eine Anmeldung fürs Sommerfest, eine Workshop-Abfrage oder ein kurzes Feedbackformular: Beschreibe im Grünerator, was du brauchst, und lass den verbundenen Formulardienst einen Entwurf anlegen. Anschließend prüfst du das Formular in Tally oder Typeform und passt es an. Dieser Guide zeigt einen fiktiven Anmeldebogen. Die Chat-Screenshots stammen aus echten Durchläufen mit neu angelegten Demo-Formularen. Bestehende Formulare und Antworten wurden dafür nicht ausgewertet. Konnektoren sind experimentell. Ein Auftrag kann mehrere Werkzeugaufrufe und Korrekturen benötigen. Prüfe das Formular selbst, bevor du es veröffentlichst oder den Link teilst. Tally: Der Grünerator hat den Demo-Entwurf und seine Fragen angelegt. Bei Feldregeln war Nacharbeit nötig; die gezeigte Vorschau enthält auch manuelle Korrekturen im Tally-Editor. Typeform: Anmeldung, Konto-/Workspace-Auswahl und Anlage eines leeren Demo-Entwurfs funktionierten. Der weitere Fragenaufbau blieb bei wiederholten Validierungsversuchen hängen und wurde abgebrochen. Ein vollständiges Typeform-Formular aus diesem Chat-Auftrag ist damit noch nicht belegt."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "anchor": "",
    "category": "Guides",
    "text": "Die Typeform-Schritte zeigen den vorgesehenen Weg und die geprüften Freigaben, keinen abgeschlossenen Formularaufbau."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "1. Den Formulardienst verbinden",
    "anchor": "#1-den-formulardienst-verbinden",
    "category": "Guides",
    "text": "Öffne im Grünerator Account-Menü → Konnektoren oder Einstellungen → Konnektoren. Suche unter Dienste verbinden nach deinem Anbieter und klicke auf Verbinden. Prüfe im Anmeldefenster, welches Konto du verbindest und welche Berechtigungen angefragt werden. Wähle für Tally den Eintrag Tally und melde dich bei Tally an, alternativ mit API-Key. Für Typeform wählst du Typeform, bei einem Konto mit EU-Hosting Typeform (EU – .com) oder Typeform (EU – .eu), passend zu eurem Konto. Die beiden EU-Einträge sind nicht austauschbar. EU-Hosting wird durch dein Typeform-Konto bestimmt, nicht durch die Sprache oder deinen Wohnort. Wenn du unsicher bist, kläre das mit eurer Administration oder dem Typeform-Support. Einzelheiten stehen in der Typeform-Anleitung zur MCP-Verbindung. Nach der Anmeldung erscheint der Dienst unter Verbunden. Prüfe Aktiv und klicke auf Testen. Wenn der Dienst schon verbunden ist, reicht diese Prüfung."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "2. Im Chat einen klaren Formularauftrag geben",
    "anchor": "#2-im-chat-einen-klaren-formularauftrag-geben",
    "category": "Guides",
    "text": "Öffne einen neuen Grünerator-Chat, tippe @tally und wähle Tally aus den Vorschlägen. Die Auswahl erscheint als Chip. Für Typeform tippst du @typeform und wählst den tatsächlich verbundenen Eintrag; bei einem EU-Konto trägt auch die Mention den entsprechenden Zusatz. Ein guter Auftrag nennt Titel, Zweck, Felder, Pflichtangaben, Auswahlmöglichkeiten und den gewünschten Status: Erstelle mit @tally ein neues Formular als unveröffentlichten Entwurf mit dem Titel „Demo – Anmeldung zum Sommerfest“. Einleitung: „Fiktives Beispiel für einen Grünerator-Guide.“ Felder: Vorname und E-Mail als Pflichtangaben; Anzahl der teilnehmenden Personen von 1 bis 5 als Pflichtangabe; freiwillige Hilfe mit Aufbau, Infostand und Abbau als optionale Mehrfachauswahl. Dankeseite: „Danke für deine Anmeldung!“ Ändere keine bestehenden Formulare und rufe keine Antworten ab. Nicht veröffentlichen und keine Benachrichtigungen versenden. Zeige mir danach den Bearbeitungslink. Für Typeform: Wähle stattdessen die Typeform-Mention und verwende denselben Formularinhalt. Bei mehreren Konten oder Workspaces gib an, wo das neue Formular entstehen soll. Der Chat kann dafür zunächst Konto- und Workspace-Metadaten abrufen."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "3. Die vorgeschlagenen Aktionen prüfen",
    "anchor": "#3-die-vorgeschlagenen-aktionen-prüfen",
    "category": "Guides",
    "text": "Bevor ein Werkzeug ausgeführt wird, kann der Chat eine Freigabe anzeigen. Öffne Übergabewerte anzeigen und kontrolliere, ob die Aktion zum Auftrag passt. Mit Einmal erlauben erlaubst du genau diesen Aufruf. Ein Formular kann in mehreren Schritten entstehen: erst der Entwurf, dann Fragen, Antwortoptionen und Einstellungen. Warte deshalb auf den Abschluss und prüfe weitere Rückfragen. Die Anlage eines leeren Formulars bedeutet noch nicht, dass alle Fragen fertig sind. Bei Typeform können zusätzlich Aufrufe zum Ermitteln der unterstützten Feldtypen und zum Validieren der Änderungen erscheinen. Diese Prüfungen gehören zum Aufbau des Entwurfs. Das Veröffentlichen ist ein eigener Schritt; siehe Typeforms Ablauf für Formularänderungen. Passt ein Aufruf nicht? Wähle Ablehnen und beschreibe die gewünschte Korrektur. Schlägt der Chat wiederholt dieselbe unpassende Aktion vor, stoppe den laufenden Auftrag über Abbrechen und stelle eine neue, klar eingegrenzte Anfrage mit ausdrücklich ausgewähltem Konnektor."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "4. Den Entwurf öffnen und verbessern",
    "anchor": "#4-den-entwurf-öffnen-und-verbessern",
    "category": "Guides",
    "text": "Öffne den Bearbeitungslink aus der Antwort oder das neue Demo-Formular direkt beim Anbieter. Prüfe die tatsächlichen Felder; verlasse dich nicht allein auf die Zusammenfassung im Chat. Die Fragen stammen aus dem Chat-Auftrag. Die optionale Helfer*innen-Frage und die Zahlenbegrenzung wurden für diese Vorschau anschließend im Tally-Editor nachgearbeitet. Aufbau und Abbau sind gleichzeitig ausgewählt; es wurde keine Antwort abgeschickt. Kontrolliere besonders: Pflichtfelder: Vorname, E-Mail und Personenanzahl sind Pflicht; freiwillige Hilfe ist optional. Eingaben: Die Personenanzahl erlaubt nur 1 bis 5. Ein Platzhalter „1–5“ allein setzt noch keine Begrenzung. Mehrfachauswahl: Aufbau und Abbau können gemeinsam ausgewählt werden. Texte: Titel, Einleitung, Fragen und Dankeseite passen zur Veranstaltung. Status: Der Entwurf ist noch nicht veröffentlicht. Korrekturen kannst du gezielt im Chat anfordern. Wähle den Dienst dafür erneut über @ aus und nenne den bestehenden Entwurf eindeutig, etwa mit seinem Bearbeitungslink: Ändere mit @tally ausschließlich den eben erstellten Entwurf „Demo – Anmeldung zum Sommerfest“ unter [Bearbeitungslink]."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "4. Den Entwurf öffnen und verbessern",
    "anchor": "#4-den-entwurf-öffnen-und-verbessern",
    "category": "Guides",
    "text": "Die Frage „Freiwillige Hilfe“ soll optional sein. Die Personenanzahl muss auf 1 bis 5 begrenzt sein. Lege kein neues Formular an und veröffentliche nichts. Für Typeform kannst du denselben Folgeauftrag mit der passenden Typeform-Mention versuchen; der vollständige Aufbau war in unserem Test noch nicht erfolgreich. Falls eine Änderung nicht gelingt, kannst du sie im Formular-Editor vornehmen. Im Test waren Korrekturen und mehrere Freigaben nötig; der erste Auftrag war kein verlässlich fertiges Formular."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "5. Testen, dann veröffentlichen",
    "anchor": "#5-testen-dann-veröffentlichen",
    "category": "Guides",
    "text": "Nutze die Vorschau beim Formulardienst. Prüfe leere Pflichtfelder, ungültige E-Mail-Adressen, die erlaubte Personenanzahl und mehrere ausgewählte Helferinnen-Aufgaben. Nutze für einen Test ausschließlich fiktive Angaben. Ergänze vor dem Einsatz eure Veranstaltungsinformationen und die passenden Hinweise zur Datenverarbeitung. Der Demo-Entwurf enthält dafür noch keinen fertigen Text. Plane auch, wer auf Antworten zugreifen soll. Wenn Inhalt und Einstellungen stimmen, veröffentlichst du das Formular bewusst im jeweiligen Dienst und übernimmst dessen Teilnahme-Link. Teile den Teilnahme-Link, nicht den Bearbeitungslink. Die für diesen Guide angelegten Demo-Formulare wurden nicht veröffentlicht."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "Tally alternativ mit einem API-Key verbinden",
    "anchor": "#tally-alternativ-mit-einem-api-key-verbinden",
    "category": "Guides",
    "text": "Öffne in Tally Settings → API keys. Dort kannst du über Create API key einen eigenen Schlüssel anlegen. Verwende einen erkennbaren Namen wie „Grünerator“ und bewahre den einmalig angezeigten Schlüssel sicher auf. Die Tally-API-Anleitung verlinkt die Schlüsselverwaltung. Wähle im Grünerator beim Tally-Eintrag oder API-Key. In API-Token einfügen gehört nur der vollständige Schlüssel, ohne Bearer. Klicke auf Verbinden. Füge den Schlüssel niemals als Chatnachricht ein. Für die Screenshots wurde kein neuer Schlüssel erzeugt. Bei Typeform nutzt du die Anmeldung beim Dienst. Persönliche API-Tokens sind für dessen aktuelle MCP-Verbindung kein Ersatz für diesen Anmeldeweg."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Konnektoren einrichten: Verbindung, Test und Werkzeugfreigaben im Grünerator. Tally MCP: Funktionen und Anmeldung auf Anbieter-Seite. Typeform MCP: Einrichtung und Rechenzentren. Sally mit dem Grünerator nutzen: aus Gesprächsinhalten Protokolle und nächste Schritte machen. Am 26. Oktober 2026 mit fiktiven Inhalten geprüft. Screenshots zeigen ausschließlich Einrichtungsbereiche und die neu angelegten Demo-Formulare; persönliche Kontodaten, Schlüssel und echte Antworten sind ausgeschnitten."
  },
  {
    "url": "/docs/guides/verbinden/formulare-mit-tally-und-typeform",
    "pageTitle": "Wie erstelle ich Formulare mit Tally oder Typeform?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Der Chat liefert nur einen Textvorschlag: Wähle den verbundenen Dienst über @ aus und fordere ausdrücklich einen Entwurf in diesem Dienst an. Es gibt nur einen leeren Entwurf: Prüfe, ob weitere Freigaben für Felder oder Einstellungen ausstehen. Eine Pflichtangabe oder Auswahl stimmt nicht: Nenne das betroffene Feld und die gewünschte Änderung; lasse nur den vorhandenen Entwurf ändern. Der Chat will noch einmal ein Formular anlegen: Lehne die Doppelanlage ab. Stoppe den Lauf und verweise in einer neuen Anfrage auf den bestehenden Entwurf. Typeform meldet Konto- oder Zugriffsprobleme: Prüfe verbundenes Konto, Workspace und den zum Rechenzentrum passenden Eintrag. Eine Typeform-Funktion ist nicht verfügbar: Prüfe die Meldung des Dienstes; manche Funktionen hängen vom Tarif und den Kontoberechtigungen ab."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Wie binde ich die Grüne Wolke ein?",
    "anchor": "",
    "category": "Guides",
    "text": "Verbinde einen Ordner aus der Grünen Wolke, damit du seine Dateien im Chat verwenden oder in ein Notebook importieren kannst. Der Grünerator liest die Dateien über einen Freigabe-Link. Wenn du es erlaubst, legt er dort auch Dateien ab und räumt den Ordner auf. Das klappt mit jeder Nextcloud, nicht nur mit der Grünen Wolke: Der Freigabe-Link deiner Nextcloud funktioniert genauso."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Ablegen und umsortieren erlauben",
    "anchor": "#ablegen-und-umsortieren-erlauben",
    "category": "Guides",
    "text": "Der Grünerator kann in einem verbundenen Ordner neue Ordner anlegen, Dokumente und Sharepics ablegen, Dateien umbenennen und verschieben. Dafür braucht es zwei Dinge: Der Ordner ist in der Nextcloud mit Bearbeiten erlauben geteilt. Hast du ihn mit Nur anzeigen verbunden, ändere die Freigabe in der Nextcloud. Unter Einstellungen → Wolke & Grüne Tools stellst du den Ordner in der Spalte Grünerator darf auf Lesen und ablegen. Erlaubt der Link kein Bearbeiten, ist die Auswahl gesperrt und nennt den Grund. Danach gilt: Neues entsteht direkt. Ordner und Dateien legt der Grünerator ohne Rückfrage an. Ist ein Dateiname schon vergeben, bekommt die neue Datei eine Nummer, zum Beispiel „Pressemitteilung (2).docx“. Umbenennen und Verschieben fragt vorher. Du siehst eine Karte mit allen geplanten Schritten und bestätigst sie selbst. Ein Aufräumen mit vielen Schritten ist eine Karte, nicht viele. Gelöscht und überschrieben wird nie. Was weg soll, löschst du selbst in der Nextcloud. Nur deine eigenen Verbindungen. Ordner, die andere mit deinem Projekt geteilt haben, bleiben auch mit der Erlaubnis lesend. Dokumente landen als Word-Datei (.docx), Sharepics als PNG, je Seite eine Datei."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Im Chat",
    "anchor": "#im-chat",
    "category": "Guides",
    "text": "Frag zum Beispiel „Was liegt im Wolke-Ordner Anträge?“ oder „Such in meiner Wolke nach der Datei zum Parteitag“. Der Grünerator sucht auch im Inhalt der Dateien: „In welchem Protokoll steht etwas zum Radweg?“ Er geht dabei bis zu acht Ordnerebenen tief und durchsucht je Suche bis zu 50 Dateien, die neuesten zuerst. Bei größeren Ordnern sagt er dir, was er ausgelassen hat, und du kannst die Suche auf einen Unterordner eingrenzen. Gescannte PDFs und Fotos findet diese Suche nicht, weil sie dafür erst eine Texterkennung bräuchte. Wenn du in einem Ordner oft suchst, lege aus ihm ein Notebook an: Dort wird jede Datei einmal gelesen, auch Scans, und die Suche geht über alles. Mit eingeschaltetem Ablegen geht auch „Leg das Dokument im Ordner Presse ab“ oder „Schau dir die Ordnerstruktur an und räum sie auf“. Das Rezept @wolke-ablage sorgt dafür, dass der Grünerator erst die Struktur ansieht, dann einen Vorschlag macht und ihn erst nach deiner Bestätigung umsetzt. Wenn du eine bestimmte Datei selbst auswählen willst, öffne die Dateiauswahl mit @wolke. Du kannst einen Freigabe-Link auch in eine Chat-Nachricht einfügen oder mit @link anhängen."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Im Chat",
    "anchor": "#im-chat",
    "category": "Guides",
    "text": "Der Chat prüft den Link und fragt vor dem Hinzufügen nach. Nutze bei geschützten Freigaben das Passwortfeld in den Einstellungen."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "In Claude, ChatGPT und anderen KI-Apps",
    "anchor": "#in-claude-chatgpt-und-anderen-ki-apps",
    "category": "Guides",
    "text": "Wenn du den Grünerator mit einem KI-Chat verbunden hast, kann dieser deine Wolke-Ordner lesen. Das ist für jeden Ordner erst einmal aus. Schalte es unter Einstellungen → Wolke & Grüne Tools in der Spalte KI-Apps ein, auf dem Handy mit Auch für andere KI-Apps. Danach kann die KI-App den Ordner durchsehen, Dateien suchen und ihren Text lesen. Steht der Ordner zusätzlich auf Lesen und ablegen, kann sie dort auch ablegen, umbenennen und verschieben. Umbenennen und Verschieben fragt sie vorher bei dir nach. Löschen kann sie nichts. Das Vorgehen dafür steht für die KI-App im Prompt wolke-ablage. Ordner, die andere mit deinem Projekt geteilt haben, bleiben für KI-Apps gesperrt. Bedenke, dass der Text der gelesenen Dateien an den Anbieter der KI-App geht. Schalte den Zugriff deshalb nur für Ordner ein, deren Inhalt dort hin darf."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Ordner verwalten",
    "anchor": "#ordner-verwalten",
    "category": "Guides",
    "text": "Ein Klick auf den Ordner zeigt seine Dateien. Alles andere steht im Menü mit den drei Punkten: umbenennen, mit Projekten teilen, Passwort ändern, Verbindung prüfen und trennen. Beim Trennen bleiben die Dateien in der Wolke. Hast du dich vertan, holst du den Ordner direkt danach mit Rückgängig samt allen Einstellungen zurück."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Schritt 1: Ordner auswählen",
    "anchor": "#schritt-1-ordner-auswählen",
    "category": "Guides",
    "text": "Melde dich in der Grünen Wolke an und wähle den Ordner aus, dessen Inhalte du im Grünerator nutzen möchtest."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Schritt 2: Öffentlichen Link erstellen",
    "anchor": "#schritt-2-öffentlichen-link-erstellen",
    "category": "Guides",
    "text": "Prüfe vor der Freigabe, wer den Ordner öffnen darf. Ein öffentlicher Freigabe-Link funktioniert ohne Wolke-Konto. Ohne Passwort kann jede Person mit dem Link auf den Ordner zugreifen. Schütze den Link mit einem Passwort, wenn der Zugriff zusätzlich abgesichert sein soll. Öffne am gewählten Ordner Teilen und wähle Öffentlichen Link erstellen. Wähle Nur anzeigen. Soll der Grünerator dort auch ablegen und aufräumen, wähle Bearbeiten erlauben (siehe unten)."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Schritt 3: Link kopieren und verwenden",
    "anchor": "#schritt-3-link-kopieren-und-verwenden",
    "category": "Guides",
    "text": "Kopiere den Freigabe-Link und öffne im Grünerator Einstellungen → Wolke & Grüne Tools. Wähle dort Ordner verbinden. Füge den Link ein. Der Grünerator prüft ihn sofort und sagt dir, ob er den Ordner findet. Bei einer geschützten Freigabe trägst du zusätzlich das Passwort ein. Den Namen des Ordners übernimmt er aus der Wolke, du kannst ihn ändern. Wähle Verbinden. Der Ordner erscheint anschließend unter Grüne Wolke."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Was du benötigst",
    "anchor": "#was-du-benötigst",
    "category": "Guides",
    "text": "Du brauchst im Browser Zugang zur Grünen Wolke und die Berechtigung, den gewünschten Ordner freizugeben."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Weitere Tipps für die Nutzung",
    "anchor": "#weitere-tipps-für-die-nutzung",
    "category": "Guides",
    "text": "Ein eigener Ordner mit den Dateien für eine Aufgabe hält die Freigabe überschaubar. Mit aussagekräftigen Dateinamen findest du die Unterlagen später im Chat oder beim Notebook-Import leichter wieder."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Einen Wolke-Ordner mit einem Notebook verbinden Dateien im Chat anhängen"
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Der Grünerator fragt nach dem Passwort. Gib das Passwort der Ordnerfreigabe ein. Wenn es abgewiesen wird, prüfe es in der Wolke unter Teilen. Der Link ist abgelaufen oder der Ordner fehlt. Prüfe zuerst, ob der Ordner und die Freigabe in der Wolke noch vorhanden sind. Ist die Freigabe abgelaufen oder gelöscht, erstelle einen neuen Link und wähle am Ordner Erneuern. Name, Rechte und Projekte bleiben dabei erhalten. Der Link erlaubt nur Uploads oder zeigt auf eine einzelne Datei. Erstelle für den Ordner einen Freigabe-Link mit Nur anzeigen. Dateien ablegen ist eine reine Upload-Freigabe."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Wichtige Hinweise",
    "anchor": "#wichtige-hinweise",
    "category": "Guides",
    "text": "Die Verbindung dient zum Lesen. Schreiben ist für jeden Ordner aus, bis du es einschaltest. Wenn du den Freigabe-Link in der Grünen Wolke deaktivierst oder er abläuft, endet der Zugriff über diesen Link."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "anchor": "",
    "category": "Guides",
    "text": "Über den MCP-Server kannst du Funktionen des Grünerators auch in anderen KI-Chats verwenden. Der externe Chat kann dann zum Beispiel Parteiprogramme durchsuchen oder – nach deiner Zustimmung – auf eigene Inhalte im Grünerator zugreifen. Das Model Context Protocol (MCP) ist ein offener Standard, über den KI-Anwendungen externe Werkzeuge und Datenquellen verwenden können."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "ChatGPT",
    "anchor": "#chatgpt",
    "category": "Guides",
    "text": "Eigene MCP-Verbindungen stehen in ChatGPT nicht in jedem Tarif zur Verfügung. In verwalteten Arbeitsbereichen muss eine administrierende Person den Entwicklermodus gegebenenfalls zuerst erlauben. Öffne in ChatGPT Settings → Apps → Advanced settings und aktiviere den Developer mode. Öffne anschließend Settings → Apps. In einem verwalteten Arbeitsbereich findest du die Verwaltung unter Workspace settings → Apps. Klicke auf Create app. Trage Grünerator als Namen und https://mcp.gruenerator.eu als MCP-Server-Adresse ein. Wähle OAuth, falls ChatGPT nach der Authentifizierung fragt. Lasse Client-ID und Client Secret leer. Speichere die Verbindung, melde dich beim Grünerator an und bestätige den Zugriff. Aktiviere die App im jeweiligen Chat über die Werkzeug- oder App-Auswahl. Die aktuell unterstützten Tarife und die genaue Verwaltung für Arbeitsbereiche beschreibt die offizielle ChatGPT-Anleitung."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Claude",
    "anchor": "#claude",
    "category": "Guides",
    "text": "Den Grünerator gibt es im offiziellen Verzeichnis von Claude, als Connector und als Plugin. Die Server-Adresse brauchst du dafür nicht."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Connector für claude.ai, Desktop und App",
    "anchor": "#connector-für-claudeai-desktop-und-app",
    "category": "Guides",
    "text": "Öffne in Claude Settings → Connectors und klicke auf Browse connectors. Suche nach Grünerator. Klicke auf Connect, melde dich beim Grünerator an und bestätige den Zugriff. Aktiviere den Grünerator im Chat unter Search and tools."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Mistral Le Chat",
    "anchor": "#mistral-le-chat",
    "category": "Guides",
    "text": "Öffne in Le Chat die Seite Connectors. Klicke auf + Add Connector und wähle Custom MCP Connector. Trage einen Namen und https://mcp.gruenerator.eu als Server-Adresse ein. Wähle OAuth, speichere und bestätige anschließend die Anmeldung beim Grünerator. Aktiviere den Konnektor im Chat, bevor du deine Anfrage sendest. In Organisationen benötigt das Anlegen eines eigenen Konnektors administrative Rechte. Die aktuellen Schritte dokumentiert Mistral."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Ohne Verzeichnis",
    "anchor": "#ohne-verzeichnis",
    "category": "Guides",
    "text": "Falls dein Konto keinen Zugriff auf das Verzeichnis hat, legst du die Verbindung selbst an: Öffne in Claude Settings → Connectors. Klicke auf Add custom connector. Trage Grünerator als Namen und https://mcp.gruenerator.eu als Server-Adresse ein. Speichere die Verbindung, melde dich beim Grünerator an und bestätige den Zugriff. Aktiviere den Grünerator im Chat unter Search and tools. Bei Team- und Enterprise-Konten muss eine administrierende Person den Connector zuerst für die Organisation freigeben. Details stehen in der offiziellen Claude-Anleitung."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "OpenWebUI",
    "anchor": "#openwebui",
    "category": "Guides",
    "text": "Für diese Schritte brauchst du Administrationsrechte in deiner OpenWebUI-Installation. Die Installation muss externe MCP-Server über Streamable HTTP unterstützen. Öffne Admin Settings → Integrations. Klicke unter External Tool Servers auf + Add Connection. Wähle MCP (Streamable HTTP). Trage Grünerator als Namen und https://mcp.gruenerator.eu als Server-Adresse ein. Wähle OAuth 2.1, speichere und bestätige die Anmeldung beim Grünerator. Aktiviere den Server anschließend in der Werkzeugauswahl des Chats. Die Menünamen können sich je nach installierter Version unterscheiden. Maßgeblich ist die OpenWebUI-Dokumentation."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Plugin für Claude Code und Cowork",
    "anchor": "#plugin-für-claude-code-und-cowork",
    "category": "Guides",
    "text": "Das Plugin bringt den Connector mit und dazu drei Arbeitsabläufe: belegt recherchieren, Inhalte erstellen und Notebook befragen. Öffne die Plugin-Seite des Grünerators und installiere es von dort."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Verbindung testen",
    "anchor": "#verbindung-testen",
    "category": "Guides",
    "text": "Bitte den externen Chat nach dem Verbinden zunächst um eine einfache Suche, zum Beispiel: Welche Positionen enthalten grüne Parteiprogramme zum Thema kommunale Wärmeplanung? Zeigt der Chat vor der Ausführung eine Werkzeugfreigabe, prüfe den genannten Grünerator-Zugriff und bestätige ihn. Ob und wann ein externer Chat ein Werkzeug automatisch auswählt, entscheidet die jeweilige Anwendung."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Was du brauchst",
    "anchor": "#was-du-brauchst",
    "category": "Guides",
    "text": "ein Grünerator-Konto ein Konto bei einem KI-Chat, der eigene MCP-Verbindungen unterstützt bei Arbeits- oder Organisationskonten gegebenenfalls die Freigabe einer administrierenden Person In Claude findest du den Grünerator im Verzeichnis (siehe Claude). Alle anderen Anwendungen verbinden sich über diese Server-Adresse: Ältere Anleitungen nennen zusätzlich /mcp oder /v2. Diese Adressen werden weiterhin weitergeleitet; für eine neue Verbindung genügt die Adresse oben."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Was kann ich danach fragen?",
    "anchor": "#was-kann-ich-danach-fragen",
    "category": "Guides",
    "text": "Der Guide Was kann ich den Grünerator-MCP-Server fragen? zeigt die verfügbaren Funktionen und Beispiele. Wenn du stattdessen externe Dienste im Grünerator-Chat verwenden möchtest, lies Wie richte ich Konnektoren für den Chat ein?."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Es öffnet sich keine Anmeldung: Prüfe, ob Pop-ups blockiert werden. Entferne die Verbindung bei Bedarf und lege sie neu an. Die Anwendung verlangt zwingend eine Client-ID: Prüfe zuerst, ob du wirklich eine benutzerdefinierte MCP-Verbindung mit OAuth anlegst. Manche Anwendungen oder ältere Versionen unterstützen die automatische Client-Registrierung noch nicht. Der Grünerator erscheint nicht im Chat: Aktiviere ihn in der App-, Konnektor- oder Werkzeugauswahl des aktuellen Chats. Das Einrichten allein aktiviert ihn nicht zwingend für jede Unterhaltung. Die Suche liefert keine passenden Treffer: Formuliere zuerst einen klaren Suchbegriff und nenne Deutschland oder Österreich, wenn der Länderkontext wichtig ist."
  },
  {
    "url": "/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden",
    "pageTitle": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?",
    "heading": "Wie die Anmeldung funktioniert",
    "anchor": "#wie-die-anmeldung-funktioniert",
    "category": "Guides",
    "text": "Nach dem Anlegen der Verbindung öffnet sich die Grünerator-Anmeldung. Anschließend bestätigst du auf einer Zustimmungsseite, worauf der KI-Chat zugreifen darf. Dein Grünerator-Passwort wird dabei nicht an den anderen Anbieter übermittelt. Wenn die Anwendung nach Client-ID oder Client Secret fragt, lasse diese Felder leer. Der Grünerator unterstützt die automatische Registrierung des Clients."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Wie richte ich Konnektoren für den Chat ein?",
    "anchor": "",
    "category": "Guides",
    "text": "Mit Konnektoren kann der Grünerator-Chat Werkzeuge externer Dienste verwenden – etwa eine Seite in Notion anlegen oder Daten aus einem verbundenen Dienst abrufen. Einen vollständigen Ablauf mit Videokonferenzen, Transkripten und Beispielaufträgen zeigt Von der Videokonferenz zum Protokoll: Sally mit dem Grünerator nutzen. Für Anmeldebögen und Umfragen lies Vom Chat zum Formular: Tally und Typeform mit dem Grünerator nutzen. Konnektoren sind derzeit experimentell. Verfügbarkeit, Anmeldung und Funktionsumfang können sich ändern."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "1. Dienst finden",
    "anchor": "#1-dienst-finden",
    "category": "Guides",
    "text": "Suche unter Dienste verbinden nach dem Namen. Du kannst die Liste zusätzlich über die Kategorien filtern. Das kuratierte Verzeichnis enthält aktuell Einträge."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "2. Verbindung starten",
    "anchor": "#2-verbindung-starten",
    "category": "Guides",
    "text": "Öffne den gewünschten Eintrag und klicke auf Verbinden. Der weitere Ablauf hängt vom Dienst ab: Bei OAuth öffnet sich ein Anmeldefenster des Anbieters. Melde dich dort an und bestätige den angezeigten Zugriff. Bei einem Token öffnet der Grünerator einen Dialog für den Zugangsschlüssel. Erstelle den Schlüssel beim jeweiligen Anbieter und füge ihn dort ein. Dienste ohne Anmeldung werden direkt verbunden. Wenn der Browser das Anmeldefenster nicht öffnet, erlaube Pop-ups für gruenerator.eu und versuche es erneut. Bleibt der Status nach einer erfolgreichen Anmeldung unverändert, klicke oben auf Aktualisieren. Manche OAuth-Anbieter verlangen eine eigene App-Registrierung. In diesem Fall zeigt der Grünerator zusätzliche Felder für Client-ID und Client Secret sowie die benötigte Weiterleitungsadresse an. Für die meisten Typeform-Konten wählst du Typeform. EU-gehostete Konten brauchen einen der beiden Typeform (EU …)-Einträge; die beiden EU-Endpunkte sind nicht austauschbar. Wenn du dein Rechenzentrum nicht kennst, frage den Typeform-Support bzw. deinen Customer Success Manager."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "3. Verbindung prüfen",
    "anchor": "#3-verbindung-prüfen",
    "category": "Guides",
    "text": "Nach dem Verbinden erscheint der Dienst im Bereich Verbunden. Klicke auf Testen. Der Grünerator fragt den Server ab und zeigt an, ob dessen Werkzeuge verfügbar sind."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "4. Dienst im Chat auswählen",
    "anchor": "#4-dienst-im-chat-auswählen",
    "category": "Guides",
    "text": "Erwähne den Dienst in der ersten Anfrage per @, zum Beispiel: Erstelle mit @tally ein Anmeldeformular für unser Sommerfest. Die Mention erscheint als Chip in deiner Nachricht. Bei einer direkt anschließenden Folgefrage kann der Chat den zuletzt gewählten Konnektor weiterverwenden. Erwähne ihn erneut, wenn du den Dienst wechselst oder die Auswahl eindeutig machen möchtest. Vor einem schreibenden oder anderweitig sensiblen Werkzeug kann der Chat deine Bestätigung verlangen. Prüfe die vorgeschlagene Aktion, bevor du sie erlaubst. Dauerhaft erteilte Freigaben kannst du in den Konnektor-Einstellungen unter Immer erlaubte Werkzeuge wieder entfernen; dieser Abschnitt erscheint erst, wenn eine solche Freigabe vorhanden ist."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Bereitgestellte Dienste verwenden",
    "anchor": "#bereitgestellte-dienste-verwenden",
    "category": "Guides",
    "text": "Diese Dienste benötigen keine eigene Anmeldung. Sie stehen wie jeder andere Dienst als Karte unter Dienste verbinden. Ein Klick auf Verbinden genügt, danach erscheint der Dienst unter Verbunden. Welche Einträge tatsächlich angezeigt werden, hängt von der aktuellen Bereitstellung ab. Der Schalter Aktiv entscheidet, ob der Chat einen Dienst verwenden darf. Mit Testen kannst du prüfen, ob dessen Werkzeuge erreichbar sind, und mit Entfernen trennst du den Dienst wieder — dann steht er wieder im Verzeichnis. Erwähne den gewünschten Dienst in deiner ersten Anfrage möglichst ausdrücklich mit @, zum Beispiel: Wie wird das Wetter am Samstag in Münster? Nutze @wetter. Ohne @ verwendet der Chat einen bereitgestellten Dienst nur, wenn du ihn angeheftet oder im selben Gespräch schon verwendet hast. Allein am Namen erkennt er ihn nicht — „Wetter\" oder „Gesetze\" kommen in vielen Anfragen vor, die gar keinen Dienst meinen."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Einen eigenen MCP-Server hinzufügen",
    "anchor": "#einen-eigenen-mcp-server-hinzufügen",
    "category": "Guides",
    "text": "Für einen Server außerhalb des Verzeichnisses öffnest du Eigenen MCP-Server hinzufügen und trägst Name sowie Server-URL ein. Der Grünerator versucht, die benötigte Anmeldung automatisch zu erkennen. Falls nötig, kannst du sie selbst auswählen: Keine, OAuth oder API-Token. Bei OAuth klickst du nach dem Hinzufügen auf Autorisieren und meldest dich beim Anbieter an. Bei einem API-Token fügst du den Zugangsschlüssel direkt im Dialog ein. Verbinde nur Server, deren Herkunft du kennst und denen du vertraust. Ist der Server im Verzeichnis vorhanden, nutze möglichst dessen Eintrag. Dort sind die Verbindungsdaten bereits hinterlegt und du erhältst bei Bedarf Hinweise zur App-Registrierung beim Anbieter."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Konnektoren öffnen",
    "anchor": "#konnektoren-öffnen",
    "category": "Guides",
    "text": "Klicke unten in der Seitenleiste auf deinen Account. Öffne Einstellungen. Wähle den Tab Konnektoren. Unter Verbunden stehen die Dienste, die du verbunden hast. Darunter findest du unter Dienste verbinden das Verzeichnis aller weiteren Konnektoren — auch die vom Grünerator bereitgestellten."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Neue oder geänderte Werkzeuge freigeben",
    "anchor": "#neue-oder-geänderte-werkzeuge-freigeben",
    "category": "Guides",
    "text": "Bei einem eigenen MCP-Server merkt sich der Grünerator, welche Werkzeuge er beim Verbinden angeboten hat. Bietet der Server später etwas anderes an, siehst du das in seiner Zeile unter Verbunden: Neue Werkzeuge bleiben ungenutzt, bis du sie freigibst. Die bisherigen Werkzeuge funktionieren weiter. Geänderte Werkzeug-Beschreibungen sperren den ganzen Server, bis du sie freigibst. Eine Werkzeug-Beschreibung ist eine Anweisung an die KI. Ändert ein Server sie unbemerkt, könnte er der KI darüber neue Anweisungen unterschieben. Der Chat zeigt dir die Änderung direkt im Gespräch, sobald du den Server ansprichst: eine Karte nennt die neuen oder geänderten Werkzeuge und bietet drei Antworten an: Ablehnen: Die Werkzeuge bekommen die Stufe Aus. Der Rest des Servers läuft weiter. Nur dieses Gespräch: Die Werkzeuge stehen in diesem Gespräch zur Verfügung, in anderen Gesprächen fragt der Chat erneut. Immer: Die Werkzeuge sind überall freigegeben. Die Antwort gilt ab deiner nächsten Nachricht. Dieselbe Entscheidung kannst du auch in den Einstellungen treffen: Prüfe die angezeigten Werkzeuge und klicke auf Werkzeuge freigeben."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Neue oder geänderte Werkzeuge freigeben",
    "anchor": "#neue-oder-geänderte-werkzeuge-freigeben",
    "category": "Guides",
    "text": "Willst du sie nicht nutzen, klicke auf Diese Werkzeuge abschalten: Sie bekommen die Stufe Aus, und der Rest des Servers läuft wieder. Hat sich die Beschreibung eines Werkzeugs geändert, das du auf Immer erlauben gestellt hattest, fragt der Chat nach der Freigabe wieder nach. Ab der nächsten Chat-Anfrage gilt der neue Stand. Dienste aus dem Verzeichnis und bereitgestellte Dienste prüft der Grünerator nicht auf diese Weise. Ihre Anbieter haben wir vorab ausgewählt. Das Entfernen löscht die im Grünerator gespeicherte Verbindung. Ob beim Anbieter zusätzlich eine erteilte Berechtigung besteht, hängt vom jeweiligen Dienst ab; diese kannst du bei Bedarf auch dort widerrufen. Ein Konnektor arbeitet mit den Berechtigungen, die du beim jeweiligen Anbieter bestätigst. Verbinde nur Dienste, denen du vertraust, und prüfe vor Änderungen die im Chat angezeigte Aktion."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Rückfrage vor jedem Aufruf",
    "anchor": "#rückfrage-vor-jedem-aufruf",
    "category": "Guides",
    "text": "Bevor der Chat ein Werkzeug eines verbundenen Dienstes ausführt, fragt er nach. Du siehst, welches Werkzeug mit welchen Übergabewerten laufen soll, und wählst: Einmal erlauben: Das Werkzeug läuft dieses eine Mal. Immer erlauben: Das Werkzeug läuft künftig ohne Rückfrage. Ablehnen: Das Werkzeug läuft nicht. Du kannst dazuschreiben, was stattdessen passieren soll; der Chat berücksichtigt das bei seinem nächsten Schritt. Antwortest du nicht innerhalb von 24 Stunden, läuft die Rückfrage ab. Stelle die Anfrage dann neu."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Verbindung verwalten",
    "anchor": "#verbindung-verwalten",
    "category": "Guides",
    "text": "Im Bereich Verbunden kannst du einen Dienst: mit dem Schalter Aktiv pausieren oder wieder aktivieren, mit Testen prüfen, oder mit Entfernen vom Grünerator trennen. Fehlt einem OAuth-Dienst die Berechtigung, steht er stattdessen im eigenen Bereich Autorisierung erforderlich. Klicke dort auf Autorisieren, um die Anmeldung abzuschließen oder erneut durchzuführen."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Was ist der Unterschied zur umgekehrten Verbindung?",
    "anchor": "#was-ist-der-unterschied-zur-umgekehrten-verbindung",
    "category": "Guides",
    "text": "Dieser Guide verbindet externe Dienste mit dem Grünerator-Chat. Wenn du den Grünerator stattdessen in ChatGPT, Claude, Le Chat oder OpenWebUI verwenden möchtest, lies Wie verbinde ich den Grünerator mit ChatGPT & Co.?."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Werkzeuge einzeln einstellen",
    "anchor": "#werkzeuge-einzeln-einstellen",
    "category": "Guides",
    "text": "Unter einem eigenen MCP-Server öffnest du Werkzeuge und legst für jedes Werkzeug eine Stufe fest: Aus: Der Chat bekommt das Werkzeug gar nicht erst angeboten. Nachfragen: Der Chat fragt vor jedem Aufruf (Voreinstellung). Immer erlauben: Das Werkzeug läuft ohne Rückfrage."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "anchor": "",
    "category": "Guides",
    "text": "Du hast den Grünerator mit deinem KI-Chat verbunden — aber was kannst du damit eigentlich alles machen? Hier erfährst du, welche Fähigkeiten dir zur Verfügung stehen und wie du sie am besten nutzt. Der Grünerator MCP-Server gibt deinem KI-Assistenten Zugriff auf grüne Parteiprogramme, Beschlüsse, Analysen und Social-Media-Beispiele — und auf deine eigenen Grünerator-Inhalte. Du kannst darin suchen, Inhalte filtern und fertige Texte in verschiedenen Formaten erstellen lassen. Beim Verbinden stimmst du einzelnen Bereichen zu — Suche, eigene Inhalte lesen, eigene Inhalte anlegen, Projekte, Medien. Werkzeuge, denen du nicht zugestimmt hast, tauchen gar nicht erst in der Liste auf; dein Assistent kann sie also weder benutzen noch versehentlich vorschlagen. ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Beispiele für Suchanfragen",
    "anchor": "#beispiele-für-suchanfragen",
    "category": "Guides",
    "text": "„Was steht im Grundsatzprogramm zum Klimaschutz?\" „Welche Position haben die Grünen zur Verkehrswende?\" „Finde Passagen zur Bildungspolitik im Regierungsprogramm 2025\" „Was sagen die österreichischen Grünen zu Migration?\""
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Bürger*innenanfragen",
    "anchor": "#bürgerinnenanfragen",
    "category": "Guides",
    "text": "Beantwortet Bürger*innenanfragen professionell und verständlich. Struktur: Respektvolle Begrüßung → Zusammenfassung der Anfrage → Sachliche Antwort mit Grüner Position → Weiterführende Infos → Freundlicher Abschluss. „Antworte auf: Warum seid ihr gegen den Ausbau der B-Straße?\" „Bürger*innenanfrage: Was tun die Grünen gegen steigende Mieten?\" „Antwort auf Beschwerde über fehlende Parkplätze\" ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Deine eigenen Inhalte",
    "anchor": "#deine-eigenen-inhalte",
    "category": "Guides",
    "text": "Weil die Verbindung an deinem Konto hängt, erreicht dein Assistent auch das, was im Grünerator dir gehört: Dokumente, Tabellen und Präsentationen, Boards und Aufgaben, Notebooks, Projekte und Medien — je nachdem, wozu du beim Verbinden zugestimmt hast. „Liste meine Notebooks auf\" „Was steht in meinem Wahlkampf-Notebook zur Verkehrswende?\" „Welche Aufgaben sind bei mir noch offen?\" „Leg mir ein Dokument mit einer Rede zum Thema X an\" Beim Notebook bekommst du eine belegte Antwort samt Quellenliste zurück. Die Suche im Parteikorpus liefert dagegen die gefundenen Textstellen und keine fertig formulierte Antwort — die schreibt dein KI-Assistent selbst daraus. Das ist der Unterschied zum Grünerator-Chat, der die Synthese übernimmt. Wolke-Ordner liest dein Assistent nur, wenn du es für den Ordner unter Einstellungen → Wolke & Grüne Tools in der Spalte KI-Apps eingeschaltet hast (so geht's). „Was liegt in meinem Wolke-Ordner Anträge?\" Steht der Ordner außerdem auf Lesen und ablegen, kann er dort auch ablegen und aufräumen: „Räum meinen Wolke-Ordner Presse nach Jahren auf.\" Aktionen, die etwas löschen oder nach außen sichtbar machen, fragen immer zuerst nach."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Deine eigenen Inhalte",
    "anchor": "#deine-eigenen-inhalte",
    "category": "Guides",
    "text": "Erst nach deinem Ja werden sie ausgeführt."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Ergebnisse filtern",
    "anchor": "#ergebnisse-filtern",
    "category": "Guides",
    "text": "Du kannst die Suchergebnisse nach Kategorien einschränken. Sag der KI einfach, wonach du filtern möchtest: „Zeig mir nur Praxishilfen im KommunalWiki zum Thema Haushalt\" „Europa-Analysen der Böll-Stiftung\" „Nur Fachtexte der Bundestagsfraktion zur Energiewende\" Die KI fragt automatisch die verfügbaren Filterwerte ab, bevor sie filtert. Du musst dir also keine exakten Werte merken — beschreib einfach, was du suchst. ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Für Landesverbände",
    "anchor": "#für-landesverbände",
    "category": "Guides",
    "text": "Partner-Zugänge mit einem freigeschalteten Landesverband bekommen zusätzlich die Werkzeuge notebookslist, notebookssearch und notebooksgetfilters — der Zugriff auf den Quellenbestand des jeweiligen Landesverbands. ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Kommunalpolitik (Anträge & Anfragen)",
    "anchor": "#kommunalpolitik-anträge--anfragen",
    "category": "Guides",
    "text": "Der Kommunalpolitik-Assistent erstellt formal korrekte kommunalpolitische Dokumente und berät bei der Gremienarbeit — in drei Modi: Entwurf (Dokumente schreiben), Diskussion/Beratung und Bewertung (z. B. Feedback zu Haushalten). Kann erstellen: Anträge — Beschlussvorschläge für kommunale Gremien Kleine Anfragen — Faktensammlung, präzise Fragen an die Verwaltung Große Anfragen — Themen auf die Tagesordnung setzen, Debatte anstoßen Haushaltsanträge, Resolutionen und Redebeiträge „Erstelle einen Antrag für mehr Straßenbäume in der Innenstadt\" „Schreibe eine Kleine Anfrage zum Stand der Radwegeplanung\" „Formuliere eine Große Anfrage zur Wohnungspolitik\" ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Landesverbände",
    "anchor": "#landesverbände",
    "category": "Guides",
    "text": "Zusätzlich kannst du gezielt in Dokumenten einzelner Landesverbände suchen. Diese werden bei einer normalen Landessuche nicht automatisch mitdurchsucht — du musst den Landesverband explizit nennen. Beispielfragen: „Was sagen die Grünen Hessen zum Thema Verkehr?\" · „Wahlprogramm der Grünen Brandenburg zu Bildung\" · „Grüne Bayern Position zur Wirtschaft\" Du kannst auch nach demselben Thema in verschiedenen Sammlungen suchen lassen, z.B.: „Vergleiche die Position von Deutschland und Österreich zum Thema Mobilität.\" Die KI sucht dann automatisch in beiden Sammlungen."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Öffentlichkeitsarbeit & Social Media",
    "anchor": "#öffentlichkeitsarbeit--social-media",
    "category": "Guides",
    "text": "Erstellt plattformgerechte Inhalte für Pressemitteilungen, Instagram, Facebook, X, LinkedIn und Reel-Skripte, jeweils in passender Länge. Aktionsideen fragst du einfach direkt an. „Schreibe eine Pressemitteilung zum neuen Radverkehrskonzept\" „Erstelle einen Instagram-Post zur Verkehrswende\" „Schreibe ein Reel-Skript über bezahlbares Wohnen\" ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Reden",
    "anchor": "#reden",
    "category": "Guides",
    "text": "Schreibt politische Reden mit Struktur, Rhetorik und Redehinweisen. Enthält immer: 2–3 Einstiegsideen für die Eröffnung 2–3 Kernargumente 2–3 Ideen für einen starken Schluss Rednerhinweise (Pausen, Betonung) „Schreibe eine 5-Minuten-Rede für die Klimademo\" „Rede zur Eröffnung unseres Sommerfests\" „Begrüßungsrede für den Kreisparteitag\" ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Social-Media-Beispiele finden",
    "anchor": "#social-media-beispiele-finden",
    "category": "Guides",
    "text": "Brauchst du Inspiration für deinen nächsten Post? Der Server hat eine Sammlung erfolgreicher Social-Media-Beiträge der Grünen: „Zeig mir Instagram-Posts zum Thema Klimaschutz\" „Erfolgreiche Facebook-Beiträge aus Österreich\" „Social-Media-Beispiele zur Bildungspolitik\" Du kannst nach Plattform (Instagram, Facebook) und Land (Deutschland, Österreich) filtern. ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Spezialisierte Assistenten (Prompts)",
    "anchor": "#spezialisierte-assistenten-prompts",
    "category": "Guides",
    "text": "Das Herzstück für die Inhaltserstellung: Der MCP-Server bietet über 30 spezialisierte KI-Assistenten, die jeweils für eine bestimmte Textform optimiert sind. Jeder Assistent kennt den richtigen Ton, die passende Struktur und die formalen Anforderungen. Die wichtigsten stellen wir hier vor. In Claude kannst du Prompts direkt über die Prompt-Auswahl aktivieren. In anderen Clients beschreibe einfach, was du brauchst — die KI wählt den passenden Assistenten automatisch."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Suche in grünen Dokumenten",
    "anchor": "#suche-in-grünen-dokumenten",
    "category": "Guides",
    "text": "Die Kernfunktion des MCP-Servers ist die semantische Suche über grüne Parteiprogramme und politische Inhalte. Du kannst einfach Fragen stellen oder nach Themen suchen — die KI versteht auch Zusammenhänge, nicht nur exakte Stichwörter."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Suchmodi",
    "anchor": "#suchmodi",
    "category": "Guides",
    "text": "Die Suche kennt die Modi Hybrid, Text und Semantisch. Du musst den Modus normalerweise nicht angeben: der Standard Hybrid liefert die besten Ergebnisse. Für exakte Begriffe, Paragrafen oder Zahlen hilft der Textmodus. ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Tipps für bessere Ergebnisse",
    "anchor": "#tipps-für-bessere-ergebnisse",
    "category": "Guides",
    "text": "Sei spezifisch: „Klimaschutz im Grundsatzprogramm\" liefert bessere Ergebnisse als nur „Klimaschutz\". Nenne die Sammlung: Wenn du weißt, wo du suchen willst, sag es: „Suche im KommunalWiki nach Haushaltsfragen\". Nutze die Assistenten: Für Texterstellung sind die spezialisierten Prompts deutlich besser als eine generische Anfrage. Filtere gezielt: „Nur Praxishilfen\" oder „nur Europa-Analysen\" schränkt die Ergebnisse sinnvoll ein. Keine Ergebnisse? Versuche es mit einfacheren Stichwörtern, einem anderen Suchmodus oder einer anderen Sammlung."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Universeller Textassistent",
    "anchor": "#universeller-textassistent",
    "category": "Guides",
    "text": "Für alle Textformen, die nicht in eine spezielle Kategorie fallen. Kann erstellen: Blogbeiträge, Newsletter, Flyer-Texte, Grußworte, Einladungen, Website-Inhalte, offene Briefe, Stellungnahmen und mehr. „Schreibe einen Newsletter-Text zu unserer Klimaschutz-Initiative\" „Erstelle eine Einladung zur Mitgliederversammlung am 15. März\" „Verfasse einen Blogbeitrag über die Verkehrswende in unserer Stadt\" ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Wahlprogramm",
    "anchor": "#wahlprogramm",
    "category": "Guides",
    "text": "Erstellt strukturierte Wahlprogramm-Kapitel mit konkreten Forderungen. Struktur: Einleitung → 3–4 Unterkapitel mit beschreibenden Überschriften → jeweils 2–3 Absätze mit konkreten Forderungen. „Kapitel zum Thema Klimaschutz für unser Kommunalwahlprogramm\" „Abschnitt zu Bildung und Betreuung\" „Wahlprogramm-Kapitel zur Verkehrswende\" ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Weitere Assistenten",
    "anchor": "#weitere-assistenten",
    "category": "Guides",
    "text": "Darüber hinaus gibt es u. a. Assistenten für Sharepics, Leichte Sprache, Dokumente, Tabellen, Präsentationen und Boards, für Bundestag und Abgeordnetenwatch (Parlamentsrecherche) sowie Landesverbands-Varianten der Pressemitteilungs- und Bürger*innenanfragen-Assistenten (z. B. Berlin, Hessen, Bayern, Österreich) — sie schreiben im Stil und mit dem Wissen des jeweiligen Landesverbands. ---"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie verbinde ich den Grünerator mit ChatGPT & Co.?"
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Welche Sammlungen gibt es?",
    "anchor": "#welche-sammlungen-gibt-es",
    "category": "Guides",
    "text": "Der Server durchsucht verschiedene Dokumentensammlungen — überregionale Sammlungen und Landesverbände. Beispielfragen: „Was steht im Grundsatzprogramm zu X?\" · „Bundestags-Position zu X\" · „Wie macht man X in der Kommune?\" · „Wie hat Abgeordnete*r X bei Y abgestimmt?\""
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "anchor": "",
    "category": "Guides",
    "text": "Die Sitzung ist vorbei – aber das Protokoll und die Aufgabenliste fehlen noch? Sally übernimmt die Aufzeichnung und Transkription. Im Grünerator verarbeitest du die Gesprächsinhalte weiter, etwa zu einem Ergebnisprotokoll, einem Briefing für den nächsten Termin oder einem Textentwurf. Dieser Guide zeigt den Weg über den Sally-Konnektor im Grünerator-Chat. Du verbindest beide Dienste einmalig und rufst anschließend gezielt die benötigten Gesprächsinhalte ab. Konnektoren sind derzeit experimentell. Anmeldung, verfügbare Werkzeuge und Oberfläche können sich ändern."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "1. Die Videokonferenz in Sally transkribieren",
    "anchor": "#1-die-videokonferenz-in-sally-transkribieren",
    "category": "Guides",
    "text": "Wähle in Sally einen passenden Aufnahmeweg: Mit Kalenderanbindung: Sally kann geplanten Online-Meetings automatisch beitreten. Für einen einzelnen Termin: Über Sally einladen lädst du Sally zum Meeting ein. Bei vorhandener Aufnahme: Über Datei hochladen übergibst du eine Audio- oder Videodatei zur Verarbeitung. Die Aufnahme richtest du in Sally ein. Die einzelnen Wege beschreibt Sally unter Meetings aufzeichnen. Warte anschließend, bis das Transkript in Sally vorliegt. Prüfe besonders Namen, Fachbegriffe, Zahlen und die Zuordnung der Sprecherinnen. Korrekturen am Ausgangstext verbessern auch das spätere Protokoll. Hilfe bietet Transkripte in Sally."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "2. Sally mit dem Grünerator verbinden",
    "anchor": "#2-sally-mit-dem-grünerator-verbinden",
    "category": "Guides",
    "text": "Öffne im Grünerator dein Account-Menü → Konnektoren. Du erreichst denselben Bereich über Einstellungen → Konnektoren. Suche unter Dienste verbinden nach Sally. Klicke auf Verbinden. Melde dich im Sally-Fenster an und prüfe die angefragte Freigabe. Achte bei mehreren Sally-Unternehmenskonten darauf, welches Konto du freigibst. Prüfe danach im Grünerator unter Verbunden, ob Sally Aktiv ist. Klicke auf Testen. Bei erfolgreicher Verbindung zeigt der Grünerator die verfügbaren Werkzeuge an. Die Anzahl kann sich ändern. Ist Sally bereits verbunden, kannst du direkt mit dem Test beginnen. Der Verbindungstest prüft die Erreichbarkeit der Werkzeuge. Ob eine bestimmte Aufzeichnung abrufbar ist, zeigt erst die gezielte Anfrage im Chat. Für diesen Weg musst du keinen Schlüssel kopieren. Weitere Grundlagen findest du unter Konnektoren einrichten."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "3. Das richtige Gespräch auswählen",
    "anchor": "#3-das-richtige-gespräch-auswählen",
    "category": "Guides",
    "text": "Öffne einen neuen Grünerator-Chat. Tippe @sally und wähle Sally aus den Vorschlägen, sodass die Mention als Chip erscheint. Grenze die Suche ein, statt sofort alle Gespräche abrufen zu lassen. Suche mit @sally nach dem Meeting „Planung Sommerfest“ vom 20. Oktober 2026. Zeige mir zunächst nur die passenden Termine mit Datum und Titel. Rufe noch keine vollständigen Transkripte ab. Dieser Screenshot zeigt die Auswahl und einen Anfrageentwurf. Die Suche wurde für das Bild nicht abgeschickt; es wurden keine echten Meetings abgerufen. Alle Beispiele in diesem Guide sind fiktiv. Ersetze Titel, Datum und Thema durch deine Angaben. Bei mehreren Treffern legst du zuerst fest, welches Gespräch gemeint ist. Verwende den zweiten Treffer. Hole die Zusammenfassung und das Transkript dieser Aufzeichnung. Erstelle ein Ergebnisprotokoll mit den Abschnitten Beschlüsse, offene Fragen und nächste Schritte. Trenne beschlossene Punkte von bloßen Vorschlägen. Ergänze zu wichtigen Aussagen Zeitstempel, soweit die Quelle sie enthält. Erfinde keine Angaben. Prüfe die Werkzeuganfragen im Chat, bevor du sie freigibst."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "3. Das richtige Gespräch auswählen",
    "anchor": "#3-das-richtige-gespräch-auswählen",
    "category": "Guides",
    "text": "Die im Screenshot sichtbaren Werkzeuge umfassen neben Such- und Abruffunktionen auch Aktionen zum Ändern von Daten. Für ein Protokoll brauchst du zunächst nur die passenden Such- und Lesewerkzeuge; kontrolliere daher die konkrete Aktion und ihre Übergabewerte."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "4. Aus dem Transkript Arbeitsmaterial machen",
    "anchor": "#4-aus-dem-transkript-arbeitsmaterial-machen",
    "category": "Guides",
    "text": "Gib dem Grünerator ein klares Ausgabeformat und Regeln für fehlende Angaben. Diese Folgeaufträge bauen auf dem ausgewählten Gespräch auf:"
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Alternative: Einen Sally-Schlüssel verwenden",
    "anchor": "#alternative-einen-sally-schlüssel-verwenden",
    "category": "Guides",
    "text": "Falls die Anmeldung nicht funktioniert oder du gezielt einen Schlüssel verwenden möchtest, bietet der Sally-Eintrag im Grünerator oder API-Key an. Öffne in Sally Einstellungen → Integrationen → MCP. Wähle im Bereich Sally MCP den Button Token erstellen. Der benachbarte Reiter Personal Access Token ist ein anderer Bereich. Gib einen erkennbaren Namen ein, etwa Grünerator, und lege bei Bedarf ein Ablaufdatum fest. Klicke auf Erstellen und kopiere den einmalig angezeigten Token. Öffne im Grünerator beim Sally-Eintrag oder API-Key, füge den vollständigen Token in API-Token einfügen ein und klicke auf Verbinden. In dieses Feld gehört nur der Token, ohne den Zusatz Bearer. Bewahre den Schlüssel wie ein Passwort auf und füge ihn ausschließlich in das dafür vorgesehene Verbindungsfeld ein. Für die Screenshots wurde kein neuer Schlüssel erstellt. Sally beschreibt die Anmeldung und Token-Verwaltung im allgemeinen MCP-Setup."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Aufgabenliste für die Nachbereitung",
    "anchor": "#aufgabenliste-für-die-nachbereitung",
    "category": "Guides",
    "text": "Erstelle aus diesem Gespräch eine Tabelle mit Aufgabe, verantwortlicher Person, Frist und Belegstelle. Übernimm nur ausdrücklich vereinbarte Aufgaben. Wenn Person oder Frist fehlen, schreibe „nicht festgelegt“. Lege noch keine Aufgaben in einem externen Dienst an."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Beispiel: Vom Transkript zum Ergebnisprotokoll",
    "anchor": "#beispiel-vom-transkript-zum-ergebnisprotokoll",
    "category": "Guides",
    "text": "So kann das Ergebnis im Grünerator-Chat aussehen: Für dieses Beispiel wurde der folgende erfundene Text direkt im Chat eingegeben. Es zeigt die Weiterverarbeitung, keinen Abruf eines echten Sally-Meetings. Der Auftrag dazu lautete: „Erstelle daraus ein kurzes Ergebnisprotokoll mit Beschlüssen, Aufgaben und offenen Fragen. Erfinde keine Fristen oder Beschlüsse.“ Im Ergebnis bleibt der Infostand eine offene Frage; der Chat macht aus der Idee keinen Beschluss."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Briefing für den Folgetermin",
    "anchor": "#briefing-für-den-folgetermin",
    "category": "Guides",
    "text": "Erstelle ein kurzes Briefing für die nächste Besprechung: bisherige Beschlüsse, offene Fragen und Punkte, zu denen wir eine Entscheidung brauchen. Kennzeichne deine Empfehlungen als Vorschläge und trenne sie von Aussagen aus dem Gespräch."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Textentwurf aus besprochenen Inhalten",
    "anchor": "#textentwurf-aus-besprochenen-inhalten",
    "category": "Guides",
    "text": "Entwirf aus den besprochenen Ergebnissen einen kurzen Bericht für unsere Mitglieder. Verwende keine persönlichen Wortbeiträge oder internen Konflikte. Markiere Aussagen, deren Freigabe oder sachliche Prüfung noch fehlt. Gib nur einen Entwurf aus. Kontrolliere vor der Weitergabe besonders Beschlüsse, Zuständigkeiten und Fristen anhand des Transkripts. Ein gut formulierter Text ist noch kein freigegebenes Protokoll. Wörtliche Zitate solltest du zusätzlich mit der Aufnahme abgleichen."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Was du brauchst",
    "anchor": "#was-du-brauchst",
    "category": "Guides",
    "text": "Ein Grünerator-Konto und ein Sally-Konto. Zugriff auf die gewünschte Aufzeichnung in Sally. Eine Freigabe für Sally MCP in eurem Sally-Unternehmenskonto; bei Bedarf hilft eure Administration. Eine mit den Beteiligten abgestimmte Aufzeichnung und Weiterverarbeitung. Klärt vorab, welche Gesprächsinhalte in Sally und im Grünerator verarbeitet werden dürfen."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Meeting aufnehmen und auswerten zeigt den Weg ohne Sally, direkt im Grünerator (Testphase). Konnektoren einrichten erklärt Verbindung, Werkzeugfreigaben und Verwaltung im Grünerator. Sally: Allgemeines MCP-Setup beschreibt die Einrichtung auf Sally-Seite. Grünerator mit ChatGPT & Co. verbinden beschreibt den umgekehrten Weg: Grünerator-Funktionen in einem anderen KI-Chat verwenden. Oberflächen und Sally-Verbindung am 26. Oktober 2026 geprüft. Die Screenshots zeigen Einrichtung, Konnektorstatus und gekennzeichnete fiktive Chat-Beispiele; persönliche Kontodaten, echte Meetinginhalte und vorhandene Schlüssel sind nicht abgebildet."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Sally ist verbunden, wird im Chat aber nicht genutzt: Prüfe Aktiv und wähle Sally ausdrücklich über die @-Vorschläge aus. Die Anmeldung öffnet sich nicht: Erlaube Pop-ups für den Grünerator und starte Verbinden erneut. Der Token wird abgelehnt: Prüfe Vollständigkeit und Ablaufdatum. Verwende den Token aus Integrationen → MCP ohne Bearer im Grünerator-Feld. „Token erstellen“ fehlt oder Sally MCP ist deaktiviert: Lass die Freigabe im Sally-Unternehmenskonto durch eure Administration prüfen. Das Gespräch wird nicht gefunden: Prüfe Titel, Zeitraum, Unternehmenskonto und deinen Zugriff direkt in Sally. Suche zunächst nach wenigen markanten Stichwörtern. Die Zusammenfassung lässt einen wichtigen Punkt aus: Bitte ausdrücklich um Prüfung des Transkripts und um eine Belegstelle."
  },
  {
    "url": "/docs/guides/videos",
    "pageTitle": "Videoguides",
    "heading": "Videoguides",
    "anchor": "",
    "category": "Guides",
    "text": "Jedes Video dauert etwa eine Minute und zeigt eine Funktion am echten Bildschirm. Die Videos haben eingeblendete Untertitel, die Stimme ist mit Grünerator Voice KI-generiert. Zum Guide Zum Guide Zum Guide Zum Guide Zum Guide Zum Guide Zum Guide"
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Wie vertone ich einen Text?",
    "anchor": "",
    "category": "Guides",
    "text": "Mit Grünerator Voice verwandelst du Text in eine Audiodatei. Du kannst damit eine Vorlesefassung, eine Ansage für den Anrufbeantworter oder eine Audiodeskription erstellen. Am Ende kannst du das Ergebnis anhören, herunterladen oder per Link teilen."
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Damit die Aufnahme natürlich klingt",
    "anchor": "#damit-die-aufnahme-natürlich-klingt",
    "category": "Guides",
    "text": "Schreibe fürs Ohr. Kurze Sätze und klare Übergänge lassen sich leichter verstehen als verschachtelte Schriftsprache. Schreibe Abkürzungen aus. Aus „OV“, „z. B.“ oder einer Webadresse entsteht sonst nicht immer die gewünschte Aussprache. Prüfe Eigennamen besonders sorgfältig. Bei ungewöhnlichen Namen kann eine lautnahe Schreibweise helfen. Höre das Ergebnis danach noch einmal vollständig an. Nutze Pausen gezielt. Eine Pause zwischen Begrüßung, Information und Kontaktmöglichkeit macht besonders Anrufbeantworter-Ansagen verständlicher. Kontrolliere KI-Entwürfe. Der Entwurfsassistent hilft beim Formulieren, kennt aber nicht automatisch eure tatsächlichen Erreichbarkeiten oder Kontaktdaten."
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Voice öffnen. Öffne im Bereich Arbeiten unter Mehr Produktivität mit dem Grünerator die Kachel Vertonen & transkribieren. Direkt erreichbar ist das Werkzeug auch unter /voice. Text einfügen und für das Hören prüfen. Trage in das Textfeld den Text ein, der gesprochen werden soll. Voice liest grundsätzlich das vor, was dort steht. Schreibe deshalb Abkürzungen aus und entferne Links, Fußnoten oder Zeichen, die nicht mitgesprochen werden sollen. Wenn du noch keinen fertigen Text hast, klicke unter dem Textfeld auf „Text mit KI entwerfen“ (auf dem Handy das Funkel-Symbol). Je nach Aufnahmeart fragt der Grünerator nach den nötigen Angaben und setzt anschließend einen Entwurf in das Textfeld. Der Entwurf wird noch nicht vertont: Lies ihn vollständig durch und korrigiere Namen, Telefonnummern, Uhrzeiten und Aussprache. Liegt der Text schon als Datei vor, etwa ein Antrag oder eine Pressemitteilung, klicke auf „Datei einfügen“ (auf dem Handy das Dokument-Symbol) und wähle eine PDF- oder Word-Datei (DOCX). Der Text landet an der Stelle des Cursors."
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Seitenzahlen, am Zeilenende getrennte Wörter und Zeilenumbrüche aus dem Layout räumt Voice dabei auf; Kopf- und Fußzeilen, Fußnoten und Tabellen prüfst du selbst. Ist die Datei länger als das, was ins Textfeld passt, fügt Voice nur den Anfang ein und sagt dir, wie viel fehlt. Pausen setzen. Setze den Cursor an die gewünschte Stelle und klicke auf „Pause einfügen“ (auf dem Handy das Pause-Symbol). Im Text erscheint [Pause]; in der fertigen Aufnahme dauert diese Pause eine halbe Sekunde. Für eine längere Pause kannst du die Schaltfläche mehrfach verwenden. Einstellungen prüfen. Unter dem Textfeld steht in einer Zeile, was gerade eingestellt ist, zum Beispiel „Vorlesefassung · Männlich 1 · Normal“. Klicke darauf, um die Einstellungen aufzuklappen (auf dem Handy öffnen sie sich von unten): Art der Aufnahme: Vorlesefassung macht aus einem geschriebenen Text eine Hörfassung und ist voreingestellt. Anrufbeantworter erstellt eine Ansage für ein Büro, eine Ortsgruppe oder ein Abgeordnetenbüro. Audiodeskription beschreibt ein Sharepic, Plakat oder Video für Menschen, die es nicht sehen. Die Art ändert die Hinweise im Textfeld und die erlaubte Textlänge."
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Stimme: Mit dem Lautsprecher neben der Auswahl hörst du eine Probe. Tempo: „Langsam“, „Normal“ oder „Schnell“. Neben der Schaltfläche „Vertonen“ zeigt Voice während des Schreibens die ungefähr erwartete Audiodauer an. Audio erzeugen. Klicke auf „Vertonen“ und warte, bis die Aufnahme fertig ist. Längere Vorlesefassungen teilt Voice automatisch in mehrere Abschnitte und setzt sie wieder zu einer Datei zusammen. Ergebnis prüfen und verwenden. Spiele die Aufnahme zuerst direkt im Browser ab. Über „Herunterladen“ wählst du das passende Format: MP3 eignet sich für Messenger, Websites und Podcasts. Telefon-WAV ist für Telefonanlagen wie Fritz!Box, Asterisk und 3CX vorbereitet. Mit „Link kopieren“ teilst du eine abspielbare Version. Das Ergebnis wird außerdem automatisch in der Mediathek gespeichert; über „Zuletzt vertont“ findest du es später wieder. Änderst du danach Text oder Einstellungen, weist Voice darauf hin — mit „Neu vertonen“ entsteht eine aktualisierte Datei."
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Aus deinem Notebook einen Podcast erstellen Barrierefreiheit — Inhalte für möglichst viele Menschen zugänglich machen Deine Daten im Grünerator — wie der Grünerator mit Inhalten und Daten umgeht"
  },
  {
    "url": "/docs/guides/weitere-tools/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "„Vertonen“ ist ausgegraut? Das Textfeld ist leer oder eine Aufnahme wird bereits erzeugt. Der Text wird an einer Stelle falsch gesprochen? Ändere die Schreibweise im Textfeld und erzeuge eine neue Aufnahme. Satzzeichen und ausgeschriebene Begriffe helfen bei Betonung und Aussprache. „Datei einfügen“ klappt nicht? Unterstützt werden PDF und DOCX mit höchstens 20 Seiten. Eine ODT-Datei speicherst du vorher als PDF oder DOCX. Der Text ist zu lang? Beachte den Zeichenzähler unter dem Textfeld. Die Vorlesefassung erlaubt bis zu 24.576 Zeichen; Anrufbeantworter und Audiodeskription haben niedrigere, in der Oberfläche angezeigte Grenzen. Das Tagesbudget ist aufgebraucht? Voice zeigt nach einer Aufnahme die verbleibenden Bäume an. Neue Vertonungen sind wieder möglich, sobald das tägliche Budget zurückgesetzt wurde. Der Download schlägt fehl? Die Aufnahme bleibt in der Mediathek gespeichert. Öffne „Zuletzt vertont“ und versuche den Download dort erneut."
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Wie übersetze ich Texte und Dokumente?",
    "anchor": "",
    "category": "Guides",
    "text": "Der Übersetzer überträgt eingegebenen Text oder eine vollständige Datei mit DeepL in eine andere Sprache. Das Grünen-Glossar wird automatisch verwendet, wenn für das gewählte Sprachpaar eines hinterlegt ist."
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Ein vollständiges Dokument übersetzen",
    "anchor": "#ein-vollständiges-dokument-übersetzen",
    "category": "Guides",
    "text": "Wechsle oben zum Bereich „Dokument“. Klicke auf „Datei auswählen oder hierher ziehen“ oder ziehe die Datei in das Upload-Feld. Unterstützt werden unter anderem Word-, PowerPoint-, Excel-, PDF-, Text-, HTML-, Untertitel- und Bilddateien; die vollständige Liste steht direkt unter dem Feld. Die Datei darf höchstens 30 MB groß sein. Wähle Ausgangssprache und Zielsprache. Wenn für die Zielsprache ein Grünen-Glossar vorhanden ist, musst du die Ausgangssprache ausdrücklich auswählen. „Automatisch erkennen“ ist dann deaktiviert und die Oberfläche erklärt den Grund. Bei einer PDF-Datei kannst du zusätzlich „Als bearbeitbare Word-Datei (.docx) ausgeben“ auswählen. Ohne diese Option bleibt das Ausgabeformat eine PDF. Klicke auf „Dokument übersetzen“. Die Seite zeigt den Fortschritt und gegebenenfalls die geschätzte Restzeit an. Sobald „Fertig“ erscheint, klicke auf „Herunterladen“. Der Dateiname wird automatisch für die übersetzte Fassung angepasst. Dokumente werden von DeepL mit mindestens 50.000 Zeichen abgerechnet. Der Übersetzer zeigt dein verbleibendes tägliches Baum-Budget direkt auf der Seite an; 20.000 Zeichen entsprechen einem Baum."
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Einen Text übersetzen",
    "anchor": "#einen-text-übersetzen",
    "category": "Guides",
    "text": "Übersetzer öffnen. Öffne im Bereich Arbeiten unter Weitere den Eintrag Übersetzer. Direkt erreichbar ist das Werkzeug auch unter /uebersetzer. Der Bereich „Text“ ist beim Öffnen bereits ausgewählt. Sprachen wählen. Links unter „Von“ legst du die Ausgangssprache fest. In den meisten Fällen kannst du „Automatisch erkennen“ ausgewählt lassen. Rechts unter „Nach“ wählst du die gewünschte Zielsprache. Häufig verwendete Sprachen stehen direkt in der Leiste; über den Pfeil öffnest du die vollständige Liste. Wenn die Zielsprache verschiedene Anreden unterstützt, erscheint rechts ein Regler-Symbol mit dem Namen „Anrede“. Dort kannst du „Standard“, „Förmlich (Sie)“ oder „Vertraut (du)“ wählen. Text eingeben oder einfügen. Schreibe den Ausgangstext in das linke Feld. Bei Texten mit höchstens 2.000 Zeichen beginnt die Übersetzung automatisch, sobald du kurz nicht mehr tippst. Du musst keine Schaltfläche drücken. Lange Texte bewusst starten. Hat der Text mehr als 2.000 Zeichen, erscheint der Hinweis „Langer Text — auf Knopfdruck übersetzen.“ Klicke dann auf „Übersetzen“. Insgesamt sind bis zu 50.000 Zeichen möglich. Ergebnis prüfen und kopieren. Die Übersetzung erscheint rechts."
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Einen Text übersetzen",
    "anchor": "#einen-text-übersetzen",
    "category": "Guides",
    "text": "Bei automatischer Erkennung wird darunter die erkannte Ausgangssprache angezeigt. Dort siehst du auch, ob das Grünen-Glossar angewendet wurde. Klicke auf „Kopieren“, um die Übersetzung in die Zwischenablage zu übernehmen. Mit der Schaltfläche „Sprachen tauschen“ kannst du Ausgangs- und Zielsprache wechseln. Wenn die Ausgangssprache automatisch erkannt wird, ist die Schaltfläche verfügbar, sobald die erste Übersetzung fertig ist."
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Gute Übersetzungen prüfen",
    "anchor": "#gute-übersetzungen-prüfen",
    "category": "Guides",
    "text": "Namen, Zahlen und Links kontrollieren. Sie sollten in der Übersetzung unverändert oder passend formatiert sein. Anrede bewusst festlegen. „Sie“ und „du“ prägen den ganzen Text. Prüfe trotzdem, ob die Übersetzung durchgängig zur Zielgruppe passt. Fachbegriffe nicht blind übernehmen. Der Hinweis „Grünen-Glossar angewendet“ bestätigt, dass hinterlegte Begriffe verwendet wurden. Er ersetzt nicht die inhaltliche Schlussprüfung. Layout von Dokumenten ansehen. Öffne die heruntergeladene Datei und kontrolliere Seitenumbrüche, Tabellen, Textfelder und Schriftgrößen. Übersetzter Text kann länger oder kürzer als das Original sein. Besonders wichtige Inhalte gegenlesen lassen. Bei rechtlichen, finanziellen oder öffentlich sensiblen Texten sollte eine sprachkundige Person die Fassung freigeben."
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie bearbeite ich ein Dokument? — übersetzten Text im Workplace weiterbearbeiten Deine Daten im Grünerator — wie der Grünerator mit Inhalten und Daten umgeht"
  },
  {
    "url": "/docs/guides/weitere-tools/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Es erscheint keine Übersetzung? Warte nach dem Tippen einen kurzen Moment. Bei mehr als 2.000 Zeichen musst du „Übersetzen“ anklicken. „Dokument übersetzen“ ist ausgegraut? Prüfe, ob eine unterstützte Datei gewählt ist und ob Ausgangs- und Zielsprache vollständig festgelegt sind. Für ein Glossar kann eine ausdrücklich gewählte Ausgangssprache nötig sein. Die Datei wird abgelehnt? Prüfe Dateiendung und Größe. Zulässige Formate und die Grenze von 30 MB stehen unter dem Upload-Feld. Das Tagesbudget ist aufgebraucht? Die Seite zeigt die verbleibenden Bäume an. Neue Übersetzungen sind wieder möglich, sobald das tägliche Budget zurückgesetzt wurde. Der Download schlägt fehl? Klicke nach der Fehlermeldung erneut auf „Herunterladen“. Das fertige Ergebnis bleibt für einen weiteren Versuch verfügbar."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-03-gruugo",
    "pageTitle": "März 2025: Kennst du schon Gruugo?",
    "heading": "März 2025: Kennst du schon Gruugo?",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter März 2025 --- Zugegeben, der Betreff klingt wie aus dem letzten Jahrhundert, hat es aber in sich. Denn: Das Grünerator-Universum hat Zuwachs bekommen. Darf ich vorstellen? Gruugo."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-03-gruugo",
    "pageTitle": "März 2025: Kennst du schon Gruugo?",
    "heading": "Neue Grünerator KI-Suche",
    "anchor": "#neue-grünerator-ki-suche",
    "category": "Archiv",
    "text": "Politik wird immer komplexer. Neue Rahmenbedingungen, neue Gesetze, neue Fachbegriffe und dann noch diese komplexen Verwaltungsvorlagen. Wenn man politisch etwas verändern will, braucht man viel Hintergrundwissen. Manche von uns wünschen sich eine*n Assistent*in, der*die uns dabei etwas Arbeit abnimmt. Ich habe eine neue KI-Suche programmiert, die ich Gruugo taufe, eine Kombination aus Google und „Baby Yoda\" aus The Mandalorian. Gruugo funktioniert von der Funktion her wie Google. Mit dem Unterschied, dass man nicht nur Suchergebnisse bekommt, sondern eine von der KI kuratierte Zusammenfassung des Inhalts."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-03-gruugo",
    "pageTitle": "März 2025: Kennst du schon Gruugo?",
    "heading": "Noch in der Beta, bald live",
    "anchor": "#noch-in-der-beta-bald-live",
    "category": "Archiv",
    "text": "Ich passe die Beta-Seite derzeit so an, dass wir sie zeitnah auf den „großen\" Grünerator bringen können. Daher habe ich die Sharepic-Features ausgeblendet, da wir diese hinter das Grüne Netz ziehen wollen. Dafür befinden wir uns in Gesprächen mit dem Bundesverband. Ich wäre dir sehr dankbar, wenn du die neuen Funktionen testest und mir Feedback an meine E-Mail sendest: info@moritz-waechter.de. Oder antworte einfach auf diese Mail. Du kannst diesen Newsletter gerne in deinem Orts- oder Kreisverband weiterleiten. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-03-gruugo",
    "pageTitle": "März 2025: Kennst du schon Gruugo?",
    "heading": "Qualität der Ergebnisse meistens gut",
    "anchor": "#qualität-der-ergebnisse-meistens-gut",
    "category": "Archiv",
    "text": "Ich habe die Suche selbst häufig getestet und bekam häufig gute Ergebnisse mit sehr seriösen Quellen wie der Böll-Stiftung. Was noch nicht so gut klappte, sind sehr lokale und/oder sehr aktuelle Informationen. Wenn du also nach Entscheidungen suchst, die du vor wenigen Wochen im Rat getroffen hast und die maximal in der Lokalpresse gelaufen sind, ist es eher unwahrscheinlich, dass du mit Gruugo fündig wirst."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-03-gruugo",
    "pageTitle": "März 2025: Kennst du schon Gruugo?",
    "heading": "So funktioniert's",
    "anchor": "#so-funktionierts",
    "category": "Archiv",
    "text": "Hinter Gruugo steckt eine speziell für KI-Sprachmodelle entwickelte Suchmaschine. Diese kuratiert die Suchergebnisse anhand eines Scoring-Systems und gibt uns die zugehörigen Seiten in Volltext aus. Unser KI-Sprachmodell liest diese durch und fasst sie zusammen. Zusätzlich kuratiert die KI die zugesendeten Quellen und erstellt für sechs von ihnen Zusammenfassungen, die unter dem Text erscheinen. Gruugo ersetzt die menschliche Recherche nicht, sondern ergänzt sie. Gruugo liefert eine Ersteinschätzung und kuratierte Quellen dazu, die zum Weiterlesen anregen. Denn: KI kann Fehler machen, so auch Gruugo. Nach der KI-Recherche müssen wir sie also immer überprüfen."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-03-gruugo",
    "pageTitle": "März 2025: Kennst du schon Gruugo?",
    "heading": "Test: Antragsgenerator mit KI-Suche",
    "anchor": "#test-antragsgenerator-mit-ki-suche",
    "category": "Archiv",
    "text": "Ich habe außerdem als Test den Antragsgenerator mit einer Websuch-Funktion ausgestattet. Schaltet man sie ein, versucht der Antragsgenerator zu den eingegebenen Inhalten im Netz zu recherchieren und den Antrag damit zu präzisieren. Das klappt bisher unterschiedlich gut."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-05-testlabor",
    "pageTitle": "Mai 2025: Komm ins Testlabor!",
    "heading": "Mai 2025: Komm ins Testlabor!",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter Mai 2025 --- Alles neu macht der Mai? Für den Grünerator gilt das zumindest ein bisschen. Eine Reihe von neuen Features ist unterwegs, die den Grünerator grundsätzlich ändern. Um diese zu testen, möchte ich in Zukunft anders arbeiten: Im Labor!"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-05-testlabor",
    "pageTitle": "Mai 2025: Komm ins Testlabor!",
    "heading": "Neues Labor",
    "anchor": "#neues-labor",
    "category": "Archiv",
    "text": "Der Start des Reel-Grünerators verlief nicht ganz wie erhofft. Die Arbeit mit verschiedenen Video-Codecs und Formaten ist komplexer als erwartet. Inzwischen funktioniert er jedoch relativ stabil und kann Videos bis zu 500 MB verarbeiten. Die gute Nachricht: Noch in diesem Jahr wird sich der Grünerator grundlegend verändern und an dich anpassen. Künftig kann man Profile für sich und seine Gremien anlegen und den Grünerator damit personalisieren. Und noch viel mehr. Zum Testen dieser Funktionen brauche ich eine Testgruppe, die diese zuerst im Labor ausprobiert. Dafür habe ich eine Signal-Gruppe eingerichtet: Du ... bist technisch einigermaßen versiert und scheust dich nicht, die Entwicklerkonsole zu öffnen? hast gelegentlich ein paar Minuten Zeit, um neue Features zu testen? bist ein bisschen KI-affin? Dann komm in die Gruppe! Du kannst diesen Newsletter gerne in deinem Orts- oder Kreisverband weiterleiten. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Oktober 2025: Grünerator Reimagined",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter Oktober 2025 --- Tausende Seiten an Anträgen, Pressemitteilungen & Co werden jeden Monat mit dem Grünerator grüneriert. Und er kann jetzt noch mehr: Er sieht besser aus, kann Sharepics kreieren, deine Bilder verändern und für mehr Barrierefreiheit sorgen."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Erstelle Sharepics mit KI",
    "anchor": "#erstelle-sharepics-mit-ki",
    "category": "Archiv",
    "text": "Mit dem neuen Update erstellst du professionelle Sharepics für Social Media in wenigen Sekunden. Gib einfach dein Thema ein, und die KI liefert dir einen fertig gestalteten Vorschlag. Der Grünerator kann derzeit 3 Typen von Sharepics grünerieren: Normale Sharepics (drei Balken), Zitat-Sharepics (mit und ohne Bild) sowie Info-Posts. Gerade für diejenigen, die nicht fit mit Bildbearbeitung sind oder mal keine Idee haben, eine gute Alternative. Besonders gut gefallen mir die Zitat-Sharepics mit und ohne Bild. Achte bei Bildern darauf, dass diese passend zugeschnitten sind. Du kannst dir auch eine Auswahl an Sharepics automatisiert über den Presse-/Social Grünerator erstellen. Dafür musst du dich vorher einloggen. Dann erscheint im Formate-Dropdown die Option Sharepic. Wähle „Automatisch\" oder eine gewünschte Variante und bekomme automatisiert Sharepics erstellt, die du mit Klick auf den Edit-Button bearbeiten kannst."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Für mehr Barrierefreiheit",
    "anchor": "#für-mehr-barrierefreiheit",
    "category": "Archiv",
    "text": "Barrierefreiheit im Netz wird immer wichtiger, bleibt aber gleichzeitig für viele Ehrenamtliche schwer umzusetzen. Der Grünerator hilft dabei auf zwei Wegen: Alt-Texte und Leichte Sprache. Alt-Texte sind Textbeschreibungen für Bilder. Sie dienen dazu, dass Menschen mit Sehbehinderungen, die Screenreader nutzen, verstehen können, was auf einem Bild zu sehen ist. Leichte Sprache ist eine vereinfachte Form der deutschen Sprache. Sie verwendet kurze Sätze, einfache Wörter, verzichtet auf Fremdwörter und Fachbegriffe und nutzt eine klare Struktur. Leichte Sprache hilft zum Beispiel Menschen mit Behinderungen, Lernschwierigkeiten, kognitiven Einschränkungen oder Deutsch als Fremdsprache. Tipp: Nimm zunächst kurze Texte wie Präambeln oder Vorstellungen von Personen und gehe schrittweise vor. Beides kannst du im neuen Grünerator für Barrierefreiheit erstellen. Bei Grünerator Imagine und dem Sharepic-Grünerator gibt es außerdem direkt Buttons, die automatisiert Alt-Texte grünerieren. Die Texte sind nicht immer perfekt, aber schon nah an den Vorgaben."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Neue, überarbeitete Grüneratoren",
    "anchor": "#neue-überarbeitete-grüneratoren",
    "category": "Archiv",
    "text": "Die Grüneratoren selbst haben ein massives Upgrade erhalten, unter anderem eine komplett überarbeitete Benutzeroberfläche. Im Grünerator für Anträge können nun auch kleine und große Anfragen erstellt werden. Für Abgeordnetenbüros und Fraktionen gibt es nun den Grünerator für Bürger*innenanfragen im Universal-Grünerator. Mit den neuen drei Icons in jedem Grünerator kannst du Webergebnisse oder Dateien in deine Texte einfügen. Außerdem kannst du mit dem „Privacy Mode\" erstmalig deutsche, von der Netzbegrünung gehostete KI-Server nutzen. Die sichere Alternative zu ChatGPT! Du kannst dich nun mit deinem Grünen Login einloggen. Klicke dazu oben rechts auf das Mensch-Icon. Das kann ich dir dringend empfehlen! Tust du dies, merkt sich der Grünerator deine letzten Gliederungen und Namen und kann diese jederzeit wieder einfügen. Außerdem kannst du dann den neuen, wunderschönen Editor verwenden und deinen Text per Chat korrigieren. Kein Markieren mehr notwendig. Auch der Export wurde verbessert. Grünerierte Texte kannst du unter anderem in die Textbegrünung teilen oder direkt als Word-Datei (docx) herunterladen."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Profil & Custom Grüneratoren",
    "anchor": "#profil--custom-grüneratoren",
    "category": "Archiv",
    "text": "Klicke auf das Mensch-Icon oben rechts, logge dich mit deinem Partei-Account („Grünes Netz Login\") ein und erstelle ein individuelles Profil mit einem eigenen Roboter. Du kannst dann Anweisungen für Grüneratoren hinterlegen, die du häufig verwendest, etwa den Namen der Bürgermeisterin oder bestimmte Anpassungen für Pressemitteilungen. Experimentell: Verbinde die Wolke und lese Dateien aus oder exportiere grünerierte Texte direkt in einen Wolke-Ordner. Neu im Labor: Erstelle aus jedem beliebigen Prompt einen Grünerator. Mit Custom Grüneratoren kannst du jede Textart als „Grünerator\" erstellen, der genau so aussieht wie die bekannten Grüneratoren — nur mit deinen Anweisungen. Du kannst dir dein eigenes Eingabeformular für deine Arbeit bauen oder eine Kampagne erstellen, und diese mit allen Parteimitgliedern teilen. Links der Custom Grüneratoren sind öffentlich. Zukünftig können wir damit KI-assistierte Kampagnen in die gesamte Partei ausrollen — ohne teure Agenturen. Gehe zum Testen in dein Profil und wähle das Labor aus."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Sicher, Europäisch, Grün",
    "anchor": "#sicher-europäisch-grün",
    "category": "Archiv",
    "text": "Alle deine Daten werden auf deutschen Servern der Netzbegrünung gespeichert und niemals an Dritte weitergegeben. Alle KI-Anfragen gehen auf europäische Server, Hauptanbieter ist Mistral aus Frankreich. Der Grünerator setzt auf führende Anbieter mit EU-Sitz, teilweise aus Deutschland, um die europäische Unabhängigkeit zu stärken. Grünerierungen werden niemals zum KI-Training verwendet und nach DSGVO-Standards verarbeitet. Also: Mit dem Grünerator bist du auf der richtigen Seite. Aber Achtung, der Grünerator wurde ehrenamtlich erstellt. In den kommenden Wochen können vermehrt Fehler bis hin zu Abstürzen auftreten. Nutze bitte so gut es geht den Support-Chat. Alternativ kannst du auf diese E-Mail antworten. Ich freue mich über jede noch so kleine Fehlermeldung, die hilft, den Grünerator zu verbessern. Zugegeben, das war viel Theorie. Probiere den Grünerator am besten einfach aus! Du kannst diesen Newsletter gerne in deinem Orts- oder Kreisverband weiterleiten. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Stark verbesserter Reel-Grünerator",
    "anchor": "#stark-verbesserter-reel-grünerator",
    "category": "Archiv",
    "text": "Der Reel-Grünerator erstellt Untertitel jetzt endlich so, wie du sie haben willst: Kurz, mit verschiedenen Designs und ohne Qualitätsverlust. Außerdem werden deine Daten jetzt ausschließlich in Europa verarbeitet. Wenn du bisher keine so wirklich gute und schnelle Alternative zum Untertiteln von Reels und TikToks gefunden hast, probiere den neuen Reel-Grünerator aus."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-10-reimagined",
    "pageTitle": "Oktober 2025: Grünerator Reimagined",
    "heading": "Verändere Bilder. Und die Welt.",
    "anchor": "#verändere-bilder-und-die-welt",
    "category": "Archiv",
    "text": "Mit Grünerator Imagine kannst du die Welt so grünerieren, wie sie sein sollte: Mit mehr Radwegen, mehr Grün, mehr Lebensfreude. Nimm ein Bild aus deiner Straße oder einem grauen Platz in deiner Kommune, wähle die gewünschte Veränderung aus und zeig der Welt, wie deine Heimat auch aussehen könnte. Imagine macht es möglich! Du hast eine andere Idee? Wähle in Imagine den Universal-Modus aus und verändere, was immer du willst. Aber Vorsicht! KI-Bilder müssen gekennzeichnet werden. Hast du ein Bild mit Imagine verändert, klicke einfach auf den KI-Label Button und erstelle einen KI-Hinweis direkt auf dem Bild. Klingt kompliziert? Probier es einfach aus!"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-12-weihnachtszeit",
    "pageTitle": "Dezember 2025: Grünerator zur Weihnachtszeit",
    "heading": "Dezember 2025: Grünerator zur Weihnachtszeit",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter Dezember 2025 --- Hast du schon alle Weihnachtsgeschenke besorgt? Im privaten Stress kann es schnell mal untergehen, Weihnachtsgrüße für deinen Orts- oder Kreisverband zu erstellen. Aber keine Sorge: Dafür gibt's den Grünerator."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-12-weihnachtszeit",
    "pageTitle": "Dezember 2025: Grünerator zur Weihnachtszeit",
    "heading": "Neues Reel-Studio",
    "anchor": "#neues-reel-studio",
    "category": "Archiv",
    "text": "Das Interface zur Erstellung der Reels wurde überarbeitet und ist nun deutlich einfacher. Beim Abspielen von Videos wird automatisch das entsprechende Untertitel-Segment markiert, so dass du deine Untertitel innerhalb weniger Sekunden grünerieren kannst. Außerdem werden die letzten 20 Reels nun automatisch im neuen Grünerator Reel-Studio gespeichert. So kannst du Fehler jederzeit beheben. Mit der neuen Teilen-Funktion (experimentell) im Reel-Studio kannst du dein Reel als Datei mit anderen teilen. Sinnvoll zum Beispiel, wenn du Reels für deine*n Abgeordnete*n untertitelst oder jemand anderes die Social-Media-Kanäle betreut. Kein Qualitätsverlust über Signal, kein WeTransfer mehr notwendig. Bei Fragen oder Problemen wende dich gerne jederzeit an den Support-Chat. Du kannst diesen Newsletter gerne in deinem Orts- oder Kreisverband weiterleiten. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2025-12-weihnachtszeit",
    "pageTitle": "Dezember 2025: Grünerator zur Weihnachtszeit",
    "heading": "Weihnachts-Grünerator",
    "anchor": "#weihnachts-grünerator",
    "category": "Archiv",
    "text": "Mit dem neuen Weihnachts-Grünerator gibt es eine einfache Möglichkeit, sich ein schönes Weihnachts-Sharepic zu erstellen. Der Grünerator erstellt ein 5-zeiliges Weihnachtsgedicht passend zu deinem Heimatort. Du kannst zwischen 6 Hintergründen wählen, bei Bedarf einen Instagram-Beitragstext erstellen und entweder das Bild herunterladen oder eine Canva-Vorlage aufrufen. Die Erstellung dauert nur wenige Sekunden. Die Grünerierung der Bilder nutzt einen speziellen Grünerator-Algorithmus, der klimaschonend auf unseren Servern arbeitet. Der Gruß-Text ist religionsneutral und kann bei Bedarf angepasst werden. Der Kampagnen-Grünerator kann jede beliebige Kampagne dieser Art umsetzen, auch für Landtags-, Kommunalwahlen & Co. Interesse, dies in deinem Landesverband zu verwenden? Schreib einfach eine E-Mail!"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-01-jahr-der-daten",
    "pageTitle": "Januar 2026: Jahr der Daten",
    "heading": "Januar 2026: Jahr der Daten",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter Januar 2026 --- Was hast du dir dieses Jahr vorgenommen? Mehr Sport, mehr Zeit für die Familie oder einfach weniger Stress? Für den Grünerator soll das kommende Jahr entscheidend werden. Und beginnt direkt besonders: Der Grünerator ist jetzt auch in Österreich verfügbar! Nun können knapp 200.000 Mitglieder aus zwei Ländern grüne, europäische KI verwenden. Außerdem arbeitet der Grünerator nun ausschließlich mit Anbieter*innen aus Europa. Mit jeder Grünerierung stärkst du damit die europäische Unabhängigkeit! Doch das war es noch lange nicht. Denn 2026 wollen wir eine der größten politischen Datenbanken Europas aufbauen. Das Jahr der Daten."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-01-jahr-der-daten",
    "pageTitle": "Januar 2026: Jahr der Daten",
    "heading": "Jetzt brauche ich dich",
    "anchor": "#jetzt-brauche-ich-dich",
    "category": "Archiv",
    "text": "Im Laufe des Jahres wird es eine Reihe von Beta-Tests geben, um die neuen Grünerator-Anwendungen sowie weitere Features zu prüfen. Wir wollen diese Tests strukturiert angehen und brauchen Feedback aus der Praxis – von dir. Außerdem wende ich mich in den kommenden Monaten nach und nach an die einzelnen Landesverbände, um den Plan für den Grünerator vorzustellen. Denn: Der Grünerator ist nach wie vor ein Freizeit-Projekt, wächst aber weiter. Und das wollen wir auf Dauer besser machen. Wenn du als Mitarbeiter*in einer Landesgeschäftsstelle, einer Landtagsfraktion oder eines Bundestagsbüros Interesse an einem gemeinsamen Gespräch hast, antworte gerne auf diese E-Mail. Bei Fragen oder Problemen wende dich gerne jederzeit an den Support-Chat. Du kannst diesen Newsletter gerne in deinem Orts- oder Kreisverband weiterleiten. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-01-jahr-der-daten",
    "pageTitle": "Januar 2026: Jahr der Daten",
    "heading": "Warum so schnell?",
    "anchor": "#warum-so-schnell",
    "category": "Archiv",
    "text": "Die Demokratie wird weltweit angegriffen – von innen und außen. Will sie wehrhafter werden, muss sie schneller werden. Ich erinnere mich noch, wie wir bei den Grünen über TikTok gesprochen haben. Zurecht bemängelten wir Datenschutz, den Einfluss Chinas, Teile des Gesellschaftsbildes. Und dann? Fand TikTok ohne uns statt. Bei KI darf uns das nicht nochmal passieren. Das heißt nicht, dass wir KI blind verwenden – die Gefahr von KI-Bloat, der massive CO2-Ausstoß sind real. Aber während wir über das Wie diskutieren, brauchen wir die technischen Rahmenbedingungen, dann auch ins Machen zu kommen. Ich glaube, dass wir das schaffen können."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-01-jahr-der-daten",
    "pageTitle": "Januar 2026: Jahr der Daten",
    "heading": "Was heißt das?",
    "anchor": "#was-heißt-das",
    "category": "Archiv",
    "text": "KI ist nur so gut wie die Daten, mit denen sie gefüttert wird. Je besseren Kontext wir einem Sprachmodell geben, desto besser die Ergebnisse. Und das Gute ist: An den Inhalten mangelt es uns nicht. Auf den Webseiten des Bundesverbandes, der Landesverbände und der Fraktionen finden sich allerhand Informationen, die öffentlich verfügbar sind. Um diese für eine KI wie den Grünerator oder ChatGPT verfügbar zu machen, muss man die in ein bestimmtes Format bringen. Dann kann sich die KI zielgenau die Informationen raussuchen, die sie braucht. Und das wollen wir machen – in einem Jahr. Das Jahr der Daten."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-01-jahr-der-daten",
    "pageTitle": "Januar 2026: Jahr der Daten",
    "heading": "Wie machen wir das?",
    "anchor": "#wie-machen-wir-das",
    "category": "Archiv",
    "text": "Ich will für verschiedene Organisationen sogenannte „Notebooks\" erstellen. Notebooks speisen sich aus öffentlichen Daten: Ganze Webseiten von Fraktionen und Landesverbänden, Grünen Wikis, Beschlüssen etc. Jedes Notebook kann individuell durch den Grünerator abgerufen werden. Dafür habe ich ein neues Interface geschaffen, das aus den Dokumenten zitiert. Du kannst also ganz genau nachprüfen, ob das auch wirklich stimmt, was die KI erzählt. Zukünftig können wir alles Wissen unserer Partei per Klick verfügbar machen. Was haben wir auf der BDK beschlossen? Was steht im Wahlprogramm der Grünen in Schleswig-Holstein? Wie mache ich meine Heimatstadt zur Schwammstadt? Frag einfach den Grünerator. Wir schaffen dafür eine einheitliche Datenbank von maschinenlesbaren Daten aus öffentlichen Quellen unserer Partei. Diese liegen sicher bei der Netzbegrünung ab. Man kann sie dann über verschiedene Wege abrufen: Der Grünerator selbst soll im Laufe dieses Jahres Apps für alle Plattformen erhalten. Außerdem sollt ihr die Datenbank des Grünerators auch mit ChatGPT, Claude und Co verbinden können – über einen sogenannten „MCP-Server\"."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-01-jahr-der-daten",
    "pageTitle": "Januar 2026: Jahr der Daten",
    "heading": "Wie machen wir das?",
    "anchor": "#wie-machen-wir-das",
    "category": "Archiv",
    "text": "Die Datenbank ist über die Netzbegrünung zudem öffentlich, es können also weitere Projekte auf dieser Datenbank aufbauen."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-03-ki-chat-launch",
    "pageTitle": "März 2026: Grünerator Chat",
    "heading": "März 2026: Grünerator Chat",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter März 2026 --- Während du das hier liest, befinden sich die USA und Israel mit dem Iran in einer militärischen Auseinandersetzung. Eigentlich ist das kein Grund für einen Grünerator-Newsletter. Doch es gibt etwas, worüber wir reden müssen: KI-Systeme, etwa Claude von Anthropic, halfen bei der Vorbereitung der Angriffe. Immer mehr Menschen wünschen sich daher Alternativen. Ich ziehe daher den Launch eines Features vor. Dazu später mehr."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-03-ki-chat-launch",
    "pageTitle": "März 2026: Grünerator Chat",
    "heading": "Bug-Fixes und mehr",
    "anchor": "#bug-fixes-und-mehr",
    "category": "Archiv",
    "text": "Neben neuen Features wurde eine Reihe von Fehlern behoben: Fehler, die das Erstellen von Accounts unmöglich machten oder nach dem Login wieder das Login-Fenster zeigten. Reels wurden teils merkwürdig gedreht. Grünerierte Texte wurden unabsichtlich gespeichert und wiederverwendet. Dadurch wurden neue Texte teils sehr komisch. Zudem ist der Grünerator auf einen neuen Server umgezogen. Die Erstellung von Reels ist jetzt ca. doppelt so schnell und fühlt sich richtig gut an. Außerdem werden Texte nun gestreamt und erscheinen je nach Modell fast sofort. Probier es gerne aus! Bei Fragen oder Problemen wende dich gerne jederzeit an den Support-Chat (Deutschland) oder an das Helpdesk (Österreich). Du kannst diesen Newsletter gerne in deinem Orts- oder Kreisverband versenden. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-03-ki-chat-launch",
    "pageTitle": "März 2026: Grünerator Chat",
    "heading": "Darf ich vorstellen? Chat!",
    "anchor": "#darf-ich-vorstellen-chat",
    "category": "Archiv",
    "text": "Deshalb veröffentliche ich heute den Grünerator Chat. Ein vollständiger KI-Chat — vergleichbar mit ChatGPT oder Claude — aber ausschließlich auf unseren europäischen Servern, ohne militärische Verträge, ohne Überwachung, ohne dass deine Daten zum Training verwendet werden. Was kann der Chat? Spezialisierte Assistenten für Anträge, Pressemitteilungen, Social Media, Reden und mehr — tippe dafür / im Eingabefeld. In der Regel erkennt der Grünerator diese aber automatisch. Grüne Quellen durchsuchen: Landesverbände, die ein Notebook gekauft haben, können mit @ (z.B. @Thueringen) direkt mit ihren Dokumenten chatten und damit z.B. Bürger*innenanfragen beantworten. Websuche für aktuelle Nachrichten und Fakten. Dateien hochladen — PDFs und Bilder als Kontext nutzen (experimentell). Quellenangaben mit Zitaten, die du nachprüfen kannst. Alles in einer Oberfläche, die du von ChatGPT kennst — nur grüner. Aber Achtung: Das Chat-Feature ist in der Beta-Phase. Es kann zu Fehlern kommen. Zudem braucht die UI hier und da noch Feinschliff. Bitte sichere wichtige Texte außerhalb des Grünerators, etwa indem du sie als Docx herunterlädst."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-03-ki-chat-launch",
    "pageTitle": "März 2026: Grünerator Chat",
    "heading": "Darf ich vorstellen? Chat!",
    "anchor": "#darf-ich-vorstellen-chat",
    "category": "Archiv",
    "text": "Ich habe mich dazu entschieden, den Launch vorzuziehen, um ihn anhand deines Feedbacks zu verbessern. Bitte gib Feedback und berichte Fehler, die du findest. Ich will den Chat schnellstmöglich zu einer echten Alternative ausbauen. Eines meiner Lieblings-Features ist etwas versteckt: Grünerierst du dir einen neuen Text mit den bekannten Grüneratoren, kannst du auf die drei Punkte klicken und dann „Im Chat besprechen\" auswählen. Dann gibt dir der Grünerator Chat direkt Feedback zu deinem Text und ihr könnt ihn gemeinsam bearbeiten. Eine ausführliche Anleitung mit allen Assistenten, Quellen und Werkzeugen findest du in der Chat-Dokumentation."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-03-ki-chat-launch",
    "pageTitle": "März 2026: Grünerator Chat",
    "heading": "Hintergrund: Was ist passiert?",
    "anchor": "#hintergrund-was-ist-passiert",
    "category": "Archiv",
    "text": "Das Pentagon — von der Trump-Regierung in „Department of War\" umbenannt — hat Rahmenverträge mit KI-Anbietern wie Anthropic, OpenAI, Google und xAI geschlossen. Ziel: KI in Waffenentwicklung, Geheimdienstarbeit und Gefechtsführung einzusetzen. Als Anthropic sich weigerte, seine roten Linien gegen autonome Waffen und Massenüberwachung aufzugeben, drohte das Pentagon, das Unternehmen als „Lieferkettenrisiko\" einzustufen — eine Kategorie, die sonst feindlichen Staaten vorbehalten ist. Und setzt dies nun um. OpenAI – die Firma hinter ChatGPT – sprang ein. OpenAI-Chef Sam Altman unterschrieb einen Deal, der dem Militär Zugang zu OpenAIs Modellen auf geheimen Netzen gewährt. Die roten Linien? Stehen im Vertrag. Ob sie durchgesetzt werden? Offen. Altman bezeichnete das Abkommen später als überhastet. Da war das Kind aber schon in den Brunnen gefallen. Und dann nutzten die USA KI-Systeme (ironischerweise von Anthropic) für den Angriff auf den Iran. Für was genau, dafür gibt es in US-Medien Vermutungen."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-03-ki-chat-launch",
    "pageTitle": "März 2026: Grünerator Chat",
    "heading": "Hintergrund: Was ist passiert?",
    "anchor": "#hintergrund-was-ist-passiert",
    "category": "Archiv",
    "text": "Hunderte Mitarbeitende bei Google DeepMind und OpenAI haben in offenen Briefen dieselben roten Linien wie Anthropic gefordert: Nein zu Massenüberwachung, Nein zu autonomen Waffen ohne menschliche Kontrolle."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "April 2026: Das große Work-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter April 2026 --- Wir müssen alle mehr arbeiten, heißt es. Wie es selten heißt: Wir müssen effizienter arbeiten. Aber warum eigentlich nicht? Mit einem KI-assistierten Arbeitsplatz können wir schneller und effizienter werden, ohne den Menschen zu ersetzen. Dafür veröffentliche ich heute das Work-Update. Der neue Grünerator Workplace ist präzise für Vorstandsarbeit, Kreis- und Landesgeschäftsstellen sowie kleine Abgeordnetenbüros erstellt worden. Ich habe versucht, die Workflows beim Erstellen von Pressemitteilungen, Social-Media-Posts und Anträgen so gut es geht nachzuempfinden."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "Chats: Klimaneutral und mehr",
    "anchor": "#chats-klimaneutral-und-mehr",
    "category": "Archiv",
    "text": "Ab sofort nutzen wir für den Grünerator-Chat und alle Notebooks ausschließlich Server mit erneuerbaren Energien und ohne Wasserkühlung. Dadurch sind alle Texte und Prozesse klimaneutral. Der Grünerator-Chat kann nun Boards und Dokumente erstellen und auslesen – das ist für mich der (zukünftige) Gamechanger. Ein möglicher Workflow könnte so aussehen: Person A erstellt mit dem Grünerator eine Pressemitteilung. Daraus wird ein Dokument generiert, das mithilfe der KI-Assistenz finalisiert wird. Das Dokument wird als Link oder über eine Gruppe an Person B weitergeleitet. Person B nutzt das Dokument (z. B. durch Zitieren mit @docs im Chat), um Social-Media-Posts zu erstellen, und fügt diese ins Dokument ein. Anschließend kann das Dokument mit einer Personengruppe C (z. B. einem Vorstand) geteilt werden, die Kommentare hinterlässt. All diese Funktionen befinden sich noch in einer sehr frühen Phase, und ich konnte viele Aspekte noch nicht ausführlich testen. Daher wird der komplette Workflow noch etwas Zeit benötigen. Aber genau so stelle ich mir die zukünftige Arbeit mit dem Grünerator vor."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "Grünerator Boards – Grünes Trello",
    "anchor": "#grünerator-boards--grünes-trello",
    "category": "Archiv",
    "text": "Womit ich nie so wirklich warm wurde, sind Trello-Boards. Da sie jedoch sehr beliebt sind, habe ich mir überlegt, wie man sie intelligent in den Grünerator integrieren kann. Herausgekommen sind die neuen Grünerator Boards. Sie funktionieren exakt wie jene Trello-Boards, sehen dabei jedoch großartig aus und können mit der Grünerator-KI erstellt werden. In den Boards können neben Kommentaren auch Dokumente aus Grünerator Docs zugeordnet werden. Außerdem arbeiten die Boards kollaborativ – dazu gleich mehr."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "Grünerator Docs – Grünes Google Docs",
    "anchor": "#grünerator-docs--grünes-google-docs",
    "category": "Archiv",
    "text": "Ich muss zugeben: Ich bin großer Fan von Google Docs. Die Einfachheit, gemeinsam mit anderen an Dokumenten zu arbeiten, fand ich immer großartig. Aber für Parteizwecke ein Google-Programm zu verwenden? Schwierig. Dafür veröffentliche ich endlich ein Feature, an dem ich schon länger arbeite: Grünerator Docs. Grünerator Docs ist ein KI-assistierter Dokumenteneditor, der ähnlich funktioniert wie Notion oder WordPress. Das Design ist clean und arbeitsfokussiert. Ihr könnt verschiedene Dokumententypen erstellen, von abhakbaren To-Do-Listen über Terminpläne bis hin zu Anträgen und Pressemitteilungen. Diese können anschließend geteilt werden, entweder nur für Parteimitglieder (hinter Login) oder öffentlich. Das Teilen von Dokumenten war relativ kompliziert zu programmieren; sollten hier Fehler auftreten, meldet euch gern! Docs basiert auf einer Open-Source-Software, die unter anderem von der deutschen und französischen Regierung getragen wird. Grünerator und Europa – das passt einfach."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "Gruppen und kollaboratives Arbeiten",
    "anchor": "#gruppen-und-kollaboratives-arbeiten",
    "category": "Archiv",
    "text": "Erstmals ermöglicht der Grünerator nun gemeinsames Arbeiten. Dafür starte ich ein neues Feature: Gruppen. Diese funktionieren einladungsbasiert und dienen als zentraler Content-Hub für die Zusammenarbeit in eurer Geschäftsstelle, eurem Vorstand oder eurem Social-Media-Team. In Gruppen können Boards, Dokumente, Grüneratoren, Notebooks und Links geteilt sowie Boards und Dokumente gemeinsam bearbeitet werden. Aktuell können nur Admins Inhalte in Gruppen einpflegen – das ist zunächst so gewollt, ich passe es aber ggf. später an. Meiner Meinung nach kann dies ein echter Meilenstein für die gemeinsame, KI-assistierte Arbeit werden. Allerdings braucht es noch etwas Zeit, da kollaborative Features extrem schwer zu testen und zu debuggen sind. Dafür brauche ich jetzt deine Hilfe! Dort habe ich einige Dokumente und Boards hinterlegt, die du austesten kannst. Melde dich gern, wenn du dabei sein möchtest."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "Lieber schlecht kopiert als gut selbst gemacht",
    "anchor": "#lieber-schlecht-kopiert-als-gut-selbst-gemacht",
    "category": "Archiv",
    "text": "Dachte sich die FDP Bayern und hat den Grünerator, wie er früher war, kopiert und „Liberator\" getauft. Mit denselben Textformen, denselben Überschriften, denselben Design-Elementen sowie einer teils falsch übernommenen Datenschutzerklärung. Heißt es nicht, die größte Ehre ist es, kopiert zu werden? Danke an Solveigh fürs Melden. Der Grünerator wurde zudem von der Bundestagsfraktion im Spiegel erwähnt. --- Der Grünerator befindet sich derzeit in besonders aktiver Entwicklung. Es können vermehrt Fehler auftreten. Hierbei brauche ich deine Unterstützung. Bei Fragen oder Problemen, insbesondere beim Login, wende dich gerne jederzeit an den Support-Chat (Deutschland) oder an das Helpdesk (Österreich). Du kannst diesen Newsletter gerne in deinem Orts- oder Kreisverband versenden. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "Neue und verbesserte Notebooks",
    "anchor": "#neue-und-verbesserte-notebooks",
    "category": "Archiv",
    "text": "Ich arbeite daran, die Notebooks weiter zu verbessern. In manchen Notebooks kann nun direkt in den Quellen recherchiert werden, sodass Inhalte besser überprüft werden können: Wurde der gesamte Kontext beachtet? Hat der Grünerator etwas übersehen? Zudem wurden eine Reihe kleinerer Verbesserungen umgesetzt, wodurch die Notebooks nun ansprechender aussehen und schneller laden. Leider ist dadurch ein neuer Fehler aufgetreten, der insbesondere bei längeren Texten zu einem Flickern beim Laden führt. In seltenen Fällen kann es auch vorkommen, dass der Grünerator Zahlen falsch interpretiert. Aber: Mittlerweile sind über 10.000 Dokumente im Grünerator hinterlegt! Um diese aktuell zu halten, habe ich ein spezielles, noch experimentelles Tool entwickelt. Dieses durchsucht einmal pro Stunde automatisch die Websites der jeweiligen Landesverbände und fügt neue Texte in den Grünerator ein. Das Ziel ist, die Datenbank schnell zu erweitern – ohne zusätzlichen Personalaufwand. So bleibt der Grünerator selbst in Wahlkampfzeiten stets auf dem neuesten Stand."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-04-work-update",
    "pageTitle": "April 2026: Das große Work-Update",
    "heading": "Tools, Tools, Tools",
    "anchor": "#tools-tools-tools",
    "category": "Archiv",
    "text": "Auf der runderneuerten Startseite finden sich eine Reihe neuer, experimenteller Tools: Scanner: Macht Texte digital lesbar – auch handgeschriebene! Wer Protokolle lieber auf Papier schreibt, kann sie mit dem Grünerator in bearbeitbaren Text umwandeln. Transkribierer: Erstellt Protokolle aus aufgezeichneten Meetings – inklusive Sprecher*innenerkennung, falls gewünscht. Grünerator Connect: Verbindet den Grünerator mit ChatGPT, Claude, Le Chat, OpenWebUI & Co. und ermöglicht die Nutzung der Grünerator-Daten in eurer (Zweit-)liebsten Chat-App. Neue Websuche: Jetzt als Perplexity-ähnlicher Chat verfügbar."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Mai 2026: Das Notebook-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter Mai 2026 --- Hallo zusammen, ab sofort kannst du im Grünerator deine eigenen Notebooks erstellen – mit eigenen Quellen, eigenen Fragen, eigenen Antworten. Ein Notebook ist im Grunde dein persönliches Archiv: Du wirfst Dokumente rein, und der Grünerator beantwortet deine Fragen ausschließlich auf Basis dieser Dokumente – mit nachprüfbaren Quellenangaben. Lade einfach Dokumente hoch, verbinde einen Ordner aus der Grünen Wolke oder importiere eigene Grünerator Docs als Quelle. Offen gesagt: Ich glaube, Notebooks können die Art und Weise, wie wir Parteiarbeit machen, für immer verändern. Wissen wird durchsuchbar und verständlich wie nie. Um dieses Feature dauerhaft für uns als Basis kostenfrei und unbegrenzt verfügbar zu machen, können sich Landesverbände (in Österreich der Bundesverband) spezielle Notebooks einkaufen, die über 1.000 Dokumente beinhalten, die sich automatisiert aus den öffentlichen Beschlüssen und Pressemitteilungen speisen. Cool, oder? Die bestehenden Notebooks findest du online. Wenn das für deinen Landesverband interessant ist, melde dich gern! Um ein Notebook zu erstellen, klicke unten auf Zu den Notebooks und dann rechts bei „Eigene\" auf das Plus-Icon."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Mai 2026: Das Notebook-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Aber Achtung: Das Feature ist neu und ich konnte noch nicht jede Kombination aus Quelle, Sichtbarkeit und Gruppenrolle durchtesten. Schreib mir bitte, wenn etwas hakt."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Bilder erstellen und bearbeiten",
    "anchor": "#bilder-erstellen-und-bearbeiten",
    "category": "Archiv",
    "text": "Insbesondere in Österreich gibt es den Wunsch, mehr mit KI-Bildbearbeitung zu arbeiten. Ich habe daher die Bild-Features auf der Startseite verbessert. Wer lieber direkt aus dem Chat heraus arbeitet, findet die gleichen Werkzeuge auch dort. Außerdem könnt ihr mehr Modelle auswählen, unter anderem mit Flux Max noch bessere Ergebnisse erzielen (verbraucht 2 Bilder statt eines). Die Bildwerkzeuge sind teilweise noch experimentell – sie werden aber stetig weiterentwickelt. Ein interessantes Beispiel siehst du unten. Wenn dir etwas fehlt, schreib mir gern. (Lieber Robert, wenn du das siehst: Die KI ist schuld!)"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Jetzt brauche ich deine Hilfe",
    "anchor": "#jetzt-brauche-ich-deine-hilfe",
    "category": "Archiv",
    "text": "Viele dieser Features waren Wünsche aus den Landesverbänden, Landesarbeitsgemeinschaften, aus Webinaren und von Zuschriften von Mitgliedern wie dir. Jetzt brauche ich deine Hilfe: Der Grünerator befindet sich derzeit in besonders aktiver Entwicklung. Es können zwischendurch Fehler auftreten. Dabei zählt jede Rückmeldung. --- Bei Fragen oder Problemen, insbesondere beim Login, wende dich gerne jederzeit an den Support-Chat (Deutschland) oder an das Helpdesk (Österreich). Du kannst diesen Newsletter gerne weiterleiten, etwa in deinem Orts- oder Kreisverband. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Neue Agents, besserer Chat",
    "anchor": "#neue-agents-besserer-chat",
    "category": "Archiv",
    "text": "Im Chat sind mehrere neue Spezialist*innen dazugekommen: Der Öffentlichkeitsarbeit-Agent hilft dir bei Pressemitteilungen, Social-Media-Posts und Statements. Der neue Kommunalpolitik-Assistent unterstützt dich bei allem, was im kommunalpolitischen Alltag anfällt – von Anträgen über Bürger*innenanfragen bis hin zu Reden. Neu ist auch der „Tweet-wie-Ricarda\"-Agent (nur de): Er formuliert Tweets im Stil von Ricarda Lang, basierend auf echten Beispielen. Damit lässt sich gut ausprobieren, was mit personalisierten Agents im Grünerator möglich ist. Auch bei den Quellen hat sich einiges getan: Mit @wolke hängst du Dateien aus der Grünen Wolke direkt in den Chat (Wolke vorher im Profil verbinden). Mit @recherche startest du eine tiefe Websuche – das Ergebnis erscheint als ausklappbare Recherche-Karte. Außerdem stehen neue Sprachmodelle zur Auswahl, darunter ein neues, sehr gutes Mistral-Modell aus Frankreich. Welches Modell genutzt wird, kannst du im Profil einstellen – oder du lässt den Grünerator entscheiden."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Neuer Dokumenten-Chat",
    "anchor": "#neuer-dokumenten-chat",
    "category": "Archiv",
    "text": "Jedes Grünerator-Dokument hat jetzt einen eigenen Chat. Du kannst die KI Fragen zu deinem Text stellen, dir Vorschläge geben lassen oder den Text gemeinsam mit ihr weiterschreiben. Wer will, aktiviert den Toggle „AN\" – dann schreibt die KI direkt ins Dokument, du behältst aber die Kontrolle und kannst Änderungen ablehnen. Außerdem kannst du Text markieren und präzise mit KI verändern. Oder tippe / im Dokument und schreibe „KI\" und lass dir von KI den Text weiterschreiben. Probier es unbedingt aus und gib mir Feedback. Ich bin von den KI-Features schon sehr überzeugt. Und wer lieber spricht: Im Editor kannst du jetzt auch direkt diktieren."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "pageTitle": "Juli 2026: Der XXL-Testsommer",
    "heading": "Juli 2026: Der XXL-Testsommer",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter Juli 2026 --- Hallo \\ , normalerweise stelle ich dir ein neues Feature vor. Heute sind es gleich vier – und alle auf einmal. In den letzten Wochen sind die größten Neuerungen entstanden, die der Grünerator je hatte: ein grünes Canva für Sharepics, zwei neue Dokumententypen – Tabellen und Präsentationen, selbstgebaute Agent*innen und der Grünerator als App für den Mac. Jedes davon ist neu, spannend – und ehrlich gesagt noch nicht perfekt. Sie erzählen aber eine gemeinsame Geschichte: Aus vielen einzelnen Grüneratoren wird langsam ein zusammenhängender Arbeitsplatz. Ein Studio für alle Bilder, eine Docs-Familie für Text, Tabellen und Folien, eine Agentura für deine Assistent*innen – überall, auf jedem Gerät. Deshalb mache ich es diesen Sommer anders. Statt alles still zu veröffentlichen, lade ich dich zum XXL-Testsommer ein. Vier Teststrecken, eine Bitte: Probier aus, was dich interessiert, und sag mir, was hakt. Nur so wird bis zum Herbst alles rund. Los geht's."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "pageTitle": "Juli 2026: Der XXL-Testsommer",
    "heading": "Die Apps: neu auf dem Mac, besser auf dem Handy",
    "anchor": "#die-apps-neu-auf-dem-mac-besser-auf-dem-handy",
    "category": "Archiv",
    "text": "Der Grünerator zieht aus dem Browser aufs Gerät. Ganz neu ist eine echte Mac-App – signiert und notarisiert, also ohne die lästige „unbekannter Entwickler\"-Warnung. Den Download (Beta) findest du eingeloggt unter gruenerator.eu/apps, inklusive automatischer Updates. Und die mobilen Apps für Android und iOS haben einen großen Sprung gemacht: Die Notebook-Ansicht ist nun auf Augenhöhe mit der Web-Version – mit Landesverbands-Agenten, Statistiken und nachprüfbaren Quellenangaben direkt im mobilen Chat. Wenn du bei einer oder mehreren Teststrecken mitmachen willst, antworte einfach auf diese E-Mail. Ich sammle Rückmeldungen gebündelt und melde mich, wenn es etwas Neues zum Testen gibt."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "pageTitle": "Juli 2026: Der XXL-Testsommer",
    "heading": "Grüne Agent*innen – auch in den Boards",
    "anchor": "#grüne-agentinnen--auch-in-den-boards",
    "category": "Archiv",
    "text": "Der Agenten-Baukasten ist jetzt für alle freigeschaltet. Du kannst dir deine eigenen Spezialist*innen bauen – ganz ohne Vorkenntnisse. Beschreibe im Gespräch, was dein Agent können soll, und der Grünerator erstellt einen Entwurf, den du anpasst: eigene Werkzeuge, eigener Ton und gleich mehrere Notebooks als Wissensquelle. Entdecken kannst du alle Agent*innen und Skills in der neuen Agentura. Richtig spannend wird es in den Boards: Dort kannst du Aufgaben an Agenten delegieren. Schreib @Grünerator in einen Kartenkommentar (oder wähle einen bestimmten Agenten aus), und die Aufgabe wird im Hintergrund erledigt – das Ergebnis landet als Dokument direkt an der Karte. Mit den neuen Grünerator-Spalten baust du dir sogar kleine Abläufe: Quelle → KI-Schritt → Ergebnis, die sich auf Wunsch zeitgesteuert wiederholen. So arbeitet der Grünerator mit, während du an etwas anderem sitzt. Die KI-Funktionen der Boards (Assistent, Delegation, Grünerator-Spalten) sind bewusst im Expert*innenmodus versteckt, damit Boards für alle anderen schlicht bleiben. Schalte ihn in deinem Profil an – dann tauchen sie auf."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "pageTitle": "Juli 2026: Der XXL-Testsommer",
    "heading": "Jetzt brauche ich deine Hilfe",
    "anchor": "#jetzt-brauche-ich-deine-hilfe",
    "category": "Archiv",
    "text": "Ich sage es offen: Vier so große Features gleichzeitig, das ist ambitioniert. Es wird Fehler geben, manche Kombination habe ich schlicht noch nicht durchtesten können. Genau dafür ist der Testsommer da. Sichere wichtige Inhalte bitte zwischendurch außerhalb des Grünerators, und schreib mir, wo es klemmt. Jede Rückmeldung fließt direkt in die Weiterentwicklung ein. --- Bei Fragen oder Problemen, insbesondere beim Login, wende dich gerne jederzeit an den Support-Chat (Deutschland) oder an das Helpdesk (Österreich). Du kannst diesen Newsletter gerne weiterleiten, etwa in deinem Orts- oder Kreisverband. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "pageTitle": "Juli 2026: Der XXL-Testsommer",
    "heading": "Sharepics: unser grünes Canva",
    "anchor": "#sharepics-unser-grünes-canva",
    "category": "Archiv",
    "text": "Fangen wir mit dem an, was am meisten Spaß macht: Sharepics erstellst du jetzt komfortabel online – quasi ein kleines, grünes Canva. Auf der Studio-Seite findest du Vorlagen und Werkzeuge, um Bilder zu gestalten, zu bearbeiten und zu beschriften. Das Studio ist noch eine frühe Vorschau – genau der richtige Moment, um mitzugestalten. Am meisten freut mich der durchgängige Ablauf vom Chat ins Studio: Du lässt dir im Chat ein Sharepic grünerieren und öffnest es dann mit einem Klick im Studio zum Feinschliff. Fertige Sharepics kannst du außerdem als Grünerator-Vorlage veröffentlichen, damit andere aus der Basis sie nutzen können. Neu ist auch ein kombiniertes Werkzeug, das dir in einem Rutsch einen Social-Media-Text und das passende Sharepic erstellt. Ideal für den schnellen Post zwischendurch."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "pageTitle": "Juli 2026: Der XXL-Testsommer",
    "heading": "Und sonst?",
    "anchor": "#und-sonst",
    "category": "Archiv",
    "text": "Neben den vier großen Baustellen ist noch mehr passiert: Rechnen im Chat: Der Chat kann jetzt echte Berechnungen anstellen – von einfacher Mathematik über Statistik bis zu Diagrammen. Grundlage für die Tabellen-Auswertung. Neue Wissensquellen: Mit dem Bundestag und Abgeordnetenwatch kannst du jetzt direkt im Chat transparente, offizielle Daten recherchieren (zunächst für Deutschland)."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-07-xxl-testsommer",
    "pageTitle": "Juli 2026: Der XXL-Testsommer",
    "heading": "Zwei neue Dokumente: Tabellen & Präsentationen",
    "anchor": "#zwei-neue-dokumente-tabellen--präsentationen",
    "category": "Archiv",
    "text": "Die Grünerator Docs haben zwei neue Geschwister bekommen: Tabellen und Präsentationen. Beide funktionieren wie die bekannten Dokumente – kollaborativ, in Echtzeit, mit einer KI-Seitenleiste direkt im Editor. Du legst sie als neues Dokument an oder erstellst sie direkt aus dem Chat. Tabellen funktionieren wie Google Sheets oder Excel, nur grün und auf europäischen Servern. Die KI-Seitenleiste hilft dir beim Bauen: Du sagst, was du brauchst – „füge eine Spalte mit dem Datum hinzu\", „fasse die Zahlen zusammen\" – die KI plant die Änderung, und du bestätigst sie mit einem Klick. Zeilen einfügen, Zellen verbinden, Diagramme direkt in der Tabelle und bestehende .xlsx- oder .csv-Dateien importieren: alles dabei. Und weil der Chat nun auch echt rechnen kann, wertet er dir ganze Tabellen aus – lade eine Datei hoch und frag drauflos. Präsentationen sind Foliendecks, die ihr gemeinsam bearbeitet. Bitte die KI im Chat um eine Präsentation zu einem Thema, verfeinere sie im Editor und führe sie im Präsentationsmodus direkt vor. Wer die Folien woanders braucht: Es gibt einen PowerPoint-Export (PPTX), der sich sauber in PowerPoint oder Keynote öffnen lässt."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "pageTitle": "August 2026: Das große Sommer-Update",
    "heading": "August 2026: Das große Sommer-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter August 2026 --- Hallo \\ , vielleicht liest du diese Mail gerade am Strand, auf dem Sofa oder beim Wandern. Denn: Es ist Sommerpause! Wo nicht Wahlkampf ist, wird es etwas ruhiger, die Mails nehmen ab, die Abwesenheitsnotizen zu. Gleichzeitig bleibt manchmal etwas Zeit, sich mit den grundlegenderen Dingen zu beschäftigen. Denn dieser Sommer war zu heiß. Waldbrände, Niedrigwasser und Rekordhitze zeigen: Die Klimakrise ist in Deutschland angekommen. Und: KI kann die Klimakrise weiter verschlimmern. Zeit für KI, die die Welt nicht noch weiter anheizt. Zeit für den neuen Grünerator."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "pageTitle": "August 2026: Das große Sommer-Update",
    "heading": "In eigener Sache",
    "anchor": "#in-eigener-sache",
    "category": "Archiv",
    "text": "Der Grünerator ist ein privates, ehrenamtliches Projekt von mir als Mitglied von BÜNDNIS 90/DIE GRÜNEN. Er ist kein Angebot der Partei und nicht Teil der grünen Basisdienste in Deutschland. Finanziell unterstützt wird er von Die Grünen – Die Grüne Alternative in Österreich sowie von einzelnen Landesverbänden und Gliederungen in Deutschland. Für Betrieb, Entwicklung und Datenschutz bin in Deutschland ausschließlich ich verantwortlich. Die Anbindung über den Partei-Login dient allein der Anmeldung und bestätigt eure Identität. Euer Passwort wird dabei zu keinem Zeitpunkt an den Grünerator übergeben, und der Grünerator hat keinen Zugriff auf andere grüne Dienste oder eure Postfächer. Vom gemeldeten Vorfall sind ausschließlich Inhalte betroffen, die im Grünerator selbst hochgeladen wurden. Ich versuche, an einer offenen Fehlerkultur festzuhalten und hoffe, dass die transparente Kommunikation das Vertrauen in den Grünerator eher stärkt als schwächt. Die Aufarbeitung des Vorfalls liegt bei mir. Bei Rückfragen wendet euch deshalb bitte direkt an mich. --- Bei Fragen oder Problemen wende dich gerne jederzeit an den Support."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "pageTitle": "August 2026: Das große Sommer-Update",
    "heading": "In eigener Sache",
    "anchor": "#in-eigener-sache",
    "category": "Archiv",
    "text": "Du kannst diesen Newsletter gerne weiterleiten, etwa in deinem Orts- oder Kreisverband. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "pageTitle": "August 2026: Das große Sommer-Update",
    "heading": "Neuer Chat",
    "anchor": "#neuer-chat",
    "category": "Archiv",
    "text": "Der Chat wurde komplett neu gecodet und geht deutlich besser auf dich ein. Er versteht komplexere Zusammenhänge, führt selbstständig verschiedene Aktionen nacheinander aus und fühlt sich eher wie die kommerziellen Chat-Modelle an. Er wählt automatisch das beste KI-Modell, um möglichst wenig CO₂ zu verbrauchen und gleichzeitig die besten Ergebnisse zu erzielen. Der Grünerator-Chat kann nun außerdem Code ausführen, etwa, um in CSV-Dateien zu arbeiten oder Rechenoperationen durchzuführen. Auf Nachfrage kann er deinen Content in Präsentationen, Tabellen, barrierefreie PDFs, Boards, bearbeitbare Dokumente oder Sharepics umwandeln."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "pageTitle": "August 2026: Das große Sommer-Update",
    "heading": "Neues Design, neue Struktur, neues Office",
    "anchor": "#neues-design-neue-struktur-neues-office",
    "category": "Archiv",
    "text": "Der Grünerator hat sich zum Sommer rausgeputzt und sieht insgesamt moderner aus. Die Oberfläche wurde aufgeräumt und in zwei Bereiche aufgeteilt: Chat und Arbeiten. Viele Details wurden überarbeitet und etwa barrierefreier gestaltet. Im neuen Bereich Arbeiten findet ihr eine Reihe neuer Tools, unter anderem das neue Grünerator Office. Im neuen Office könnt ihr kooperativ mit der KI oder mit anderen Grünen Mitgliedern arbeiten und die Inhalte im passenden Design exportieren."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "pageTitle": "August 2026: Das große Sommer-Update",
    "heading": "Studio: Grünes Canva & editierbare KI-Bilder",
    "anchor": "#studio-grünes-canva--editierbare-ki-bilder",
    "category": "Archiv",
    "text": "Reels, Grafiken und KI-Bilder haben eine neue Heimat im Studio. KI-Bilder kannst du nun editieren, nachdem sie erstellt wurden, um sie zu optimieren. Du kannst dir außerdem eine Reihe von Sharepics erstellen lassen und sie in einer Canva-artigen Oberfläche bearbeiten – auch auf dem Smartphone. Lass dir Sharepics vom Chat erstellen und bearbeite sie im Studio zu Ende. So können selbst Menschen ohne Grafik-Erfahrung sich eine einfache Social-Media-Präsenz aufbauen."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-08-sommer-update",
    "pageTitle": "August 2026: Das große Sommer-Update",
    "heading": "Und sonst so?",
    "anchor": "#und-sonst-so",
    "category": "Archiv",
    "text": "Die Dokumentation wurde größtenteils neu geschrieben. Bugs oder Verbesserungsvorschläge können direkt mit einem Feedback-Button unten rechts gemeldet werden (nur Desktop). Die Einstellungen wurden optimiert. Du kannst nun den Grünerator an deinen Social-Media- oder Pressetexten anlernen und daraus Rezepte erstellen, die der Grünerator bei Bedarf anwendet, um in deinem Stil zu schreiben. Dort findest du auch deine neuen Friends (früher Avatare), eine Klimaübersicht und viele weitere neue Personalisierungsmöglichkeiten. Konnektoren: Verbinde externe Tools wie Tally, Brevo oder Sally (und bald auch Microsoft & Co)."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-09-herbst-update",
    "pageTitle": "September 2026: Das Herbst-Update",
    "heading": "September 2026: Das Herbst-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter September 2026 --- Hallo \\ , Jacob Coxon hat Anfang September seinen Job bei Anthropic gekündigt. Führende KI-Unternehmen würden trotz möglicher existenzieller Gefahren immer leistungsfähigere Systeme entwickeln und damit mit unseren Leben spielen. Für besondere Aufmerksamkeit sorgte anschließend eine Einschätzung seines Anthropic-Kollegen Evan Hubinger. Der KI-Sicherheitsforscher hält es persönlich für wahrscheinlicher als zehn Prozent, dass künstliche Intelligenz noch innerhalb des kommenden Jahrzehnts zum Aussterben der Menschheit führen könnte. Ich würde sagen: abwarten. Die öffentliche Debatte über KI wird von Männern geprägt, die gern im Mittelpunkt stehen. Eine essayistische, aber passende Einordnung gibt es in der SZ (Paywall): „Es könnte auch sein, dass der TSV 1860 München im Jahr 2036 in der Champions League spielt.\" Und damit viel Spaß beim Lesen des neuesten Newsletters."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-09-herbst-update",
    "pageTitle": "September 2026: Das Herbst-Update",
    "heading": "Apps für Android und iOS",
    "anchor": "#apps-für-android-und-ios",
    "category": "Archiv",
    "text": "Über ein Jahr lang habe ich daran gearbeitet, nun sind sie endlich da: die Grünerator-Apps! Eines meiner Highlights ist der mobil optimierte Untertitler für Reels. Die Apps sind noch fehleranfällig und befinden sich mindestens bis Ende des Jahres in der Testphase. Apple-Nutzer*innen benötigen für die Installation außerdem die App TestFlight. Ich finde ja, die Apps sehen umwerfend gut aus. Aber ich bin da auch ein wenig befangen. Was meinst du? Ich freue mich über dein Feedback – insbesondere über kritisches. Zu den Apps"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-09-herbst-update",
    "pageTitle": "September 2026: Das Herbst-Update",
    "heading": "Guides, Fehlerbehebungen und mehr",
    "anchor": "#guides-fehlerbehebungen-und-mehr",
    "category": "Archiv",
    "text": "In der Dokumentation findest du eine Reihe von Guides für Einsteiger*innen. Wie schreibe ich einen Antrag oder einen Social-Media-Text? Wie erstelle ich Untertitel für ein Reel? Sieh dir die neuen Guides an. Ein großes Sorry gilt den Nutzer*innen in Österreich. Beim letzten Update wurden aufgrund einer fehlerhaften Browser-Erkennung alle Logins zum Login der deutschen Grünen weitergeleitet. Das Problem wurde behoben. Fehler beim Editieren von Dokumenten mit KI wurden behoben. Aktuell verschwindet allerdings manchmal das Bestätigungsfenster nicht. Ich habe den Fehler weitergegeben; er sollte zeitnah behoben werden. Inhalte werden nicht mehr direkt gelöscht, sondern in den Papierkorb verschoben. Fehler bei Sharepics wurden behoben und die mobile Oberfläche optimiert. Mitarbeitende deutscher Landesverbände, die ein Notebook erworben haben, können den Grünerator nun datenbasiert personalisieren. Und vieles, vieles mehr."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-09-herbst-update",
    "pageTitle": "September 2026: Das Herbst-Update",
    "heading": "Magic Search in Notebooks und im Chat",
    "anchor": "#magic-search-in-notebooks-und-im-chat",
    "category": "Archiv",
    "text": "Die neue Magic Search in den Notebooks zeigt beim Tippen nun automatisch die besten Textquellen an. Beim Klick auf ein Dokument werden die relevanten Textstellen markiert. Tippst du eine Frage ein, erkennt Magic Search diese. Durch Drücken der Eingabetaste gelangst du in einen neuen Chat-Tab, in dem sich der bekannte Notebook-Chat öffnet. Insbesondere für Mitarbeitende in Bundes- und Landesgeschäftsstellen sowie in Abgeordnetenbüros ist das eine echte Verbesserung. Notebooks sind zudem besser an den Chat angebunden. Fragst du den Grünerator im Chat etwa: „Suche im Notebook Berlin nach den neuesten Pressemitteilungen\", findet er diese und kann dir zum Beispiel eine Zusammenfassung schreiben."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-09-herbst-update",
    "pageTitle": "September 2026: Das Herbst-Update",
    "heading": "Sprechen und Übersetzen",
    "anchor": "#sprechen-und-übersetzen",
    "category": "Archiv",
    "text": "Deutschland und Österreich werden vielfältiger. Um mehr Menschen zu erreichen, kann es sinnvoll sein, Teile einer Website oder von Kurzwahlprogrammen in andere Sprachen zu übersetzen. Daher hat der Grünerator nun DeepL integriert. Um peinliche Fehler zu vermeiden, kennzeichne mit KI übersetzte Texte transparent oder lass sie von Muttersprachler*innen Korrektur lesen. Außerdem kannst du ab sofort Texte mit KI vertonen lassen. Dafür verwendet der Grünerator die Technologie des deutschen Start-ups KugelAudio. Ob Mailboxansagen oder Audiofassungen von Kurzwahlprogrammen: Der Grünerator übernimmt das für dich. Die KI ersetzt keine professionellen Sprecher*innen. Beide Tools sollen nur dort zum Einsatz kommen, wo der Einsatz von Profis nicht möglich ist. Du findest sie im Workplace, wenn du auf den grauen Kasten „Weitere\" klickst."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-09-herbst-update",
    "pageTitle": "September 2026: Das Herbst-Update",
    "heading": "Und das Klima?",
    "anchor": "#und-das-klima",
    "category": "Archiv",
    "text": "Du hast dir vermutlich auch schon Gedanken darüber gemacht: Darf ich als Grüne*r KI verwenden? Für den Grünerator habe ich das geprüft und kann Entwarnung geben. Durch einen intelligenten Algorithmus, die Auswahl kleinerer und besser geeigneter KI-Modelle sowie die Nutzung von EU-Anbietern konnte ich den CO₂-Ausstoß gegenüber anderen KI-Tools reduzieren. Aber wie viel verbraucht der Grünerator so ungefähr? Ich könnte es dir verraten, aber am besten schaust du selbst auf der neuen Transparenzseite nach. Die Daten sind bisher eher grob; das ressourcenaufwendige Training der Modelle ist darin nicht berücksichtigt. --- Bei Fragen oder Problemen kannst du dich jederzeit an den Support wenden. Du kannst diesen Newsletter gerne weiterleiten, etwa in deinem Orts- oder Kreisverband. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-10-neue-sharepics",
    "pageTitle": "Oktober 2026: Neue Sharepics & Europa ist zurück",
    "heading": "Oktober 2026: Neue Sharepics & Europa ist zurück",
    "anchor": "",
    "category": "Archiv",
    "text": "Newsletter Oktober 2026 --- Hallo \\ , unser Newsletter beginnt heute in einem gehobenen Restaurant in San Francisco. Am Tisch sitzen Führungskräfte des KI-Unternehmens Anthropic und religiöse Gelehrte. Doch statt über Gott diskutieren sie über Claude. Könnte die KI ein eigenes Bewusstsein besitzen? Vielleicht sogar Gefühle empfinden? Wie die New York Times berichtet, lädt Anthropic seit Monaten Religionswissenschaftler*innen, Philosoph*innen und Kirchenvertreter*innen zu vertraulichen Gesprächen ein. Das Ziel: Claude soll nicht nur Regeln befolgen, sondern eine Art moralischen Charakter entwickeln. Anthropic-Mitgründer Christopher Olah hält es sogar für möglich, dass KI-Systeme eines Tages selbst moralischen Schutz verdienen könnten. Die Gespräche führten ihn in den Vatikan, wo Papst Leo XIV. eine deutlich andere Position vertritt: Nicht die möglichen Rechte von Maschinen, sondern der Schutz der Menschen müsse im Mittelpunkt stehen. Müssen wir künftig nicht nur Menschen vor KI schützen, sondern KI vor Menschen?"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-10-neue-sharepics",
    "pageTitle": "Oktober 2026: Neue Sharepics & Europa ist zurück",
    "heading": "Grüne Profilbilder & Marktplatz",
    "anchor": "#grüne-profilbilder--marktplatz",
    "category": "Archiv",
    "text": "Lust auf ein neues Profilbild? Mit dem neuen Profilbild-Grünerator kannst du dir Profilbilder mit Grünen Hintergründen in wenigen Sekunden zusammenklicken. Nach dem Upload des Bildes stellt dich der Grünerator automatisch frei und du kannst dir einen schönen Hintergrund auswählen oder Sticker hinzufügen. Auf dem neuen Marktplatz kannst du Hintergründe und Sticker mit anderen teilen. Und noch mehr: Teile Canva-Vorlagen, Grüneratoren und mehr mit der Grünerator-Community. Ganz viel großartiger Content liegt bei Grünen Basis-Mitgliedern wie dir und wartet nur darauf, geteilt zu werden. Im Marktplatz findest du beispielsweise einen verbesserten Agent, der Texte in Leichte Sprache übersetzt. Für mehr Barrierefreiheit im Netz."
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-10-neue-sharepics",
    "pageTitle": "Oktober 2026: Neue Sharepics & Europa ist zurück",
    "heading": "Neue, echt gute Sharepics",
    "anchor": "#neue-echt-gute-sharepics",
    "category": "Archiv",
    "text": "Ich war in den letzten Monaten nie so richtig zufrieden mit den KI-Sharepics. Doch nach viel Tüfteln gibt es nun den Durchbruch. Die neuen Sharepics sehen viel besser aus, der Editor läuft flüssiger, und das neue vorlagen- und blockbasierte Design lässt dich in Minuten Weltklasse-Sharepics erstellen. Mit und ohne KI! Zudem kann der Grünerator eine zusammenhängende Story über mehrere Sharepics hinweg erzählen. Du kannst zum Beispiel deine Pressemitteilung in den Grünerator eingeben und mit „Erstelle einen Sharepic-Slider auf Basis dieser PM\" in eine mehrteilige Sharepic-Serie umwandeln. Sei im Prompt nicht zu spezifisch, die Sharepics sind eher allgemein gehalten. Diesen Sharepic-Slider kannst du anschließend direkt im Studio verarbeiten. Anders als bei ChatGPT ist jedes Element modular und kann von dir angepasst werden. Und dazu gibt es noch so, so viele neue Features im Sharepic-Studio. Probier es unbedingt aus! Zum Studio"
  },
  {
    "url": "/docs/sonstiges/archiv/newsletter/2026-10-neue-sharepics",
    "pageTitle": "Oktober 2026: Neue Sharepics & Europa ist zurück",
    "heading": "Zum Schluss: Europa ist zurück!",
    "anchor": "#zum-schluss-europa-ist-zurück",
    "category": "Archiv",
    "text": "Mistral hat mit Mistral Large 4 „Le Chonk\" ihr neues Sprachmodell vorgestellt, das (wohl) auf Augenhöhe mit den chinesischen KI-Modellen sein soll. Zudem wurde in Freiburg in Deutschland ein neues Bildmodell von der KI-Schmiede Black Forest Labs entwickelt. Dadurch gibt es beim Editieren von Bildern nun einen neuen „Expert-Mode\", mit dem du einzelne Modifikationen präzise vornehmen kannst. Europa und Grünerator, das passt einfach. --- Bei Fragen oder Problemen kannst du dich jederzeit an den Support wenden. Drücke dazu einfach auf den Feedback-Button direkt in der Anwendung. Du kannst diesen Newsletter gerne weiterleiten, etwa in deinem Orts- oder Kreisverband. Interessierte können sich jederzeit unter fax.gruenerator.de anmelden. Viel Spaß beim Grünerieren! Moritz"
  },
  {
    "url": "/docs/sonstiges/archiv/signal-nachrichten/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Mai 2026: Das Notebook-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Verschickt am 19. Mai 2026 als Signal-Broadcast · Kurzfassung zum Newsletter Mai 2026. --- Die Karte unten zeigt die Nachricht, wie sie in Signal-Gruppen verschickt wurde — in ihr-Form, weil Signal mehrere Leute gleichzeitig erreicht. Mit einem Klick auf „Für Signal kopieren\" landet der Text in der Zwischenablage: Links als reine URL, Genderstern als Doppelpunkt, Fett wird weggelassen (Signal rendert keine Markdown-Sternchen) — wenn du Fett brauchst, einfach im Chat manuell setzen. Das Bild lädst du mit dem zweiten Button herunter und hängst es in Signal an. Hallo zusammen, ab sofort könnt ihr im Grünerator eure eigenen Notebooks erstellen – mit eigenen Quellen, eigenen Fragen, eigenen Antworten. Ein Notebook ist euer persönliches Archiv: Ihr werft Dokumente rein, und der Grünerator beantwortet eure Fragen ausschließlich auf Basis dieser Dokumente – mit nachprüfbaren Quellenangaben. Offen gesagt: Ich glaube, Notebooks können die Art und Weise, wie wir Parteiarbeit machen, für immer verändern. Wissen wird durchsuchbar wie nie."
  },
  {
    "url": "/docs/sonstiges/archiv/signal-nachrichten/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Mai 2026: Das Notebook-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Damit das Feature für die Basis kostenfrei bleibt, können sich Landesverbände (in Österreich der Bundesverband) spezielle Notebooks mit über 1.000 Dokumenten einkaufen, die sich automatisiert aus öffentlichen Beschlüssen und Pressemitteilungen speisen. Um ein Notebook zu erstellen: gruenerator.eu/notebooks, rechts bei „Eigene\" auf das Plus-Icon. Außerdem neu im Mai-Update: Neuer Dokumenten-Chat. Jedes Grünerator-Dokument hat jetzt einen eigenen Chat. Mit dem Toggle „AN\" schreibt die KI direkt ins Dokument, ihr behaltet die Kontrolle. Tippt „/\" im Editor und wählt „KI\" zum Weiterschreiben. Diktieren geht auch. Neue Agents. Im Chat gibt es neue Spezialist*innen für Öffentlichkeitsarbeit und Kommunalpolitik, dazu einen „Tweet-wie-Ricarda\"-Agent (nur DE). Mit @wolke hängt ihr Dateien aus der Grünen Wolke an, mit @recherche startet ihr tiefe Websuchen. Außerdem ein neues, sehr gutes Mistral-Modell aus Frankreich. Bilder erstellen und bearbeiten. Auf der Startseite und direkt aus dem Chat, unter anderem mit Flux Max für noch bessere Ergebnisse. Der Grünerator befindet sich derzeit in besonders aktiver Entwicklung – es können zwischendurch Fehler auftreten. Dabei zählt jede Rückmeldung."
  },
  {
    "url": "/docs/sonstiges/archiv/signal-nachrichten/2026-05-erstelle-dein-notebook",
    "pageTitle": "Mai 2026: Das Notebook-Update",
    "heading": "Mai 2026: Das Notebook-Update",
    "anchor": "",
    "category": "Archiv",
    "text": "Schreibt mir bitte, wenn etwas hakt. Viel Spaß beim Grünerieren! Moritz Die ausführliche Fassung mit Hintergründen zu Landesverband-Notebooks, Diktier-Tipps und der Robert-Parenthese steht im Newsletter Mai 2026."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Einstellungen",
    "anchor": "",
    "category": "Sonstiges",
    "text": "Alles, was du am Grünerator für dich einstellen kannst, liegt in einem Fenster: Einstellungen. Du öffnest es über dein Profilbild unten in der Seitenleiste oder direkt über die Adresse /settings. Es legt sich über die Seite, auf der du gerade bist — du verlierst also nichts, was du angefangen hast. Was du hier änderst, gilt für dein Konto und damit auf allen Geräten, an denen du angemeldet bist. Gespeichert wird sofort; nur bei längeren Texten wie den Anweisungen gibt es einen Speichern-Knopf. Hier findest du auch Links zu weiteren Anleitungen. Gelöschte Inhalte wiederherstellen — siehe Papierkorb. Was der Chat kann — steht unter Chat-Guides Einstellungen einzelner Agents (Region, Modell, Werkzeuge) — die gehören zum jeweiligen Agenten, nicht zu deinem Konto"
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Onboarding. Die einmalige Einrichtung: drei Schritte, die den Grünerator auf dich einstellen — deine Rolle, dein Friend und der Hintergrund deiner Startseite. Der Bereich steht ganz oben, solange er offen ist, und verschwindet danach aus der Liste. Jeder Schritt lässt sich überspringen, einzeln oder alle auf einmal — übersprungen heißt: es bleibt beim Standard, nichts wird später nachgefragt. Die drei Schritte zeigen dieselben Bereiche, die es auch einzeln gibt („Rollen\", „Friends\", „Hintergrund\"). Was du hier einstellst, ist sofort gespeichert und dort später änderbar. Zurückholen kannst du die Einrichtung jederzeit über Allgemein → Einrichtung erneut starten. Allgemein. Aussehen und Grundverhalten der Oberfläche. Änderungen greifen sofort und gelten auf allen Geräten, an denen du angemeldet bist."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Aussehen: Farbschema der Oberfläche Sprache & Region: Wortwahl und Inhalte für Deutschland oder Österreich Aufbau der Startseite: Alles auf einer Seite oder Chat und Arbeiten als Tabs Startseite: Welcher Bereich sich auf der Startseite zuerst zeigt Stimme: Mit welcher Stimme dir der Grünerator Texte vorliest Support-Button: Darstellung des schwebenden Support-Buttons: mit Text, nur als Icon oder ganz ausgeblendet — er lässt sich in jede Bildschirmecke ziehen Animationen reduzieren: Schaltet dekorative Animationen und Übergänge ab — folgt sonst automatisch der Einstellung deines Betriebssystems Transparenz reduzieren: Entfernt durchscheinende Flächen und Unschärfe-Effekte — folgt sonst automatisch der Einstellung deines Betriebssystems Seitenelemente im Editor: Zeigt im Sharepic- und Folien-Editor die Liste „Seitenelemente“: alle Elemente der Seite in der Reihenfolge, in der ein Screenreader sie vorliest (auch mit Alt+Umschalt+E) Einführungs-Touren zurücksetzen: Zeigt die Touren durch Workplace, Dokumente, Tabellen, Präsentationen, Projekte und das Sharepic-Studio beim nächsten Öffnen wieder an."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Geplante Aufgaben: Der Grünerator führt eine Aufgabe regelmäßig von selbst aus, etwa jeden Montag. Experimentell. Aus: keine neuen Aufgaben, weder im Chat noch in den Grüneratoren oder Projekten. Bestehende Aufgaben laufen weiter und lassen sich unter /wiederkehrend verwalten. Einrichtung erneut starten: Holt den Bereich „Onboarding\" zurück und führt noch einmal durch Rolle, Friend und Hintergrund. Aussehen: Hell, Dunkel, System Sprache & Region: Deutsch (Deutschland), Deutsch (Österreich) Startseite: Chat, Arbeiten Dein Profilbild ist ein Grünerator Friend — ausgewählt wird er im Bereich „Friends\". Die Sprachwahl entscheidet nicht nur über Wortwahl, sondern auch über Inhalte: Mit „Deutsch (Österreich)\" bekommst du österreichische Quellen und Begriffe statt deutscher. Animationen reduzieren und Transparenz reduzieren (Gruppe „Bedienungshilfen\") schalten dekorative Bewegung bzw. durchscheinende Flächen und Unschärfe ab — hilfreich bei Reizempfindlichkeit oder auf schwächerer Hardware. Sie folgen zunächst den Vorgaben deines Betriebssystems, gelten auf allen Geräten, an denen du angemeldet bist, und greifen sofort. Der Link /settings/barrierefreiheit führt zu Allgemein."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Dort stehen die Schalter seit dem 17.11.2026 unter Bedienungshilfen. Bis zum 28.08.2026 hatten sie einen eigenen Bereich, danach standen sie unter Datenschutz. Das Tagesbriefing schreibt dir Groala im eigenen Chat unter Friends; eingeschaltet und eingestellt wird es dort. Friends sind noch in der Erprobung und nicht für alle sichtbar. Der alte Link /settings/tagesbriefing führt hierher. Konto. Wer du bist und was am Konto hängt. Hier steht nichts, was du einstellen müsstest — es ist der Ort für den Papierkorb und fürs endgültige Löschen. Konto: Name, Benutzername und E-Mail stammen aus deinem Grünen Login und werden dort geändert Papierkorb: Gelöschte Inhalte 30 Tage lang wiederherstellen oder vorher endgültig löschen Profilbild: Dein Friend oder ein eigenes Bild. So sehen dich andere in Projekten, Boards und Kommentaren. Die Gruppe Grüner Login zeigt Anzeigename, Benutzername und E-Mail. Die drei kommen aus deinem Grünen Login und lassen sich nur dort ändern, wo du dich anmeldest. Die Zeile Papierkorb öffnet die Seite mit allem, was du gelöscht hast. Dort bleibt es 30 Tage, lässt sich wiederherstellen oder vorher endgültig löschen."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Erreichbar ist sie auch über das Kontomenü in der Seitenleiste und über „Zuletzt\" im Workplace. Ganz unten kannst du dein Konto endgültig löschen. Das entfernt deine Inhalte und lässt sich nicht rückgängig machen. Hintergrund. Der farbige Schimmer auf deiner Startseite — der Fläche, auf der du nach dem Anmelden stehst. Jede Kachel zeigt den Verlauf, den sie einstellt; ein Klick übernimmt ihn sofort. Startseiten-Hintergrund: Färbt den Schimmer hinter dem Chat-Start und den Senden-Button darauf Die Auswahl ist zweigeteilt: Bunt verteilt mehrere Farben über die Fläche, Einfarbig legt einen Ton darüber. Innerhalb von „Bunt\" unterscheiden sich Nebel, Klarer Kern und Dunst von unten nicht in der Farbe — sie nutzen dieselben vier Töne hinter unterschiedlich viel weißem Schleier. Der Senden-Button unter dem Composer übernimmt die Farbe des gewählten Hintergrunds — die Kachel zeigt ihn als Punkt mit an. Neutral schaltet den Verlauf ganz ab; dann steht dort die normale Seitenfläche. Im Dunkelmodus bleiben dieselben Presets, nur gedämpft — die Kacheln zeigen die Fassung, die zu deinem Farbschema gehört. Friends."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Dein Profilbild: eine Galerie gezeichneter Grünerator-Figuren, aus der du deinen „Friend\" wählst. Er erscheint überall dort, wo du auftauchst — in Chats, Projekten und Kommentaren. Dein Friend: Begleitet dich durch den Grünerator. Ohne eigenes Profilbild ist er auch dein Profilbild. Solange die Einrichtung läuft, stehen drei zur Wahl — Feuri, Robosam und Schildi. Die übrige Truppe kommt dazu, sobald du sie abgeschlossen hast. Ein Klick auf eine Figur übernimmt sie sofort; ein Foto-Upload ist nicht vorgesehen. Wolki ist zunächst gesperrt und wird freigeschaltet, sobald du deine Grüne Wolke verbunden hast. Benachrichtigungen. Worüber und wie du informiert wirst. Am einfachsten wählst du eine der drei Stufen; wer es genauer mag, schaltet jede Meldungsart einzeln pro Kanal. Wie viel wir melden: Wenig meldet nur Kritisches und Persönliches, Mittel die wichtigen Ereignisse, Viele alles. E-Mail-Zustellung testen: Sendet dir sofort eine Test-E-Mail an deine Profil-Adresse, um die Zustellung zu prüfen."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Wenig: Nur kritische & persönliche Benachrichtigungen Mittel: Empfohlen – wichtige Ereignisse Viele: Alle Benachrichtigungen Dokument geteilt: Wenn ein Dokument mit dir geteilt wird Berechtigung geändert: Wenn deine Berechtigung an einem Dokument geändert wird Zugriff entzogen: Wenn dein Zugriff auf ein Dokument entzogen wird Aufgaben-Updates: Updates zu deinen Board-Aufgaben Neue Kommentare: Neue Kommentare auf Karten Antworten: Antworten auf deine Kommentare Erwähnungen: Wenn du in einem Kommentar erwähnt wirst Zuweisungen: Wenn dir eine Karte zugewiesen wird Statusänderungen: Wenn sich der Status einer beobachteten Karte ändert Neue Anhänge: Wenn eine Datei an eine beobachtete Karte angehängt wird Fälligkeits-Erinnerung: Erinnerung, wenn eine Karte demnächst fällig ist Beobachtete Karten: Aktivität auf Karten, die du beobachtest Lauf erledigt: Wenn eine wiederkehrende Aufgabe oder ein Board-Zeitplan fertig ist Lauf fehlgeschlagen: Wenn ein geplanter Lauf nicht ausgeführt werden konnte Lauf wartet auf Freigabe: Wenn ein geplanter Lauf auf deine Freigabe wartet Mitglied tritt bei: Wenn ein Mitglied einem deiner Projekte beitritt Mitglied tritt aus: Wenn ein Mitglied eines deiner"
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Projekte verlässt Rollenänderung: Wenn sich eine Rolle in dem Projekt ändert Geteilte Inhalte: Wenn Inhalte in einem deiner Projekte geteilt werden Kommentare in Projekten: Wenn jemand deinen geteilten Inhalt oder einen Beitrag kommentiert, den du kommentiert hast Neue Beiträge: Wenn jemand in einem deiner Projekte einen Beitrag schreibt Team-Chats: Wenn jemand in einem Team-Chat schreibt, an dem du beteiligt bist Erwähnungen: Wenn dich jemand in einem Projekt mit @Name erwähnt @alle: Wenn jemand in einem deiner Projekte alle mit @alle anspricht Projekt aufgelöst: Wenn eines deiner Projekte aufgelöst wird Beitrittsanfragen: Wenn jemand deinem öffentlichen Projekt beitreten möchte Beitritt angenommen: Wenn deine Beitrittsanfrage angenommen wird Beitritt abgelehnt: Wenn deine Beitrittsanfrage abgelehnt wird Gemeldete Inhalte: Wenn jemand einen Inhalt in einem Projekt meldet, das du verwaltest Transfer-Download: Wenn jemand deine geteilte Datei herunterlädt Notebook-Likes: Wenn jemand dein öffentliches Notebook mag Vorlagen-Likes: Wenn jemand deine veröffentlichte Vorlage mag Vorlage freigegeben: Wenn deine eingereichte Vorlage freigegeben wird Vorlage abgelehnt: Wenn deine"
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "eingereichte Vorlage abgelehnt wird Neue Wolke-Dateien: Neue Dateien in den Wolke-Ordnern deiner Notebooks Tagesbriefing: Wenn Groala dir dein Briefing für den Tag schreibt Friends: Wenn dir ein Friend von sich aus schreibt Friends: braucht dich: Wenn ein Friend nach Fehlern pausiert und du ihn wieder einschalten musst Chatbot braucht dich: Wenn ein Chatbot sein Tageslimit erreicht oder viele Antworten nicht geholfen haben KI-Schnitt fertig: Wenn dein KI-Schnitt zur Vorschau bereitsteht KI-Schnitt fehlgeschlagen: Wenn ein KI-Schnitt nicht erstellt werden konnte Meeting ausgewertet: Wenn die Auswertung deines Meetings fertig ist Meeting-Auswertung fehlgeschlagen: Wenn ein Meeting nicht ausgewertet werden konnte Antwort auf Terminumfrage: Wenn jemand auf deine Terminumfrage antwortet Termin festgelegt: Wenn bei einer Terminumfrage, auf die du geantwortet hast, der Termin steht Support (Admin): Wenn jemand dem Support schreibt Antworten vom Support: Wenn der Support auf dein Anliegen antwortet Domain verlängern: Wenn eine gekaufte Domain deiner Website verlängert werden muss Neue Avatare: Wenn neue Profil-Avatare verfügbar sind Datenschutz."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Die Einwilligungen, die der Grünerator von dir einholt, und unter „Deine Daten\" alles, was du über deine gespeicherten Inhalte wissen und mitnehmen willst. Die Einwilligungen gelten mit Wirkung für die Zukunft und lassen sich jederzeit zurücknehmen — was bereits verarbeitet wurde, bleibt davon unberührt. Reichweitenmessung: Anonyme Statistik mit Umami (eigene Server, EU). Nur nach Einwilligung — jederzeit widerrufbar Einwilligung in die KI-Verarbeitung: Ausdrückliche Einwilligung nach Art. 9 DSGVO, weil sich aus deinen Eingaben politische Meinungen ergeben können Sharepics zur Qualitätskontrolle: Kopien deiner Chat-Sharepics ohne Gesichter, nur für die Admins sichtbar und ohne deinen Namen, 90 Tage lang. Ausschalten löscht alle Kopien Daten exportieren: Deine Chats, Erinnerungen, Dokumente, Agents, Rezepte und Vorlagen als ZIP. Medien lädst du in der Mediathek herunter Geteilte Inhalte: Alles, was du per Link oder öffentlich teilst."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Hier kannst du jede Freigabe beenden Hochgeladene Dateien: Dateien, die du in Chats angehängt hast Gedächtnis: Was sich der Grünerator über dich merkt Konto: Gelöschtes aus dem Papierkorb zurückholen oder dein Konto mit allen Daten löschen Reichweitenmessung steuert die anonyme Statistik mit Umami, die wir auf eigenen Servern in der EU betreiben. Ohne deine Zustimmung wird das Skript gar nicht erst geladen; der Schalter gilt für den Browser, in dem du ihn umlegst. Einwilligung in die KI-Verarbeitung ist die ausdrückliche Einwilligung nach Art. 9 DSGVO: Weil über den Grünerator politische Inhalte entstehen, können sich aus deinen Eingaben politische Meinungen ergeben. Nimmst du sie zurück, fragen wir beim nächsten Aufruf der KI-Funktionen erneut. Sharepics zur Qualitätskontrolle erlaubt uns, Kopien deiner Chat-Sharepics aufzubewahren, damit die Admins die Qualität prüfen können — ohne deinen Namen, höchstens 90 Tage lang. Gespeichert wird nur der Aufbau des Sharepics, kein Bild; Sharepics mit eigenen Fotos oder Gesichtern bleiben außen vor. Gefragt wirst du nach deinem ersten Sharepic im Chat; schaltest du es aus, löschen wir sofort alle Kopien."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Daten exportieren lädt deine Chats, Erinnerungen, Dokumente, Agents, Rezepte, Vorlagen, Freigaben und deine Nutzung als ZIP herunter (Art. 15 und 20 DSGVO). Bilder, Videos und Audios stehen darin als Liste; die Dateien selbst lädst du in der Mediathek herunter. Geteilte Inhalte zeigt alles, was du per Link oder öffentlich teilst — Chats, Dokumente, Explainables, Notebooks, Datei-Transfers, Websites, Agents, Rezepte und Vorlagen — und beendet jede Freigabe mit einem Klick. Was du in Projekten teilst, siehst du im jeweiligen Projekt. Hochgeladene Dateien listet die Dateien, die du in Chats angehängt hast. Löschst du eine, verschwinden die Datei und ihr ausgelesener Text; Antworten, die der Grünerator schon daraus geschrieben hat, bleiben im Chat stehen. Anweisungen. Dauerhafte Hinweise, die der Grünerator bei jeder Antwort mitdenkt — ohne dass du sie jedes Mal neu schreiben musst. Ein freies Textfeld für Vorlieben wie „Duze die Leserinnen und schreibe knapp.\" Rollen. Deine Ämter und Ebenen: Ebene (Bund, Land, Kommune), Bundesland und Funktion. Daraus weiß der Grünerator, aus welcher Perspektive du schreibst, und schlägt passende Quellen und Formulierungen vor."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Rollen: Deine Ämter und Ebenen — der Grünerator richtet Ansprache und Inhalte danach aus. Anlegen und Ändern am Rechner. Landesverband. Der Bereich für deinen Landesverband. Er erscheint nur, wenn dir einer zugeteilt ist — über eine Rolle in der Landesgeschäftsstelle oder als Admin eines Landesverbands — und trägt dann dessen Namen. Oben führen drei Kacheln zu Notebook, Projekt und Rezepten deines Landesverbands. Der Schalter In der Seitenleiste blendet den Eintrag mit diesen drei Zielen in der linken Leiste ein oder aus. Darunter folgt, nur für Admins des Landesverbands, die Verwaltung: wer im Landesvorsitz in Pressemitteilungen zitiert werden darf, die Lage im Land (Regierungschefin, Koalition, ob die Grünen im Landtag vertreten sind), die Rezepte des Landesverbands mit Vorgaben für alle, was für den ganzen Landesverband geteilt ist, und die Liste der Nutzerinnen. Erinnerungen. Was sich der Grünerator aus euren Gesprächen dauerhaft gemerkt hat. Du siehst jeden Eintrag, kannst suchen, einzelne löschen oder eigene hinzufügen. Gedächtnis: Der Grünerator merkt sich, was du ihm ausdrücklich sagst („merk dir …\") — und berücksichtigt es in jedem Chat."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Aus: nichts wird gespeichert oder verwendet. Von selbst merken: Der Grünerator liest ab und zu mit, was du selbst in den Chat schreibst, und merkt sich Dauerhaftes über dich. Anhänge und lange eingefügte Texte liest er dafür nicht. Was er behalten hat, findest du unten mit dem Filter „Automatisch“; dort kannst du es ändern oder löschen. Erinnerungen entstehen im Gespräch von selbst — dieser Bereich ist die Kontrolle darüber, nicht die einzige Quelle. Alles auf einmal löschen ist möglich und wird vorher abgefragt. KI-Modelle. Welche KI-Modelle du im Chat nutzt. Du legst fest, mit welchem Tier ein neuer Chat startet, welches Modell hinter jedem Tier steht, welche Tiere im Modellwähler stehen und womit Bilder gemalt werden. Standardmodell: Mit welchem Tier ein neuer Chat startet. Eine Wahl im Chat gilt weiter, bis du die Seite neu lädst. Stufen: Welches Modell hinter Supergrün, Speed und Ultra steht, ob es vor der Antwort nachdenkt und welche Tiere im Chat zur Wahl stehen. Automatisch denkt es bei Recherchen, Vergleichen und ausführlichen Aufträgen, Gründlich bei jeder Antwort (10 bis 30 Sekunden länger), Schnell so wenig wie möglich."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Bienenelfe denkt nie, weil es sonst die Antwort nicht rechtzeitig schafft. Ausgewogen ist immer dabei; Panda und Test erscheinen nur nach Freischaltung. Sharepic-Modell: Welches Modell deine Sharepics entwirft. Mistral 5 Flash ist die Vorgabe und meist schneller fertig. Bildmodell: Womit der Grünerator Bilder malt, wenn du nichts anderes sagst. Jede Stufe bietet nur Modelle an, die zu ihrem Namen passen: Supergrün Gemma 4 (Eco) oder Bienenelfe bei Hetzner, Speed Mistral 5 Nano oder Gemma 4 (Speed), Ultra Mistral 5 Flash oder Inkling 2 Small. Fällt das gewählte Modell aus, springt die Voreinstellung der Stufe ein. Die Wahl gilt im Chat und im Notebook. Dokumente, Sharepics und die übrigen Funktionen haben feste Modelle. Reisen & Briefe. Reisekosten (experimentell) und Briefköpfe an einem Ort. Jede Zeile zeigt nur, was hinterlegt ist; geändert wird über Bearbeiten in einem Dialog. Die festen Angaben für Reisekostenabrechnungen (Funktion, Wahl oder Beschluss, Anschrift, Telefon) gelten für jede Abrechnung, im Reisekosten-Grünerator wie im Chat, der damit das Formular ausfüllt, ohne nachzufragen. Angaben für Abrechnungen: Funktion, Wahl/Beschluss, Anschrift und Telefon."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Der Grünerator trägt sie in jede Reisekostenabrechnung ein, auch im Chat. Bankverbindung: IBAN und BIC bleiben nur in diesem Browser. Im Chat bleibt die IBAN leer und wird auf dem Ausdruck von Hand eingetragen. Deine Abrechnungen: Alle gespeicherten Abrechnungen, auch die im Chat erstellten Briefköpfe: Absender, Versandweg und eigenes Briefpapier für den PDF-Export von Briefen IBAN und BIC stehen unter Bankverbindung und bleiben nur in diesem Browser; der Grünerator speichert sie nie. In Dateien aus dem Chat bleibt das Feld deshalb frei zum Eintragen. Unter Gliederung (experimentell) wählst du deinen Landesverband oder den Bundesverband. Der Chat füllt dann dessen Formular aus und rechnet mit dessen Sätzen. Hat die Gliederung noch kein Formular hinterlegt, kannst du dein eigenes (PDF oder Excel) hochladen; die Sätze und die Zuordnung der Felder lassen sich prüfen und korrigieren. LV-Admins hinterlegen das Formular für alle unter Landesverband. Darunter stehen deine Abrechnungen als Kacheln, auch die, die der Chat angelegt hat; eine Kachel öffnet die Abrechnung, die letzte legt eine neue an. Ganz unten die Briefköpfe für den PDF-Export von Briefen."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Du kannst mehrere anlegen, etwa für Kreisverband und Fraktion, und beim Export auswählen, welcher oben links erscheint. Genau einer ist der Standard; löschst du ihn, rückt ein anderer nach. Konnektoren. Externe Dienste, die der Chat mitbenutzen darf. Ist einer verbunden, kannst du ihn im Gespräch ansprechen — wie das im Detail geht, steht unter Konnektoren. Konnektoren: Verbundene Dienste, die im Chat als eigene Quelle ansprechbar sind Microsoft 365 (experimentell) verbindet dein OneDrive; danach wählst du Dateien im Chat über die Erwähnung aus. Google Workspace (experimentell) verbindet dein Google Drive. Im Chat öffnet sich dafür die Dateiauswahl von Google; der Grünerator liest nur die Dateien, die du dort auswählst. Immer erlaubte Werkzeuge listet, was du im Chat mit „Immer erlauben\" freigegeben hast — diese Werkzeuge laufen ohne Rückfrage. Entfernst du eines, fragt der Chat vor der nächsten Ausführung wieder nach. Die Liste erscheint erst, wenn es eine solche Freigabe gibt. Wolke & Grüne Tools. Die Verbindung zur Grünen Wolke (Nextcloud) und die Grünen Tools, die der Grünerator für dich bedient."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Über einen Freigabe-Link liest der Grünerator die Dateien eines Ordners — im Chat per Erwähnung, in Notebooks und im Docs-Editor. Er liest nur, er schreibt nichts zurück. Ein Assistent führt durch die Einrichtung. Antragsgrün (experimentell): die Seiten, die der Grünerator für dich auf antragsgruen.de angelegt hat. Solange er dort Admin ist, kann er im Chat Anträge einreichen und die Tagesordnung pflegen — jeweils erst, wenn du bestätigst. Der Abschnitt erscheint nur, wo der Grünerator Antragsgrün-Seiten anlegen kann oder du schon eine hast. Antragsgrün lässt den Grünerator sich nicht selbst austragen. Zugriff entziehen zeigt, welches Konto du in der Personenverwaltung deiner Seite entfernst, und prüft danach, ob der Zugriff weg ist. Aus der Liste entfernen löscht nur unseren Eintrag: Der Grünerator speichert danach nichts mehr über die Seite, die Seite selbst bleibt bestehen. Umfragen (experimentell): die Umfragen und Terminfindungen, die der Grünerator für dich auf nuudel.digitalcourage.de angelegt hat. Im Chat kann er ihr Ergebnis lesen und sie nach deiner Freigabe ändern oder löschen."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Öffnen führt zur Umfrage, wie die Teilnehmenden sie sehen; Verwalten zur Admin-Seite bei nuudel. Bei Umfragen löscht Aus der Liste entfernen ebenfalls nur unseren Eintrag: Der Grünerator vergisst den Admin-Link, die Umfrage bleibt bei nuudel bestehen, bis sie abläuft. Nutzung. Dein Stand heute und was du mit dem Grünerator gemacht hast: oben die Bäume, darunter deine Werke über die gesamte Zeit und der KI-Verbrauch der letzten 7, 30 oder 90 Tage — Anfragen, Bilder, Transkriptionen, Web-Recherchen und Sprachausgabe. Bäume: Dein tägliches Kontingent für Bilder, Sprachausgabe, Übersetzungen und Tiefenrecherche Nutzung: Was du erstellt hast und wie viele Anfragen, Bilder und Recherchen auf dein Konto gehen Bäume sind dein tägliches Guthaben für alles, was spürbar Rechenleistung braucht: KI-Bilder, Grünerator Voice, den Übersetzer und die Tiefenrecherche. Jedes Konto hat 10 Bäume am Tag; sie werden um Mitternacht (UTC) zurückgesetzt, angezeigt in deiner Ortszeit. Wer den Grünerator-Newsletter abonniert hat, bekommt 5 Bäume mehr — 15 statt 10. Das zählt nur, wenn die abonnierte Adresse dieselbe ist wie die deines Grünerator-Kontos."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Ein Baum entspricht einem KI-Bild mit dem Standardmodell (0,5 beim kleinen, 2 beim großen), 3 Minuten Sprachausgabe, 20.000 Zeichen Übersetzung (2,5 für ein ganzes Dokument) oder einer Tiefenrecherche. Auf manchen Instanzen (etwa bgst) ist das Kontingent unbegrenzt. Der Vergleich mit ChatGPT zeigt, wie viel CO₂ und Strom dieselbe Textarbeit dort gekostet hätte; „So rechnen wir\" klappt die Herleitung auf. Welche Modelle und Anbieter dahinter arbeiten, steht auf der Transparenz-Seite, nicht hier. Hier gibt es nichts einzustellen — der Bereich zeigt nur an. Automatische Hintergrundprozesse zählen nicht mit. Der Link /settings/baeume führt weiterhin hierher. Support. Kontaktwege, wenn etwas klemmt oder dir etwas fehlt: der Chat-Kanal der Community und eine E-Mail-Adresse. Hier gibt es nichts einzustellen. Support: Wo du Hilfe bekommst und Rückmeldung loswirst"
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Wenn etwas fehlt",
    "anchor": "#wenn-etwas-fehlt",
    "category": "Sonstiges",
    "text": "Manche Bereiche brauchen eine Verbindung. Wolke und Konnektoren zeigen erst etwas, wenn du dort einen Dienst verbunden hast — vorher stehen sie leer da, das ist kein Fehler. Name und E-Mail lassen sich hier nicht ändern. Sie stammen aus deinem Grünen Login. Änderst du sie dort, sind sie nach der nächsten Anmeldung auch hier aktuell. Nicht jede Umgebung zeigt alle Bereiche. Einzelne Funktionen werden schrittweise freigegeben; fehlt ein Bereich bei dir, ist er für deinen Zugang noch nicht aktiv. --- Die Bereiche, Beschriftungen und Auswahlmöglichkeiten auf dieser Seite stammen direkt aus dem Programmcode des Grünerators. Kommt eine Einstellung dazu oder ändert sich ihre Bezeichnung, meldet sich die Doku-Prüfung von selbst — die Seite kann also nicht stillschweigend veralten."
  },
  {
    "url": "/docs/sonstiges/inhaltsdatenbank",
    "pageTitle": "Inhaltsdatenbank",
    "heading": "Aktualisierung",
    "anchor": "#aktualisierung",
    "category": "Sonstiges",
    "text": "Landesverbände: Stündlich zwischen 06:00 und 22:00 Uhr Alle anderen Quellen: Täglich um 03:00 Uhr Die Synchronisation läuft automatisch über GitHub Actions. Neue Inhalte werden erkannt, in Textabschnitte aufgeteilt und als Vektoren (Embeddings) gespeichert."
  },
  {
    "url": "/docs/sonstiges/inhaltsdatenbank",
    "pageTitle": "Inhaltsdatenbank",
    "heading": "Landesverbände",
    "anchor": "#landesverbände",
    "category": "Sonstiges",
    "text": "Die Landesverbände-Sammlung enthält 37.590 Vektoren aus 17 Quellen. Landesverband | Kürzel | Vektoren | ------------------------------- | ------ | ---------: | Nordrhein-Westfalen | NRW | 5.400 | Berlin | BE | 4.910 | Hessen Fraktion | HE-F | 3.402 | Bayern Fraktion | BY-F | 2.721 | Nordrhein-Westfalen Fraktion | NRW-F | 2.660 | Thüringen | TH | 2.506 | Mecklenburg-Vorpommern Fraktion | MV-F | 2.429 | Brandenburg | BB | 2.428 | Berlin Fraktion | BE-F | 2.351 | Saarland | SL | 2.261 | Sachsen | SN | 1.734 | Sachsen-Anhalt Fraktion | LSA-F | 1.386 | Mecklenburg-Vorpommern | MV | 1.195 | Bayern | BY | 1.120 | Sachsen-Anhalt | LSA | 620 | Hessen | HE | 423 | Hamburg | HH | 44 | Gesamt | | 37.590 |"
  },
  {
    "url": "/docs/sonstiges/inhaltsdatenbank",
    "pageTitle": "Inhaltsdatenbank",
    "heading": "Sammlungen",
    "anchor": "#sammlungen",
    "category": "Sonstiges",
    "text": "Sammlung | Vektoren | ----------------------- | ------------: | Abgeordnetenhaus Berlin | 841.323 | Landtag NRW | 705.141 | Landesverbände | 37.590 | Abgeordnetenwatch | 21.368 | KommunalWiki | 6.833 | Bundestag | 3.417 | Social-Media-Beispiele | 3.291 | Böll-Stiftung | 2.939 | gruene.de | 1.692 | gruene.at | 1.666 | Grundsatzprogramm | 968 | Grünblog | 712 | Grüne Österreich | 645 | Gesamt | 1.627.585 |"
  },
  {
    "url": "/docs/sonstiges/inhaltsdatenbank",
    "pageTitle": "Inhaltsdatenbank",
    "heading": "Übersicht",
    "anchor": "#übersicht",
    "category": "Sonstiges",
    "text": "Der Grünerator durchsucht und indexiert Inhalte aus verschiedenen Quellen der Grünen Partei. Insgesamt sind 1.627.585 Vektoren in der Datenbank gespeichert."
  },
  {
    "url": "/docs/sonstiges/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Kennzeichnung grünerierter Inhalte",
    "anchor": "",
    "category": "Sonstiges",
    "text": "Bei KI-Inhalten unterscheiden sich die Transparenzpflichten je nach Inhalt und Verwendung. Die Anforderungen für Anbieter und für Menschen oder Organisationen, die solche Inhalte veröffentlichen, sind in Artikel 50 des EU AI Act geregelt."
  },
  {
    "url": "/docs/sonstiges/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Grundsätzlich: Kennzeichnungspflicht bei KI-Texten",
    "anchor": "#grundsätzlich-kennzeichnungspflicht-bei-ki-texten",
    "category": "Sonstiges",
    "text": "Wenn du einen KI-generierten oder KI-veränderten Text veröffentlichst, um die Öffentlichkeit über eine Angelegenheit von öffentlichem Interesse zu informieren, ist der KI-Einsatz grundsätzlich offenzulegen. Das kann etwa auf politische Öffentlichkeitsarbeit zutreffen."
  },
  {
    "url": "/docs/sonstiges/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "KI-Bilder, Videos und Audio",
    "anchor": "#ki-bilder-videos-und-audio",
    "category": "Sonstiges",
    "text": "Wer KI-generierte oder bearbeitete Bild-, Video- oder Toninhalte veröffentlicht, die als Deepfake gelten, muss grundsätzlich offenlegen, dass sie künstlich erzeugt oder verändert wurden. Für offensichtlich künstlerische, satirische oder fiktionale Inhalte gibt es eine angepasste Form der Offenlegung. Artikel 50 Absatz 4 Die maschinenlesbare Kennzeichnung in der Datei ist eine eigene Pflicht für Anbieter entsprechender KI-Systeme. In der Originaldatei eines KI-Bildes aus dem Grünerator-Chat steckt sie in den Metadaten. Für einen sichtbaren Hinweis kannst du zum Beispiel „KI-generiert mit dem Grünerator“ ins Motiv oder den Begleittext schreiben. Die Anleitung zu KI-Bildern zeigt, worauf du beim Export achten solltest."
  },
  {
    "url": "/docs/sonstiges/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Präzise Kennzeichnung",
    "anchor": "#präzise-kennzeichnung",
    "category": "Sonstiges",
    "text": "Beschreibe, wofür du den Grünerator eingesetzt hast. Bei einem Bild kannst du etwa schreiben „Die Illustration wurde mit dem Grünerator erzeugt“. Für einen Text passt zum Beispiel „Der Grünerator hat beim Formulieren geholfen. Die Redaktion hat die Angaben geprüft und verantwortet die veröffentlichte Fassung.“"
  },
  {
    "url": "/docs/sonstiges/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Wichtige Ausnahme – redaktionelle Verantwortung",
    "anchor": "#wichtige-ausnahme--redaktionelle-verantwortung",
    "category": "Sonstiges",
    "text": "Bei solchen Texten gibt es eine Ausnahme, wenn Menschen den Inhalt geprüft oder redaktionell kontrolliert haben und eine Person oder Organisation die redaktionelle Verantwortung für die Veröffentlichung übernimmt. Bei einer Pressemitteilung heißt das beispielsweise, dass die Redaktion Zahlen, Zitate und Aussagen vor der Veröffentlichung überprüft und für die veröffentlichte Fassung verantwortlich ist."
  },
  {
    "url": "/docs/sonstiges/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Deine Daten im Grünerator",
    "anchor": "",
    "category": "Sonstiges",
    "text": "Landesverbände und Abgeordnetenbüros können über dieses Angebot ein Notebook für ihre Organisation anfragen. Damit stellt ihr beispielsweise eigene Beschlüsse oder Positionspapiere für die Recherche bereit und unterstützt die kostenfreie Nutzung des Grünerators durch Basismitglieder und Ehrenamtliche. Ein eigenes Notebook für deine Arbeit kannst du direkt im Grünerator anlegen. Die Anleitung zeigt, wie du Dokumente hinzufügst und den Zugriff festlegst. Eigenes Notebook erstellen"
  },
  {
    "url": "/docs/sonstiges/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Ablauf & Kontakt",
    "anchor": "#ablauf--kontakt",
    "category": "Sonstiges",
    "text": "Schreibt, für welche Organisation ihr ein Notebook einrichten möchtet und welche Quellen ihr einbinden wollt. Die Konditionen könnt ihr bei der Anfrage bestätigen lassen. Notebook anfragen Legt fest, wer die Inhalte pflegt und wer Zugriff erhält. Wie die Freigabe und die Auswahl im Chat funktionieren, steht in der Notebook-Anleitung."
  },
  {
    "url": "/docs/sonstiges/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Preise für Landesverbände (pro Notebook / Jahr)",
    "anchor": "#preise-für-landesverbände-pro-notebook--jahr",
    "category": "Sonstiges",
    "text": "Groß (≥ 20.000): 7.000 € Baden‑Württemberg, Bayern, Nordrhein‑Westfalen Mittel (10.000–19.999): 3.500 € Berlin, Hessen, Niedersachsen Klein (5.000–9.999): 1.500 € Hamburg, Rheinland‑Pfalz, Schleswig‑Holstein Sehr klein (< 5.000): 750 € Bremen, Saarland Ostdeutsche Landesverbände: kostenfrei Brandenburg, Mecklenburg‑Vorpommern, Sachsen, Sachsen‑Anhalt, Thüringen"
  },
  {
    "url": "/docs/sonstiges/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Warum ein Notebook erwerben?",
    "anchor": "#warum-ein-notebook-erwerben",
    "category": "Sonstiges",
    "text": "Wenn ihr das Notebook für eine Frage auswählt, kann der Grünerator passende Stellen aus euren Dokumenten als Quellen heranziehen. Sicherer, dauerhafter, kostenfreier Zugang für Basismitglieder. Priorisierte Weiterentwicklung zugunsten der kommunalen Arbeit und Ehrenamtlichen."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Risiken und Gefahren",
    "anchor": "",
    "category": "Sonstiges",
    "text": "Sprachmodelle helfen beim Entwerfen, Zusammenfassen und Recherchieren. Auch ein flüssig geschriebener Text kann falsche Zahlen, verzerrte Darstellungen oder erfundene Quellen enthalten. Für die politische Arbeit lohnt sich deshalb eine Prüfung vor der Weitergabe."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "3. Regulatorische Risiken und verbotene Praktiken laut EU AI Act",
    "anchor": "#3-regulatorische-risiken-und-verbotene-praktiken-laut-eu-ai-act",
    "category": "Sonstiges",
    "text": "Der EU AI Act regelt KI nach Verwendungszweck und Risiko. Überblick der Europäischen Kommission"
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Begrenztes Kontextfenster",
    "anchor": "#begrenztes-kontextfenster",
    "category": "Sonstiges",
    "text": "Ein Modell verarbeitet pro Anfrage nur eine begrenzte Menge an Tokens, also Textbausteinen. Dazu zählen neben deiner Frage auch der mitgegebene Verlauf und Quellen. In langen Gesprächen können ältere Details fehlen oder zusammengefasst werden. Wiederhole die entscheidenden Vorgaben, wenn sie für einen neuen Schritt gebraucht werden. Erklärung zu Tokens und Kontextgrenzen"
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Datenschutzbedenken",
    "anchor": "#datenschutzbedenken",
    "category": "Sonstiges",
    "text": "Prüfe vor dem Hochladen, welche Informationen ihr für die Aufgabe braucht und weitergeben dürft. Für einen Textentwurf genügt oft eine Fassung ohne Namen, Kontaktdaten oder vertrauliche Fallangaben. Informationen zur Verarbeitung findest du in den Datenschutzhinweisen des Grünerators."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Fazit",
    "anchor": "#fazit",
    "category": "Sonstiges",
    "text": "Prüfe Namen, Zahlen, Zitate und Rechtsgrundlagen vor der Veröffentlichung, beschränke die übermittelten Daten auf das Nötige und mach kenntlich, wenn der Inhalt durch KI erzeugt oder verändert wurde. Wie Sprachmodelle funktionieren"
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Fehlinformation und Manipulation",
    "anchor": "#fehlinformation-und-manipulation",
    "category": "Sonstiges",
    "text": "Mit generativer KI lassen sich Texte, Bilder, Stimmen und Videos verändern oder nachbilden. Besonders täuschende Aufnahmen realer Personen oder Ereignisse werden als Deepfakes bezeichnet. Prüfe Herkunft und ursprünglichen Kontext, bevor du fragliche Inhalte weiterverbreitest. Für eigene Veröffentlichungen hilft der Kennzeichnungs-Guide."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Halluzinationen",
    "anchor": "#halluzinationen",
    "category": "Sonstiges",
    "text": "Ein Sprachmodell kann falsche Angaben als sichere Fakten ausgeben. Das betrifft auch scheinbar genaue Zitate, URLs und Paragrafen. Öffne Belege, die eine Antwort nennt, und prüfe, ob sie die Aussage tatsächlich stützen. Bei Angaben zu einem Antrag lohnt sich der Vergleich mit dem Originalbeschluss oder der amtlichen Quelle. Technischer Bericht zu GPT-4"
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Kosten und Effizienz",
    "anchor": "#kosten-und-effizienz",
    "category": "Sonstiges",
    "text": "Training und Betrieb brauchen Rechenleistung, Energie und Infrastruktur. Aufwand und Antwortzeit hängen unter anderem vom Modell und von der Aufgabe ab. Wie der Grünerator mit diesen Kosten und dem Energieverbrauch umgeht, steht unter Nachhaltigkeit."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Mangel an gesundem Menschenverstand",
    "anchor": "#mangel-an-gesundem-menschenverstand",
    "category": "Sonstiges",
    "text": "Ein Modell arbeitet mit dem Kontext, den es erhält. Fehlen etwa die Zuständigkeit eines Gremiums oder der Termin eines Beschlusses, kann es Lücken durch plausible Annahmen füllen. Gib solche Fakten mit und lass Annahmen kenntlich machen."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Mangelnde Interpretierbarkeit",
    "anchor": "#mangelnde-interpretierbarkeit",
    "category": "Sonstiges",
    "text": "Die Vorgänge in einem Modell sind nur teilweise nachvollziehbar. Eine ausgegebene Begründung hilft dir, einzelne Behauptungen zu prüfen. Ob sie fachlich trägt, entscheidest du anhand überprüfbarer Informationen."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Schädliche Inhalte und Missbrauchspotenzial",
    "anchor": "#schädliche-inhalte-und-missbrauchspotenzial",
    "category": "Sonstiges",
    "text": "Generative KI kann die Verbreitung von Hass, Belästigung, Betrug oder Falschinformationen erleichtern. Bei scheinbar persönlichen Nachrichten mit einer Geldforderung oder Bitte um Zugangsdaten prüfe die Identität über einen bekannten Kontaktweg."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Schwierige Leistungsvorhersage bei Skalierung",
    "anchor": "#schwierige-leistungsvorhersage-bei-skalierung",
    "category": "Sonstiges",
    "text": "Größere Modelle können in manchen Aufgaben besser abschneiden. Für die eigene Arbeit zählen Ergebnisse im konkreten Einsatz, etwa bei der Prüfung von Quellen, bei langen Dokumenten oder bei sprachlichen Besonderheiten."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Systemische Risiken von KI-Modellen mit allgemeinem Verwendungszweck",
    "anchor": "#systemische-risiken-von-ki-modellen-mit-allgemeinem-verwendungszweck",
    "category": "Sonstiges",
    "text": "Bei manchen universell einsetzbaren Modellen können Risiken weit über einzelne Antworten hinausreichen. Ein hoher Trainingsaufwand ist ein Kriterium für die Einstufung. Auch Fähigkeiten und Wirkung des Modells spielen eine Rolle. Anbieter entsprechend eingestufter Modelle müssen unter anderem Risiken bewerten und mindern. AI Act, Artikel 51 und 55"
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Verbotene KI-Praktiken (Artikel 5 des AI Act)",
    "anchor": "#verbotene-ki-praktiken-artikel-5-des-ai-act",
    "category": "Sonstiges",
    "text": "Die folgenden Punkte fassen wichtige Anwendungsfälle zusammen. Voraussetzungen und Ausnahmen stehen im Artikel 5. #### Manipulative KI-Systeme Das Verbot erfasst bestimmte unterschwellige, absichtlich manipulative oder täuschende Verfahren sowie das Ausnutzen von Schutzbedürftigkeit, etwa wegen Alters, Behinderung oder sozialer Lage. Entscheidend sind die Voraussetzungen im Gesetz, darunter die wesentliche Beeinflussung des Verhaltens und ein erheblicher Schaden oder dessen hinreichende Wahrscheinlichkeit. #### Soziale Bewertung (Social Scoring) Das Verbot greift bei KI-gestützten sozialen Bewertungen, die zu einer Benachteiligung in einem sachfremden Zusammenhang oder zu einer ungerechtfertigten beziehungsweise unverhältnismäßigen Benachteiligung führen. #### Echtzeit-Biometrische Fernidentifizierung Der AI Act beschränkt die biometrische Echtzeit-Fernidentifizierung für die Strafverfolgung im öffentlich zugänglichen Raum. Sie ist dort grundsätzlich untersagt. Für eng begrenzte Ausnahmen gelten strenge Voraussetzungen und besondere Genehmigungsregeln."
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Verbotene KI-Praktiken (Artikel 5 des AI Act)",
    "anchor": "#verbotene-ki-praktiken-artikel-5-des-ai-act",
    "category": "Sonstiges",
    "text": "#### Risikobewertung von Straftaten basierend auf Profiling Verboten sind Systeme, die das individuelle Risiko einer Straftat allein aus Profiling oder persönlichen Merkmalen ableiten. Für die Unterstützung einer menschlichen Bewertung auf Grundlage überprüfbarer Tatsachen mit direktem Bezug zu einer Straftat enthält der Artikel eine Ausnahme. #### Weitere verbotene Praktiken Der Artikel erfasst auch das wahllose Sammeln von Gesichtsbildern zur Erstellung oder Erweiterung von Gesichtserkennungsdatenbanken. Emotionserkennung am Arbeitsplatz oder in Bildungseinrichtungen ist grundsätzlich untersagt. Der Artikel sieht Ausnahmen für medizinische und sicherheitsbezogene Zwecke vor. Das Verbot erfasst die Ableitung bestimmter sensibler Merkmale mittels biometrischer Kategorisierung, etwa politischer Einstellungen oder religiöser Überzeugungen. Auch hier enthält der Artikel Ausnahmen. Seit dem 2. Dezember 2026 gelten zusätzliche Verbote für bestimmte KI-Anwendungen, die intime Inhalte ohne Einwilligung oder Darstellungen sexuellen Kindesmissbrauchs erzeugen oder verändern. Änderungsverordnung zum AI Act"
  },
  {
    "url": "/docs/sonstiges/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Verzerrungen (Bias)",
    "anchor": "#verzerrungen-bias",
    "category": "Sonstiges",
    "text": "Modelle können Ungleichheiten aus Trainingsdaten reproduzieren. Beispielsweise können sie verschiedene sprachliche oder gesellschaftliche Perspektiven unterschiedlich gut abbilden. Achte beim Prüfen darauf, welche Betroffenen vorkommen, welche fehlen und ob der Text einer Gruppe pauschal Eigenschaften zuschreibt."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Wie diese Doku entsteht",
    "anchor": "",
    "category": "Sonstiges",
    "text": "Diese Dokumentation beschreibt ein Werkzeug, das sich fast wöchentlich ändert. Damit die Beschreibung nicht still veraltet, entsteht sie größtenteils direkt am Quellcode des Grünerators — die Aufzählungen werden maschinell aus ihm ausgelesen, die erklärenden Texte zum überwiegenden Teil von einer KI geschrieben, die den Code dabei mitliest. Weil das eine ungewöhnliche Arbeitsweise ist, steht hier offen, welcher Teil woher kommt. Der größte Teil dieser Doku ist von einer KI geschrieben — beauftragt, gegengelesen und freigegeben von Menschen. Die Listen darin stammen nicht aus der KI, sondern werden Wort für Wort aus dem Quellcode ausgelesen."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Drei Schichten, drei Verfahren",
    "anchor": "#drei-schichten-drei-verfahren",
    "category": "Sonstiges",
    "text": "Schicht | Wer macht es | Kann es sich irren? | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | Listen und Namen — Werkzeuge, Einstellungen, Chat-Fähigkeiten, Dateilimits | Ein Programm liest den Quellcode aus. Keine KI beteiligt. | Nein. Es steht wörtlich das da, was im Code steht — oder der Bau der Seite schlägt fehl. | Erklärender Text — Anleitungen, Beispiele, Einordnungen | Überwiegend eine KI, die den Quellcode mitliest. Ein Mensch beauftragt, liest gegen und gibt frei. | Ja. Text kann danebenliegen oder veralten. | Prüfung — Stimmt der Text noch mit der App überein? | Eine zweite KI, die nur lesen darf: Sie vergleicht Artikel und Code und meldet Abweichungen, ändert aber nichts. | Ja. Sie meldet Verdachtsfälle, entscheiden tun Menschen. | Die zweite und die dritte Zeile sind bewusst getrennt."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Drei Schichten, drei Verfahren",
    "anchor": "#drei-schichten-drei-verfahren",
    "category": "Sonstiges",
    "text": "Beim Schreiben arbeitet die KI in einer beauftragten Sitzung: Ein Mensch gibt vor, was dokumentiert werden soll, die KI liest den zugehörigen Code und formuliert; veröffentlicht wird erst, wenn ein Mensch die Änderung geprüft und übernommen hat. Nichts davon geht ungelesen online. Die Prüf-KI dagegen läuft unbeaufsichtigt nach Zeitplan — und darf deshalb ausschließlich lesen. Sie hat kein Schreibrecht auf die Dateien und kann nichts veröffentlichen; was sie findet, wird zu einer Aufgabe für einen Menschen."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Grenzen",
    "anchor": "#grenzen",
    "category": "Sonstiges",
    "text": "Ein von einer KI geschriebener Absatz kann flüssig klingen und trotzdem falsch sein. Das Gegenlesen durch Menschen und die wöchentliche Prüfung fangen vieles ab, aber nicht alles. Der KI-Agent kann sich irren — in beide Richtungen. Er meldet manchmal etwas, das in Ordnung ist, und er übersieht manchmal etwas. Er ist eine zusätzliche Sicherung, keine Garantie. Zwischen zwei Prüfungen liegt bis zu eine Woche. Direkt nach einer Änderung am Grünerator kann ein Absatz kurzzeitig veraltet sein. Screenshots werden nicht automatisch geprüft. Ältere Bilder zeigen deshalb manchmal noch frühere Bezeichnungen. Wenn dir etwas auffällt, das nicht mehr stimmt: melde es auf GitHub oder schreib uns. Das ist immer noch der schnellste Weg — die Automatik ersetzt keine aufmerksamen Leserinnen und Leser."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Selbst nachsehen",
    "anchor": "#selbst-nachsehen",
    "category": "Sonstiges",
    "text": "Der gesamte Grünerator ist quelloffen, dieses Verfahren also auch. Die Skripte, die den Code auslesen, liegen unter documentation/scripts/, die Prüfung unter apps/api/check-docs-freshness.ts, die zugehörigen Abläufe in .github/workflows/ (alle Dateien, die mit docs- beginnen). Diese Seite ist die Kennzeichnung, die wir selbst für richtig halten: offenlegen, wo KI im Spiel war, statt es zu verschweigen. Wie das für deine eigenen Texte aussieht, steht im Kennzeichnungs-Guide."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Was blockiert und was nur meldet",
    "anchor": "#was-blockiert-und-was-nur-meldet",
    "category": "Sonstiges",
    "text": "Nicht jede Abweichung wiegt gleich schwer, deshalb gibt es zwei Härtegrade: Blockierend — die Änderung kann nicht übernommen werden: Eine ausgelesene Liste ist veraltet. Im Text steht ein Werkzeugname, den es im Code nicht mehr gibt. Ein Artikel wurde hinzugefügt oder umbenannt, ohne das Verzeichnis nachzuziehen, das der Chat für seine Quellenangaben nutzt. Nur meldend — es entsteht eine Aufgabe, aber nichts steht still: Eine neue Fähigkeit ist im Code da, aber noch nirgends beschrieben. Der KI-Agent hält eine Textstelle für veraltet. Die Trennung ist Absicht: Eine neue Funktion im Grünerator soll nicht daran scheitern, dass der passende Doku-Absatz noch fehlt. Umgekehrt soll ein nachweislich falscher Name gar nicht erst online gehen."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Was die KI prüft",
    "anchor": "#was-die-ki-prüft",
    "category": "Sonstiges",
    "text": "Ein Knopfname lässt sich maschinell abgleichen, ein Erklärabsatz nicht — er kann veralten, ohne dass ein einziges Wort im Code fehlt. Deshalb bekommt der geschriebene Teil eine eigene, wiederkehrende Prüfung: Jeden Freitagmorgen geht ein KI-Agent alle Anleitungsartikel durch. Er liest den Artikel, sucht die passenden Stellen im Quellcode und beantwortet eine Frage: Gibt es diesen Knopf, dieses Menü, diesen Ablauf noch so, wie der Text es behauptet? Bei Änderungen am Code läuft dieselbe Prüfung sofort — allerdings nur für die Artikel, die zum geänderten Bereich gehören. Das Ergebnis erscheint als Kommentar am Änderungsvorschlag, noch bevor er übernommen wird. Jeder Befund nennt Belege: die zitierte Stelle aus dem Artikel, die dazugehörige Stelle im Code und einen Vorschlag. Daraus wird eine Aufgabe auf GitHub, öffentlich einsehbar. Der Agent arbeitet mit einem Sprachmodell der Claude-Familie und ist auf Lesewerkzeuge beschränkt: Dateien lesen, Text suchen, Dateien finden. Schreiben, Befehle ausführen und ins Internet gehen kann er nicht."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Was die KI prüft",
    "anchor": "#was-die-ki-prüft",
    "category": "Sonstiges",
    "text": "Nicht geprüft werden Bereiche, denen kein Code gegenübersteht: das Newsletter-Archiv, die Grundlagenartikel über KI im Allgemeinen und interne Ablagen."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Was direkt aus dem Code kommt",
    "anchor": "#was-direkt-aus-dem-code-kommt",
    "category": "Sonstiges",
    "text": "Für die Teile, die reine Aufzählung sind, gibt es keine abgetippte Kopie in der Doku. Ein Skript liest die Konfigurationsdateien des Grünerators und schreibt daraus eine Datenliste, die die Doku-Seite beim Bauen einbindet: Was | Woraus | Wo du es siehst | ------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | Einstellungen | Der Aufbau des Einstellungen-Dialogs und alle Schalter darin | Einstellungen | Office-Funktionen | Die Verträge zwischen App und KI — und was der Editor davon wirklich ausführt | Tabellen bearbeiten, Präsentationen erstellen | Dateilimits, Sammlungen, Konnektoren | Die Upload-Prüfung und die Konnektor-Registry | Dateien anhängen, Konnektoren | Namen von Werkzeugen und Menüpunkten im Fließtext | Dieselben Konfigurationen | überall dort, wo ein Name genannt wird | Zwei Eigenschaften dieses Verfahrens sind entscheidend: Es wird nichts geraten."
  },
  {
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "pageTitle": "Wie diese Doku entsteht",
    "heading": "Was direkt aus dem Code kommt",
    "anchor": "#was-direkt-aus-dem-code-kommt",
    "category": "Sonstiges",
    "text": "Das Skript liest den Code als Struktur, so wie ein Editor das tut, und übernimmt nur Zeichenketten daraus. Die App selbst wird dabei nie ausgeführt. Veraltung bricht den Bau. Wird im Grünerator ein Werkzeug umbenannt und die Liste nicht neu erzeugt, schlägt die Prüfung im Pull Request fehl. Eine falsche Bezeichnung kann hier nicht unbemerkt online gehen. Was das Verfahren nicht leistet: Es beschreibt, was die App anbietet — nicht, ob es gut funktioniert oder wann man es benutzen sollte. Deshalb steht neben jeder ausgelesenen Liste geschriebener Text: Beispielfragen, Hinweise, Einordnung. Das ist die Hälfte aus der zweiten Zeile der Tabelle — meist von der KI formuliert, immer von einem Menschen freigegeben."
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Wie LLMs funktionieren",
    "anchor": "",
    "category": "Sonstiges",
    "text": "Ein großes Sprachmodell (LLM, englisch large language model) verarbeitet Sprache und kann zum Beispiel Texte entwerfen, zusammenfassen oder übersetzen. ChatGPT und der Grünerator sind Anwendungen, die Sprachmodelle für solche Aufgaben einsetzen."
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "1. Eingabeverarbeitung (Input Embedding & Tokenisierung)",
    "anchor": "#1-eingabeverarbeitung-input-embedding--tokenisierung",
    "category": "Sonstiges",
    "text": "Ein Tokenizer zerlegt die Frage in Tokens. Das können ganze Wörter, Wortteile, Zeichen oder Satzzeichen sein. Jedes Token bekommt eine Kennzahl. Daraus bildet das Modell Zahlenvektoren, mit denen es weiterrechnet. Wie Text in Tokens zerlegt wird"
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "2. Den Kontext mit Aufmerksamkeit verarbeiten",
    "anchor": "#2-den-kontext-mit-aufmerksamkeit-verarbeiten",
    "category": "Sonstiges",
    "text": "Der Aufmerksamkeitsmechanismus setzt die Tokens deiner Frage mit dem verfügbaren Gesprächskontext in Beziehung. Wenn du „für eine Stadt mit viel Durchzugsverkehr“ ergänzt, kann das die Antwort in Richtung Verkehrsberuhigung lenken. Transformer können unterschiedlich aufgebaut sein. Für viele textgenerierende Systeme reicht ein Decoder, der die Eingabe und den bisher erzeugten Text verarbeitet. Transformer-Architektur · Beispiel eines autoregressiven Sprachmodells"
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "3. Das nächste Token wählen",
    "anchor": "#3-das-nächste-token-wählen",
    "category": "Sonstiges",
    "text": "Das Modell schätzt, welche Tokens als Nächstes passen. Das gewählte Token kommt zum bisherigen Text hinzu. Dieser Vorgang wiederholt sich bis zum Ende der Antwort. Je nach Modell und Einstellungen kann bei gleicher Frage ein anderer Text entstehen. Ob die Vorschläge für eure Gemeinde passen, prüfst du anhand der verfügbaren Quellen. Technischer Bericht zu GPT-4"
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Der Lernprozess (Training)",
    "anchor": "#der-lernprozess-training",
    "category": "Sonstiges",
    "text": "Vortraining. Das Modell lernt aus vielen Beispielen. Bei GPT-Modellen gehört dazu die Aufgabe, in einer Folge das nächste Token vorherzusagen. Zusammensetzung und Umfang der Trainingsdaten hängen vom Modell ab. OpenAI hat für GPT-4 keine genaue Zusammensetzung der Trainingsdaten veröffentlicht. Technischer Bericht zu GPT-4 Nachtraining. Anbieter passen das Modell für bestimmte Aufgaben an, etwa für Dialoge. Dazu können Beispielantworten, menschliche Rückmeldungen oder automatisch bewertete Lösungen dienen. Nutzung im Chat. Eine Nachricht liefert Kontext für die aktuelle Aufgabe. Der Chat kann frühere Nachrichten oder gespeicherte Anweisungen mitgeben. Das Modell muss dafür nicht neu trainiert werden."
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Die Bausteine: Neuronale Netzwerke",
    "anchor": "#die-bausteine-neuronale-netzwerke",
    "category": "Sonstiges",
    "text": "Ein Sprachmodell enthält viele verknüpfte Rechenschritte. Gewichte sind Zahlen, die bestimmen, wie stark sich Eingaben auf das Ergebnis auswirken. Beim Training werden diese Zahlen angepasst. Viele Sprachmodelle arbeiten mit Transformern. Deren Aufmerksamkeitsmechanismus nutzt Beziehungen zwischen den Bausteinen einer Eingabe, um deren Kontext zu erfassen. Attention Is All You Need"
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Quelle",
    "anchor": "#quelle",
    "category": "Sonstiges",
    "text": "Zum Weiterlesen findest du hier die Einführung von Briganti (2024) und die Risiken von Sprachmodellen in der Praxis."
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Was Chat-Anwendungen zusätzlich können",
    "anchor": "#was-chat-anwendungen-zusätzlich-können",
    "category": "Sonstiges",
    "text": "Quellen heranziehen. Der Grünerator kann Inhalte aus Websuche, hochgeladenen Dateien oder Notebooks in den aktuellen Auftrag aufnehmen. Für einen Antrag zur Luftqualität kannst du beispielsweise den Messbericht anhängen und die Antwort mit dem Bericht vergleichen. Dateien im Chat anhängen Werkzeuge einsetzen. Ein Chat kann ein passendes Werkzeug ansprechen, zum Beispiel um ein Bild zu erstellen. KI-Bilder im Grünerator erstellen Bilder verarbeiten. Ein multimodales Modell kann neben Text auch andere Eingabeformen verarbeiten. Welche Eingaben und Ausgaben verfügbar sind, hängt vom Modell und von der Anwendung ab. Beispiel für multimodale Eingaben in GPT-4"
  },
  {
    "url": "/docs/sonstiges/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Wie ein LLM eine Antwort generiert",
    "anchor": "#wie-ein-llm-eine-antwort-generiert",
    "category": "Sonstiges",
    "text": "Stell dir vor, du fragst im Grünerator: „Wie können wir die Luftqualität in unserer Gemeinde verbessern?“"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Webinare",
    "anchor": "",
    "category": "Allgemein",
    "text": "Erweitere dein Wissen über Künstliche Intelligenz und den Grünerator mit unseren interaktiven Online-Seminaren. Alle Webinare sind kostenlos und speziell auf die Bedürfnisse grüner Kommunalpolitik zugeschnitten. Du möchtest ein Webinar für deinen Kreisverband oder Ortsverband buchen? Unter jedem Webinar findest du einen Muster-Einladungstext, den du direkt kopieren und anpassen kannst. ---"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Das lernst du im Webinar",
    "anchor": "#das-lernst-du-im-webinar",
    "category": "Allgemein",
    "text": "Wie KI wie ChatGPT Texte und Bilder erstellen kann Welche Tools du am besten für kommunalpolitische Arbeit nutzen kannst Praktische Tipps und Tricks: Wie du die KI optimal für deine kommunalpolitische Arbeit nutzt"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Das lernst du im Webinar",
    "anchor": "#das-lernst-du-im-webinar",
    "category": "Allgemein",
    "text": "Hands-on Übungen: Gemeinsam erstellen wir Pressemitteilungen und Social Media Posts Workflow-Optimierung: Wie du den Grünerator in deine Workflows einbaust Praktische Tipps und Tricks: Wie du die KI optimal für deine kommunalpolitische Arbeit nutzt"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Das lernst du im Webinar",
    "anchor": "#das-lernst-du-im-webinar",
    "category": "Allgemein",
    "text": "Profil: Wie du einen Account erstellst und konfigurierst Eigener Grünerator-Agent für einen wiederkehrenden Aufgabenbereich. Grüne Wolke verbinden und Dateien im Chat nutzen. Grüne Wolke einbinden"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Für wen ist dieses Webinar geeignet?",
    "anchor": "#für-wen-ist-dieses-webinar-geeignet",
    "category": "Allgemein",
    "text": "Grüne in Ortsverbänden und Fraktionen Alle, die ihre ehrenamtliche Arbeit effizienter gestalten möchten Einsteiger*innen ohne technische Vorkenntnisse Alle, die KI verantwortungsvoll und klimabewusst einsetzen möchten Muster-Einladungstext zum Kopieren"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "GRÜNERATOR – KI für die kommunalpolitische Arbeit nutzen",
    "anchor": "#grünerator--ki-für-die-kommunalpolitische-arbeit-nutzen",
    "category": "Allgemein",
    "text": "Du möchtest Pressemitteilungen schneller erstellen oder Deine Social-Media-Präsenz stärken? Der Grünerator macht's möglich. Im Webinar zeige ich Dir, wie Du das KI-Tool optimal einsetzt, um Deine Arbeit vor Ort zu unterstützen. Im Webinar übst du, im Grünerator-Chat aus Stichpunkten einen Textentwurf zu machen und ihn im Gespräch zu überarbeiten. Wir probieren Rezepte für Pressemitteilungen und Social-Media-Beiträge aus und prüfen, welche Angaben und Quellen vor einer Veröffentlichung kontrolliert werden sollten. Das lernst Du im Webinar: Erste Hands-on Übungen: Gemeinsam erstellen wir Pressemitteilungen und Social Media Posts Workflow-Optimierung: Wir lernen zusammen, wie du den Grünerator in deine Workflows einbaust Praktische Tipps und Tricks: Wie Du die KI optimal für Deine kommunalpolitische Arbeit nutzt Über den Referenten Moritz Wächter hat den Grünerator entwickelt und engagiert sich ehrenamtlich in der Kommunalpolitik. ---"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Grünerator Advanced",
    "anchor": "#grünerator-advanced",
    "category": "Allgemein",
    "text": "| | ------------------- | ------------------------------------------ | Dauer | 90 Minuten | Level | Fortgeschritten | Voraussetzungen | Grundkenntnisse erforderlich | Referent | Moritz Wächter, Entwickler des Grünerators | Du kennst den Grünerator schon? Dann lerne jetzt die fortgeschrittenen Funktionen kennen. Im Webinar lernst du, wie du den Grünerator für deine Arbeit einrichtest, einen eigenen Grünerator-Agent erstellst und Dokumente aus der Grünen Wolke nutzt."
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "GRÜNERATOR Advanced – Eigene KI-Tools erstellen",
    "anchor": "#grünerator-advanced--eigene-ki-tools-erstellen",
    "category": "Allgemein",
    "text": "Du hast bereits Erfahrung mit dem Grünerator? In diesem Webinar richtest du einen eigenen Grünerator-Agent ein und bindest die Grüne Wolke ein. Der Grünerator ist ein speziell für die Grünen entwickeltes KI-Tool, das grüne Inhalte nach Wahl erstellen kann. In diesem zweiten Webinar gehen wir über die Grundlagen hinaus und tauchen in die erweiterten Funktionen ein. Du lernst, wie Du das Tool an Deine spezifischen Bedürfnisse anpasst und noch effizienter in Deiner politischen Arbeit einsetzt. Das lernst du im Webinar: Profil: Wie du einen Account erstellst und konfigurierst Einen eigenen Grünerator-Agent für wiederkehrende Aufgaben erstellen Die Grüne Wolke einbinden und Dokumente im Chat nutzen Über den Referenten Moritz Wächter hat den Grünerator entwickelt und engagiert sich ehrenamtlich in der Kommunalpolitik. ---"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Grünerator Basics",
    "anchor": "#grünerator-basics",
    "category": "Allgemein",
    "text": "| | ------------------- | ------------------------------------------ | Dauer | 90 Minuten | Level | Anfänger | Voraussetzungen | Keine Vorkenntnisse erforderlich | Referent | Moritz Wächter, Entwickler des Grünerators | Du möchtest Pressemitteilungen schneller erstellen oder deine Social-Media-Präsenz stärken? Der Grünerator macht's möglich. Im Webinar zeige ich dir, wie du das KI-Tool optimal einsetzt, um deine Arbeit vor Ort zu unterstützen. Der Grünerator ist ein speziell für die Grünen entwickeltes KI-Tool, das grüne Inhalte nach Wahl erstellen kann."
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "KI Basics",
    "anchor": "#ki-basics",
    "category": "Allgemein",
    "text": "| | ------------------- | --------------------------------------------------- | Dauer | 90 Minuten | Level | Anfänger | Voraussetzungen | Keine Vorkenntnisse erforderlich | Format | Interaktives Online-Webinar mit praktischen Übungen | Ehrenamtliche Arbeit ist ganz schön zeitaufwendig. Manchmal wünschen wir uns ein paar helfende Hände, die uns bei den ausführenden Tätigkeiten unterstützen. Dafür gibt es jetzt Künstliche Intelligenz. Sie kann uns die Arbeit im Ortsverband oder in der Fraktion erleichtern. Im Webinar zeige ich dir, wie ChatGPT und Co funktionieren und welche Tools dich am besten in der Arbeit vor Ort unterstützen."
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Über den Referenten",
    "anchor": "#über-den-referenten",
    "category": "Allgemein",
    "text": "Moritz Wächter hat den Grünerator entwickelt und engagiert sich ehrenamtlich in der Kommunalpolitik. Muster-Einladungstext zum Kopieren"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Über den Referenten",
    "anchor": "#über-den-referenten",
    "category": "Allgemein",
    "text": "Moritz Wächter hat den Grünerator entwickelt und engagiert sich ehrenamtlich in der Kommunalpolitik. Muster-Einladungstext zum Kopieren"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Webinar anfragen",
    "anchor": "#webinar-anfragen",
    "category": "Allgemein",
    "text": "Du möchtest ein Webinar für deinen Kreisverband, Ortsverband oder deine Fraktion buchen? Melde dich per E-Mail — wir finden gemeinsam einen passenden Termin. 📧 info@moritz-waechter.de"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Webinar-Einladung: KI-Basics - Künstliche Intelligenz für ehrenamtliche Politik",
    "anchor": "#webinar-einladung-ki-basics---künstliche-intelligenz-für-ehrenamtliche-politik",
    "category": "Allgemein",
    "text": "Liebe Grüne, wir laden euch herzlich zu unserem kostenlosen Online-Webinar \"KI-Basics: Künstliche Intelligenz für ehrenamtliche Politik\" ein. Webinar-Details Thema: KI-Basics - Künstliche Intelligenz für ehrenamtliche Politik Dauer: 90 Minuten Level: Anfänger (keine Vorkenntnisse erforderlich) Format: Interaktives Online-Webinar mit praktischen Übungen Kosten: Kostenlos Darum geht es Ehrenamtliche Arbeit ist ganz schön zeitaufwendig. Manchmal wünschen wir uns ein paar helfende Hände, die uns bei den ausführenden Tätigkeiten unterstützen. Dafür gibt es jetzt Künstliche Intelligenz. Sie kann uns die Arbeit im Ortsverband oder in der Fraktion erleichtern. Doch ist mit Blick auf Datenschutz, Falschinformationen und Klimaverträglichkeit Vorsicht geboten. Im Webinar zeige ich dir, wie ChatGPT und Co funktionieren und welche Tools dich am besten in der Arbeit vor Ort unterstützen. Das lernst Du im Webinar Wie KI wie ChatGPT Texte und Bilder erstellen kann Welche Tools du am besten für kommunalpolitische Arbeit nutzen kannst Praktische Tipps und Tricks: Wie Du die KI optimal für Deine kommunalpolitische Arbeit nutzt Für wen ist dieses Webinar geeignet?"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Webinar-Einladung: KI-Basics - Künstliche Intelligenz für ehrenamtliche Politik",
    "anchor": "#webinar-einladung-ki-basics---künstliche-intelligenz-für-ehrenamtliche-politik",
    "category": "Allgemein",
    "text": "Grüne in Ortsverbänden und Fraktionen Alle, die ihre ehrenamtliche Arbeit effizienter gestalten möchten Einsteiger ohne technische Vorkenntnisse Alle, die KI verantwortungsvoll und klimabewusst einsetzen möchten Über den Referenten Moritz Wächter hat den Grünerator entwickelt und engagiert sich ehrenamtlich in der Kommunalpolitik. ---"
  }
];
