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
  /** Site-relative URL path, e.g. `/docs/features/chat/ki-chat`. */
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
    "lead": "Diese Seite sagt, wie barrierefrei der Grünerator heute ist — einschließlich der Stellen, an denen er es noch nicht ist. Eine geschönte Liste hilft niemandem: Wer auf eine Barriere stößt, die hier ni…"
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
    "url": "/docs/basics/Kennzeichnungs-Guide",
    "title": "Kennzeichnung grünerierter Inhalte",
    "category": "Basics",
    "lead": "Bei der Nutzung des Grünerators stellen sich viele von euch Fragen der Transparenz: Wann muss ich kennzeichnen, dass ein Text von KI erstellt wurde und wann nicht?"
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "title": "Wie nachhaltig ist der Grünerator?",
    "category": "Basics",
    "lead": "Künstliche Intelligenz braucht Strom, Wasser und Hardware. Das lässt sich nicht wegreden. Der Grünerator ist deshalb so gebaut, dass er Ressourcen spart, europäische Infrastruktur bevorzugt und die v…"
  },
  {
    "url": "/docs/basics/notebook",
    "title": "Deine Daten im Grünerator",
    "category": "Basics",
    "lead": "Landesverbände und Abgeordnetenbüros können ein Grünerator Notebook erwerben und eigene Daten in den Grünerator einpflegen. Damit ermöglicht ihr, dass Basismitglieder und Kommunalos den Grünerator da…"
  },
  {
    "url": "/docs/basics/open-source",
    "title": "Worauf der Grünerator aufbaut",
    "category": "Basics",
    "lead": "Der Grünerator steht auf den Schultern vieler freier Open-Source-Projekte – Software, die offen entwickelt wird und die alle nutzen, einsehen und weiterentwickeln dürfen. Das passt zu unserer Haltung…"
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "title": "Risiken und Gefahren",
    "category": "Basics",
    "lead": "Zugegeben, KI ist praktisch. Aber wir wären nicht bei den GRÜNEN, wenn wir nicht auch darauf achten würden, welche Risiken und Gefahren KI zugrunde liegen. Ich würde folgende Punkte fokussieren:"
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "title": "Wie LLMs funktionieren",
    "category": "Basics",
    "lead": "Ein großes Sprachmodell, wie zum Beispiel ChatGPT , ist ein KI-Modell, das darauf trainiert ist, menschenähnlichen Text zu verstehen und zu erzeugen. Es ist im Kern eine hochentwickelte Anwendung von…"
  },
  {
    "url": "/docs/bildnachweise",
    "title": "Bildnachweise & Lizenzen",
    "category": "Allgemein",
    "lead": "Der Sharepic- und Canvas-Editor des Grünerators nutzt großartige, frei verfügbare Icon- und Illustrations-Sammlungen. Alle hier eingesetzten Sets sind kostenlos für private und kommerzielle Nutzung f…"
  },
  {
    "url": "/docs/features/bilder-videos/parteitage",
    "title": "Parteitage",
    "category": "Features",
    "lead": "Unter Parteitage (/parteitage) liegen die Reden eines Parteitags, geschnitten als Reels im 9:16-Format. Jeder Parteitag hat eine eigene Seite mit allen Reden, der Statistik und der Karte."
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "title": "Sharepics: alle Varianten auf einen Blick",
    "category": "Features",
    "lead": "Der Sharepic-Creator macht aus einem kurzen Auftrag ein Einzelbild oder ein Karussell im passenden Grünen-Design. Welches Design verwendet wird, richtet sich nach deinem Land im Grünerator."
  },
  {
    "url": "/docs/features/chat/dateien-hinzufuegen",
    "title": "Dateien hinzufügen",
    "category": "Features",
    "lead": "Du kannst dem Grünerator Dateien mitgeben, statt ihren Inhalt abzutippen: ein Gesetzesentwurf, eine Studie, ein Screenshot, eine Tabelle. Er liest sie und bezieht sie in die Antwort ein."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "title": "KI-Chat",
    "category": "Features",
    "lead": "Der Grünerator Chat ist dein persönlicher KI-Assistent für grüne Politik. Du kannst Fragen stellen, Texte erstellen lassen, in Parteiprogrammen recherchieren und sogar Bilder generieren — alles in ei…"
  },
  {
    "url": "/docs/features/chat/ki-modelle",
    "title": "KI-Modelle",
    "category": "Features",
    "lead": "Beim Grünerieren kannst du selbst wählen, welches KI-Modell deine Texte erstellt. Jedes Modell hat eigene Stärken – von besonders kreativ bis besonders schnell. Standardmäßig übernimmt der Grünerator…"
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "title": "Was kann ich fragen?",
    "category": "Features",
    "lead": "Der Grünerator ist kein Suchfeld mit festen Befehlen — du schreibst in normalem Deutsch, was du brauchst. Diese Seite zeigt, was dabei alles möglich ist, mit Musterfragen zum Abschauen und Weiterschr…"
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "title": "Landesverband-Rezepte",
    "category": "Features",
    "lead": "Der Grünerator hat für mehrere Landesverbände eigene, regional getunte Rezepte. Sie schreiben nicht generisch-grün, sondern im konkreten Stil des jeweiligen Landesverbands — mit den richtigen Spreche…"
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "title": "Grüneratoren und Marktplatz",
    "category": "Features",
    "lead": "Deine Rezepte findest du unter Projekte → Deine Rezepte. Für bestehende Agents und wiederkehrende Aufgaben ist die bisherige Übersicht unter /grueneratoren weiterhin erreichbar. Offizielle und öffent…"
  },
  {
    "url": "/docs/features/intro",
    "title": "Features",
    "category": "Features",
    "lead": "Hier schlägst du nach, was eine Funktion kann. Die Seiten sind nach denselben Themen sortiert wie die Guides — dort steht Schritt für Schritt, wie du eine bestimmte Aufgabe erledigst."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "title": "Boards",
    "category": "Features",
    "lead": "Ein Board ist eine Tafel aus Spalten und Karten — für Aufgabenverteilung, Redaktionsplanung oder den Stand einer Kampagne. Du legst es über Leeres Board an."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "title": "Dokumente",
    "category": "Features",
    "lead": "Ein Dokument ist der Ort für Fließtext: Anträge, Pressemitteilungen, Protokolle, Notizen, Einladungen. Du legst es über Leeres Dokument an oder startest über Vorlagen aus einer Vorlage."
  },
  {
    "url": "/docs/features/texte-dokumente/explainables",
    "title": "Explainables",
    "category": "Features",
    "lead": "Ein Explainable ist eine Erklärseite in einfacher Sprache: ein Thema in kurzen Abschnitten, dazu zwei bis drei gemalte Erklärbilder, die einen Ablauf, einen Aufbau oder ein Vorher-Nachher zeigen. Ged…"
  },
  {
    "url": "/docs/features/texte-dokumente/ki-im-editor",
    "title": "Der Grünerator im Editor",
    "category": "Features",
    "lead": "Jedes Office-Dokument hat eine Chat-Seitenleiste. Sie sieht aus wie der normale Chat und kann auch dasselbe — recherchieren, nachschlagen, Texte schreiben. Der Unterschied: Sie kennt das geöffnete Do…"
  },
  {
    "url": "/docs/features/texte-dokumente/office",
    "title": "Office: Dokumente, Tabellen, Folien und Boards",
    "category": "Features",
    "lead": "Office ist der Ort für alles, was aus Text, Zahlen und Plänen besteht. Vier Arten von Dokumenten liegen dort nebeneinander: . Du findest sie über den Tab Arbeiten unter der Kachel Office."
  },
  {
    "url": "/docs/features/texte-dokumente/podcasts",
    "title": "Podcasts",
    "category": "Features",
    "lead": "Aus einer Antwort im Chat oder im Notebook macht der Grünerator einen kurzen Podcast: ein Gespräch zweier KI-Stimmen. Eine Stimme moderiert und stellt die Fragen, die sich Zuhörende ohne Vorwissen st…"
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "title": "Präsentationen",
    "category": "Features",
    "lead": "Eine Präsentation ist eine Folge von Folien mit eigenem Vortragsmodus. Du legst sie über Leere Präsentation an — oder lässt sie dir im Chat aus einem Thema erzeugen."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "title": "Sites",
    "category": "Features",
    "lead": "Mit Sites baust du dir eine eigene Website für deine Kandidatur, dein Mandat oder dein Amt. Pro Konto gibt es eine Website. Du beschreibst kurz, worum es geht, die KI schlägt eine fertige Seite vor,…"
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "title": "Tabellen",
    "category": "Features",
    "lead": "Eine Grünerator-Tabelle ist eine vollwertige Kalkulationstabelle: Formeln, Filter, Sortierung, Auswahllisten, bedingte Formatierung. Du legst sie über Leere Tabelle auf der Office-Startseite an — ode…"
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "title": "Notebooks",
    "category": "Features",
    "lead": "Ein Notebook bündelt Dokumente zu einem Thema und macht ihren Inhalt im Grünerator durchsuchbar. Wie du dein erstes anlegst, steht im Guide Eigenes Notebook erstellen. Diese Seite beschreibt alles, w…"
  },
  {
    "url": "/docs/features/wissen-projekte/papierkorb",
    "title": "Papierkorb",
    "category": "Features",
    "lead": "Was du im Grünerator löschst, ist nicht sofort weg: Es liegt zunächst 30 Tage im Papierkorb. Bis dahin kannst du es wiederherstellen; danach wird es endgültig gelöscht."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "title": "Projekte",
    "category": "Features",
    "lead": "In einem Projekt sammelst du, was zu einer Aufgabe gehört. Die Klima-AG kann zum Beispiel ihre Beschlüsse hinterlegen, Einladungen nach einem gemeinsamen Rezept schreiben und Entwürfe im Austausch be…"
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "title": "Wie erstelle ich KI-Bilder?",
    "category": "Guides",
    "lead": "Am Ende hast du ein eigenes KI-Bild als Datei oder eine Grundlage für ein Sharepic. Du brauchst keine Bildbearbeitungskenntnisse; entscheidend ist eine gute Beschreibung."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "title": "Wie erstelle ich ein Sharepic?",
    "category": "Guides",
    "lead": "Am Ende hast du ein fertiges Sharepic oder Karussell im Grünen-Design. Du kannst mit einer Vorlage beginnen, deinen Text im Studio eingeben oder das Sharepic direkt im Chat anfordern."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten",
    "title": "Wie bearbeite ich Sharepics im Editor?",
    "category": "Guides",
    "lead": "In etwa fünf bis zehn Minuten passt du Texte, Farben und Anordnung eines vorhandenen Sharepics an und lädst das Ergebnis herunter. Dieser Guide zeigt den Editor im Browser; die Screenshots stammen au…"
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "title": "Wie schneide und exportiere ich ein Video?",
    "category": "Guides",
    "lead": "Im Video Editor kannst du kurze Clips schneiden, Text einblenden und Untertitel gestalten. Am Ende hältst du ein MP4 zum Veröffentlichen in der Hand. Der Editor ist in der Beta."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "title": "Wie untertitele ich ein Video automatisch?",
    "category": "Guides",
    "lead": "Mit Auto-Untertitel machst du aus einem oder mehreren aufgenommenen Clips ein Video mit eingebrannten Untertiteln. Das funktioniert zum Beispiel für ein Reel, eine Einladung oder einen kurzen Mitschn…"
  },
  {
    "url": "/docs/guides/einrichten/agent-umwandeln",
    "title": "Wie wandle ich einen bestehenden Agent um?",
    "category": "Guides",
    "lead": "Eigene Grünerator-Agents, die du bereits angelegt hast, kannst du weiter verwenden. Für neue Aufgaben legst du ein Rezept oder Projekt an. Willst du die Anleitung eines bisherigen Agents übernehmen,…"
  },
  {
    "url": "/docs/guides/einrichten/android-app-installieren",
    "title": "Wie installiere ich die Grünerator-App auf Android?",
    "category": "Guides",
    "lead": "In wenigen Minuten installierst du die experimentelle Grünerator-App direkt über Google Play. Der Play Store prüft automatisch, ob dein Smartphone oder Tablet kompatibel ist."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "title": "Wie erstelle ich ein eigenes Rezept?",
    "category": "Guides",
    "lead": "Ein Rezept ist eine Schreibvorgabe für eine bestimmte Textsorte: Aufbau, Ton und Länge, einmal festgelegt und danach per @mention auf jeden Agenten anwendbar. Anders als ein Agent ist ein Rezept kein…"
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "title": "Wie erstelle ich Erinnerungen?",
    "category": "Guides",
    "lead": "Am Ende weiß der Grünerator wichtige, wiederkehrende Dinge über deine Arbeit auch in einem neuen Chat — zum Beispiel deine Funktion oder wie du Texte am liebsten formulierst. Du behältst dabei die Ko…"
  },
  {
    "url": "/docs/guides/einrichten/gruenerator-personalisieren",
    "title": "Wie personalisiere ich den Grünerator?",
    "category": "Guides",
    "lead": "Am Ende berücksichtigt der Grünerator deine wiederkehrenden Hinweise bei jeder Antwort — zum Beispiel Ansprache, Ton und die Perspektive, aus der du arbeitest. Du musst sie dann nicht mehr in jeden A…"
  },
  {
    "url": "/docs/guides/einrichten/iphone-ipad-app-installieren",
    "title": "Wie installiere ich die Grünerator-App auf iPhone oder iPad?",
    "category": "Guides",
    "lead": "In wenigen Minuten installierst du die Grünerator-App direkt über den App Store auf einem iPhone oder iPad. Du benötigst iOS oder iPadOS 16.4 oder neuer und einen Apple Account."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "title": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "category": "Guides",
    "lead": "Wenn du in einer Landesgeschäftsstelle arbeitest, kann der Grünerator mehr als generisch-grün schreiben: Er kennt die Pressemitteilungen, Beschlüsse und Wahlprogramme deines Landesverbands, schreibt…"
  },
  {
    "url": "/docs/guides/intro",
    "title": "Guides",
    "category": "Guides",
    "lead": "Kurze Schritt-für-Schritt-Anleitungen für eine bestimmte Aufgabe. Sie sind nach dem sortiert, was du erledigen willst. Wenn du lieber nachschlägst, was eine Funktion kann, findest du das unter Featur…"
  },
  {
    "url": "/docs/guides/texte-dokumente/antrag-stadtrat",
    "title": "Wie erstelle ich einen Antrag für meinen Stadt- oder Gemeinderat?",
    "category": "Guides",
    "lead": "In etwa zehn Minuten erstellst du einen fertigen Antragsentwurf, der genau die Struktur erfüllt, die dein Gremium erwartet: Beschlussvorschlag, Sachverhalt, Begründung und finanzielle Auswirkungen."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "title": "Wie bearbeite ich ein Dokument?",
    "category": "Guides",
    "lead": "Im Dokumenteditor gibt es drei verschiedene Wege: Du kannst Text direkt bearbeiten, den Chat um eine KI-Änderung bitten oder Änderungen für andere nachvollziehbar vorschlagen. Dieser Guide zeigt, wan…"
  },
  {
    "url": "/docs/guides/texte-dokumente/social-media-beitrag",
    "title": "Wie schreibe ich einen Social Media Beitrag?",
    "category": "Guides",
    "lead": "In etwa fünf Minuten erstellst du einen fertigen Post für Instagram, Facebook, LinkedIn, X oder ein Reel — im Ton der Plattform, in der passenden Länge, auf Wunsch mit Sharepic."
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "title": "Wie vertone ich einen Text?",
    "category": "Guides",
    "lead": "Mit Grünerator Voice verwandelst du Text in eine Audiodatei. Du kannst damit eine Vorlesefassung, eine Ansage für den Anrufbeantworter oder eine Audiodeskription erstellen. Am Ende kannst du das Erge…"
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "title": "Wie übersetze ich Texte und Dokumente?",
    "category": "Guides",
    "lead": "Der Übersetzer überträgt eingegebenen Text oder eine vollständige Datei mit DeepL in eine andere Sprache. Das Grünen-Glossar wird automatisch verwendet, wenn für das gewählte Sprachpaar eines hinterl…"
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
    "lead": "Die Grüne Wolke ist unser sicherer Cloud-Speicher für alle grünen Organisationen. Über einen öffentlichen Freigabe-Link kann der Grünerator deine Wolke-Dateien lesen: Du kannst Ordner durchstöbern, D…"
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
    "url": "/docs/guides/wissen-projekte/eigenes-notebook-erstellen",
    "title": "Wie erstelle ich ein eigenes Notebook?",
    "category": "Guides",
    "lead": "In etwa zehn Minuten legst du ein eigenes Notebook an, das eure Dokumente bündelt und ihren Inhalt im Grünerator durchsuchbar macht — für Anträge, Beschlüsse, Programme oder Pressemitteilungen. Du br…"
  },
  {
    "url": "/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen",
    "title": "Wie nutze ich Magic Search in einem Notebook?",
    "category": "Guides",
    "lead": "Mit Magic Search findest du passende Quellen oder lässt Fragen aus einem Notebook beantworten, ohne Suche oder Chat zu wählen."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "title": "Wie erstelle ich ein Projekt und lade andere ein?",
    "category": "Guides",
    "lead": "Am Ende hast du ein Projekt, in dem du Dateien und Notebooks ablegst, mit Chats darauf zugreifst und bei Bedarf andere Menschen einlädst. Es gibt nur eine Art von Projekt: Du legst es immer auf demse…"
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
    "url": "/docs/sonstiges/wie-diese-doku-entsteht",
    "title": "Wie diese Doku entsteht",
    "category": "Sonstiges",
    "lead": "Diese Dokumentation beschreibt ein Werkzeug, das sich fast wöchentlich ändert. Damit die Beschreibung nicht still veraltet, entsteht sie größtenteils direkt am Quellcode des Grünerators — die Aufzähl…"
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
    "text": "Diese Seite sagt, wie barrierefrei der Grünerator heute ist — einschließlich der Stellen, an denen er es noch nicht ist. Eine geschönte Liste hilft niemandem: Wer auf eine Barriere stößt, die hier nicht steht, verliert Zeit mit der Frage, ob es an ihm liegt. Stand: 8. Dezember 2026."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Behoben und nachgemessen sind unter anderem: Die eingeklappte Hauptnavigation. Sie war mit Screenreader unbenutzbar — die Beschriftungen der Knöpfe waren nicht nur unsichtbar, sondern vollständig aus der Vorlesereihenfolge entfernt. Das war mit Abstand die schwerste Barriere. Die Tastaturfalle im Untertitel-Werkzeug. Die Tabulatortaste kam aus der Segmentliste nicht mehr heraus. Jetzt wechseln die Pfeiltasten das Segment, und Tab bleibt Tab. Aufgabenkarten auf Boards haben einen echten Ziehgriff, der per Tastatur bedienbar ist. Ziehen mit der Maus funktioniert weiter auf der ganzen Karte. Weißer Text auf den Markenfarben erreichte den geforderten Kontrast nicht. Das betraf den Marken-Button und alle Abzeichen in Eukalyptus-Grün. Checkboxen, ausgeschaltete Schalter, Schieberegler und Eingabefelder hoben sich mit 1,1:1 bis 3:1 kaum vom Hintergrund ab. Ihr Rahmen bzw. ihre Spur erreicht jetzt in beiden Farbmodi mindestens 3,7:1; Eingabefelder haben dafür einen grauen Rahmen bekommen. Graue Textstufen erreichen jetzt in hellem wie dunklem Modus die geforderten 4,5:1. Die Initialen im Avatar (sichtbar, solange kein Bild hinterlegt ist) standen weiß auf einem Grün mit 3,73:1."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Sie erreichen jetzt 7,24:1. Rund 300 Bedienelemente der Mobil-App hatten keinen vorlesbaren Namen — mit Screenreader hörte man nur „Schaltfläche\", ohne zu erfahren, welche. Alle haben jetzt einen. Der Sharepic- und Canvas-Editor ist ohne Maus bedienbar, siehe den eigenen Abschnitt weiter unten. Seitentitel: Die Übersichts- und Werkzeugseiten tragen einen eigenen Titel im Browser-Tab statt eines allgemeinen. Ein Screenreader sagt so beim Seitenwechsel an, wo du bist. Kein ungefragter Fokussprung mehr: Ein Eingabefeld bekommt den Fokus nur noch, wenn du es selbst geöffnet hast (Dialog, Suche, Bearbeiten), nicht beim Laden einer Seite. Boards: Die Menüknöpfe der Spalten und die Knöpfe „Spalte hinzufügen“ und „Ansicht hinzufügen“ haben einen vorlesbaren Namen. Dokument- und Präsentations-Editor: Die Schreibflächen haben einen vorlesbaren Namen, die Folienvorschau nennt Nummer und Titel der Folie, und graue Hinweise sowie der Knopf „Folie hinzufügen“ erreichen den geforderten Kontrast."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Folien- und PDF-Seitenleiste per Tastatur und Screenreader: Verschieben, Drehen, Einfügen und Löschen einer Folie oder PDF-Seite wird angesagt („Seite 1 verschoben, jetzt Seite 2 von 3.“), beim Ziehen einer Folie auf Deutsch. Nach dem Löschen bleibt der Fokus in der Leiste statt auf den Seitenanfang zu fallen, und „Zu Seite n“ im PDF-Editor setzt den Fokus auf die angesprungene Seite, nicht nur die Bildlaufposition. Geprüft mit automatischen Tests, nicht mit einem echten Screenreader. Gemerkte Vorlagen: Das weiße Herz- und Merk-Symbol steht auf einem dunkleren Grün und erreicht 7,24:1. Tabellen-Editor: Aufklappknöpfe der Bedienleiste sind als Knöpfe ausgezeichnet, „Tabellenblatt hinzufügen“ und das Feld für die Zellbezeichnung haben einen vorlesbaren Namen, und alle Bedienziele sind mindestens 24 Pixel groß. Der Support-Button verdeckt dort Zoom und Blattmenü nicht mehr. Im Zellraster blieb der Tastaturfokus gefangen — Tab, Umschalt+Tab, Escape und F6 bewegten nur die Auswahl. Jetzt führen Escape (außerhalb der Zellbearbeitung) und F6 hinaus zum Feld für die Zellbezeichnung."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Ein Screenreader hört beim Betreten das Raster samt Ausgang, bei jeder Bewegung Zelle und Inhalt („B3, 42“). Steht in einer Zelle eine Formel, wird sie mitgesagt („B3, 42, Formel =SUM(A1:A2)“), und beim Markieren mit Umschalt und Pfeiltaste der Bereich („A1 bis C4 markiert“). Auch Formatierung und Anmerkungen werden mitgesagt: fett, kursiv und unterstrichen, Zahlenformate wie „Format Prozent“, „Format Währung“ und „Format Datum“ sowie Kommentare und Notizen („Kommentar: …“). Geprüft mit automatischen Tests am echten Editor, nicht mit einem echten Screenreader. Whiteboards ohne Maus: Neben der Fläche steht eine Elementliste in Lesereihenfolge (oben links nach unten rechts, Verbinder mit ihren beiden Enden benannt), dazu Felder für Position und Größe des gewählten Elements und „Verbinden mit …“ für einen Verbinder zwischen zwei Elementen. Auf der Fläche verschieben die Pfeiltasten das gewählte Element (mit Umschalt zehnmal so weit), Enter bearbeitet seinen Text, Entf löscht es, Escape hebt die Auswahl auf, und mit einem Werkzeug wie „Haftnotiz“ legt Enter ein neues Element in die Mitte der Ansicht. Löschen, neue Elemente, Verschieben, Verbinden und die Auswahl werden angesagt."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Geprüft mit automatischen Tests, nicht mit einem echten Screenreader. Freihand-Zeichnen bleibt an Maus, Finger oder Stift gebunden: Der Strich ist selbst der Weg der Bewegung, deshalb fällt es unter die Ausnahme von WCAG 2.1.1 für Eingaben, die vom Bewegungspfad abhängen. Alle anderen Elemente (Notizen, Formen, Text, Verbinder, Bereiche) lassen sich ohne Zeichnen anlegen und bearbeiten. PDF-Editor auf dem Handy: Unter 768 Pixel Breite öffnet der Knopf „Seiten“ die Seitenleiste als Überlagerung, Escape schließt sie und der Fokus kehrt zum Knopf zurück. Solange sie (oder die Seitenleiste rechts) den Bildschirm bedeckt, ist alles dahinter für Tastatur und Screenreader gesperrt, damit der Fokus nicht auf unsichtbare Knöpfe wandert. Vorher war die Leiste auf schmalen Bildschirmen nicht erreichbar. Wer gerade mitschreibt: Die Avatare der Mitbearbeitenden im Dokument-Editor tragen den Namen der Person, gruppiert als „Gerade im Dokument“; die farbigen Cursor-Fähnchen im Text werden nicht mehr mitgelesen."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Fokus nicht verdeckt: Auf dem Handy lag der Diktierknopf des Dokument-Editors genau über dem Support-Button und verdeckte ihn ganz; jetzt reserviert er die Ecke, und der Support-Button rückt darüber (WCAG 2.4.11). Ein Browser-Test tabbt durch die Seiten und prüft bei jedem Halt, dass das fokussierte Element nicht vollständig verdeckt ist. Vorher-nachher-Regler auf der Startseite: Der Regler ist per Tastatur erreichbar (Pfeiltasten, Pos1, Ende), hat den Namen „Vorher-nachher-Regler“ und springt auch per Klick an die gewählte Stelle. Umsortieren und Verschieben ohne Ziehen: PDF-Seiten haben die Knöpfe „Nach oben“ und „Nach unten“, Elemente und selbst gesetzte Formularfelder im PDF-Editor Zahlenfelder für Position und Größe, Tabs der Desktop-App ein Kontextmenü zum Verschieben, Person, Sticker, Text und Emojis im Profilbild- und im Abzeichen-Editor Knöpfe zum Verschieben, Drehen und Vergrößern, Karten auf Boards die Menüpunkte „Nach oben“ und „Nach unten“ (die neue Position in der Spalte wird angesagt), Balken der Zeitleiste (Gantt) die Felder „Termin“ und „Ende“ in der Karte, deren Einträge in der Liste neben der Zeitleiste sich mit Enter und Leertaste öffnen, und die Ecke des"
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Support-Buttons lässt sich im Feedback-Dialog wählen. Eigene Angaben in Formularen (zum Beispiel Organisation und Adresse im Briefkopf) sind so gekennzeichnet, dass Browser und Hilfsmittel sie automatisch ausfüllen können. E-Mails des Grünerators (Einladungen, Benachrichtigungen, Zusammenfassungen) setzten graue und bernsteinfarbene Hinweise mit nur 3,1:1 bis 4,4:1 auf ihren hellen Flächen. Alle Textfarben der Vorlagen erreichen jetzt mindestens 4,5:1, ein Test prüft jede neue Farbe. Kandidat:innen-Seiten (Sites): Alle Bausteine wurden in den drei Farbvarianten, für Deutschland und Österreich, bei 1280 und 320 Pixel Breite mit axe geprüft — ohne Verstoß. Text auf Fotos misst axe nicht; gerechnet gegen ein rein weißes Foto lagen die Aktionskacheln bei 2,1:1. Sie sind jetzt stärker abgedunkelt und erreichen 3,35:1 für ihre große Schrift, der Foto-Schleier im Kopfbereich 6,57:1 (Deutschland) bzw. 4,95:1 (Österreich). Diese Dokumentation: Alle 112 Seiten wurden in hellem und dunklem Modus, bei 1280 und 320 Pixel Breite mit axe geprüft."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Graue Überschriften im Fuß, die Zeile „Gilt für“, abgeblendete Karten und ein Knopf im dunklen Modus lagen unter 4,5:1; ein Download-Link nannte für Screenreader einen anderen Text als sichtbar; breite Tabellen ließen sich auf dem Handy seitlich nur mit Finger oder Maus verschieben, nicht mit der Tastatur. Nach der Korrektur meldet axe auf allen Seiten keinen Verstoß. Tabellen in Chat-Antworten haben echte Spaltenköpfe, die ein Screenreader bei jeder Zelle mitliest. Breite Tabellen lassen sich per Tastatur seitlich scrollen. Diagramme im Chat bieten ihre Werte zusätzlich als Tabelle an („Daten als Tabelle“). Im Untertitel-Werkzeug hat das Video eine deutsche Untertitelspur aus dem Transkript, die du im Player einschalten kannst, ebenso nach dem Export eines Reels und auf den Seiten geteilter Videos und Medien, sofern das Video im Untertitel-Werkzeug entstanden ist. Ohne Transkript gibt es keine leere Spur; die geteilte Seite sagt dann, dass keine Untertitelspur vorliegt. Alt-Text für Sharepics und Karussells im Chat: „Alt-Text vorschlagen“ erstellt einen Vorschlag aus Bild und Text, im Karussell für jede Folie einzeln."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Der aktuelle Stand: teilweise konform",
    "anchor": "#der-aktuelle-stand-teilweise-konform",
    "category": "Basics",
    "text": "Du prüfst und änderst ihn, erst „Übernehmen“ macht ihn zum Alt-Text, den du zum Posten kopieren kannst. Der übernommene Text wird mit dem Chat gespeichert, steht nach dem Neuladen wieder da und ist der Alternativtext des Bildes im Chat; eine Änderung am Bild verwirft ihn. PDF-Exporte aus Chat, Dokumenten, Briefen und Explainables sind getaggt: mit Strukturbaum, Sprache und Titel (gemessen an einer Beispieldatei mit pdf.js). Die Reisekostenabrechnung trägt eine einfache Struktur: jede Seite ist ein Absatz, jeder angehängte Beleg eine Abbildung mit seinem Namen als Alternativtext. Gegen PDF/UA geprüft (etwa mit veraPDF) ist keiner dieser Exporte. PowerPoint-Export einer Präsentation: Bilder tragen ihren Alternativtext, auch das große Bild einer Bildfolie."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Eine Barriere melden",
    "anchor": "#eine-barriere-melden",
    "category": "Basics",
    "text": "Wenn dir etwas begegnet, das dich blockiert — auch wenn es hier schon steht: 📧 info@moritz-waechter.de Hilfreich ist: welche Seite, was du tun wolltest, und womit du arbeitest (Browser, Screenreader, Vergrößerung). Wir antworten innerhalb von zwei Wochen. Wenn eine Barriere nicht schnell zu beheben ist, sagen wir, wie wir sie umgehen können, solange sie besteht."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Einstellungen, die du selbst setzen kannst",
    "anchor": "#einstellungen-die-du-selbst-setzen-kannst",
    "category": "Basics",
    "text": "Unter Einstellungen → Allgemein, im Abschnitt Bedienungshilfen: Einstellung | Wirkung | ------------------------------------ | ------------------------------------------- | Animationen reduzieren | Bewegung und Übergänge werden abgeschaltet. | Transparenz und Unschärfe reduzieren | Durchscheinende Flächen werden deckend. | Hellen und dunklen Modus stellst du unter Einstellungen → Allgemein ein; der Grünerator folgt sonst der Einstellung deines Systems."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Rechtlicher Status dieser Seite",
    "anchor": "#rechtlicher-status-dieser-seite",
    "category": "Basics",
    "text": "Diese Seite ist eine freiwillige Selbstauskunft, keine Erklärung zur Barrierefreiheit im Rechtssinn. Ob der Grünerator unter das deutsche Barrierefreiheitsstärkungsgesetz (BFSG) oder das österreichische Barrierefreiheitsgesetz (BaFG) fällt, ist noch nicht abschließend geklärt. Sobald das feststeht, wird diese Seite entsprechend umgestellt — mit den Bestandteilen, die dann verbindlich dazugehören. Wir sagen das ausdrücklich, weil eine falsche Konformitätsaussage schlechter wäre als keine."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Screenreader",
    "anchor": "#screenreader",
    "category": "Basics",
    "text": "Wir haben die Oberfläche gegen ihren berechneten Accessibility-Tree geprüft, aber noch keinen vollständigen Durchlauf mit NVDA, JAWS oder VoiceOver gemacht. Automatische Prüfwerkzeuge finden erfahrungsgemäß nur 30 bis 40 Prozent der Barrieren; alles, was von Formulierung, Reihenfolge und Verständlichkeit abhängt, sehen sie nicht. Wir sagen deshalb ausdrücklich nicht zu, dass der Grünerator mit Screenreader gut bedienbar ist."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Sharepic- und Canvas-Editor",
    "anchor": "#sharepic--und-canvas-editor",
    "category": "Basics",
    "text": "Der Editor zeichnet seine Fläche auf eine Leinwand. Damit er trotzdem ohne Maus und mit Screenreader nutzbar ist, gibt es zu allem Sichtbaren einen Zwilling im Bedienbaum. Was per Tastatur geht: Sprunglink „Zu den Ebenen\": Er ist per Tab erreichbar (nach der Chatliste und dem Feedback-Knopf) und öffnet die Ebenen-Liste. Ebenen-Liste: Sie führt alle Elemente der Seite, vorn zuerst. Pfeiltasten, Pos1 und Ende wählen, Leertaste schaltet die Auswahl um, Umschalt erweitert sie. Enter oder F2 bearbeitet den Text beziehungsweise tauscht das Bild eines Rahmens. Textbearbeitung: Der Texteditor trägt einen Namen, Escape schließt ihn, und der Fokus kehrt an die Stelle zurück, an der die Bearbeitung begann. Balken (zum Beispiel im Dreizeiler): Enter oder F2 auf dem Eintrag öffnet die erste Zeile („Zeile 1 bearbeiten\"), Tab springt zur nächsten Zeile, Umschalt+Tab zur vorigen; hinter der letzten Zeile geht der Fokus an den Eintrag zurück. Störer und Badges öffnen ihren Text genauso. Verschieben: Alt+Pfeiltaste schiebt das ausgewählte Element um 1 Einheit, mit zusätzlich Umschalt um 10."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Sharepic- und Canvas-Editor",
    "anchor": "#sharepic--und-canvas-editor",
    "category": "Basics",
    "text": "Zahlenfelder für Position und Größe sowie Knöpfe zum Drehen und Spiegeln in der Kontextleiste ersetzen das freie Ziehen mit der Maus. Foto zuschneiden: Ausschnitt mit den Pfeiltasten verschieben und zoomen, Enter beendet. Löschen, Rückgängig, Kopieren, Duplizieren, Alles auswählen laufen über die üblichen Tastenkürzel und über die Leiste. Ist eine Aktion ohne sichtbare Rückmeldung geschehen, sagt eine Statusmeldung sie an („Gelöscht: …\", „Rückgängig gemacht\"). Alternativtext für das fertige Bild lässt sich im Bereich Herunterladen und Teilen und im Teilen-Menü der Kopfleiste eintragen und kopieren. In den Beitragstext beim Teilen geht er nur, wenn „Bildbeschreibung im Beitragstext mitschicken“ angehakt ist. Mobil (unter 900 px) hat dieselben Wege: die Bereichsleiste ist eine benannte Navigation („Editor-Bereiche“), die Auswahl-Leiste und die Leiste am Objekt sind benannte Werkzeugleisten. Bekannte Grenzen: Die gezeichnete Fläche beschreibt sich nur mit einer Kurzfassung („Seite 1: Text: …, Balken: …, Hintergrund\"), nicht mit ihrem Aussehen."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Sharepic- und Canvas-Editor",
    "anchor": "#sharepic--und-canvas-editor",
    "category": "Basics",
    "text": "Freies Ziehen, Drehen und Skalieren mit der Maus hat Ersatzwege (Alt+Pfeiltasten, Zahlenfelder, Dreh- und Spiegelknöpfe), aber keine gleichwertig flüssige Tastaturgeste. Feste Elemente einer Vorlage (zum Beispiel der Balken im Dreizeiler) lassen sich nicht löschen; Entf sagt dann an, dass sie zur Vorlage gehören. Alternativtext je Seite gibt es noch nicht. Ein Durchlauf mit Screenreadern (NVDA, VoiceOver, TalkBack) steht aus; geprüft sind Bedienbaum, Tastaturwege und axe-Regeln."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Tastaturbedienung",
    "anchor": "#tastaturbedienung",
    "category": "Basics",
    "text": "Der Grünerator ist weitgehend mit der Tastatur bedienbar, aber nicht überall: Die Fläche des Sharepic- und Canvas-Editors ist ein gezeichnetes Bild, und freies Positionieren mit der Maus hat dort nur Ersatzwege (siehe unten). Mit Tab wanderst du vorwärts durch die Bedienelemente, mit Umschalt+Tab zurück, Enter und Leertaste lösen aus, Escape schließt Dialoge. In Listen mit vielen gleichartigen Einträgen — etwa den Segmenten im Untertitel-Werkzeug — wechseln die Pfeiltasten innerhalb der Liste; Tab führt aus der Liste heraus. In der Tab-Leiste der Desktop-App wechseln Pfeil links/rechts, Pos1 und Ende zwischen den offenen Tabs, Enter öffnet den Tab, Strg+Umschalt+Pfeil verschiebt ihn. Mit der Maus geht das Verschieben auch ohne Ziehen, über das Kontextmenü des Tabs (Rechtsklick). Geprüft ist das bisher im automatischen Test, noch nicht in der Desktop-App selbst."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Statusmeldungen sind automatisch geprüft, aber noch nicht mit einem echten Screenreader. Ein Screenreader erfährt über eine zentrale Ansage, wann eine Chat-Antwort beginnt, woran sie arbeitet und wie sie endet, welche Dateien angehängt oder in die Mediathek hochgeladen wurden und welche Fehlermeldung zu welchem Formularfeld gehört. Auch alle anderen kurzlebigen Meldungen (gespeichert, fehlgeschlagen, fertig) laufen über diese eine Ansage; eigene Live-Regionen haben nur noch Lade-, Fehler- und Leerzustände, die stehen bleiben, solange sie gelten. Hinweis und Fehlermeldung eines Felds sind getrennt: das Feld ist bei einem Fehler als ungültig markiert und mit beiden Texten verknüpft. Ein Durchgang mit NVDA, JAWS oder VoiceOver steht noch aus. Videos haben keine Untertitelspur. Der Grünerator kann Untertitel erzeugen, verlangt sie aber bei eingebetteten Videos nicht. Einzelne Farbpaare können weiter unter dem geforderten Wert liegen. Seit dem 7. Dezember 2026 besteht jede Seite und jeder Zustand der automatischen Prüfung (hell und dunkel, einschließlich der Editoren für Dokumente, Tabellen und Präsentationen) ohne Kontrast-Ausnahme."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Halbtransparente Schrift ist durchgesehen: graue, weiße und grüne Schrift mit weniger als 75 % Deckkraft ist durch volle Farbwerte oder die gedämpfte Schriftfarbe ersetzt, wo sie unter 4,5:1 fiel (etwa die Dauer auf Videokarten 3,2 → 4,7:1, der Untertitel auf Notebook-Kacheln 1,8 → 6,4:1, die Auswahl-Chips in Dokument und Tabelle im dunklen Modus 1,7 → 6,1:1); ein Wächter lässt sie nicht wieder herein. Schrift auf den selbst gewählten Farben der Board-Etiketten wählt jetzt Schwarz oder Weiß nach Kontrast (vorher Weiß bei bis zu 1,8:1). Rahmen von Eingabefeldern, Auswahlfeldern, Reitern und Seitenpunkten erreichen 3:1 gegen Weiß, Sand und den dunklen Grund (vorher ab 1,3:1). Das früher gemeldete Blau-auf-Blau-Paar im Bereich Projekte ist nachgemessen und nicht gefunden (Übersicht mit fünf Projektfarben, hell und dunkel). Seit dem 8. Dezember 2026 hat das Titelfeld des Bild-Studios einen festen dunkelgrünen Grund statt eines durchscheinenden (Platzhalter vorher 2,3–3,6:1 auf dem hellen Teil des Farbverlaufs, jetzt über 4,5:1)."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Gedrückte Umschaltknöpfe tragen zusätzlich zur Hintergrundfarbe einen Innenrahmen; ein Wächter verlangt für jeden gedrückten Zustand ein Merkmal neben der Farbe. Der Fokusring wird nicht mehr halb durchsichtig gezeichnet (vorher 1,7–2,1:1, jetzt 3,3–5,6:1 gegen Weiß, Sand und die dunklen Flächen); ein Wächter lässt halbdurchsichtige Fokusringe nicht wieder herein. Der Punkt für eine getrennte Verbindung am schwebenden Knopf des Dokument-Editors zeigt ein Ausrufezeichen und steht im Namen des Knopfs, statt nur rot zu sein. Namen und Kürzel auf den Farben der Mitbearbeitenden (Avatare, Cursor auf Boards, „bearbeitet“-Hinweis, Chat im Dokument) sind schwarz oder weiß nach Kontrast, mindestens 4,5:1 (vorher Weiß bei 1,4–2,8:1). Offen sind Seiten außerhalb der automatischen Prüfung. Farbe allein trägt in Liniendiagrammen keine Bedeutung mehr: jede Reihe hat ein eigenes Strichmuster, auch in der Legende. Ein aktiver Filter in Galerien steht im Namen des Filterknopfs. Andere Diagrammarten und Vergleichsansichten sind darauf nicht durchgesehen. Geteilte Videos, die nicht im Untertitel-Werkzeug entstanden sind, haben keine Untertitelspur."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Die Spur kommt aus dem gespeicherten Transkript des Projekts; wird das Projekt nach dem Teilen geändert, kann sie vom eingebrannten Text abweichen. Nicht jeder Export ist barrierefrei. Der PDF-Editor behält seit dem 8. Dezember 2026 die Tags eines getaggten Originals, wenn nur dessen Formular ausgefüllt wurde und die Seiten unverändert sind (gedreht ist erlaubt); die ausgefüllten Werte selbst stehen dann als flacher Seiteninhalt ohne Tag darin. Werden Seiten umsortiert, gelöscht oder eingefügt, wird Text, Zeichnung oder ein eigenes Feld aufgebracht oder etwas geschwärzt, exportiert er weiterhin ohne Tags. PDF-Exporte aus dem Canvas-Editor (Druck, Folien, Whiteboard) sind seit dem 8. Dezember 2026 getaggt: Text steht in der Reihenfolge, in der er gezeichnet wird, als Absätze in der Strukturhierarchie (bei mehreren Textfeldern auf einer Seite entspricht das nicht immer der Lesereihenfolge), Flächen, Bilder und Schnittmarken sind als Artefakt markiert, und das Dokument nennt seine Sprache (Zielgruppe des Dokuments, sonst die eigene) sowie, wenn vorhanden, seinen Titel. Bilder haben dort noch keinen Alternativtext, und PDF/UA-konform ist der Export nicht."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Im PowerPoint-Export des Canvas-Editors sind als Bild gerenderte Hintergründe und Formen als dekorativ markiert, und kein Bild trägt mehr seinen Dateinamen als Beschreibung. Im PowerPoint-Export einer Präsentation sind Folientitel echte Titelplatzhalter, das Logo der Titelfolie heißt nach der Partei, und ein Bild ohne Alternativtext trägt nicht mehr seinen Dateinamen („preencoded.png“) als Beschreibung. Auf der Titelfolie stehen Titel und Untertitel gemeinsam im Titelplatzhalter. Im Word-Export des Dokument-Editors nimmt ein Bild seinen eigenen Alternativtext (den Bildnamen), sonst die Bildunterschrift; ein Bild ohne beides ist als dekorativ markiert statt pauschal „Bild“ zu heißen, auch im Word-Export von Chat-Antworten. Der Gruenerator Video Editor (/studio/videoeditor) ist eine eingebettete Anwendung eines externen Anbieters. Seine Bedienung (Zeitleiste, Vorschau, Tastatur) haben wir nicht geprüft und können sie nicht selbst verbessern; wir geben dafür keine Konformität an. Barrierefrei bedienbar ist der Weg über Simple Reel (/studio/video), der auch die Untertitelspur erzeugt. Die Seitenstruktur ist uneinheitlich."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Nicht jede Seite kennzeichnet ihren Hauptbereich und ihre Navigationsleisten so, dass ein Screenreader direkt dorthin springen kann. Das Zellraster im Tabellen-Editor ist nur automatisch geprüft. Es sagt Zelle, Wert, Formel, Formatierung, Kommentare und markierten Bereich an; ein Durchgang mit NVDA, JAWS oder VoiceOver steht aus. Die Mobil-App ist nur in Teilen geprüft, und nicht auf einem echten Gerät. Am 7. und 8. Dezember 2026 haben wir im iOS-Simulator den Bedienbaum (die Daten, aus denen VoiceOver vorliest) von Anmeldung, Chat, Seitenleiste mit der Liste aller Chats, Arbeiten, Projekte, Marktplatz, Wissen, Vorlagen, Grüneratoren, Sticker-Creator, Profilmenü und Einstellungen ausgelesen und Chat und Wissen bei etwa 200 % Schriftgröße, Chat, Wissen und Marktplatz bei der größten Systemschrift (etwa 310 %) angesehen."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Behoben: Symbole wurden als unlesbares Sonderzeichen in Knopfnamen mitgelesen oder standen als eigener Haltepunkt da (jetzt sind sie überall dekorativ); eine eigene Nachricht hieß „Nachricht bearbeiten“ statt ihres Textes (Bearbeiten ist jetzt eine Aktion); der Zurück-Knopf hieß nach dem internen Seitennamen („wissen“), jetzt „Zurück“; grüner Text und Links im dunklen Modus lagen bei 3,5–4,0:1 (jetzt 5,0–5,7:1); die Reiter „Chat“ und „Arbeiten“ werden bei sehr großer Schrift nicht mehr abgeschnitten. Das Profilmenü und jedes untere Blatt (etwa Einstellungen und Anhänge) waren für VoiceOver ein einziges Element: im Profilmenü war nur „Profilmenü schließen“ erreichbar, die Einstellungen klangen wie ein langer Satz aus allen Zeilen. Jetzt ist jeder Eintrag einzeln erreichbar, und der Profilknopf sagt die Zahl ungelesener Benachrichtigungen mit an. Bis 200 % bricht keine Überschrift, Begrüßung oder Kachel mehr mitten im Wort um (Karten und Kacheln stehen ab 150 % untereinander), der Platzhalter im Eingabefeld bleibt vollständig, und die Zahl am Profilknopf wird nicht mehr abgeschnitten."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Die Reiter „Chat“ und „Arbeiten“ und der Zurück-Knopf im Grüneratoren-Editor haben jetzt mindestens 44 × 44 Punkt Tastfläche; die Knöpfe der Eingabeleiste erreichen das schon über ihren erweiterten Tastbereich (48–54 Punkt). Das Abdunkeln hinter der Seitenleiste heißt „Chatliste schließen“ statt englisch „Close drawer“, und der Platzhalter in Eingabefeldern erreicht 5,1:1 statt 4,3:1. Offen: bei der größten Systemschrift (über 300 %) brechen einzelne lange Wörter wie „Landesverbände“ weiter um; einige Überschriften stehen doppelt im Bedienbaum, ob VoiceOver sie doppelt vorliest, ist ungeprüft. Wie VoiceOver und TalkBack tatsächlich vorlesen und in welcher Reihenfolge man durchwischt, ist ungeprüft. Grünerator Wrapped ist in der automatischen Prüfung: beide Stories ohne Verstoß, hell und dunkel, bei 320 Pixel Breite und 200 % Zoom; jede Folie einzeln nur hell am Desktop. Die Folien laufen nicht von selbst weiter. Der Sharepic- und Canvas-Editor zeigt seine Fläche nur als Bild. Die Fläche ist gezeichnet; ein Screenreader bekommt den Inhalt über die Ebenen-Liste und die Kurzbeschreibung der Seite, nicht aus den Pixeln."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was noch nicht erfüllt ist",
    "anchor": "#was-noch-nicht-erfüllt-ist",
    "category": "Basics",
    "text": "Wie ein Motiv aussieht, Farben und Anordnung eingeschlossen, sagen sie nicht. Alternativtexte gibt es im Editor für das fertige Bild, nicht je Seite. Bei mehrseitigen Entwürfen gilt ein Text für das Ganze. Der Startbildschirm der Desktop-App ist am 8. Dezember 2026 gemessen (axe und Kontrast je Bildpunkt im 400 × 300 großen Fenster): Unterzeile, Ladehinweis und Versionsnummer lagen durch Transparenz bei 4,1, 3,1 und 2,5:1 auf dem Farbverlauf, jetzt bei 5,0–5,4:1. Das Logo hat einen Namen, „Wird geladen …“ ist eine Statusmeldung, und bei reduzierter Bewegung stehen die Animationen still. Fenster und Menü der Desktop-App sind die des Betriebssystems. Nicht gemessen wurden bisher: die Mobil-App mit VoiceOver auf einem Gerät und mit TalkBack, die einzelnen Wrapped-Folien im dunklen Modus und auf dem Handy, und die E-Mails der Anmeldung (Bestätigung, Passwort), die der Anmeldedienst und nicht der Grünerator verschickt. Eigene MCP-Widgets baut der Grünerator nicht; Widgets fremder Konnektoren zeigt der Chat in einem abgeschotteten Rahmen und kann sie nicht prüfen."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Was wir anstreben",
    "anchor": "#was-wir-anstreben",
    "category": "Basics",
    "text": "Zielstandard ist WCAG 2.2, Konformitätsstufe AA, im Rahmen der europäischen Norm EN 301 549. Diese Norm haben wir gewählt, weil sie als einzige auch die Mobil-App abdeckt — WCAG allein gilt für Webseiten."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Wie geprüft wurde",
    "anchor": "#wie-geprüft-wurde",
    "category": "Basics",
    "text": "Selbstbewertung, kein externer Test. Konkret: axe-core über 28 Routen der Web-Oberfläche, jede in hellem und dunklem Modus: die Einstiegsseiten der Hauptbereiche und seit Dezember 2026 auch Papierkorb, Briefing, ein Notebook, ein Explainable (eigene Ansicht und öffentlicher Link), ein Podcast, eine geteilte Datei, die Nicht-gefunden-Seite, die Rechtstexte, Support, Zeichenzähler, wiederkehrende Aufgaben und die Übersicht der Grüneratoren. Derselbe Lauf prüft, dass jede Seite genau einen Hauptbereich und eindeutig benannte Navigationsbereiche hat. Zustände statt nur Ladebilder (seit Dezember 2026): ein offenes Menü, ein Bestätigungsdialog, ein Hinweis nach dem Löschen, ein Formular mit Feldfehlern, ein laufender und ein fertiger Upload, der Chat während und nach einer Antwort sowie alle sechzehn Bereiche der Einstellungen — ebenfalls hell und dunkel. Umbruch bei 320 px Breite (WCAG 1.4.10) und vergrößerte Text-, Zeilen- und Absatzabstände (WCAG 1.4.12) über alle geprüften Routen: keine Seite darf dabei seitlich rollen. 200 % Zoom (WCAG 1.4.4) über dieselben Routen, gemessen als Browser-Zoom (640 × 360 Pixel): auch dort rollt keine Seite seitlich."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Wie geprüft wurde",
    "anchor": "#wie-geprüft-wurde",
    "category": "Basics",
    "text": "Text, der in einem Feld fester Höhe abgeschnitten wird, erkennt diese Messung nicht. Editoren und Boards mit Inhalt (seit Dezember 2026): Dokument-, Tabellen- und Präsentations-Editor sowie ein Board mit Karten, hell und dunkel. Der Prüflauf liefert ihnen ein Dokument über einen nachgebildeten Collab-Server, sonst stünden sie auf „Verbinde mit Server …“. ESLint-Regelsätze (jsx-a11y für das Web, react-native-a11y für die Mobil-App) laufen bei jeder Änderung mit. Komponententests mit axe an den Stellen, an denen ARIA von Hand gesetzt wird, auch für den Canvas-Editor (Kontextleiste, Bereichs- und Auswahl-Leisten, Ebenen-Liste, Texteditor). Browser-Test des Canvas-Editors (Playwright, axe und ein Tastatur-Durchlauf: Sprunglink, Ebenen, Text bearbeiten, Löschen, Rückgängig) am 26. Oktober 2026, Desktop und mobile Breite, heller Modus. Der Tastatur-Durchlauf lief am 6. Dezember 2026 zwanzigmal hintereinander ohne Wiederholung grün, seit die Ebenen-Liste den Fokus auch dann hält, wenn die Auswahl erst nach dem Öffnen ankommt (Editor-Version 0.1.0-alpha.23)."
  },
  {
    "url": "/docs/basics/barrierefreiheit",
    "pageTitle": "Barrierefreiheit",
    "heading": "Wie geprüft wurde",
    "anchor": "#wie-geprüft-wurde",
    "category": "Basics",
    "text": "axe-core über die Kandidat:innen-Seiten (alle Bausteine, drei Farbvarianten, Deutschland und Österreich, 1280 und 320 Pixel) und über alle Seiten dieser Dokumentation (hell und dunkel, 1280 und 320 Pixel) am 7. Dezember 2026. Text auf Fotos ist für den Fall eines rein weißen Fotos gerechnet, weil axe ihn nicht entscheiden kann. Ein BITV-Test durch eine unabhängige Prüfstelle hat nicht stattgefunden."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Politische Kommunikation gehört in europäische Hände",
    "anchor": "#politische-kommunikation-gehört-in-europäische-hände",
    "category": "Basics",
    "text": "Wenn Parteien, Abgeordnete und Ehrenamtliche KI-Werkzeuge nutzen, fließen politische Inhalte durch fremde Infrastruktur – Kampagnentexte, Pressemitteilungen, interne Strategien. Bei den meisten KI-Tools landen diese Daten auf US-Servern, verarbeitet von Unternehmen, die weder europäischem Recht noch demokratischer Kontrolle unterliegen. Der Grünerator ist die souveräne Alternative: 100% europäische Infrastruktur, 100% europäische Anbieter, 100% europäische Ausgaben. Deine politische Arbeit verlässt niemals die EU – egal ob Text, Bild, Sprache oder Suche."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "Mistral AI (Frankreich) — Mistral Large 4 (mistral-large-4) für die Stufe Ultra, Sharepic-Texte, Rechenschritte und als Ausweichweg (seit Oktober 2026 anstelle von Mistral Medium 3.5), Suche und Notebooks mit mistral-embed, Transkription mit Voxtral (Standard, außer im Öko-Modus und bei Untertiteln; dort als Ausweichweg) KugelAudio (Berlin, Deutschland) — Sprachausgabe mit kugel-3.5 (seit November 2026, davor kugel-3): das Vorlesen von Antworten und die Stimme im Sprachdialog, ausschließlich über den EU-Endpunkt api.eu.kugelaudio.com. Seit September 2026 anstelle von Mistral Speech. Keine dauerhafte Speicherung der Inhalte, kein Training; jede erzeugte Audiodatei trägt ein Wasserzeichen nach Art."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "50 KI-VO Black Forest Labs (Freiburg, Deutschland) — Bilderzeugung und -bearbeitung mit FLUX 3 (flux-3-image, seit Oktober 2026 anstelle von FLUX 2 Pro/Max) und FLUX 2 Klein, über den EU-Endpunkt api.eu.bfl.ai — nur wenn dieser gar nicht erreichbar ist, über den globalen Endpunkt api.bfl.ai, der auch in den USA rechnet; die Websuche des Modells (grounding) ist abgeschaltet Cortecs (Vermittler, EU) — vermittelt Gemma 4 (gemma-4-31b-it) an Infercom SCS (Luxemburg, Verarbeitung in Deutschland). Von August bis Oktober 2026 der Hauptweg für Gemma 4, seit dem 28.10.2026 der Ausweichweg, wenn Melious nicht antwortet; außerdem Ausweichweg für Mistral Small."
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "Cortecs bekommt bei jeder Anfrage die Weisung, nur in der EU ansässige Anbieter mit Zero Data Retention einzusetzen; welcher Anbieter tatsächlich gerechnet hat, steht in jeder Antwort und wird protokolliert GreenPT (Utrecht, Niederlande; Verarbeitung in Paris, Frankreich) — erzeugte Dateien (PDFs, Präsentationen, Tabellen, Dokumente) mit Gemma 4, das Sortieren von Suchergebnissen (Reranking) sowie die Transkription im Öko-Modus (im Werkzeug „Transkription“ voreingestellt, solange keine Sprecherinnen erkannt werden sollen) und für Untertitel, weil nur GreenPT die Zeit jedes Worts liefert, 100 % erneuerbare Energie Melious (Saarbrücken, Deutschland; Gemma 4 läuft teils auf Melious-Knoten in Finnland, teils bei Infercom in Deutschland, für die Modellstufe Klein bei Berget in Schweden) — seit dem 28.10.2026 der Hauptweg für Gemma 4 (gemma-4-31b:balanced), das Modell, das die meisten Chat-Antworten und fertigen Texte schreibt, lange Dokumente zusammenfasst, Notebook-Antworten gibt, Dokumente im Chat bearbeitet und Bilder liest, seit dem 07.11.2026 auch in der Modellstufe Klein; außerdem Bilderzeugung mit FLUX 2 Klein, unter anderem für „KI-Bild erstellen“ im Sharepic-Editor, sowie"
  },
  {
    "url": "/docs/basics/gruenerator-pro-eu",
    "pageTitle": "Grünerator Pro-EU",
    "heading": "Unsere europäischen Partner",
    "anchor": "#unsere-europäischen-partner",
    "category": "Basics",
    "text": "Gemma 4 für die experimentellen Boxen im Bild-Editor (Bildelemente erkennen, Layout planen); seit dem 19.11.2026 außerdem Anfragen einordnen und Werkzeug-Planung mit Gemma 4 (Ausweichwege: Mistral Small über Cortecs, dann direkt bei Mistral) DeepL (Köln) — maschinelle Übersetzung von Texten und Dokumenten im Übersetzer und im Chat-Werkzeug textuebersetzen; Dokumente werden nach dem Abruf bei DeepL gelöscht verdigado eG (Deutschland / Finnland) — Infrastruktur und Datenbank. Die selbst gehostete Modell-Instanz bediente bis zum 29.08.2026 auch Sprachmodell-Anfragen; sie tut es nicht mehr (siehe Nachhaltigkeit) Linkup (Paris) — Websuche mit Quellenangaben im Chat und in der Recherche SearXNG (selbstgehostet, Deutschland) — Suche Hetzner (Deutschland) — Hosting, an deutschen Standorten mit 100 % Strom aus erneuerbaren Energien (EMAS-registriert) Wer europäische Werte vertritt, sollte europäische Werkzeuge nutzen. Der Grünerator zeigt, dass das ohne Qualitätsverlust möglich ist. Wie nachhaltig diese Partner arbeiten, zeigt Wie nachhaltig ist der Grünerator?. Details zu allen Anbietern findest du in unserer Datenschutzerklärung."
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
    "text": "Anders als andere Seiten trackt der Grünerator nicht und kann völlig anonym verwendet werden. Er verwendet ausschließlich EU-Server zur Verarbeitung der KI-Eingaben und bietet mit offenen Modellen bei europäischen Anbietern zusätzliche Datensouveränität. Der Grünerator setzt dabei bewusst auf europäische Technologieanbieter wie Mistral AI (Frankreich) und Black Forest Labs (Deutschland), um die digitale Souveränität Europas zu stärken."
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
    "text": "Der Grünerator hilft beim Erstellen von Untertiteln für Instagram Reels & TikToks und kreiert Alt-Texte für Sharepics. Beides ist essenziell für mehr Barrierefreiheit im Netz, aber auch viel Aufwand, den viele Ehrenamtliche kaum schaffen. Mit dem Reel-Grünerator und dem Grünerator für Alt-Texte nimmt der Grünerator diese Aufgaben fast vollständig ab."
  },
  {
    "url": "/docs/basics/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Kennzeichnung grünerierter Inhalte",
    "anchor": "",
    "category": "Basics",
    "text": "Bei der Nutzung des Grünerators stellen sich viele von euch Fragen der Transparenz: Wann muss ich kennzeichnen, dass ein Text von KI erstellt wurde und wann nicht? ---"
  },
  {
    "url": "/docs/basics/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Bilder und Videos immer kennzeichnen",
    "anchor": "#bilder-und-videos-immer-kennzeichnen",
    "category": "Basics",
    "text": "KI-generierte oder mit KI bearbeitete Bilder und Videos müssen immer gekennzeichnet werden. Bei Bildern fügt der Grünerator die Kennzeichnung standardmäßig hinzu („KI-Generiert mit dem Grünerator\" oder kurz „KI-Generiert\"). Du kannst sie im Bild-Editor zwar abwählen — dann bist du aber selbst dafür verantwortlich, das Bild bei der Veröffentlichung als KI-generiert zu kennzeichnen."
  },
  {
    "url": "/docs/basics/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Grundsätzlich: Kennzeichnungspflicht bei KI-Texten",
    "anchor": "#grundsätzlich-kennzeichnungspflicht-bei-ki-texten",
    "category": "Basics",
    "text": "Im neuen europäischen AI Act (Artikel 50) steht: Wenn ein KI-System „Text generiert oder manipuliert, der zu dem Zweck veröffentlicht wird, die Öffentlichkeit über Angelegenheiten von öffentlichem Interesse zu informieren“, muss offengelegt werden, dass der Text künstlich erstellt oder verändert wurde. Das betrifft insbesondere unsere politische Kommunikation."
  },
  {
    "url": "/docs/basics/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Präzise Kennzeichnung",
    "anchor": "#präzise-kennzeichnung",
    "category": "Basics",
    "text": "Wenn Inhalte gekennzeichnet werden, muss die Kennzeichnung immer präzise benennen, wofür der Grünerator eingesetzt wurde. Zum Beispiel: Bei diesem Wahlprogramm wurde die Rechtschreibung mit dem Grünerator, der grünen KI, korrigiert."
  },
  {
    "url": "/docs/basics/Kennzeichnungs-Guide",
    "pageTitle": "Kennzeichnung grünerierter Inhalte",
    "heading": "Wichtige Ausnahme – redaktionelle Verantwortung",
    "anchor": "#wichtige-ausnahme--redaktionelle-verantwortung",
    "category": "Basics",
    "text": "Diese Pflicht entfällt, „wenn die KI-generierten Inhalte einer menschlichen Überprüfung oder redaktionellen Kontrolle unterzogen wurden und eine natürliche oder juristische Person die redaktionelle Verantwortung für die Veröffentlichung der Inhalte trägt.“ Mit anderen Worten: Wenn wir die Texte selbst prüfen, überarbeiten und die Verantwortung übernehmen, ist eine Kennzeichnung nicht notwendig. Da wir dies beim Grünerator ohnehin immer tun, empfehle ich, zumindest bei Social-Media-Texten und Pressemitteilungen darauf zu verzichten. Bei Wahlprogrammen oder längeren Texten empfehle ich, kenntlich zu machen, wie KI genutzt wurde, etwa zur Recherche oder zum Vergleich mit anderen Programmen."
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
    "text": "Die Transparenz-Seite veröffentlicht die Eingaben und das Ergebnis je Anbieter. Damit lässt sich nachvollziehen, wie eine Summe zustande kommt, ohne technische Modellnamen kennen zu müssen. Direkt gemessene Anfragen: Wir übernehmen die Energie und CO₂-Werte aus der Antwort des Anbieters. 1 kWh = 1.000 Wh; die CO₂-Angabe wird unverändert in Gramm ausgewiesen. Geschätzte Textanfragen: Für jede Anfrage rechnen wir Energie = Eingabe-Tokens × Eingabe-Faktor + Ausgabe-Tokens × Ausgabe-Faktor + Anfragen × Grundwert. Ausgabe-Tokens zählen deutlich stärker, weil das Erzeugen einer Antwort mehr Rechenzeit benötigt als das Einlesen einer Anfrage. Rechenzentrum: Der geschätzte Energiebedarf wird mit dem PUE des Rechenzentrums korrigiert. Ist kein PUE veröffentlicht, kennzeichnen wir den standortbasierten Ersatzwert als Schätzung. CO₂: CO₂ = Energie in kWh × Netzintensität in g CO₂/kWh. Die Transparenz-Seite zeigt für jeden Anbieter die verwendete Netzintensität und den PUE direkt neben dessen Anteil. Für direkt gemessene Anfragen fallen keine zusätzlichen Annahmen an."
  },
  {
    "url": "/docs/basics/nachhaltigkeit",
    "pageTitle": "Wie nachhaltig ist der Grünerator?",
    "heading": "So entsteht eine Zahl",
    "anchor": "#so-entsteht-eine-zahl",
    "category": "Basics",
    "text": "Für geschätzte Anfragen zeigt die Transparenz-Seite getrennt, welcher Anteil gemessen, mit einem kalibrierten Faktor geschätzt oder noch nicht bewertbar ist. Wo die Einordnung nur eine plausible Bandbreite zulässt, veröffentlichen wir Untergrenze, Mittelwert und Obergrenze statt einer einzelnen scheinpräzisen Zahl. Die Methode bleibt bei einem Wechsel der eingesetzten Technik gleich: Neue Systeme liefern entweder eigene Messwerte oder erhalten vor dem Einsatz ein versioniertes Berechnungsprofil. Die Seite zeigt immer die aktuellen Summen und Annahmen aus dem laufenden System – nicht eine von Hand gepflegte Modellliste."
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
    "text": "PUE (Power Usage Effectiveness) beschreibt die Effizienz eines Rechenzentrums. Ein PUE von 1,0 hieße: Jeder Watt Strom versorgt direkt die IT. Bei einem PUE von 1,25 kommen auf 100 Watt Rechenarbeit weitere 25 Watt für Kühlung, Stromversorgung und andere Infrastruktur hinzu. Darum rechnen wir den PUE in die Energie einer Anfrage ein. Netzintensität meint hier nicht die Auslastung des Internets, sondern den CO₂-Gehalt des Stromnetzes: Wie viele Gramm CO₂ bei einer Kilowattstunde Strom am Rechenzentrumsstandort entstehen. Dieser Wert kann je Land, Region und Tageszeit schwanken – etwa wenn viel Wind- oder Solarstrom verfügbar ist. GreenPT erklärt diesen Ansatz und seine PUE-Werte auf seiner Nachhaltigkeitsseite; dort werden für einzelne Rechenzentren auch stündliche CO₂-Daten genutzt. Wo wir einen direkt gemessenen Anbieterwert erhalten, übernehmen wir ihn. Andernfalls verwenden wir die dokumentierte standortbasierte Netzintensität und weisen die Unsicherheit aus."
  },
  {
    "url": "/docs/basics/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Deine Daten im Grünerator",
    "anchor": "",
    "category": "Basics",
    "text": "Landesverbände und Abgeordnetenbüros können ein Grünerator Notebook erwerben und eigene Daten in den Grünerator einpflegen. Damit ermöglicht ihr, dass Basismitglieder und Kommunalos den Grünerator dauerhaft kostenfrei nutzen können. Zur Einführung in Funktionen, Datenschutz und Open‑Source‑Grundlagen siehe die Einführung."
  },
  {
    "url": "/docs/basics/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Ablauf & Kontakt",
    "anchor": "#ablauf--kontakt",
    "category": "Basics",
    "text": "Größe bestimmen und Preis zuordnen (LV). Kontakt aufnehmen per E‑Mail an info@moritz-waechter.de und Notebook anfragen. Eigene Daten einpflegen und interne Bekanntmachung – ab dann profitieren alle Ehrenamtlichen unmittelbar."
  },
  {
    "url": "/docs/basics/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Preise für Landesverbände (pro Notebook / Jahr)",
    "anchor": "#preise-für-landesverbände-pro-notebook--jahr",
    "category": "Basics",
    "text": "Groß (≥ 20.000): 7.000 € Baden‑Württemberg, Bayern, Nordrhein‑Westfalen Mittel (10.000–19.999): 3.500 € Berlin, Hessen, Niedersachsen Klein (5.000–9.999): 1.500 € Hamburg, Rheinland‑Pfalz, Schleswig‑Holstein Sehr klein (< 5.000): 750 € Bremen, Saarland Ostdeutsche Landesverbände: kostenfrei Brandenburg, Mecklenburg‑Vorpommern, Sachsen, Sachsen‑Anhalt, Thüringen"
  },
  {
    "url": "/docs/basics/notebook",
    "pageTitle": "Deine Daten im Grünerator",
    "heading": "Warum ein Notebook erwerben?",
    "anchor": "#warum-ein-notebook-erwerben",
    "category": "Basics",
    "text": "Eigene Daten im Grünerator: Eure Inhalte, Positionen und Beschlüsse fließen direkt in die KI‑gestützten Antworten ein. Sicherer, dauerhafter, kostenfreier Zugang für Basismitglieder. Priorisierte Weiterentwicklung zugunsten der kommunalen Arbeit und Ehrenamtlichen."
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
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Risiken und Gefahren",
    "anchor": "",
    "category": "Basics",
    "text": "Zugegeben, KI ist praktisch. Aber wir wären nicht bei den GRÜNEN, wenn wir nicht auch darauf achten würden, welche Risiken und Gefahren KI zugrunde liegen. Ich würde folgende Punkte fokussieren:"
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "3. Regulatorische Risiken und verbotene Praktiken laut EU AI Act",
    "anchor": "#3-regulatorische-risiken-und-verbotene-praktiken-laut-eu-ai-act",
    "category": "Basics",
    "text": "Die EU-Gesetzgebung für Künstliche Intelligenz (AI Act) adressiert explizit eine Reihe von Hochrisikobereichen und verbietet bestimmte KI-Praktiken, um die Grundrechte zu schützen und Missbrauch zu verhindern."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Begrenztes Kontextfenster",
    "anchor": "#begrenztes-kontextfenster",
    "category": "Basics",
    "text": "LLMs können sich nur an eine begrenzte Anzahl von Wörtern in einer Konversation \"erinnern\". Wird diese Grenze überschritten, beginnen sie, den Kontext zu vergessen. Wer schon mal länger in einem KI-Chatfenster gehangen hat wird es kennen: Je länger man drin ist, desto komischer werden die Antworten."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Datenschutzbedenken",
    "anchor": "#datenschutzbedenken",
    "category": "Basics",
    "text": "Bei der Nutzung von LLMs besteht das Risiko, dass sensible oder persönliche Informationen, die in die Modelle eingegeben werden, nicht ausreichend geschützt sind."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Fazit",
    "anchor": "#fazit",
    "category": "Basics",
    "text": "Zusammenfassend lässt sich sagen, dass die Gefahren von LLMs von tiefgreifenden technischen Limitierungen bis hin zu weitreichenden gesellschaftlichen und ethischen Problemen reichen, die sorgfältige Regulierung und verantwortungsvolle Anwendung erfordern."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Fehlinformation und Manipulation",
    "anchor": "#fehlinformation-und-manipulation",
    "category": "Basics",
    "text": "Die Fähigkeit von LLMs, menschenähnliche Texte, Bilder oder Videos zu erzeugen (sogenannte \"Deepfakes\"), macht es zunehmend schwierig, maschinengenerierte Inhalte von authentischen zu unterscheiden. Dies birgt erhebliche Risiken für die Integrität des Informationsökosystems und das Vertrauen der Öffentlichkeit, da es zu großflächiger Fehlinformation, Manipulation, Betrug und Identitätsdiebstahl führen kann."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Halluzinationen",
    "anchor": "#halluzinationen",
    "category": "Basics",
    "text": "Ein großes Problem ist die Tendenz von LLMs, \"Fakten zu halluzinieren\", das heißt, sie erfinden plausible, aber unwahre oder nicht durch Belege gestützte Informationen. Dies geschieht, weil LLMs auf statistischen Mustern und Wahrscheinlichkeiten basieren, anstatt die Wahrheit der Ausgabe zu überprüfen."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Kosten und Effizienz",
    "anchor": "#kosten-und-effizienz",
    "category": "Basics",
    "text": "LLMs sind extrem groß und ihr Training erfordert enorme Rechenressourcen und ist sehr kostspielig (z.B. bis zu 4,6 Millionen US-Dollar für einen einzelnen Trainingslauf von GPT-3 175B). Auch die Inferenz (die Zeit, die das Modell für eine Antwort benötigt) ist ein entscheidender Faktor. Eine hohe Latenz kann LLMs für Echtzeitanwendungen, wie Suchmaschinen, ungeeignet machen."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Mangel an gesundem Menschenverstand",
    "anchor": "#mangel-an-gesundem-menschenverstand",
    "category": "Basics",
    "text": "LLMs können sehr plausibel klingen, doch fehlt ihnen oft ein tiefgreifenderes Verständnis des Kontextes. Sie besitzen keinen \"gesunden Menschenverstand\" im menschlichen Sinne. Dies kann zu Fehlern führen, etwa bei logischen Fragen."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Mangelnde Interpretierbarkeit",
    "anchor": "#mangelnde-interpretierbarkeit",
    "category": "Basics",
    "text": "Obwohl LLMs über Argumentationsfähigkeiten verfügen, sind ihre internen Prozesse oft undurchsichtig. Es ist nicht immer leicht nachvollziehbar, wie sie zu bestimmten Ergebnissen kommen. Die Transparenz ist ein wichtiger Aspekt, der durch die EU-Verordnung gefordert wird, um Betreibern ein besseres Verständnis zu ermöglichen."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Schädliche Inhalte und Missbrauchspotenzial",
    "anchor": "#schädliche-inhalte-und-missbrauchspotenzial",
    "category": "Basics",
    "text": "LLMs können zusammenhängende, qualitativ hochwertige und plausible Texte generieren, was sie zu potenziellen Werkzeugen für die Verbreitung von Hassreden, Diskriminierung, Aufstachelung zu Gewalt, falschen Narrativen oder Social-Engineering-Angriffen macht. Es besteht auch ein \"Dual-Use-Potenzial\", bei dem LLMs missbraucht werden könnten, um illegale Informationen bereitzustellen, z.B. zur Waffenproliferation oder Terrorplanung."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Schwierige Leistungsvorhersage bei Skalierung",
    "anchor": "#schwierige-leistungsvorhersage-bei-skalierung",
    "category": "Basics",
    "text": "Es ist nicht immer klar, wie sich die Leistung von LLMs mit zunehmender Größe entwickelt. Es gibt Phänomene wie \"Inverse Scaling\" oder \"U-förmige Phänomene\", bei denen größere Modelle nicht zwangsläufig besser sind oder die Leistung sogar abnimmt. Dies macht die Planung und Investition in größere Modelle komplex und risikoreich."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Systemische Risiken von KI-Modellen mit allgemeinem Verwendungszweck",
    "anchor": "#systemische-risiken-von-ki-modellen-mit-allgemeinem-verwendungszweck",
    "category": "Basics",
    "text": "LLMs, insbesondere große generative KI-Modelle, können systemische Risiken bergen, die weitreichende negative Auswirkungen auf die öffentliche Gesundheit, Sicherheit, die demokratischen Prozesse und die Gesellschaft insgesamt haben können. Dies beinhaltet das Risiko der Verbreitung illegaler, falscher oder diskriminierender Inhalte und die Beeinflussung demokratischer Prozesse. Die EU-Verordnung legt Schwellenwerte für die Rechenleistung fest, ab denen ein Modell als systemisches Risiko eingestuft wird, und fordert Bewertungen und Minderungsmaßnahmen von den Anbietern."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Verbotene KI-Praktiken (Artikel 5 des AI Act)",
    "anchor": "#verbotene-ki-praktiken-artikel-5-des-ai-act",
    "category": "Basics",
    "text": "#### Manipulative KI-Systeme Verboten sind KI-Systeme, die menschliches Verhalten durch unterschwellige Beeinflussung oder die Ausnutzung von Schwachstellen einer Person oder Gruppe (z.B. Alter, Behinderung, soziale/wirtschaftliche Situation) erheblich nachteilig beeinflussen und dadurch physischen, psychischen oder finanziellen Schaden verursachen können. Im politischen Kontext könnte dies beispielsweise ein KI-System sein, das Wähler manipuliert, indem es auf nicht wahrnehmbare Weise Emotionen oder Vorurteile anspricht. #### Soziale Bewertung (Social Scoring) KI-Systeme, die Menschen oder Gruppen über einen bestimmten Zeitraum anhand ihres sozialen Verhaltens oder ihrer persönlichen Merkmale bewerten oder klassifizieren und dies zu Diskriminierung oder Ausgrenzung führt, sind verboten. Ein kommunalpolitisches Beispiel wäre ein System, das Bürger nach ihrem Engagement in der Gemeinde bewertet und dies dann für den Zugang zu öffentlichen Dienstleistungen verwendet. #### Echtzeit-Biometrische Fernidentifizierung Diese Praxis ist grundsätzlich verboten, da sie massiv in die Privatsphäre eingreift und ein Gefühl ständiger Überwachung erzeugen kann."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Verbotene KI-Praktiken (Artikel 5 des AI Act)",
    "anchor": "#verbotene-ki-praktiken-artikel-5-des-ai-act",
    "category": "Basics",
    "text": "Es gibt nur eng definierte und streng begrenzte Ausnahmen, beispielsweise für die Suche nach Opfern von Straftaten, zur Abwehr von Terroranschlägen oder zur Identifizierung von Tätern bei besonders schweren Verbrechen. Diese Ausnahmen erfordern eine vorherige Genehmigung durch eine Justiz- oder Verwaltungsbehörde und sind zeitlich, geografisch und personenbezogen beschränkt. #### Risikobewertung von Straftaten basierend auf Profiling KI-Systeme, die das Risiko einer Person, eine Straftat zu begehen oder erneut zu begehen, ausschließlich auf Basis ihres Profilings oder persönlicher Eigenschaften vorhersagen, sind verboten. Eine KI-gestützte Vorhersage, dass ein Bürger aufgrund seiner sozioökonomischen Daten wahrscheinlich kriminell wird, wäre ein solches verbotenes System. #### Weitere verbotene Praktiken Ungezieltes Auslesen von Gesichtsbildern zur Datenbankerstellung: Das Erstellen oder Erweitern von Gesichtserkennungsdatenbanken durch das ungezielte Auslesen von Gesichtsbildern aus dem Internet oder von Videoüberwachungsaufnahmen ist untersagt."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Verbotene KI-Praktiken (Artikel 5 des AI Act)",
    "anchor": "#verbotene-ki-praktiken-artikel-5-des-ai-act",
    "category": "Basics",
    "text": "Emotionserkennung am Arbeitsplatz und in Bildungseinrichtungen: Der Einsatz von KI-Systemen zur Ableitung von Emotionen von Personen in diesen Kontexten ist verboten, es sei denn, es dient medizinischen oder Sicherheitszwecken. Biometrische Kategorisierung sensibler Attribute: Das Kategorisieren von Personen anhand biometrischer Daten zur Ableitung von Rasse, politischen Ansichten, sexueller Orientierung oder religiösen Überzeugungen ist verboten."
  },
  {
    "url": "/docs/basics/risiken-und-gefahren-von-llms",
    "pageTitle": "Risiken und Gefahren",
    "heading": "Verzerrungen (Bias)",
    "anchor": "#verzerrungen-bias",
    "category": "Basics",
    "text": "LLMs können verzerrte Ergebnisse (Biases) reproduzieren, die aus den Trainingsdaten stammen. Da diese Modelle mit riesigen Mengen an Daten trainiert werden, die menschliche Vorurteile und gesellschaftliche Ungleichheiten widerspiegeln können, können sie diskriminierende Muster fortschreiben und verstärken. Dies kann sich in unterschiedlicher Leistung zwischen demografischen Gruppen (z.B. basierend auf Dialekt, Religion, Geschlecht oder Rasse) zeigen. Im kommunalpolitischen Kontext könnte dies beispielsweise bedeuten, dass KI-Systeme bei der Bewertung von Sozialleistungen unbewusst bestimmte Bevölkerungsgruppen benachteiligen, wenn die Trainingsdaten historische Ungleichheiten widerspiegeln."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Wie LLMs funktionieren",
    "anchor": "",
    "category": "Basics",
    "text": "Ein großes Sprachmodell, wie zum Beispiel ChatGPT , ist ein KI-Modell, das darauf trainiert ist, menschenähnlichen Text zu verstehen und zu erzeugen. Es ist im Kern eine hochentwickelte Anwendung von Sprachverarbeitung (NLP), maschinellem Lernen und Deep Learning. In vielen Filmen und Serien, insbesondere Kinderfilmen, gibt es die Rolle des alten weisen Mannes oder der alten weisen Frau, die als Mentor oder Mentorin gilt. Diese Leute haben über viele Jahre unfassbar viel gelesen, unfassbar viel Wissen angehäuft. Stellt euch ein LLM grundsätzlich so ähnlich vor, nur eben viel viel schneller trainiert."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "1. Eingabeverarbeitung (Input Embedding & Tokenisierung)",
    "anchor": "#1-eingabeverarbeitung-input-embedding--tokenisierung",
    "category": "Basics",
    "text": "Zuerst wird die Frage in kleinere \"Bausteine\" zerlegt, was man Tokenisierung nennt. Aus dem Satz werden einzelne Wörter wie \"Wie\", \"können\", \"Luftqualität\", \"Stadtgemeinde\" usw gezogen. Jeder dieser Bausteine wird dann in eine Reihe von Zahlen umgewandelt – einen numerischen Vektor. Stell dir vor, dass Wörtern mit ähnlicher Bedeutung auch ähnliche Zahlen zugewiesen werden. So könnte der Zahlencode für \"Luftqualität\" nah am Code für \"Emissionen\" oder \"Feinstaub\" liegen, während \"Kommunen\" auf den lokalen Kontext hinweist."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "2. Kontext erfassen (Encoder)",
    "anchor": "#2-kontext-erfassen-encoder",
    "category": "Basics",
    "text": "Die Sequenz dieser Zahlencodes wird dann von einem Teil des Modells, dem Encoder, verarbeitet. Dieser Encoder \"liest\" die Abfolge der Bausteine und erfasst die Beziehungen zwischen ihnen, um den gesamten Kontext und die Bedeutung Ihrer Frage zu verstehen. Er erkennt also, dass es um die nachhaltige Verbesserung der Luftqualität innerhalb einer Kommune geht."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "3. Antwort-Ideen entwickeln (Decoder)",
    "anchor": "#3-antwort-ideen-entwickeln-decoder",
    "category": "Basics",
    "text": "Die vom Encoder verstandene Information wird an einen anderen Teil des Modells, den Decoder, weitergegeben. Der Decoder beginnt nun, eine Sequenz von Zahlencodes zu generieren, die potenzielle Lösungsansätze für Ihre Frage darstellen. Das könnten Ideen sein wie \"Ausbau des öffentlichen Nahverkehrs\", \"Förderung von Elektromobilität\", \"Erweiterung von Grünflächen\" oder \"Einführung strengerer Emissionsstandards für Unternehmen\"."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "4. Fokus setzen (Aufmerksamkeitsmechanismus)",
    "anchor": "#4-fokus-setzen-aufmerksamkeitsmechanismus",
    "category": "Basics",
    "text": "Während der Decoder diese Lösungsansätze generiert, nutzt er einen Aufmerksamkeitsmechanismus. Das ist wie ein Spotlight, das sich selektiv auf die Teile Ihrer ursprünglichen Frage konzentriert, die für die gerade erzeugte Antwort am relevantesten sind. Wenn das Modell beispielsweise \"Ausbau des öffentlichen Nahverkehrs\" vorschlägt, könnte sich der Fokus auf die Wörter \"Luftqualität\" und \"Kommune\" in Ihrer Frage richten, da dies direkt mit der Lösung in Verbindung steht. Dies hilft dem Modell, maßgeschneiderte Antworten zu geben."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "5. Wahrscheinlichkeiten abwägen (Output Projection)",
    "anchor": "#5-wahrscheinlichkeiten-abwägen-output-projection",
    "category": "Basics",
    "text": "Zuletzt werden die vom Decoder erzeugten Zahlencodes durch weitere Schichten geleitet, die eine Wahrscheinlichkeitsverteilung über mögliche nächste Wörter oder Lösungsvorschläge erzeugen. Das Modell wählt dann das Wort oder die Phrase aus, die am wahrscheinlichsten ist, basierend auf dem, was es gelernt hat. Dieser Prozess wird Wort für Wort wiederholt, bis eine vollständige und kohärente Antwort generiert wurde."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Der Lernprozess (Training)",
    "anchor": "#der-lernprozess-training",
    "category": "Basics",
    "text": "Damit ein LLM menschenähnlich sprechen kann, muss es \"lernen\". Dieser Lernprozess, das Training, ist entscheidend: Riesige Datenmengen: Modelle wie GPT-4, das lange Zeit die Basis für ChatGPT bildete, wurden mit gigantischen Textmengen trainiert – für GPT-4 waren das 300 Milliarden Wörter. Diese Texte stammen aus dem Internet, aber das Modell weiß nicht, welche spezifischen Dokumente Teil seines Trainings waren. Es lernt daraus Sprachmuster, Grammatik, Fakten und Zusammenhänge, ohne diese explizit als Regeln programmiert bekommen zu haben. Menschliche Aufsicht: Der Lernprozess wird oft durch menschliches Feedback verbessert. Das Modell erhält positives oder negatives Feedback zu seinen Antworten, wodurch es seine Fähigkeiten weiter verfeinert, kohärentere und passendere Texte zu erzeugen. Hyperparameter: Das sind wie die \"Lernregeln\" des Modells. Sie beeinflussen, wie schnell und präzise das Modell lernt, indem sie ihm helfen, den Kontext besser zu erkennen und verschiedene Eingaben und Ausgaben zu verwalten."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Der Lernprozess (Training)",
    "anchor": "#der-lernprozess-training",
    "category": "Basics",
    "text": "Das Transformer-Modell ist die spezielle Architektur eines neuronalen Netzwerks, die bei ChatGPT zum Einsatz kommt und besonders gut darin ist, zusammenhängende Textsequenzen zu verarbeiten und zu generieren."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Die Bausteine: Neuronale Netzwerke",
    "anchor": "#die-bausteine-neuronale-netzwerke",
    "category": "Basics",
    "text": "Der wichtigste Bestandteil eines LLM ist ein neuronales Netzwerk. Stellt euch das wie ein riesiges, komplexes Rechenmodell vor, das die Funktionsweise des menschlichen Gehirns nachahmt. Es besteht aus vielen miteinander verbundenen \"Einheiten\", die man als Neuronen bezeichnen könnte. Diese Neuronen sind über \"Verbindungen\" miteinander verknüpft, denen Gewichte zugewiesen sind. Jedes Neuron empfängt Informationen und gibt basierend auf einfachen Regeln eine Ausgabe weiter. Das Netzwerk lernt, indem es diese Gewichte anpasst – so wie wir durch Erfahrung lernen, unsere Reaktionen zu verfeinern."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Neuere Modelle wie GPT-4 können noch mehr:",
    "anchor": "#neuere-modelle-wie-gpt-4-können-noch-mehr",
    "category": "Basics",
    "text": "Internetverbindung: Sie können sich mit dem Internet verbinden, um auf aktuelle Informationen zuzugreifen und so relevantere und aktuellere Antworten zu geben. Plugins: Sie können mit zusätzlichen Software-Tools, sogenannten Plugins, erweitert werden. Diese Plugins ermöglichen dem Modell, neue Funktionen zu nutzen, wie zum Beispiel Bilder zu generieren, Sprachen zu übersetzen oder sogar Musik zu komponieren. Multimodalität: GPT-4 ist multimodal, was bedeutet, dass es Informationen in verschiedenen Formen verarbeiten und erzeugen kann. Es kann beispielsweise Fragen zu Bildern beantworten oder Bilder aus Textbeschreibungen erstellen."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Quelle",
    "anchor": "#quelle",
    "category": "Basics",
    "text": "Dieser Grünerator-Guide basiert auf wissenschaftlichen Erkenntnissen aus: Briganti, G. (2024). How ChatGPT works: a mini review. European Archives of Oto-Rhino-Laryngology, 281, 1565–1569."
  },
  {
    "url": "/docs/basics/wie-llms-funktionieren",
    "pageTitle": "Wie LLMs funktionieren",
    "heading": "Wie ein LLM eine Antwort generiert",
    "anchor": "#wie-ein-llm-eine-antwort-generiert",
    "category": "Basics",
    "text": "Nehmen wir an, wir stellen chatgpt diese Frage: „Wie können wir die Luftqualität in unserer Kommune nachhaltig verbessern?\" Wie würde ChatGPT diese Frage beantworten?"
  },
  {
    "url": "/docs/bildnachweise",
    "pageTitle": "Bildnachweise & Lizenzen",
    "heading": "Bildnachweise & Lizenzen",
    "anchor": "",
    "category": "Allgemein",
    "text": "Der Sharepic- und Canvas-Editor des Grünerators nutzt großartige, frei verfügbare Icon- und Illustrations-Sammlungen. Alle hier eingesetzten Sets sind kostenlos für private und kommerzielle Nutzung freigegeben. Ein herzliches Dankeschön an die Künstler:innen und Communities, die diese Werke offen zugänglich machen. 💚 Insgesamt stehen im Editor rund 17.000 Icons und 2.195 Illustrationen zur Verfügung."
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
    "heading": "Icons",
    "anchor": "#icons",
    "category": "Allgemein",
    "text": "Sammlung | Urheber:in | Anzahl | Lizenz | Quelle | ------------------- | ---------------------- | ------ | ---------- | ---------------------------------------------------------------------------------------------------------- | Tabler Icons | Paweł Kuna & Community | 6.100 | MIT | tabler.io/icons · GitHub | Remix Icon | Remix Design | 3.200 | Apache 2.0 | remixicon.com | Bootstrap Icons | Bootstrap | 2.100 | MIT | icons.getbootstrap.com | Lucide | Lucide Contributors | 1.800 | ISC | lucide.dev | Iconoir | Luca Burgio | 1.700 | MIT | iconoir.com | Heroicons | Tailwind Labs | 1.300 | MIT | heroicons.com | Flowbite Icons | Themesberg | 800 | MIT | flowbite.com/icons · GitHub | Die Icons sind lokal gebündelt (@iconify-json/) und funktionieren vollständig offline; jede Sammlung wird als eigener Lazy-Chunk nachgeladen."
  },
  {
    "url": "/docs/bildnachweise",
    "pageTitle": "Bildnachweise & Lizenzen",
    "heading": "Illustrationen",
    "anchor": "#illustrationen",
    "category": "Allgemein",
    "text": "Sammlung | Urheber:in | Anzahl | Lizenz | Quelle | --------------------- | ----------------------------- | ------ | --------------------------------------------------------------------- | --------------------------------------------------------- | unDraw | Katerina Limpitsouni | 1.608 | unDraw-Lizenz (frei, ohne Namensnennung) | undraw.co | Open Peeps | Pablo Stanley | 189 | CC0 (Public Domain) | openpeeps.com | Free Gophers Pack | Maria Letta | 153 | CC0 (Public Domain) | GitHub | illlustrations.co | Vijay Verma | 131 | MIT | illlustrations.co | Transhumans | Pablo Stanley | 38 | Kostenlos (privat & kommerziell) | transhumans.xyz | Open Doodles | Pablo Stanley | 33 | CC0 (Public Domain) | opendoodles.com | Humaaans | Pablo Stanley | 32 | Kostenlos (privat & kommerziell) | humaaans.com | React Kawaii | Miuki Miu (Elizabet Oliveira) | 11 | MIT | reactkawaii.com |"
  },
  {
    "url": "/docs/features/bilder-videos/parteitage",
    "pageTitle": "Parteitage",
    "heading": "Parteitage",
    "anchor": "",
    "category": "Features",
    "text": "Unter Parteitage (/parteitage) liegen die Reden eines Parteitags, geschnitten als Reels im 9:16-Format. Jeder Parteitag hat eine eigene Seite mit allen Reden, der Statistik und der Karte."
  },
  {
    "url": "/docs/features/bilder-videos/parteitage",
    "pageTitle": "Parteitage",
    "heading": "Eine Rede weiterverwenden",
    "anchor": "#eine-rede-weiterverwenden",
    "category": "Features",
    "text": "Bei jeder Rede stehen zwei Wege offen: In Editor laden öffnet die Rede im Video Editor. Dort kannst du die Rede schneiden und gestalten. Nur untertiteln untertitelt die ganze Rede auf dem Server. Du bekommst ein fertiges Video, das du mit Herunterladen speicherst. Wie du Text oder Darstellung änderst, zeigt der Guide zu Auto-Untertitel. Ist die Originaldatei nicht mehr vorhanden, steht „Quelle nicht mehr verfügbar“ am Projekt im Simple Reel, das du aus der Rede erstellt hast."
  },
  {
    "url": "/docs/features/bilder-videos/parteitage",
    "pageTitle": "Parteitage",
    "heading": "Kartenquelle",
    "anchor": "#kartenquelle",
    "category": "Features",
    "text": "Die Karte beruht auf den Verwaltungsgrenzen VG250: © GeoBasis-DE / BKG (2026), dl-de/by-2.0."
  },
  {
    "url": "/docs/features/bilder-videos/parteitage",
    "pageTitle": "Parteitage",
    "heading": "Statistik",
    "anchor": "#statistik",
    "category": "Features",
    "text": "Die Statistik des Parteitags zeigt drei Dinge: Kreisfreie Städte und Kreise: Woher kamen die Redebeiträge, dargestellt auf einer Karte. Wahlergebnisse: Ergebnisse der Wahlgänge des Parteitags. Themen: Worüber gesprochen wurde. Bei Vergleichen prüft der Grünerator, ob ein Unterschied zufällig sein kann. Weil viele Vergleiche gleichzeitig laufen, wird die Falschentdeckungsrate nach Benjamini-Hochberg korrigiert. Das Ergebnis trägt eine von zwei Kennzeichnungen: Hinweis: Auffälligkeit, die ein Blick wert ist, aber nach der Korrektur nicht sicher genug ist. belastbar: Der Unterschied besteht auch nach der Korrektur. Eine Auswertung nach Geschlecht gibt es nicht. Bei Wahlplätzen unterscheidet der Grünerator nur zwischen Frauenplatz und offenem Platz."
  },
  {
    "url": "/docs/features/bilder-videos/parteitage",
    "pageTitle": "Parteitage",
    "heading": "Zugang",
    "anchor": "#zugang",
    "category": "Features",
    "text": "Vorerst sind Parteitage nur für Instanz-Admins sichtbar; für alle anderen Personen existiert die Seite noch nicht. Zunächst sind Parteitage passwortgeschützt. Das Passwort bekommst du von den Verantwortlichen, es steht nicht im Grünerator. Auf der Seite des Parteitags gibst du es unter Entsperren ein. Parteitage ohne Passwort sind für alle eingeloggten Personen des passenden Landes (Deutschland oder Österreich) offen."
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Sharepics: alle Varianten auf einen Blick",
    "anchor": "",
    "category": "Features",
    "text": "Der Sharepic-Creator macht aus einem kurzen Auftrag ein Einzelbild oder ein Karussell im passenden Grünen-Design. Welches Design verwendet wird, richtet sich nach deinem Land im Grünerator. Der Creator kennt genau diese 15 Formen: Einzelbild, Zitat, Karussell, Interview, Infografik, Diagramm, Große Zahl, Rechnung, Termine, Schlagzeile, Bingo, Vergleich, Faktencheck, Faktenbild und Veranstaltung. Du kannst eine Form ausdrücklich nennen oder den Grünerator eine passende auswählen lassen. Prüfe Texte, Zahlen, Zitate und Quellen vor jeder Veröffentlichung. Die Aussagen und Daten in den folgenden Bildern sind erfundene Beispiele."
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Deutschland",
    "anchor": "#deutschland",
    "category": "Features",
    "text": "Deutsche Sharepics verwenden die Schriften GrüneType Neue und PT Sans, flächige Farben und die Wort-Bild-Marke von BÜNDNIS 90/DIE GRÜNEN. Für Hervorhebungen kann der Creator grüne Textmarker-Boxen sowie handgezeichnete Kreise und Unterstreichungen einsetzen. Emoji-Liste: ein passendes Symbol vor jedem Punkt Handgezeichnet: Schlüsselwörter einkreisen oder unterstreichen Diagramm: Daten in einer Karte mit sichtbarer Quelle Nur im deutschen Design gibt es außerdem: die acht Farben Tanne, Dunkeltanne, Grasgrün, Mint, Hellgrau, Creme, Aubergine und Weiß einen randlos geteilten Vergleich mit „VS“ zwischen zwei Spalten eine Liste im Kasten, bei der Kennzahlen als Textmarker hervorgehoben werden ein farbiges Kopfband über Karten und eine große, blasse Sonnenblume auf Farbflächen besonders lange Zitate und Textseiten, etwa für Interviews"
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Formen in Deutschland und Österreich",
    "anchor": "#formen-in-deutschland-und-österreich",
    "category": "Features",
    "text": "Die 15 Formen stehen in beiden Ländern zur Verfügung: Form | Was entsteht | ------------- | ------------------------------------------------------------------------------- | Einzelbild | eine große Aussage auf einer Farbfläche oder einem Foto | Zitat | eine Aussage mit Name, Funktion und optionaler Quelle | Karussell | drei bis acht zusammenhängende Slides | Interview | Cover-Zitat, danach Slides mit Frage und Antwort und ein Schluss | Infografik | kurze Informationen als Raster, Ablauf, Mengenvergleich, Anteil oder große Zahl | Diagramm | Werte als Balken, Balken quer, Linie, Kreis oder Donut | Große Zahl | eine Kennzahl über Text, als Riesenzahl oder im Countdown-Kreis | Rechnung | Zahlen oder Begriffe, die Schritt für Schritt verrechnet werden | Termine | zwei bis sechs Termine gemeinsam auf einer Slide | Schlagzeile | eine Meldung als Zeitungsausriss oder Karte; dazu gehört auch „Good News“ | Bingo | neun oder 16 kurze Aussagen in einem Raster | Vergleich | zwei Positionen oder Pläne direkt gegenübergestellt | Faktencheck | bis zu drei Paare aus Mythos und Fakt | Faktenbild | eine Zahl oder ein Diagramm vor einem eigens KI-generierten Hintergrundmotiv | Veranstaltung | ein"
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Formen in Deutschland und Österreich",
    "anchor": "#formen-in-deutschland-und-österreich",
    "category": "Features",
    "text": "einzelner Termin mit Datum, Uhrzeit und Ort |"
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Gemeinsame Gestaltungsmöglichkeiten",
    "anchor": "#gemeinsame-gestaltungsmöglichkeiten",
    "category": "Features",
    "text": "Die Formen lassen sich mit diesen Bausteinen kombinieren: Bereich | Varianten | -------------------- | ------------------------------------------------------------------------------------------------ | Ausgabe | eine Slide; Karussell mit drei bis acht Slides | Format | 4:5; 3:4 | Hintergrund | Farbfläche; Foto über die ganze Fläche; Foto oben; Foto unten | Foto in der Slide | Streifen oben; Streifen unten; Karte; Kreis; freigestellte Person | Fotofilter | grün eingefärbt; Graustufen; Original | Text | Dachzeile; mehrzeilige Überschrift; kurzer Text; Absatz; Zitat; Frage und Antwort; Button | Hervorhebungen | farbiges Schlüsselwort; handgezeichneter Kreis; handgezeichnete Unterstreichung | Listen | Punkte; Ziffern; Pfeile; Haken; Emojis; Iconliste | Daten und Fakten | fünf Diagrammarten im Feinschliff; Vergleich; Faktencheck; Rechnung; Termine; Bingo; Schlagzeile | Große Zahl | Zahl über Text; Riesenzahl; Countdown | Infografik | Raster; Ablauf; Mengen; Anteil; große Zahl | Karussell-Navigation | keine; Pfeil; Pfeil und Punkte; Pfeil und Seitenzahl; nur Seitenzahl | Nummerierung | aus; große Ziffer; Ziffer im Hintergrund | Schluss-Slide | Ausruf; Kernsatz; Petition | Im"
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Gemeinsame Gestaltungsmöglichkeiten",
    "anchor": "#gemeinsame-gestaltungsmöglichkeiten",
    "category": "Features",
    "text": "vollständigen Canvas-Editor kannst du bei Diagrammen zusätzlich die Art Fläche auswählen. Außerdem kann der Creator Datum, Uhrzeit, Ort, Störer und Quellenangaben ergänzen. Alle sechs Beispiele auf dieser Seite wurden vollständig mit dem aktuellen Sharepic-Renderer des Grünerators erzeugt."
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Mit anderen teilen",
    "anchor": "#mit-anderen-teilen",
    "category": "Features",
    "text": "Über Teilen → Personen gibst du ein Sharepic an einzelne Personen weiter. Stell den Zugriffsmodus auf Mit Anmeldung und schick den Link weiter: Wer ihn angemeldet öffnet, steht danach in der Liste der Personen mit Zugriff. Dort legst du fest, ob jemand nur ansehen oder auch bearbeiten darf, und kannst den Zugriff jederzeit wieder entziehen. Daneben kannst du ein Sharepic mit deinen Projekten teilen. Anders als Dokumente lassen sich Sharepics nicht öffentlich teilen — der Link funktioniert immer nur mit Anmeldung. Das fertige Bild weiterzugeben, geht wie gewohnt über Teilen → Teilen oder den Download."
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Österreich",
    "anchor": "#österreich",
    "category": "Features",
    "text": "Österreichische Sharepics verwenden Gotham Narrow für klare, kompakte Überschriften und Vollkorn für gelbe Akzente. Dazu kommen die österreichische Farbwelt und der typische handgezeichnete Weiter-Pfeil. Emoji-Liste: dieselbe Form im österreichischen Design Handgezeichnet: Kreis und Unterstreichung in Gelb Diagramm: dieselben Daten im österreichischen Design Im österreichischen Design stehen die drei Farben Dunkelgrün, Hellgrün und Weiß zur Verfügung. Auf dunklen Flächen und Fotos hebt der Creator einzelne Wörter gelb hervor. Das Logo erscheint vor allem am Ende eines Karussells."
  },
  {
    "url": "/docs/features/bilder-videos/sharepics",
    "pageTitle": "Sharepics: alle Varianten auf einen Blick",
    "heading": "Selbst ausprobieren",
    "anchor": "#selbst-ausprobieren",
    "category": "Features",
    "text": "Im Einsteiger*innen-Guide „Wie erstelle ich ein Sharepic?“ findest du den vollständigen Ablauf für Web und App, Beispiel-Eingaben und die Checkliste vor dem Veröffentlichen."
  },
  {
    "url": "/docs/features/chat/dateien-hinzufuegen",
    "pageTitle": "Dateien hinzufügen",
    "heading": "Dateien hinzufügen",
    "anchor": "",
    "category": "Features",
    "text": "Du kannst dem Grünerator Dateien mitgeben, statt ihren Inhalt abzutippen: ein Gesetzesentwurf, eine Studie, ein Screenshot, eine Tabelle. Er liest sie und bezieht sie in die Antwort ein."
  },
  {
    "url": "/docs/features/chat/dateien-hinzufuegen",
    "pageTitle": "Dateien hinzufügen",
    "heading": "Grenzen",
    "anchor": "#grenzen",
    "category": "Features",
    "text": "| | ------------------------------------- | ---------------------------- | Dateien pro Nachricht | | Größe je Datei | | Alle Dateien einer Nachricht zusammen | | Wählst du mehrere Dateien auf einmal aus und der Grünerator kann eine davon nicht lesen, bekommst du für diese eine Datei einen Hinweis mit der Liste der erlaubten Typen. Die übrigen Dateien der Auswahl hängen ganz normal an — du musst nichts erneut anhängen."
  },
  {
    "url": "/docs/features/chat/dateien-hinzufuegen",
    "pageTitle": "Dateien hinzufügen",
    "heading": "Was damit gut funktioniert",
    "anchor": "#was-damit-gut-funktioniert",
    "category": "Features",
    "text": "Anträge und politische Dokumente — einen bestehenden Antrag hochladen und um eine Fassung für den eigenen Kreisverband bitten. Einen Gesetzesentwurf hochladen und nach den Punkten fragen, die für die Kommune relevant sind. Pressearbeit — eine Studie hochladen und eine Pressemitteilung daraus entwickeln lassen, mit den Zahlen aus dem Papier statt aus dem Gedächtnis. Tabellen und Zahlen — eine Excel- oder CSV-Datei hochladen und daraus eine Auswertung, eine Grafik oder eine fertige Grünerator-Tabelle machen lassen. Eine angehängte Tabelle bleibt im Chat, damit Folgefragen darauf weiterrechnen können — auch wenn du eine Freigabe zum Auswerten offen lässt oder ablehnst. Sie geht erst mit dem Chat. Dass eine Zahl aus deiner Datei stammt, heißt nicht, dass sie richtig übernommen wurde. Prüf sie, bevor der Text nach außen geht — mehr dazu unter Risiken und Gefahren von LLMs. Dateitypen und Grenzwerte stammen direkt aus dem Programmcode. Ändert sich dort etwas, schlägt die Doku-Prüfung an, bis diese Seite nachgezogen ist."
  },
  {
    "url": "/docs/features/chat/dateien-hinzufuegen",
    "pageTitle": "Dateien hinzufügen",
    "heading": "Was du hochladen kannst",
    "anchor": "#was-du-hochladen-kannst",
    "category": "Features",
    "text": "Deutlich mehr als nur PDFs und Bilder: Quellcode-Dateien werden an ihrer Endung erkannt, nicht am Dateityp — Browser melden .ts sonst als Video und würden die Datei ablehnen."
  },
  {
    "url": "/docs/features/chat/dateien-hinzufuegen",
    "pageTitle": "Dateien hinzufügen",
    "heading": "Wo du Dateien anhängst",
    "anchor": "#wo-du-dateien-anhängst",
    "category": "Features",
    "text": "Öffne das Plus-Menü links im Eingabefeld und wähle Vom Gerät hochladen für eine neue Datei oder Vorhandene Datei für eine, die schon in der Cloud, in deinen Dokumenten oder in einem Notebook liegt. Bereits gespeicherte Dateien und Texte kannst du auch über @docs („Dokument einfügen“) auswählen — @datei findet den Eintrag weiterhin. Dazu gehören auch Inhalte, die in eines deiner Projekte geteilt wurden. So nutzt du Dateien und Notebooks im Projektchat."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "KI-Chat",
    "anchor": "",
    "category": "Features",
    "text": "Der Grünerator Chat ist dein persönlicher KI-Assistent für grüne Politik. Du kannst Fragen stellen, Texte erstellen lassen, in Parteiprogrammen recherchieren und sogar Bilder generieren — alles in einer Chat-Oberfläche. Die Tabellen auf dieser Seite (Rezepte, Quellen, Werkzeuge) werden direkt aus dem Code des Grünerators erzeugt — sie zeigen also genau das, was der Chat gerade kann. Wie das funktioniert, steht unter Wie diese Doku entsteht."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Agents aufrufen",
    "anchor": "#agents-aufrufen",
    "category": "Features",
    "text": "Für Anträge, Reden, Wahlprogramme und Bürger*innenanfragen gibt es eigene Agents — du findest offizielle und öffentliche Agents im Marktplatz. Bestehende eigene Agents kannst du über /grueneratoren öffnen und in ein Rezept oder Projekt umwandeln. Sie stehen außerdem in derselben @-Liste wie die Rezepte: deine eigenen unter eigene. Hat jemand aus einem deiner Projekte einen Agenten mit dem Projekt geteilt, steht er dort unter aus deinen Projekten, mit dem Namen des Projekts, aus der er kommt. Ein @-Aufruf wechselt für diese eine Nachricht auf diesen Agenten; ein Rezept, das du vorher gewählt hast, bleibt dabei aktiv."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Dateien im Chat",
    "anchor": "#dateien-im-chat",
    "category": "Features",
    "text": "Du kannst PDFs und Bilder direkt im Chat hochladen, um sie als Kontext für deine Frage zu verwenden. Öffne dazu das „+\"-Menü im Eingabefeld und wähle Vom Gerät hochladen. Was du schon gespeichert hast – Dokumente, Notebooks, Texte oder Dateien aus der Cloud –, findest du unter Vorhandene Datei. Eine Webseite gibst du am schnellsten mit, indem du ihre URL direkt ins Eingabefeld einfügst. Mehr Details zu unterstützten Dateitypen und Einschränkungen findest du unter Dateien hinzufügen."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Externe Dienste (Konnektoren)",
    "anchor": "#externe-dienste-konnektoren",
    "category": "Features",
    "text": "Du kannst auch externe Dienste wie Notion, Tally oder Todoist per @-Mention nutzen — z. B. „Erstelle ein Anmeldeformular mit @tally\". Dafür verbindest du den Dienst einmalig unter Konnektoren. Wie das geht, steht im Guide Wie richte ich Konnektoren für den Chat ein?."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Gespräch starten",
    "anchor": "#gespräch-starten",
    "category": "Features",
    "text": "Den Chat erreichst du über den Menüpunkt Chat in der Seitenleiste oder direkt unter /chat. Dort siehst du: Eingabefeld unten zum Schreiben deiner Nachricht Seitenleiste links mit deinem Gesprächsverlauf — Projektchats startest du auf der Projektseite und findest sie dort unter Bisherige Chats. Mehr dazu unter Im Projekt chatten. „+\"-Menü links im Eingabefeld — Dateien anhängen, Websuche und Dokumentensuche ein- und ausschalten, Rezepte, Rollen, Konnektoren und die Erstellen-Werkzeuge Modell-Auswahl rechts unten im Eingabefeld Jedes Gespräch wird als eigener Thread mit eigener Adresse (/chat/…) gespeichert. Du kannst jederzeit ein neues Gespräch beginnen oder in der Seitenleiste zu einem früheren Gespräch zurückkehren."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Quellen durchsuchen",
    "anchor": "#quellen-durchsuchen",
    "category": "Features",
    "text": "Der Chat kann gezielt in grünen Parteiprogrammen, Beschlüssen und Dokumenten recherchieren. Tippe @ im Eingabefeld, um eine Quelle auszuwählen. @alle Alle Quellen @grundsatz Grundsatzprogramm @bundestagsfraktion Bundestagsfraktion @at Grüne Österreich @wahlpruefsteine Wahlprüfsteine @thüringen Grüne Thüringen @kommunalwiki KommunalWiki @plenum Bundestag: Reden & Drucksachen @berlin Grüne Berlin @gruenblog Grünblog @transparenz Abgeordnetenwatch @mv Grüne Mecklenburg-Vorpommern @brandenburg Grüne Brandenburg @bayern Grüne Bayern @sachsen-anhalt Grüne Sachsen-Anhalt @hessen Grüne Hessen @saar Grüne Saarland @sachsen Grüne Sachsen @nrw Grüne NRW @landtagnrw Landtag NRW @agh Abgeordnetenhaus Berlin Weitere Landesverbände werden laufend ergänzt. Wenn dein Landesverband ein Grünerator Notebook erworben hat, erscheinen eure Daten automatisch als Quelle. Deine @-Mentions erscheinen als Chips in der gesendeten Nachricht und der Chat merkt sie sich: Folgefragen wie „fasse das kürzer\" bleiben automatisch bei der gewählten Quelle bzw. dem gewählten Werkzeug."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Quellenangaben",
    "anchor": "#quellenangaben",
    "category": "Features",
    "text": "Wenn der Chat in Dokumenten oder im Web recherchiert, zeigt er dir die verwendeten Quellen an: Nummerierte Badges im Text (z.B. [1], [2]) verweisen auf die genutzten Quellen Klick auf einen Badge zeigt dir Titel, URL und einen Textauszug Gruppierte Quellenübersicht unterhalb der Antwort mit allen verwendeten Dokumenten Quellenangaben helfen dir, die Antworten des Grünerators nachzuvollziehen und zu überprüfen. Du kannst jede Quelle direkt anklicken, um das Originaldokument zu öffnen."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Rezepte auswählen",
    "anchor": "#rezepte-auswählen",
    "category": "Features",
    "text": "Rezepte sind spezialisierte Schreib-Modi, die auf bestimmte Textarten optimiert sind — sie kennen den richtigen Ton, die Struktur und die Längenvorgaben der jeweiligen Plattform. So wählst du ein Rezept: Tippe @ im Eingabefeld und wähle aus der Liste — Rezepte stehen dort ganz oben, oder öffne das „+\"-Menü im Eingabefeld — dort findest du auch die Rezept-Bibliothek mit allen Rezepten @presse Pressemitteilung @instagram Instagram @facebook Facebook @twitter Twitter / X @linkedin LinkedIn @reel Reel / TikTok @aktion Aktionsideen @wahlpruefstein Wahlprüfsteine @buergermail Bürgerinnen-Mail @antrag Antrag für Stadt- oder Gemeinderat @rede Rede @bundestagsrecherche Bundestag-Recherche @visuelle-bausteine Diagramme & Grafiken @sharepic-gestalten Sharepic gestalten @presse-berlin-partei PM Berlin (Partei) @presse-berlin-fraktion PM Berlin (Fraktion) @insta-berlin Insta Berlin @presse-mv-partei PM MV (Partei) @presse-mv-fraktion PM MV (Fraktion) @insta-mv Insta MV @presse-thueringen PM Thüringen @insta-thueringen Insta Thüringen @presse-brandenburg PM Brandenburg @insta-brandenburg Insta Brandenburg @presse-bayern-partei PM Bayern (Partei) @presse-bayern-fraktion PM Bayern (Fraktion)"
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Rezepte auswählen",
    "anchor": "#rezepte-auswählen",
    "category": "Features",
    "text": "@presse-hessen-partei PM Hessen (Partei) @presse-hessen-fraktion PM Hessen (Fraktion) @presse-at Aussendung (AT) @presse-nrw PM NRW @presse-saarland PM Saarland @presse-sachsen PM Sachsen @presse-sachsen-anhalt-partei PM Sachsen-Anhalt (Partei) @presse-sachsen-anhalt-fraktion PM Sachsen-Anhalt (Fraktion) @insta-nrw Insta NRW @insta-saarland Insta Saarland @insta-sachsen Insta Sachsen @insta-bayern Insta Bayern @insta-hessen Insta Hessen @insta-sachsen-anhalt Insta Sachsen-Anhalt @insta-at Insta Österreich @buerger-at Bürgerinnen-Mail Österreich @buerger-bayern Bürgerinnen-Mail Bayern @buerger-berlin Bürgerinnen-Mail Berlin @buerger-brandenburg Bürgerinnen-Mail Brandenburg @buerger-hamburg Bürgerinnen-Mail Hamburg @buerger-hessen Bürgerinnen-Mail Hessen @buerger-mv Bürgerinnen-Mail Mecklenburg-Vorpommern @buerger-nrw Bürgerinnen-Mail NRW @buerger-saarland Bürgerinnen-Mail Saarland @buerger-sachsen Bürgerinnen-Mail Sachsen @buerger-sachsen-anhalt Bürgerinnen-Mail Sachsen-Anhalt @buerger-schleswig-holstein Bürgerinnen-Mail Schleswig-Holstein @buerger-thueringen Bürgerinnen-Mail Thüringen @gj-insta Insta GRÜNE JUGEND @gj-insta-at Insta Grüne Jugend @wahlpruefstein-at Wahlprüfsteine"
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Rezepte auswählen",
    "anchor": "#rezepte-auswählen",
    "category": "Features",
    "text": "Österreich @wahlpruefstein-bayern Wahlprüfsteine Bayern @wahlpruefstein-berlin Wahlprüfsteine Berlin @wahlpruefstein-brandenburg Wahlprüfsteine Brandenburg @wahlpruefstein-hamburg Wahlprüfsteine Hamburg @wahlpruefstein-hessen Wahlprüfsteine Hessen @wahlpruefstein-mv Wahlprüfsteine Mecklenburg-Vorpommern @wahlpruefstein-nrw Wahlprüfsteine NRW @wahlpruefstein-saarland Wahlprüfsteine Saarland @wahlpruefstein-sachsen Wahlprüfsteine Sachsen @wahlpruefstein-sachsen-anhalt Wahlprüfsteine Sachsen-Anhalt @wahlpruefstein-schleswig-holstein Wahlprüfsteine Schleswig-Holstein @wahlpruefstein-thueringen Wahlprüfsteine Thüringen @beschluss-bayern Beschlussantrag Bayern @beschluss-berlin Beschlussantrag Berlin @beschluss-brandenburg Beschlussantrag Brandenburg @beschluss-hessen Beschlussantrag Hessen @beschluss-mv Beschlussantrag Mecklenburg-Vorpommern @beschluss-nrw Beschlussantrag NRW @beschluss-saarland Beschlussantrag Saarland @beschluss-sachsen Beschlussantrag Sachsen @beschluss-sachsen-anhalt Beschlussantrag Sachsen-Anhalt @beschluss-thueringen Beschlussantrag Thüringen @wahlprogramm-bayern Wahlprogramm Bayern @wahlprogramm-berlin Wahlprogramm Berlin @wahlprogramm-brandenburg Wahlprogramm"
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Rezepte auswählen",
    "anchor": "#rezepte-auswählen",
    "category": "Features",
    "text": "Brandenburg @wahlprogramm-sachsen Wahlprogramm Sachsen @wahlprogramm-sachsen-anhalt Wahlprogramm Sachsen-Anhalt @wahlprogramm-thueringen Wahlprogramm Thüringen @reisekosten-nrw Reisekosten NRW (Beta) @reisekosten-nrw-vorbereiten Reise vorbereiten NRW (Beta) @antragsgruen-seite Antragsgrün-Seite anlegen (Experimentell) @nuudel Terminumfrage mit nuudel (Experimentell) @einfache-sprache Einfache Sprache @leichte-sprache Leichte Sprache Neben den mitgelieferten Rezepten oben zeigt die @-Liste auch deine eigenen Rezepte, mit deinen Projekten geteilte und öffentliche Rezepte anderer aus dem Marktplatz. Sie stehen in eigenen Abschnitten: „aus deinen Projekten\" und „von anderen\" (in der App: „Rezepte aus deinen Projekten\", „Rezepte von anderen\"). Auf der Detailseite eines Rezepts aus dem Marktplatz öffnet Im Chat verwenden den Chat direkt mit diesem Rezept aktiviert. Du kannst ein Rezept mit Quellen und Werkzeugen kombinieren. Zum Beispiel: @presse @grundsatz Klimaschutz in Kommunen schreibt eine Pressemitteilung auf Basis des Grundsatzprogramms."
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Tipps für die Nutzung",
    "anchor": "#tipps-für-die-nutzung",
    "category": "Features",
    "text": "Kombiniere Rezept + Quelle + Thema für die besten Ergebnisse, z.B. @presse @bundestagsfraktion Kindergrundsicherung Nutze @recherche für aktuelle Nachrichten und tiefgehende Analysen — es durchsucht Web und Dokumente und wählt die Suchtiefe automatisch Starte ein neues Gespräch für jedes neue Thema — so bleibt der Kontext sauber und die Antworten präziser Lade relevante Dokumente hoch, wenn du einen bestehenden Text überarbeiten oder darauf aufbauen möchtest"
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Werkzeuge nutzen",
    "anchor": "#werkzeuge-nutzen",
    "category": "Features",
    "text": "Werkzeuge erweitern die Fähigkeiten des Chats über die reine Textgenerierung hinaus. Du kannst sie per @-Mention im Eingabefeld aktivieren — von der Recherche über Bildgenerierung bis zum Erstellen von Dokumenten, Tabellen und Präsentationen. @abgeordnetenhaus Abgeordnetenhaus Berlin @abgeordnetenwatch Abgeordnetenwatch @antragsgruennrw Antragsgrün NRW @board-erstellen Board erstellen @bundestag Bundestag @diagramm Diagramm @verlauf Chatverlauf @rechnen Rechnen @connect Verbundene Accounts @wiederkehrend Wiederkehrende Aufgabe @deepresearch Tiefenrecherche @docs Dokument einfügen @dokument-erstellen Dokument erstellen @beispiele Beispiele @explainable-erstellen Explainable erstellen @doku Hilfe & Anleitungen @bildgenerieren Bildgenerierung @stadtbegruenen Stadt begrünen @bildbearbeiten Bild bearbeiten @pdf-erstellen PDF erstellen @praesentation-erstellen Präsentation erstellen @pressemitteilungen Pressemitteilungen @recherche Recherche @dokumente Dokumente @sharepic Sharepic @tabelle-erstellen Tabelle erstellen @zusammenfassung Zusammenfassung @umfragen Umfragen @vorlage Sharepic-Vorlage @link Link @wolke Wolke Was du mit jeder dieser Fähigkeiten konkret fragen kannst, zeigt dir"
  },
  {
    "url": "/docs/features/chat/ki-chat",
    "pageTitle": "KI-Chat",
    "heading": "Werkzeuge nutzen",
    "anchor": "#werkzeuge-nutzen",
    "category": "Features",
    "text": "die Seite Was kann ich fragen? mit Musterfragen zu jeder Funktion. Im „+\"-Menü links im Eingabefeld stehen die Werkzeuge, mit denen du etwas erzeugst — Bild, Sharepic, Diagramm, Zusammenfassung, Dokument, Tabelle, Präsentation, Board — unter Erstellen. Ein Klick setzt die passende @-Erwähnung in deine Nachricht, und sie gilt jeweils für diese eine Nachricht. Werkzeuge, die etwas nachschlagen (@bundestag, @umfragen, @doku, @verlauf …), stehen bewusst nicht im Menü: sie sind Quellen, keine Handlungen. Du erreichst sie, indem du @ tippst — die Liste filtert mit. Zwei Schalter im Menü bleiben dagegen dauerhaft gesetzt, bis du sie wieder umlegst: Websuche und Dokumentensuche. Beide sind ab Werk an. Tiefenrecherche direkt darunter ist kein Schalter, sondern gilt nur für die nächste Nachricht."
  },
  {
    "url": "/docs/features/chat/ki-modelle",
    "pageTitle": "KI-Modelle",
    "heading": "KI-Modelle",
    "anchor": "",
    "category": "Features",
    "text": "Beim Grünerieren kannst du selbst wählen, welches KI-Modell deine Texte erstellt. Jedes Modell hat eigene Stärken – von besonders kreativ bis besonders schnell. Standardmäßig übernimmt der Grünerator die Wahl für dich."
  },
  {
    "url": "/docs/features/chat/ki-modelle",
    "pageTitle": "KI-Modelle",
    "heading": "Automatisch (Standard)",
    "anchor": "#automatisch-standard",
    "category": "Features",
    "text": "Im Modus Automatisch wählt der Grünerator das passende Modell für deine jeweilige Aufgabe aus – du musst dich um nichts kümmern. Wenn du lieber selbst entscheidest, kannst du im Modell-Menü jederzeit ein bestimmtes Modell auswählen."
  },
  {
    "url": "/docs/features/chat/ki-modelle",
    "pageTitle": "KI-Modelle",
    "heading": "Datenschutz",
    "anchor": "#datenschutz",
    "category": "Features",
    "text": "Alle verfügbaren Modelle erfüllen höchste Datenschutzstandards: Europäische Server: Deine Eingaben werden ausschließlich von europäischen Anbietern verarbeitet. Die KI-Modelle laufen derzeit bei Black Forest Labs 🇩🇪, Cortecs 🇱🇺, GreenPT 🇪🇺, Melious 🇪🇺, Mistral AI 🇫🇷; welcher Anbieter welche Aufgabe übernimmt, steht unter Grünerator Pro-EU. Dazu kommen Dienste, die selbst kein Modell rechnen, deine Eingaben aber trotzdem sehen – etwa die Websuche. Vollständig und verbindlich sind alle Anbieter in der Datenschutzerklärung aufgeführt. Eigene, selbst gehostete Modelle setzt der Grünerator seit dem 29.08.2026 nicht mehr ein (siehe Nachhaltigkeit). Kein KI-Training: Deine Eingaben werden nicht zum Training der KI verwendet. Offene Modelle: Hinter Klein und Mittel stehen Modelle mit offenen Gewichten (Open Weights), die jeder prüfen und selbst betreiben kann."
  },
  {
    "url": "/docs/features/chat/ki-modelle",
    "pageTitle": "KI-Modelle",
    "heading": "Verfügbare Modelle",
    "anchor": "#verfügbare-modelle",
    "category": "Features",
    "text": "Du wählst eine Größe, kein Herstellermodell – dieselben drei Stufen findest du auch in der Chrome-Erweiterung. Das Excel-Add-in bietet zwei Modelle unter ihrem eigenen Namen an: Gemma 4 31B (Standard, dasselbe Modell wie Mittel) und Mistral Small 3.2. Klein – Am schnellsten, für kurze Aufgaben. Offenes Modell (Open Weights) bei einem europäischen Anbieter. Mittel – Eine gute Mischung aus Tempo und Qualität, besonders für Kreativtexte. Offenes Modell (Open Weights) bei einem europäischen Anbieter. Ultra – Die beste Qualität, für Recherche und lange Aufgaben. Läuft auf EU-Servern (Mistral AI, Frankreich). Welches Modell hinter einer Stufe steckt, kann sich ändern, wenn ein besseres verfügbar wird – die Stufe bleibt. Welche Anbieter aktuell dahinterstehen, steht jederzeit in der Datenschutzerklärung. Für die Bildgenerierung kommen eigene Modelle zum Einsatz (u. a. Flux von Black Forest Labs, Deutschland). Auch hier gilt: Verarbeitung auf europäischen Servern."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was kann ich fragen?",
    "anchor": "",
    "category": "Features",
    "text": "Der Grünerator ist kein Suchfeld mit festen Befehlen — du schreibst in normalem Deutsch, was du brauchst. Diese Seite zeigt, was dabei alles möglich ist, mit Musterfragen zum Abschauen und Weiterschreiben. Du findest den Chat unter dem Menüpunkt Chat. Wie du dort Rezepte, Quellen und Dateien auswählst, steht unter KI-Chat."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "So stellst du eine gute Frage",
    "anchor": "#so-stellst-du-eine-gute-frage",
    "category": "Features",
    "text": "Einfach lostippen. Der Grünerator erkennt an deiner Formulierung selbst, ob er nachschlagen, recherchieren, rechnen oder etwas erstellen soll. „Was steht im Grundsatzprogramm zum Mietendeckel?\" reicht — du musst kein Werkzeug auswählen. Nenne das Ziel, nicht den Weg. Statt „such im Web und schreib dann einen Post\" genügt „Schreib einen Instagram-Post zum aktuellen Stand der Wärmewende\". Mehrschrittige Aufträge löst der Grünerator in einem Rutsch. Werde konkret, wenn es darauf ankommt. Ort, Zeitraum, Länge und Zielgruppe verbessern das Ergebnis spürbar: „Pressemitteilung, etwa 2.000 Zeichen, für die Lokalpresse in Kassel.\" Mit @ steuerst du gezielt — sowohl Quellen, Dokumente und verbundene Dienste als auch Rezepte (die im Picker ganz oben erscheinen). Nachfragen ist erwünscht. Antworten lassen sich im Gespräch weiterentwickeln: „kürzer\", „sachlicher\", „mach ein Sharepic daraus\". Der Grünerator behält den Zusammenhang. „Was kannst du?\" oder „Wie erstelle ich ein Sharepic?\" beantwortet der Chat direkt — er kennt seinen eigenen Funktionsumfang."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was du fragen kannst",
    "anchor": "#was-du-fragen-kannst",
    "category": "Features",
    "text": "Anfordern musst du nichts davon — es genügt, die Frage zu stellen. Die Kennzeichnungen an den Karten bedeuten: @kürzel — für diese Fähigkeit gibt es zusätzlich eine Erwähnung, mit der du sie im Eingabefeld vorwählen kannst. Nur ein Teil der Fähigkeiten hat so ein Kürzel, und das ist Absicht: Erwähnungen gibt es dort, wo die Vorauswahl wirklich etwas ändert — bei Quellen, die man gezielt ansteuert, und bei Formaten, die man bewusst wählt. Vieles erkennt der Grünerator auch ohne Erwähnung zuverlässig an der Formulierung allein. @wetter gibt es zusätzlich als Kürzel, sobald der Wetterdienst als Zusatzquelle verbunden ist — genau wie bei Bahn, tagesschau, trivago, Gesetze und Rateo (siehe unten). experimentell — noch jung. Funktioniert, kann sich aber in Bedienung und Ergebnis noch ändern und ist nicht überall verfügbar. Verlass dich für etwas Wichtiges nicht blind darauf. Werkzeug: … — diese Fähigkeit lässt sich in eigenen Agents gezielt an- und abschalten. Zusatzquelle: … — dahinter steckt ein externer Dienst (Bahn, Wetterdienst, tagesschau, trivago, Gesetze, Rateo für die Berliner Bezirksverordnetenversammlungen), der pro Umgebung angebunden wird."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was du fragen kannst",
    "anchor": "#was-du-fragen-kannst",
    "category": "Features",
    "text": "Fehlt die Anbindung gerade, bleibt die Frage nicht unbeantwortet: der Grünerator weicht auf die Websuche aus — bei Zugverbindungen dann ohne Live-Daten. Grüne Programme und Beschlüsse: Was steht im Grundsatzprogramm zum Thema Mieten? Welche Beschlüsse gibt es zur Kindergrundsicherung? @dokumente Wie positionieren wir uns zum Verbrenner-Aus? Websuche: Was ist diese Woche beim EU-Renaturierungsgesetz passiert? Wie viele Windräder wurden 2025 in Bayern genehmigt? Recherche in der Tiefe — Dieselbe Funktion wie „Recherche\" — bei aufwendigen Fragen wertet der Grünerator von sich aus mehrere Quellen aus und belegt die Antwort mit nummerierten Fundstellen. Umstellen musst du nichts, ausführliche Formulierungen genügen.: Recherchiere ausführlich, wie andere Kommunen die Wärmeplanung finanzieren. Mach mir eine gründliche Recherche zum Stand der Krankenhausreform mit Quellen. Positionen vergleichen — Zwei oder mehr Quellen werden gegenübergestellt statt nacheinander zusammengefasst.: Vergleiche unsere Position zum Klimageld mit der im Bundestagswahlprogramm. Was unterscheidet das Wahlprogramm Bayern vom Grundsatzprogramm beim Thema Landwirtschaft?"
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was du fragen kannst",
    "anchor": "#was-du-fragen-kannst",
    "category": "Features",
    "text": "Beispiel-Posts aus dem Fundus — Zeigt echte Social-Media-Beiträge zu einem Thema als Vorlage oder Inspiration.: Zeig mir Beispiel-Posts zum Thema Radverkehr. Wie haben andere über den Kohleausstieg gepostet? Beispiel-Pressemitteilungen — Sucht bestehende Pressemitteilungen als Muster für Aufbau und Tonalität.: Gibt es Beispiel-Pressemitteilungen zum Thema ÖPNV-Ausbau? Zeig mir, wie andere Kreisverbände eine PM zum Haushalt geschrieben haben. Webseite lesen — Der Grünerator ruft eine Adresse auf, die du nennst, und arbeitet mit deren Inhalt weiter.: Lies https://www.gruene.de/artikel/… und fasse es in fünf Punkten zusammen. Was steht auf dieser Seite? https://… Hilfe zum Grünerator — Fragen zum Grünerator selbst werden in dieser Dokumentation nachgeschlagen und mit Link auf den passenden Artikel beantwortet.: Wie erstelle ich ein Sharepic? Wie verbinde ich meine Grüne Wolke? @doku Was kann der Untertitler? Frühere Chats und eigene Inhalte — Durchsucht deine bisherigen Unterhaltungen und deine gespeicherten Texte, Dokumente und Notizen.: Worüber haben wir letzte Woche zum Thema Haushalt gesprochen? Finde meinen Entwurf für die Rede zum Stadtfest."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was du fragen kannst",
    "anchor": "#was-du-fragen-kannst",
    "category": "Features",
    "text": "Bundestag: Welche Drucksachen gibt es zum Gebäudeenergiegesetz? Was hat unsere Fraktion in der letzten Debatte zum Klimaschutz gesagt? Abgeordnetenhaus Berlin: Wie viele Anträge haben die Grünen im Abgeordnetenhaus 2026 gestellt? Was hat der Senat auf Anfragen zur Elsenbrücke geantwortet? Welche Gesetzentwürfe hat der Senat seit September eingebracht? Abgeordnetenwatch: Wie hat die Union beim Lieferkettengesetz abgestimmt? Welche Nebentätigkeiten hat diese Abgeordnete gemeldet? Antragsgrün NRW: Welche Anträge zur Verkehrswende gab es auf dem letzten Landesparteitag in NRW? Was hat der NRW-Parteitag zum Kohleausstieg beschlossen? Umfragen: Wie stehen wir aktuell in der Sonntagsfrage? Was sagen die Umfragen zur Landtagswahl in Sachsen-Anhalt? Bild erzeugen: Erstelle ein Bild von einem Lastenrad vor einem Rathaus. Generiere ein Hintergrundbild mit Windrädern im Sonnenaufgang. Bild bearbeiten — Hänge ein Bild an und beschreibe die Änderung. Für den Sonderfall „mehr Grün in die Stadt\" gibt es zusätzlich @stadtbegruenen.: Mach den Hintergrund auf diesem Bild heller. Entferne das Auto links im Bild. Sharepic — Aus einer Kernaussage wird eine fertige Grafik im grünen Design."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was du fragen kannst",
    "anchor": "#was-du-fragen-kannst",
    "category": "Features",
    "text": "Nur in der Web-Version.: Mach ein Sharepic mit der Aussage „Wärmepumpe statt Gasheizung\". Erstelle ein Sharepic zum Ausbau der Kinderbetreuung. Tabelle: Erstelle eine Tabelle mit unseren Wahlkampfterminen und Verantwortlichen. Leg eine Kalkulation für das Budget des Sommerfests an. Präsentation: Mach mir eine Präsentation über unser Mobilitätskonzept, zehn Folien. Erstelle Folien für den Rechenschaftsbericht der Fraktion. Als Dokument speichern: Speichere das als Dokument. Schreib daraus ein Dokument, das ich weiterbearbeiten kann. PDF erstellen — Fertige, barrierefreie PDFs zum Herunterladen — als Dokument, Brief mit Briefkopf oder ausfüllbares Formular.: Mach aus diesem Text ein PDF zum Ausdrucken. Schreib einen Brief an die Bürgermeisterin als PDF mit Briefkopf. Erstelle ein ausfüllbares Anmeldeformular für unser Sommerfest als PDF. Explainable — Ein Thema einfach erklärt, mit Erklärbildern. Startet über die Erwähnung @explainable-erstellen.: @explainable-erstellen Wie funktioniert eine Wärmepumpe? @explainable-erstellen Erklär das Klimageld so, dass es jeder versteht."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was du fragen kannst",
    "anchor": "#was-du-fragen-kannst",
    "category": "Features",
    "text": "Diagramm — Zahlen werden als Balken-, Linien- oder Kreisdiagramm dargestellt.: Stell die Umfragewerte der letzten sechs Monate als Diagramm dar. Mach ein Balkendiagramm aus diesen Mitgliederzahlen. Interaktive Darstellung — Kleine anzeigbare Ergebnisse wie Grafiken, Zeitstrahle oder Übersichten direkt im Chat.: Bau mir einen Zeitstrahl der Beschlüsse zur Wärmewende. Zeig die Struktur unseres Kreisverbands als Schaubild. Wiederkehrende Aufgabe: Schick mir jeden Montag eine Zusammenfassung der Nachrichten zur Klimapolitik. Erinnere mich monatlich daran, die Umfragewerte zu prüfen. Zusammenfassen: Fass dieses PDF in zehn Stichpunkten zusammen. Worum ging es in unserem Gespräch bisher? Rechnen und auszählen — Rechnungen, Umrechnungen, Datums- und Zählaufgaben werden tatsächlich gerechnet statt geschätzt.: Wie viele Tage sind es noch bis zur Kommunalwahl? Rechne aus, was 12.000 Euro auf 18 Monate pro Monat bedeuten. Ein erwähntes Dokument ändern — Erwähne das Dokument mit @ und sag, was geändert werden soll.: @Antrag Radwege kürze den Text auf eine Seite. Ergänze in @Pressemitteilung ein Zitat der Fraktionsvorsitzenden."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Was du fragen kannst",
    "anchor": "#was-du-fragen-kannst",
    "category": "Features",
    "text": "Eine erstellte Tabelle ändern — Direkt nach dem Erstellen weiterschreiben — der Grünerator merkt sich die zuletzt erstellte Tabelle.: Mach die erste Zeile fett. Ergänze eine Summenzeile am Ende der Tabelle. Das offene Dokument ändern — Im Editor mit geöffneter Chat-Seitenleiste bezieht sich jede Anweisung auf das Dokument vor dir.: Formuliere den zweiten Absatz sachlicher. Füg am Ende eine Zusammenfassung in drei Punkten an. Ein erwähntes Board ändern — Aufgabenkarten auf einem Board anlegen, verschieben oder umbenennen.: Leg in @Wahlkampf-Board Karten für alle Infostand-Termine an. Verschieb die erledigten Aufgaben in @Projektboard nach „Fertig\". Das offene Board ändern — Wie oben, nur ohne Erwähnung — es gilt das Board, das gerade offen ist.: Erstell aus dieser Liste Aufgabenkarten. Ordne die Karten nach Fälligkeit. Dokument teilen — Ein Dokument mit einer Gruppe teilen, in der du Mitglied bist.: Teil das Dokument mit meiner Kreisverbands-Gruppe. Gib @Wahlprogramm-Entwurf für die Vorstandsgruppe frei."
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Wenn etwas nicht geht",
    "anchor": "#wenn-etwas-nicht-geht",
    "category": "Features",
    "text": "Manches ist nur in der Web-Version möglich. Excel-/CSV-Vorlagen über den Chat ausfüllen geht nur in der Web-Version unter gruenerator.eu; gespeicherte Tabellen öffnet die App aber im eingebetteten Editor. Sharepics entstehen dagegen auch in der App — du siehst sie direkt im Gespräch, kannst sie teilen und speichern; zum Feinschliff öffnet sich der Editor eingebettet, ohne dass du die App verlässt. Einige Quellen decken nur Deutschland ab. Bundestag, Abgeordnetenwatch, Bahn, tagesschau, Gesetze (deutsches Bundesrecht) und Rateo (Berliner Bezirke) beziehen sich auf deutsche Daten. Bei österreichischen Fragen weicht der Grünerator auf die Websuche aus. Nicht jede Zusatzquelle ist überall angebunden. Bahn, Wetterdienst, tagesschau, trivago, Gesetze und Rateo werden pro Umgebung eingerichtet. Fehlt eine, greift der Grünerator auf die Websuche zurück und sagt dazu, worauf die Antwort beruht — erfundene Abfahrtszeiten gibt es nicht. Erfindet der Grünerator nichts? Bei Recherchen und Datenquellen nennt er die Belege. Prüfe Zahlen und Zitate trotzdem, bevor sie nach außen gehen — mehr dazu unter Risiken und Gefahren von LLMs. Du nutzt den Grünerator in ChatGPT, Claude oder Le Chat?"
  },
  {
    "url": "/docs/features/chat/was-kann-ich-fragen",
    "pageTitle": "Was kann ich fragen?",
    "heading": "Wenn etwas nicht geht",
    "anchor": "#wenn-etwas-nicht-geht",
    "category": "Features",
    "text": "Dort steht ein kleinerer Funktionsumfang bereit — was dann möglich ist, steht unter Was kann ich den Grünerator-MCP-Server fragen?. Namen, Beschreibungen und Kürzel stammen direkt aus dem Programmcode des Grünerators. Kommt eine neue Fähigkeit dazu, meldet sich die Doku-Prüfung automatisch mit einem Hinweis, bis sie hier mit Musterfragen beschrieben ist — die Liste kann also nicht stillschweigend veralten."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Landesverband-Rezepte",
    "anchor": "",
    "category": "Features",
    "text": "Der Grünerator hat für mehrere Landesverbände eigene, regional getunte Rezepte. Sie schreiben nicht generisch-grün, sondern im konkreten Stil des jeweiligen Landesverbands — mit den richtigen Sprecher*innen, den lokalen Themen und der typischen Tonalität. Ein LV-Rezept bringt die Wissensdatenbank seines Landesverbands mit (Pressemitteilungen, Beschlüsse, Wahlprogramme): Der Chat recherchiert dort automatisch, du musst nichts einstellen. Es gibt bis zu fünf Sorten von Landesverband-Rezepten: Öffentlichkeitsarbeit — schreibt Pressemitteilungen und Social-Media-Posts im Stil des Landesverbands. Bürger*innenanfragen — formuliert versandfertige, recherchebasierte Antwort-E-Mails auf Anfragen von Bürger*innen. Wahlprüfsteine — beantwortet Fragenkataloge von Verbänden und Initiativen, im Format des Katalogs und im Stil des Landesverbands. Beschlussanträge — schreibt Beschlussanträge in der Beschlusssprache des Landesverbands, im Anschluss an seine bestehenden Beschlüsse. Nur wo die Beschlüsse des Landesverbands in der Wissensdatenbank liegen. Wahlprogramm — schlägt im Wahlprogramm des Landesverbands nach und prüft Aussagen dagegen. Nur wo das Wahlprogramm in der Wissensdatenbank liegt."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Landesverband-Rezepte",
    "anchor": "",
    "category": "Features",
    "text": "Die Rezepte und Notebooks eines Landesverbands sind seinen Leuten zugeteilt: Sie erscheinen, sobald du in deinem Profil die Rolle Mitarbeiter*in Landesgeschäftsstelle (Österreich: Landesorganisation) mit deinem Bundesland hinterlegt hast. Wie das geht, steht unter Für deinen Landesverband einrichten."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Abgedeckte Landesverbände",
    "anchor": "#abgedeckte-landesverbände",
    "category": "Features",
    "text": "Jede Kachel verlinkt auf die Landesverband-Seite — sie bietet die Rezepte des Landesverbands zur Auswahl an, geordnet nach Öffentlichkeitsarbeit, Bürger*innenservice, Wahlprüfsteine und, wo vorhanden, Beschlussanträge und Wahlprogramm (alle siehe unten). Ein Klick öffnet den Chat mit dem Rezept — genau so, als hättest du die Abkürzung selbst getippt. Darunter stehen der Link zum Marktplatz und zur Wissensdatenbank (Notebook). Dieselben Rezepte stehen in der Seitenleiste im Eintrag deines Landesverbands. Bis November 2026 gab es dafür eigene Landesverband-Agents. Jeder von ihnen hat jetzt ein vollständiges Rezept; alte Links, Chats und Verknüpfungen auf einen LV-Agenten funktionieren weiter. Die Grünen Österreich sind kein Landesverband, sondern die Bundespartei — sie haben aber dieselben drei Rezept-Sorten (erreichbar unter /agents/gruene-oesterreich, Wissensdatenbank /notebooks/oesterreich · @at). Diese Rezepte verwenden österreichisches Vokabular (Nationalrat, Klubobfrau*Klubobmann, Klimaticket) und erscheinen nur für Nutzer*innen mit österreichischer Einstellung."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Beschlussanträge schreiben und Wahlprogramm nachschlagen",
    "anchor": "#beschlussanträge-schreiben-und-wahlprogramm-nachschlagen",
    "category": "Features",
    "text": "Das Beschlussanträge-Rezept schreibt Anträge so, wie der Landesverband beschließt: mit seiner Einleitungsformel, seinem Aufbau (Antragstext, Begründung), seinen Forderungsformeln und seiner Schreibweise. Vorher sucht er in den Beschlüssen des Landesverbands, was dazu schon beschlossen ist, und knüpft daran an; Zahlen und Rechtsstand holt er aus der Websuche. Was vor der Antragstellung noch zu klären ist, markiert er am Ende unter Offene Punkte. Das Wahlprogramm-Rezept sucht ausschließlich im Wahlprogramm und nennt zu jeder Aussage Kapitel und Wortlaut. Gibst du ihm eine Aussage, prüft er, ob das Programm sie deckt."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Beschlussanträge schreiben und Wahlprogramm nachschlagen",
    "anchor": "#beschlussanträge-schreiben-und-wahlprogramm-nachschlagen",
    "category": "Features",
    "text": "Landesverband | Beschlussanträge | Wahlprogramm | ---------------------- | --------------------------- | ------------------------------ | Berlin | @beschluss-berlin | @wahlprogramm-berlin | Mecklenburg-Vorpommern | @beschluss-mv | — | Thüringen | @beschluss-thueringen | @wahlprogramm-thueringen | Brandenburg | @beschluss-brandenburg | @wahlprogramm-brandenburg | Bayern | @beschluss-bayern | @wahlprogramm-bayern | Hessen | @beschluss-hessen | — | Sachsen-Anhalt | @beschluss-sachsen-anhalt | @wahlprogramm-sachsen-anhalt | Sachsen | @beschluss-sachsen | @wahlprogramm-sachsen | Saarland | @beschluss-saarland | — | Nordrhein-Westfalen | @beschluss-nrw | — | Mit der Abkürzung schreibt der Chat den Antrag bzw. sucht für diese Anfrage nur im Programm des Landesverbands."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Bürger*innenanfragen beantworten",
    "anchor": "#bürgerinnenanfragen-beantworten",
    "category": "Features",
    "text": "Die Bürger*innenanfragen-Rezepte helfen dir, eingehende E-Mails von Bürger*innen zu beantworten. Du fügst die Anfrage ein, der Chat recherchiert die Positionen des Landesverbands (die Treffer erscheinen als Recherche-Karten im Chat) und formuliert eine versandfertige Antwort-E-Mail nach festem Aufbau: Anrede → Dank → inhaltliche Antwort → weiterführende Links. Du erreichst sie über die Landesverband-Seite (z. B. /agents/gruene-berlin) unter Bürger*innenservice, über die Seitenleiste oder über die Abkürzung deines Landesverbands, hinter die du die Anfrage einfügst. Absender, Selbstbezeichnung, Genderschreibweise und Signatur folgen dem Verband."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Bürger*innenanfragen beantworten",
    "anchor": "#bürgerinnenanfragen-beantworten",
    "category": "Features",
    "text": "Landesverband | Bürger*innen-Mail | ---------------------- | ------------------------- | Berlin | @buerger-berlin | Mecklenburg-Vorpommern | @buerger-mv | Thüringen | @buerger-thueringen | Brandenburg | @buerger-brandenburg | Bayern | @buerger-bayern | Hessen | @buerger-hessen | Sachsen-Anhalt | @buerger-sachsen-anhalt | Sachsen | @buerger-sachsen | Saarland | @buerger-saarland | Nordrhein-Westfalen | @buerger-nrw | Österreich | @buerger-at | Fügst du eine Anfrage ganz ohne Abkürzung ein und hast die Rolle genau eines Landesverbands hinterlegt, nimmt der Chat von sich aus die Variante deines Verbands. Eine ausdrücklich getippte Abkürzung wie @buergermail gilt dagegen immer so, wie du sie gewählt hast."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Die Wissensdatenbank dahinter",
    "anchor": "#die-wissensdatenbank-dahinter",
    "category": "Features",
    "text": "Jeder Landesverband hat ein Notebook — eine durchsuchbare Sammlung seiner offiziellen Inhalte (Pressemitteilungen, Beschlüsse, Wahlprogramme). Die LV-Rezepte durchsuchen es automatisch und auf den richtigen Landesverband gefiltert, du musst nichts einstellen. Du kannst dasselbe Notebook auch direkt nutzen: Aufrufen & durchstöbern: über seine Adresse, z. B. /notebooks/berlin. Im Chat als Quelle einbinden: tippe die @-Erwähnung, z. B. @berlin, @mv, @thüringen, @brandenburg, @bayern, @sachsen-anhalt, @sachsen, @hessen oder @saar. Der Chat zieht dann seine Antworten aus diesem Notebook. Mehr zu Notebooks allgemein findest du unter Notebooks."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Im Projekt",
    "anchor": "#im-projekt",
    "category": "Features",
    "text": "Arbeitet ihr als Team für einen Landesverband, öffnet als Projekt-Admin Projektoptionen → Bearbeiten und wählt den Landesverband. Dann gilt in allen Chats des Projekts: Die Rezepte des Landesverbands stehen als Projekt-Rezepte bereit, die Pressemitteilung kommt im Stil dieses Verbands, und die Wissensdatenbank des Landesverbands wird ohne @ durchsucht — für alle Mitglieder, auch ohne die Rolle der Landesgeschäftsstelle. Einzelne Rezepte — auch allgemeine wie @wahlpruefstein — legst du im Projekt über Hinzufügen → Vorhandenes hinzufügen dazu. Die Rezepte des Landesverbands stehen auf der Projektseite unter Rezepte. So nutzt du sie im Projektchat."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "LV-Rezepte im Überblick",
    "anchor": "#lv-rezepte-im-überblick",
    "category": "Features",
    "text": "Für diese Landesverbände gibt es eigene Rezept-Abkürzungen für Pressemitteilung und Instagram: Landesverband | Pressemitteilung | Instagram | ---------------------- | ------------------------------------------------------------------- | ----------------------- | Berlin | @presse-berlin-partei · @presse-berlin-fraktion | @insta-berlin | Mecklenburg-Vorpommern | @presse-mv-partei · @presse-mv-fraktion | @insta-mv | Thüringen | @presse-thueringen | @insta-thueringen | Brandenburg | @presse-brandenburg | @insta-brandenburg | Bayern | @presse-bayern-partei · @presse-bayern-fraktion | @insta-bayern | Hessen | @presse-hessen-partei · @presse-hessen-fraktion | @insta-hessen | Sachsen-Anhalt | @presse-sachsen-anhalt-partei · @presse-sachsen-anhalt-fraktion | @insta-sachsen-anhalt | Sachsen | @presse-sachsen | @insta-sachsen | Saarland | @presse-saarland | @insta-saarland | Nordrhein-Westfalen | @presse-nrw | @insta-nrw | Wo zwei Presse-Rezepte stehen, schreibt das eine für den Landesverband und das andere für die Landtagsfraktion. Die Ebene entscheidet, an welchen Beispiel-Pressemitteilungen sich der Text ausrichtet — nimm die, für die du schreibst."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "LV-Rezepte im Überblick",
    "anchor": "#lv-rezepte-im-überblick",
    "category": "Features",
    "text": "Verbände mit nur einer Abkürzung führen im Korpus keine getrennten Ebenen. Unabhängig vom Landesverband gibt es allgemeine Rezepte für jede Plattform: @presse, @instagram, @facebook, @twitter, @linkedin und @reel. Sie greifen auf Beispiele aus allen Landesverbänden zurück. Die LV-Rezepte oben sind die Spezialversion mit eingebautem Regional-Stil."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Pressemitteilungen & Social Media schreiben",
    "anchor": "#pressemitteilungen--social-media-schreiben",
    "category": "Features",
    "text": "Du erreichst die Rezepte der Öffentlichkeitsarbeit auf zwei Wegen: 1. Über die Landesverband-Seite oder die Seitenleiste — öffne die LV-Adresse (z. B. /agents/gruene-berlin) oder den Eintrag deines Landesverbands in der Seitenleiste und wähle das Rezept, etwa PM Berlin (Partei). 2. Über eine Rezept-Abkürzung — tippe im Chat @presse-berlin-partei und direkt dahinter dein Thema. Das Rezept bringt Stil und Wissensdatenbank des Landesverbands mit."
  },
  {
    "url": "/docs/features/einrichten/landesverbaende",
    "pageTitle": "Landesverband-Rezepte",
    "heading": "Wahlprüfsteine beantworten",
    "anchor": "#wahlprüfsteine-beantworten",
    "category": "Features",
    "text": "Die Wahlprüfstein-Rezepte beantworten Fragenkataloge von Verbänden und Initiativen (Wahlprüfsteine): Du fügst den Katalog ein, der Chat recherchiert die Positionen des Landesverbands und antwortet im Format des Katalogs und im Stil des Landesverbands. Jeder Landesverband hat sein eigenes: @wahlpruefstein-berlin, @wahlpruefstein-mv, @wahlpruefstein-thueringen, @wahlpruefstein-brandenburg, @wahlpruefstein-bayern, @wahlpruefstein-hessen, @wahlpruefstein-sachsen-anhalt, @wahlpruefstein-sachsen, @wahlpruefstein-saarland, @wahlpruefstein-nrw und @wahlpruefstein-at. Auf der Landesverband-Seite stehen sie unter Wahlprüfsteine."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Grüneratoren und Marktplatz",
    "anchor": "",
    "category": "Features",
    "text": "Deine Rezepte findest du unter Projekte → Deine Rezepte. Für bestehende Agents und wiederkehrende Aufgaben ist die bisherige Übersicht unter /grueneratoren weiterhin erreichbar. Offizielle und öffentlich geteilte Inhalte findest du im Marktplatz unter /marktplatz. Früher gab es drei getrennte Schaufenster: die Agentura für Agents und Rezepte, die öffentlichen Vorlagen auf der Vorlagen-Seite und Entdecken bei Sticker & Hintergründe. Heute liegt das alles zusammen im Marktplatz. Aus Skills sind Rezepte geworden, aus Von der Basis wurde Öffentlich. Alte Links und Lesezeichen (/agentura, /studio/sticker/entdecken, /agents) führen automatisch an die richtige Stelle."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Agents und Rezepte",
    "anchor": "#agents-und-rezepte",
    "category": "Features",
    "text": "Es gibt zwei Arten von Helfern: Agents sind spezialisierte KI-Persönlichkeiten mit eigenem Ton, eigenem Wissen und eigenen Werkzeugen. Du öffnest sie direkt im Chat und arbeitest dort mit ihnen. Du kannst sie auch mitten im Gespräch mit @ aufrufen, so wie ein Rezept. Rezepte sind kurze Schnellbefehle für eine konkrete Aufgabe, z. B. eine Pressemitteilung im Stil deines Landesverbands. Du rufst sie im Chat mit @ auf. Eine Faustregel: Ein Agent ist ein eigenständiges Gegenüber für ein ganzes Themenfeld. Ein Rezept ist eine einzelne Vorlage, die du auf jeden beliebigen Agenten anwenden kannst. Grüneratoren ist der Überbegriff für Agents, Rezepte und wiederkehrende Aufgaben. Die einzelne KI-Persönlichkeit heißt Agent. „Der Grünerator“ ohne Zusatz meint das Produkt als Ganzes."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Bestehende Agents umwandeln",
    "anchor": "#bestehende-agents-umwandeln",
    "category": "Features",
    "text": "Deine bestehenden Agents bleiben nutzbar. Für neue Aufgaben legst du ein Rezept oder Projekt an. So kannst du einen bestehenden Agent umwandeln."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Deine Grüneratoren",
    "anchor": "#deine-grüneratoren",
    "category": "Features",
    "text": "Die Seite Grüneratoren zeigt, womit du arbeitest, in drei Abschnitten: Agents, Rezepte und Wiederkehrende Aufgaben. Dazu gehört dreierlei: was du selbst gebaut hast, was jemand in einem deiner Projekte geteilt hat, was du dir aus dem Marktplatz dazugeholt hast. Woher eine Karte stammt, steht in ihrer grauen Zeile unter dem Titel. Weitere Aktionen liegen im Menü mit den drei Punkten: Bearbeiten, Teilen und Löschen bei Eigenem, Aus meinen Grüneratoren entfernen bei Dazugeholtem. Oben rechts stehen drei Schaltflächen: die Suche über Titel, Beschreibung und @-Namen, das Laden-Symbol (Marktplatz), das den Marktplatz mit Agents und Rezepten als Fenster über deiner Seite öffnet, Neu, um ein Rezept oder eine Wiederkehrende Aufgabe anzulegen. Unter Verlauf & Steuerung im selben Menü siehst du, wann deine wiederkehrenden Aufgaben gelaufen sind. Rechts neben der ersten Überschrift schaltest du zwischen drei und vier Karten pro Zeile um. Über Neu → Wiederkehrende Aufgabe legst du einen Auftrag mit Zeitplan an, etwa „jeden Montag eine Presseschau“. Aufgaben mit Projektbezug findest du auch unter Geplant auf der Projektseite."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Der Marktplatz",
    "anchor": "#der-marktplatz",
    "category": "Features",
    "text": "Den ganzen Marktplatz erreichst du unter /marktplatz. Oben wählst du die Art: Start: die Startseite des Marktplatzes. Oben steht ein Eintrag Im Fokus, darunter, was es aus deinem Landesverband, neu im Marktplatz und beliebt gibt, Vorlagen, Sticker und Hintergründe zum Gestalten und der Einstieg Nach Art stöbern. Ein Abschnitt erscheint erst, wenn genug darin liegt. Sobald du suchst oder nach Herkunft oder Sortierung filterst, siehst du stattdessen die Treffer, nach Art geordnet. Mit Alle anzeigen geht es zur ganzen Liste. Agents und Rezepte. Vorlagen: Vorlagen, die andere öffentlich geteilt haben. Die offiziellen Grünerator- und Druckvorlagen stehen weiter auf der Seite Vorlagen. Sticker und Hintergründe für dein Profilbild. Notebooks, die andere öffentlich gelistet haben. Du kannst sie öffnen und ihnen Fragen stellen, sie liken, kommentieren und merken. Gemerkte Notebooks findest du auf der Wissen-Seite hinter der Kachel Meine Notebooks."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Der Marktplatz",
    "anchor": "#der-marktplatz",
    "category": "Features",
    "text": "Den Marktplatz gibt es auch als Fenster an den Stellen, wo du ihn brauchst, schon passend vorgefiltert: über deinen Grüneratoren (Agents und Rezepte), auf der Seite Vorlagen über Öffentliche Vorlagen, bei Sticker & Hintergründe über Entdecken und im Profilbild-Editor. Dort genügt ein Klick auf einen Sticker oder Hintergrund, und er landet in deinem Bild. Im Marktplatz öffnen oben im Fenster bringt dich zur vollen Seite."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Der Stern",
    "anchor": "#der-stern",
    "category": "Features",
    "text": "Der Stern ist eine Abkürzung im Alltag. Auf deine Grüneratoren-Seite bringt er nichts mehr, das macht Zu meinen Grüneratoren. Agents heftest du mit dem Stern an deine Seitenleiste an und öffnest sie von dort mit einem Klick im Chat. Das geht mit eigenen, System- und Landesverbands-Agents ebenso wie mit solchen, die jemand anderes gebaut und über ein Projekt oder öffentlich geteilt hat. Ändert der Ersteller den Namen eines geteilten Agenten, zeigt deine Seitenleiste den neuen Namen, sobald du deine Grüneratoren das nächste Mal öffnest. Rezepte mit Stern stehen im Chat direkt im Plus-Menü neben dem Eingabefeld, ohne dass du sie erst suchen musst. Das gilt am Rechner wie in der App. Früher legte der Stern einen Agent oder ein Rezept in das Regal Meine Grüneratoren. Beim ersten Öffnen deiner Grüneratoren-Seite holt der Grünerator diese Sterne einmalig zu deinen Grüneratoren. Dabei verschwindet nichts, was vorher dort lag. Die Sterne bleiben stehen."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Detailseiten",
    "anchor": "#detailseiten",
    "category": "Features",
    "text": "Jeder Agent und jedes Rezept hat eine eigene Detailseite, wie ein Produkt im Laden. Im Marktplatz kommst du über Alle Details dorthin. Agents (/agentura/agent/...): Kopfbereich mit den Aktionen Im Chat öffnen und dem Stern. Bei Agents, die nicht dir gehören, kommt Zu meinen Grüneratoren dazu. Bei deinen eigenen Agents gibt es Teilen, bei allen anderen heißt dieselbe Schaltfläche Link kopieren. Übersicht: Beschreibung des Agenten. Gesprächsbeginn: Begrüßungsnachricht und eine Vorschau auf Beispiel-Antworten. Fähigkeiten: welche Werkzeuge der Agent nutzt und auf welches Wissen er zugreift. Verwandte: ähnliche Agents, die zum Thema passen. Rezepte (/agentura/rezept/...): Kopfbereich mit den Aktionen Im Chat verwenden und dem Stern. Bei Rezepten, die nicht dir gehören, kommt Zu meinen Grüneratoren dazu. Bei deinen eigenen Rezepten gibt es Bearbeiten, Teilen und Löschen, bei allen anderen heißt die Teilen-Schaltfläche Link kopieren. Mitgelieferte Rezepte, die du anpassen darfst (z. B. Presse, Instagram, Landesverbands-Rezepte), haben im Kopfbereich zusätzlich Mit eigenen Beispielen anpassen."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Detailseiten",
    "anchor": "#detailseiten",
    "category": "Features",
    "text": "Hast du schon einen eigenen Stil hinterlegt, heißt dieselbe Schaltfläche Angepassten Stil bearbeiten, und ein Abzeichen zeigt Du hast diesen Stil angepasst. Der vollständige Rezept-Text als Markdown. So siehst du genau, was das Rezept macht, bevor du es nutzt. Eine Vorlage und verwandte Rezepte."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Deutschland und Österreich",
    "anchor": "#deutschland-und-österreich",
    "category": "Features",
    "text": "Der Marktplatz zeigt dir nur, was für dein Land gedacht ist: Inhalte für Deutschland oder für Österreich, je nachdem, welches Land in deinem Konto steht, dazu alles, was für beide gilt. Eine Vorlage aus Österreich siehst du in Deutschland also nicht, und umgekehrt."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Eigene Rezepte bauen",
    "anchor": "#eigene-rezepte-bauen",
    "category": "Features",
    "text": "Unter Projekte → Deine Rezepte legst du ein eigenes Rezept an. Die Schreibvorgabe kannst du im Chat über @ wählen und mit einem Projekt teilen. Wie das Schritt für Schritt geht, liest du unter Eigene Rezepte erstellen."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Eigenes veröffentlichen",
    "anchor": "#eigenes-veröffentlichen",
    "category": "Features",
    "text": "Was du baust oder hochlädst, bleibt privat, bis du es selbst freigibst. Am schnellsten geht das im Marktplatz: Das Plus oben rechts öffnet Element hinzufügen. Dort wählst du zuerst die Art (Agent, Rezept, Vorlage, Sticker, Hintergrund oder Notebook), dann eines deiner eigenen Elemente und zuletzt, wer es sehen soll: Privat: nur du. So nimmst du auch eine Freigabe wieder zurück. Projekt: die Mitglieder der Projekte, die du ankreuzt. Das geht für Agents, Rezepte und Notebooks. Bei Vorlagen, Stickern und Hintergründen steht die Option da, ist aber noch gesperrt. Öffentlich im Marktplatz: alle. Bei Agents, Rezepten und Notebooks bestätigst du, dass du die Inhalte besitzt oder sie veröffentlichen darfst, bei Stickern und Hintergründen die Bildrechte. Eine Vorlage reichst du damit zur Prüfung ein. Neue Elemente legst du dort an, wo sie zu Hause sind, nicht im Marktplatz. Freigeben kannst du sie auch dort: Agents: in deinen Grüneratoren über Teilen am Agenten. Schalte dort Auf „Öffentlich“ listen ein. Rezepte: genauso über Teilen und Auf „Öffentlich“ listen. Dabei bestätigst du einmal, dass du die Inhalte besitzt oder sie veröffentlichen darfst."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Eigenes veröffentlichen",
    "anchor": "#eigenes-veröffentlichen",
    "category": "Features",
    "text": "Vorlagen: auf der Seite Vorlagen unter Meine Vorlagen, im Menü der Vorlage über Zur Galerie einreichen. Das Grünerator-Team prüft eine eingereichte Vorlage, bevor sie im Marktplatz erscheint. Privat machen nimmt sie wieder heraus. Sticker und Hintergründe: bei Sticker & Hintergründe über Öffentlich machen an der Karte. Dabei bestätigst du, dass du die Bildrechte hast. Was du veröffentlichst, erscheint unter Öffentlich, und zwar für das Land, das in deinem Konto steht."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Ein Eintrag im Detail",
    "anchor": "#ein-eintrag-im-detail",
    "category": "Features",
    "text": "Ein Klick auf eine Karte zeigt die Kurzbeschreibung und die Schaltflächen dazu: Zu meinen Grüneratoren (bei Agents und Rezepten) oder Merken (bei Vorlagen, Stickern und Hintergründen), siehe unten. Was du mit dem Eintrag machen kannst: bei Agents und Rezepten Im Chat ausprobieren und Alle Details, bei Vorlagen Vorlage verwenden oder In Canva öffnen, bei Stickern und Hintergründen Im Profilbild verwenden. Gefällt mir, mit der Zahl der bisherigen Likes. Melden bei öffentlichen Einträgen anderer. Auf den Karten der Agents siehst du außerdem Fähigkeits-Hinweise: welche Werkzeuge sie nutzen, ob sie auf ein Wissens-Notebook zugreifen und für welche Region sie gedacht sind."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Herkunft",
    "anchor": "#herkunft",
    "category": "Features",
    "text": "Mit dem Filter Herkunft grenzt du ein, woher ein Eintrag kommt: Offiziell: Agents und Rezepte des Grünerators. Dein Landesverband: nur mit der passenden Rolle sichtbar, mit dem Namen deines Verbands (bei den Grünen Hessen also Grüne Hessen). Siehe Landesverband einrichten. Öffentlich: was andere für alle freigegeben haben. Statt eines Abzeichens steht hier der Name der Person auf der Karte. Vorlagen, Sticker, Hintergründe und Notebooks gibt es im Marktplatz nur unter Öffentlich. Mitgelieferte Rezepte wie die Pressemitteilung wendet der Grünerator ohnehin von selbst an, wenn du darum bittest. Über die Suche im Marktplatz findest du sie trotzdem."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "In der App",
    "anchor": "#in-der-app",
    "category": "Features",
    "text": "Auch die App hat den Marktplatz, mit denselben Arten, derselben Herkunft und derselben Trennung nach Land. Er öffnet sich über deinen Grüneratoren (Agents und Rezepte), auf der Vorlagen-Seite, bei Sticker & Hintergründe und in der Sticker- und Hintergrund-Auswahl des Profilbild-Editors. Was du am Rechner gemerkt oder zu deinen Grüneratoren geholt hast, ist in der App schon da, und umgekehrt. Deine Rezepte findest du auch in der App unter Projekte."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Melden",
    "anchor": "#melden",
    "category": "Features",
    "text": "Siehst du etwas, das nicht in den Marktplatz gehört (zum Beispiel beleidigend, falsch oder mit fremden Bildrechten), dann öffne den Eintrag und klicke auf Melden. Wähle einen Grund der Meldung und schick sie ab. Das geht bei allen öffentlichen Einträgen anderer: Agents, Rezepte, Vorlagen, Sticker, Hintergründe und Notebooks. Offizielle Inhalte und deine eigenen kannst du nicht melden. Melden mehrere Personen denselben Eintrag, verschwindet er vorläufig aus dem Marktplatz, bis das Grünerator-Team ihn geprüft hat. Danach kommt er zurück, oder er bleibt entfernt."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Merken oder „Zu meinen Grüneratoren“?",
    "anchor": "#merken-oder-zu-meinen-grüneratoren",
    "category": "Features",
    "text": "Beides speichert etwas an deinem Konto, gilt also am Rechner und in der App. Der Unterschied ist, wo es danach auftaucht: Zu meinen Grüneratoren fügt den Eintrag deiner Bibliothek hinzu. Rezepte findest du anschließend auch unter Projekte → Deine Rezepte. Ein zweiter Klick (In meinen Grüneratoren) nimmt es wieder heraus. Merken setzt ein Lesezeichen auf eine Vorlage, einen Sticker, einen Hintergrund oder ein Notebook. Gemerkte Vorlagen findest du auf der Seite Vorlagen über Nur gemerkte Vorlagen, gemerkte Sticker und Hintergründe in deiner Sammlung bei Sticker & Hintergründe, gemerkte Notebooks auf der Wissen-Seite hinter Meine Notebooks. Gemerkt zeigt, dass es schon gespeichert ist. Ein weiterer Klick nimmt es wieder heraus."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Suchen und sortieren",
    "anchor": "#suchen-und-sortieren",
    "category": "Features",
    "text": "Das Suchfeld durchsucht Titel und Beschreibung. Unter Sortierung wählst du Empfohlen, Neu oder Beliebt (nach „Gefällt mir“). Art, Herkunft, Suche und Sortierung stehen in der Adresse (URL). Du kannst eine Ansicht also als Link weitergeben."
  },
  {
    "url": "/docs/features/einrichten/marktplatz",
    "pageTitle": "Grüneratoren und Marktplatz",
    "heading": "Tipps für die Nutzung",
    "anchor": "#tipps-für-die-nutzung",
    "category": "Features",
    "text": "Probier einen Agenten aus, bevor du ihn dazuholst. Im Marktplatz öffnet Im Chat ausprobieren ein Gespräch mit der ganzen Konfiguration. Hol dir, was du regelmäßig brauchst, zu deinen Grüneratoren. Den Rest findest du jederzeit wieder im Marktplatz. Hefte deine wichtigsten Agents mit dem Stern an, damit sie in der Seitenleiste auftauchen. Mehr zum Arbeiten mit Agents im Gespräch findest du unter KI-Chat."
  },
  {
    "url": "/docs/features/intro",
    "pageTitle": "Features",
    "heading": "Features",
    "anchor": "",
    "category": "Features",
    "text": "Hier schlägst du nach, was eine Funktion kann. Die Seiten sind nach denselben Themen sortiert wie die Guides — dort steht Schritt für Schritt, wie du eine bestimmte Aufgabe erledigst."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Boards",
    "anchor": "",
    "category": "Features",
    "text": "Ein Board ist eine Tafel aus Spalten und Karten — für Aufgabenverteilung, Redaktionsplanung oder den Stand einer Kampagne. Du legst es über Leeres Board an. Was Boards von einer gewöhnlichen Aufgabenliste unterscheidet: Der Grünerator kann darin mitarbeiten. Er beantwortet Fragen in Karten, recherchiert, und kann eine ganze Spalte automatisch befüllen."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Auf dem Handy",
    "anchor": "#auf-dem-handy",
    "category": "Features",
    "text": "In der App öffnet ein Board den vollen Editor — dieselbe Oberfläche wie im Browser, nur ohne Menüleiste drumherum. Karten verschieben, Spalten anlegen, Grünerator-Spalten einrichten: alles geht direkt vom Handy aus."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Aufgaben im Projektchat finden",
    "anchor": "#aufgaben-im-projektchat-finden",
    "category": "Features",
    "text": "Wenn ein Board mit deinem Projekt geteilt ist, kannst du im Projektchat fragen: „Welche offenen Karten gibt es auf unseren Boards?“ Der Chat sucht in den offenen Aufgaben der Boards dieses Projekts."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Den Grünerator in einer Karte fragen",
    "anchor": "#den-grünerator-in-einer-karte-fragen",
    "category": "Features",
    "text": "Schreib in einem Kartenkommentar @Grünerator und dahinter deinen Auftrag. Die Antwort erscheint als Kommentar an derselben Karte — der Zusammenhang bleibt also dort, wo die Aufgabe steht. „@Grünerator recherchier den aktuellen Stand beim Radwegeausbau und fass das kurz zusammen.\" Standardmäßig antwortet er als Kommentar. Sagst du ausdrücklich, dass etwas anderes herauskommen soll, erzeugt er stattdessen ein eigenes Dokument und hängt es an die Karte: Was du schreibst | Was entsteht | ----------------------------------- | -------------------------------------------- | „…und mach eine Tabelle daraus\" | eine Tabelle, verknüpft mit der Karte | „…als Präsentation\" | eine Foliensammlung, verknüpft mit der Karte | „…leg daraus Aufgaben an\" | neue Karten im selben Board | „…und erledige sie\" | neue Karten, die er danach selbst bearbeitet | „…schreib ein Dokument dazu\" | ein Textdokument, verknüpft mit der Karte | Tabellen, Präsentationen und Aufgabenlisten entstehen nur, wenn du sie ausdrücklich nennst. Das ist Absicht: Wer nur eine Frage stellt, soll eine Antwort bekommen und nicht ungefragt ein neues Dokument."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Den Grünerator in einer Karte fragen",
    "anchor": "#den-grünerator-in-einer-karte-fragen",
    "category": "Features",
    "text": "Beim Erledigen bearbeitet er nur die Karten, die reine Text- und Recherchearbeit sind; Karten für Menschen (Termine, Druck, Absprachen) bleiben liegen. Baut ein Schritt auf einem anderen auf, wartet er, bis der vorige fertig ist, und liest dessen Ergebnis mit. Scheitert ein Schritt, brechen die darauf aufbauenden ab. Jedes Ergebnis landet an seiner eigenen Karte. Erzeugte Dokumente erben die Freigabe des Boards. Wer das Board sehen darf, sieht auch das Ergebnis — du musst nichts zusätzlich freigeben."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Fertige Aufgaben",
    "anchor": "#fertige-aufgaben",
    "category": "Features",
    "text": "Reicht keine davon, gibst du stattdessen eine eigene Anweisung ein. Bei Recherche-Aufgaben sucht der Grünerator zuerst und formuliert danach — er schreibt nicht aus dem Gedächtnis. Bei zitierten Recherchen bekommst du die Quellen mitgeliefert; prüf sie, bevor etwas nach außen geht."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Grünerator-Spalten",
    "anchor": "#grünerator-spalten",
    "category": "Features",
    "text": "Eine Grünerator-Spalte ist eine Spalte, die selbst arbeitet. Du richtest sie einmal ein, und danach durchläuft jede Karte drei Schritte: Quelle → KI-Schritt → Ergebnis. Quelle — woher der Inhalt kommt: aus der Karte selbst, von einer Webadresse oder aus einem Social-Media-Beitrag. KI-Schritt — was damit geschehen soll. Entweder eine der fertigen Aufgaben (unten) oder eine eigene Anweisung. Ergebnis — was dabei herauskommt: ein Kommentar, ein Dokument, eine Tabelle, eine Präsentation oder eine E-Mail. Das Ganze lässt sich auch nach Zeitplan laufen lassen — etwa jeden Montagmorgen."
  },
  {
    "url": "/docs/features/texte-dokumente/boards",
    "pageTitle": "Boards",
    "heading": "Spalten und Karten",
    "anchor": "#spalten-und-karten",
    "category": "Features",
    "text": "Spalten sind die Stationen, die eine Aufgabe durchläuft — „Ideen\", „In Arbeit\", „Fertig\". Karten wandern per Ziehen von einer Spalte in die nächste. Jede Karte hat einen Titel, eine Beschreibung, Kommentare und kann Personen zugewiesen werden."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "pageTitle": "Dokumente",
    "heading": "Dokumente",
    "anchor": "",
    "category": "Features",
    "text": "Ein Dokument ist der Ort für Fließtext: Anträge, Pressemitteilungen, Protokolle, Notizen, Einladungen. Du legst es über Leeres Dokument an oder startest über Vorlagen aus einer Vorlage."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "pageTitle": "Dokumente",
    "heading": "Aus einer Vorlage starten",
    "anchor": "#aus-einer-vorlage-starten",
    "category": "Features",
    "text": "Die Vorlagengalerie enthält die Textsorten, die in der politischen Arbeit immer wieder vorkommen — Antrag, Pressemitteilung, Protokoll, Redaktionsplan, Checkliste, Einladung. Eine Vorlage bringt die übliche Gliederung mit, sodass du nicht bei der Frage anfängst, welche Abschnitte überhaupt hineingehören."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "pageTitle": "Dokumente",
    "heading": "Dateien einlesen",
    "anchor": "#dateien-einlesen",
    "category": "Features",
    "text": "Du kannst bestehende PDF-, Word- (.doc, .docx), ODT- und PowerPoint-Dateien in ein Dokument einlesen — auch wenn sie eingescannte Seiten enthalten. Der Text wird dabei erkannt und als bearbeitbarer Inhalt eingefügt, statt nur als Bild zu erscheinen. Ein Foto direkt vom Handy (JPG, PNG) nimmt der Dokument-Import nicht an. Für ein abfotografiertes Blatt ist der Scanner der Weg: Er erkennt den Text, und du kopierst ihn von dort ins Dokument."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "pageTitle": "Dokumente",
    "heading": "Der Grünerator im Dokument",
    "anchor": "#der-grünerator-im-dokument",
    "category": "Features",
    "text": "Die Chat-Seitenleiste arbeitet am offenen Text: „formulier den zweiten Absatz sachlicher\", „mach eine Zusammenfassung an den Anfang\", „kürz das auf 2.000 Zeichen\". Anders als in Tabellen und Präsentationen gibt es hier keine feste Liste von Änderungsarten — es geht um Text, und der lässt sich frei umschreiben. Mehr dazu unter Der Grünerator im Editor. Bei Zahlen, Zitaten und Namen lohnt der zweite Blick, bevor ein Text nach außen geht. Mehr dazu unter Risiken und Gefahren von LLMs."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "pageTitle": "Dokumente",
    "heading": "Frühere Fassungen",
    "anchor": "#frühere-fassungen",
    "category": "Features",
    "text": "Das Dokument merkt sich seinen Verlauf. Über die Versionshistorie siehst du frühere Stände und stellst sie bei Bedarf wieder her — nützlich, wenn beim gemeinsamen Überarbeiten ein Absatz verloren gegangen ist."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "pageTitle": "Dokumente",
    "heading": "Gemeinsam arbeiten",
    "anchor": "#gemeinsam-arbeiten",
    "category": "Features",
    "text": "Mehrere Personen können gleichzeitig im selben Dokument schreiben. Die Änderungen der anderen erscheinen live, und du siehst an den farbigen Markierungen, wo gerade jemand arbeitet. Es gibt kein Sperren und kein „Datei ist in Benutzung\" — der Text führt die Beiträge zusammen. Wer hineinkommt, steuerst du über die Freigabe. Wie die Stufen funktionieren, steht unter Office."
  },
  {
    "url": "/docs/features/texte-dokumente/dokumente",
    "pageTitle": "Dokumente",
    "heading": "Schreiben",
    "anchor": "#schreiben",
    "category": "Features",
    "text": "Der Editor arbeitet mit Blöcken: Jeder Absatz, jede Überschrift, jede Liste ist ein eigener Baustein. Mit / mitten im Text öffnest du die Auswahl der Blocktypen — Überschrift, Liste, Zitat, Tabelle, Trennlinie."
  },
  {
    "url": "/docs/features/texte-dokumente/explainables",
    "pageTitle": "Explainables",
    "heading": "Explainables",
    "anchor": "",
    "category": "Features",
    "text": "Ein Explainable ist eine Erklärseite in einfacher Sprache: ein Thema in kurzen Abschnitten, dazu zwei bis drei gemalte Erklärbilder, die einen Ablauf, einen Aufbau oder ein Vorher-Nachher zeigen. Gedacht ist es für Menschen ohne Vorwissen — etwa um einen Beschluss, ein Gesetz oder eine Forderung verständlich zu machen."
  },
  {
    "url": "/docs/features/texte-dokumente/explainables",
    "pageTitle": "Explainables",
    "heading": "Ansehen und teilen",
    "anchor": "#ansehen-und-teilen",
    "category": "Features",
    "text": "Deine Explainables öffnest du unter /erklaert/…. Zum Teilen gibt es einen eigenen Link (/e/…), den auch Menschen ohne Grünerator-Konto öffnen können. Ein gelöschtes Explainable landet im Papierkorb."
  },
  {
    "url": "/docs/features/texte-dokumente/explainables",
    "pageTitle": "Explainables",
    "heading": "So entsteht ein Explainable",
    "anchor": "#so-entsteht-ein-explainable",
    "category": "Features",
    "text": "Im Chat: Tippe @explainable-erstellen und dahinter dein Thema, oder bitte den Chat ausdrücklich um ein Explainable. Aus einer Antwort: Unter einer Antwort öffnet das Dokument-Menü Als Explainable öffnen — die Antwort wird dann zur Erklärseite. Ein Erklärbild gehört zu einem Abschnitt; höchstens drei Abschnitte bekommen eines."
  },
  {
    "url": "/docs/features/texte-dokumente/ki-im-editor",
    "pageTitle": "Der Grünerator im Editor",
    "heading": "Der Grünerator im Editor",
    "anchor": "",
    "category": "Features",
    "text": "Jedes Office-Dokument hat eine Chat-Seitenleiste. Sie sieht aus wie der normale Chat und kann auch dasselbe — recherchieren, nachschlagen, Texte schreiben. Der Unterschied: Sie kennt das geöffnete Dokument und kann es verändern."
  },
  {
    "url": "/docs/features/texte-dokumente/ki-im-editor",
    "pageTitle": "Der Grünerator im Editor",
    "heading": "Gute Aufträge",
    "anchor": "#gute-aufträge",
    "category": "Features",
    "text": "Sag das Ziel, nicht den Weg. „Sortier nach Datum, neueste zuerst\" ist besser als eine Beschreibung, welche Zellen zu vertauschen sind. Beziehe dich auf Sichtbares. „Die dritte Spalte\", „die Folie mit den Zahlen\", „die Zeilen mit überschrittener Frist\" — der Grünerator sieht dasselbe wie du. Bau in Schritten. Große Umbauten gelingen zuverlässiger als Folge kleiner Aufträge. Pro Auftrag sind in Tabellen bis zu Änderungen möglich, in Präsentationen bis zu — wer mehr in einen Satz packt, bekommt eher ein halbes Ergebnis. Nachfassen ist normal. „Nicht so kräftig\", „nur die ersten zehn Zeilen\", „doch lieber absteigend\" — der Zusammenhang bleibt erhalten."
  },
  {
    "url": "/docs/features/texte-dokumente/ki-im-editor",
    "pageTitle": "Der Grünerator im Editor",
    "heading": "Was nicht geht",
    "anchor": "#was-nicht-geht",
    "category": "Features",
    "text": "Nicht jede Fähigkeit steht in jeder Dokumentart bereit. Was in Tabellen und Präsentationen möglich ist, steht als Liste in den jeweiligen Kapiteln — Tabellen und Präsentationen. Beide Listen kommen direkt aus dem Programmcode und zeigen auch, was vorübergehend abgeschaltet ist. Er gestaltet nicht frei. Der Grünerator setzt Inhalte und Formatierungen, entwirft aber kein Layout von Grund auf. Er arbeitet immer nur am geöffneten Dokument. „Übertrag das ins andere Board\" funktioniert nicht — dafür wechselst du dorthin und gibst den Auftrag erneut. Gerade bei Zahlen gilt: Der Grünerator kann eine Formel richtig setzen und trotzdem die falsche Spalte gemeint haben. Ein kurzer Blick auf das Ergebnis lohnt sich, bevor die Tabelle in eine Entscheidung einfließt."
  },
  {
    "url": "/docs/features/texte-dokumente/ki-im-editor",
    "pageTitle": "Der Grünerator im Editor",
    "heading": "Wie eine Änderung abläuft",
    "anchor": "#wie-eine-änderung-abläuft",
    "category": "Features",
    "text": "Du schreibst einen Auftrag in normaler Sprache. Der Grünerator übersetzt ihn in konkrete Änderungen und wendet sie an. Für dich sieht das aus wie ein einziger Schritt, aber es lohnt zu wissen, was dabei passiert: Er sieht sich das Dokument an. Was gerade darin steht, ist die Grundlage — deshalb funktionieren Bezüge wie „die Spalte mit den Kosten\" oder „die Folie mit dem Zitat\". Er recherchiert, falls nötig. „Trag die aktuellen Umfragewerte ein\" heißt: erst nachsehen, dann eintragen. Er ändert das Dokument — direkt, ohne dass du etwas bestätigen musst. Änderungen des Grünerators sind keine Sonderform. Strg + Z (bzw. Cmd + Z ) nimmt sie zurück wie eine eigene Eingabe. In Präsentationen wird ein Auftrag, der mehrere Änderungen umfasst, als ein Schritt zurückgenommen; in Tabellen gilt das derzeit noch für jede Änderung einzeln, dort brauchst du also mehrere Strg + Z . Arbeitet ihr zu mehreren am selben Dokument, sehen die anderen die Änderungen live — wie bei deinen eigenen."
  },
  {
    "url": "/docs/features/texte-dokumente/office",
    "pageTitle": "Office: Dokumente, Tabellen, Folien und Boards",
    "heading": "Office: Dokumente, Tabellen, Folien und Boards",
    "anchor": "",
    "category": "Features",
    "text": "Office ist der Ort für alles, was aus Text, Zahlen und Plänen besteht. Vier Arten von Dokumenten liegen dort nebeneinander: . Du findest sie über den Tab Arbeiten unter der Kachel Office."
  },
  {
    "url": "/docs/features/texte-dokumente/office",
    "pageTitle": "Office: Dokumente, Tabellen, Folien und Boards",
    "heading": "Alles ist dasselbe Dokument",
    "anchor": "#alles-ist-dasselbe-dokument",
    "category": "Features",
    "text": "Das ist der wichtigste Gedanke hinter Office, und er erspart dir viel Sucherei: ein Board, eine Tabelle, eine Präsentation und ein Textdokument sind technisch dasselbe Ding, nur mit unterschiedlicher Oberfläche. Daraus folgt einiges, das sonst überraschend wäre: Alle vier tauchen in derselben Dokumentliste auf und lassen sich in dieselben Ordner einsortieren. Freigaben funktionieren überall gleich — was du über das Teilen einer Tabelle weißt, gilt genauso für ein Board. Alle vier lassen sich zu zweit oder zu zwanzigst gleichzeitig bearbeiten. Änderungen erscheinen live bei allen anderen. Jedes hat dieselbe Chat-Seitenleiste, über die der Grünerator direkt im Dokument mitarbeitet."
  },
  {
    "url": "/docs/features/texte-dokumente/office",
    "pageTitle": "Office: Dokumente, Tabellen, Folien und Boards",
    "heading": "Auf dem Handy",
    "anchor": "#auf-dem-handy",
    "category": "Features",
    "text": "Dokumente, Tabellen, Folien und Boards findest du in der Grünerator-App unter dem Tab Arbeiten. Alle vier öffnen dort einen Editor — nur auf zwei verschiedenen Wegen: Dokumente öffnen einen nativen Editor — mit Formatierung, Slash-Menü und Titel, gemeinsam in Echtzeit wie im Browser. Die Chat-Seitenleiste fehlt dort derzeit: Soll der Grünerator im Text mitarbeiten, öffne das Dokument im Browser. Tabellen, Folien und Boards öffnen den eingebetteten Web-Editor: dieselbe Oberfläche wie im Browser, nur ohne Menüleiste drumherum. Der eingebettete Weg lädt die Web-Anwendung in die App nach — dafür braucht das Handy eine Internetverbindung."
  },
  {
    "url": "/docs/features/texte-dokumente/office",
    "pageTitle": "Office: Dokumente, Tabellen, Folien und Boards",
    "heading": "Der Grünerator im Dokument",
    "anchor": "#der-grünerator-im-dokument",
    "category": "Features",
    "text": "In jedem Office-Dokument gibt es eine Chat-Seitenleiste — mit einer Ausnahme in der App, siehe Auf dem Handy. Was du dort schreibst, wirkt auf das offene Dokument: „mach die Kopfzeile fett\", „füg eine Folie zu den Kosten ein\", „sortier nach Datum\". Wie das genau funktioniert und was dabei zu beachten ist, steht unter Der Grünerator im Editor. Was in den einzelnen Dokumentarten möglich ist, steht in den jeweiligen Kapiteln: Dokumente — Text schreiben, gemeinsam bearbeiten, Versionen Tabellen — Formeln, Filter, Import und Export Präsentationen — Folien, Vortragsmodus, Export Boards — Aufgaben, Karten und automatische Spalten"
  },
  {
    "url": "/docs/features/texte-dokumente/office",
    "pageTitle": "Office: Dokumente, Tabellen, Folien und Boards",
    "heading": "Etwas Neues anlegen",
    "anchor": "#etwas-neues-anlegen",
    "category": "Features",
    "text": "Auf der Office-Startseite liegen fünf Kacheln. Vier davon legen sofort etwas Leeres an und öffnen es — es gibt keinen Zwischenschritt, kein Formular: Leeres Dokument — ein Textdokument Leere Tabelle — eine Kalkulationstabelle Leere Präsentation — eine Foliensammlung Leeres Board — ein Kanban-Board Die erste, Vorlagen, öffnet stattdessen die Vorlagengalerie. Nimm sie, wenn du nicht bei null anfangen willst: Anträge, Pressemitteilungen und Protokolle bringen ihre Gliederung schon mit. Du musst nicht erst ein leeres Dokument anlegen. „Erstell mir eine Tabelle mit dem Haushaltsentwurf\" oder „Mach eine Präsentation zu unserem Wahlprogramm\" im Chat erzeugt das fertige Dokument direkt — inklusive Inhalt. Bearbeiten kannst du es danach wie jedes andere."
  },
  {
    "url": "/docs/features/texte-dokumente/office",
    "pageTitle": "Office: Dokumente, Tabellen, Folien und Boards",
    "heading": "Teilen",
    "anchor": "#teilen",
    "category": "Features",
    "text": "Ein Dokument kennt Stufen von Sichtbarkeit: Sichtbarkeit | Wer kommt hinein | ----------------- | ---------------------------------------------------------- | privat | nur du und ausdrücklich eingeladene Personen | Mit Anmeldung | alle, die im Grünerator angemeldet sind und den Link haben | öffentlich | alle mit dem Link, auch ohne Anmeldung | Unabhängig davon legst du fest, ob Eingeladene lesen oder bearbeiten dürfen. Beides lässt sich jederzeit ändern und zurücknehmen. Ein öffentlich geteiltes Dokument kann jede Person mit dem Link aufrufen — auch ohne Grünerator-Konto. Prüf vor dem Umschalten, ob im Dokument Namen, Adressen oder interne Absprachen stehen."
  },
  {
    "url": "/docs/features/texte-dokumente/podcasts",
    "pageTitle": "Podcasts",
    "heading": "Podcasts",
    "anchor": "",
    "category": "Features",
    "text": "Aus einer Antwort im Chat oder im Notebook macht der Grünerator einen kurzen Podcast: ein Gespräch zweier KI-Stimmen. Eine Stimme moderiert und stellt die Fragen, die sich Zuhörende ohne Vorwissen stellen; die andere erklärt, mit Beispielen aus dem Alltag. Beide sprechen einfache Sprache, denn der Podcast wird gehört, nicht gelesen."
  },
  {
    "url": "/docs/features/texte-dokumente/podcasts",
    "pageTitle": "Podcasts",
    "heading": "Anhören und behalten",
    "anchor": "#anhören-und-behalten",
    "category": "Features",
    "text": "Der Podcast öffnet sich auf einer eigenen Player-Seite. Die MP3-Datei liegt zusätzlich als eigenes Audio in deiner Mediathek und bleibt dort, auch wenn du den Podcast selbst löschst. Ein gelöschter Podcast landet im Papierkorb. Willst du einen eigenen Text vorlesen lassen statt eines Gesprächs, nimm Grünerator Voice."
  },
  {
    "url": "/docs/features/texte-dokumente/podcasts",
    "pageTitle": "Podcasts",
    "heading": "So entsteht ein Podcast",
    "anchor": "#so-entsteht-ein-podcast",
    "category": "Features",
    "text": "Unter einer Antwort öffnet das Dokument-Menü Als Podcast anhören. Der Grünerator schreibt daraus ein Gesprächsskript — nur mit den Fakten aus der Antwort, nichts dazu erfunden — und vertont es. Eine Folge dauert etwa zwei bis fünf Minuten."
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "pageTitle": "Präsentationen",
    "heading": "Präsentationen",
    "anchor": "",
    "category": "Features",
    "text": "Eine Präsentation ist eine Folge von Folien mit eigenem Vortragsmodus. Du legst sie über Leere Präsentation an — oder lässt sie dir im Chat aus einem Thema erzeugen."
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "pageTitle": "Präsentationen",
    "heading": "Aus einem Thema wird ein Foliensatz",
    "anchor": "#aus-einem-thema-wird-ein-foliensatz",
    "category": "Features",
    "text": "Das ist der eigentliche Nutzen — du fängst nicht mit einer leeren Folie an: „Mach mir eine Präsentation über unsere Verkehrspolitik für die Mitgliederversammlung, etwa zehn Folien.\" Der Grünerator recherchiert, gliedert und legt die Folien an — mit Titeln, Inhalten und Notizen für den Vortrag. Danach überarbeitest du einzelne Folien ganz normal weiter. Genauso funktioniert der Anschluss an eine Recherche: Wenn du vorher etwas nachgeschlagen hast, genügt „Mach eine Präsentation daraus\"."
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "pageTitle": "Präsentationen",
    "heading": "Exportieren",
    "anchor": "#exportieren",
    "category": "Features",
    "text": "Über Download in der Kopfzeile stehen zwei Formate zur Wahl: Als PDF — öffnet die Präsentation in einem neuen Tab in einer druckfertigen Ansicht und dann den Druckdialog. Wähle dort als Ziel „Als PDF speichern\"; Hintergrundgrafiken sind bereits aktiviert, Querformat stellst du im Druckdialog selbst ein. Du bekommst eine Seite pro Folie, im selben Design wie im Vortragsmodus. Als PowerPoint (.pptx) — erzeugt eine bearbeitbare Datei für PowerPoint und LibreOffice Impress: Texte, Aufzählungen, Farben, Logo und Sprechernotizen bleiben erhalten. Die Datei verweist auf die Grünen-Hausschriften, kann sie aber nicht mitliefern. Auf einem Rechner ohne diese Schriften ersetzt PowerPoint sie durch eine ähnliche — der Text bleibt vollständig, das Schriftbild weicht ab. Wenn das Aussehen zählt, nimm den PDF-Weg. Wer die Präsentation nur über einen Freigabe-Link geöffnet hat, kann sie als PDF exportieren, aber nicht als .pptx."
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "pageTitle": "Präsentationen",
    "heading": "Folien aufbauen",
    "anchor": "#folien-aufbauen",
    "category": "Features",
    "text": "Jede Folie hat ein Layout, das bestimmt, wie Titel und Inhalt angeordnet sind — insgesamt gibt es davon, von der Titelfolie über zweispaltige Folien bis zum Zitat und zum Codebeispiel. Dazu kommen pro Folie: Sprechernotizen — dein Text zum Vortrag, für das Publikum unsichtbar Hintergrund — eine Farbe, ein Bild oder ein Verlauf Schriftgröße — normalerweise „Auto\": der Text verkleinert sich so weit, dass er auf die Folie passt, statt abgeschnitten zu werden. Wird es dir zu klein oder zu groß, legst du die Größe von XS bis XL selbst fest Schrittweise aufbauen — Aufzählungspunkte erscheinen nacheinander statt auf einmal Übergang — wie die Folie die vorherige ablöst Was für die ganze Präsentation gilt — Standardübergang, Akzentfarbe, Foliennummern, automatisches Weiterschalten — stellst du einmal zentral ein."
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "pageTitle": "Präsentationen",
    "heading": "Tabellen und Bilder",
    "anchor": "#tabellen-und-bilder",
    "category": "Features",
    "text": "Über der Folie liegt eine Leiste mit Tabelle und Bild. Eine eingefügte Tabelle bearbeitest du direkt auf der Folie; sobald der Cursor in einer Zelle steht, erscheinen die Knöpfe für Zeilen, Spalten, Kopfzeile und Löschen. Halte sie schmal — mehr als vier Spalten passen auf einer Folie nicht mehr lesbar nebeneinander. Bilder holst du aus deiner Mediathek oder lädst sie direkt hoch. Der Alternativtext ist Pflicht: ohne ihn bleibt das Bild für Screenreader stumm, und in einer veröffentlichten Präsentation ist das ein Barriere-Fehler. Auf dem Handy findest du beide Knöpfe im Bearbeiten-Fenster unter dem Textfeld."
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "pageTitle": "Präsentationen",
    "heading": "Vortragen",
    "anchor": "#vortragen",
    "category": "Features",
    "text": "Im Präsentationsmodus läuft die Präsentation bildschirmfüllend. Du blätterst mit den Pfeiltasten; deine Notizen bleiben dabei für das Publikum unsichtbar."
  },
  {
    "url": "/docs/features/texte-dokumente/praesentationen",
    "pageTitle": "Präsentationen",
    "heading": "Was der Grünerator an der Präsentation ändern kann",
    "anchor": "#was-der-grünerator-an-der-präsentation-ändern-kann",
    "category": "Features",
    "text": "Schreib in der Chat-Seitenleiste, was passieren soll. Folien sprichst du dabei über ihre Nummer an („Folie 3\") oder über ihren Inhalt („die Folie mit den Zahlen\"). Pro Auftrag führt der Grünerator bis zu Änderungen aus. Wenn du „mach den Titel von Folie 2 kürzer\" sagst, bleibt alles andere an dieser Folie unangetastet — Inhalt, Notizen, Hintergrund. Du musst nie die ganze Folie neu beschreiben, nur weil du eine Kleinigkeit ändern willst. Welche Änderungen möglich sind, stammt direkt aus dem Programmcode. Kommt eine neue Fähigkeit dazu, meldet sich die Doku-Prüfung automatisch, bis sie hier mit einem Beispielsatz beschrieben ist."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Sites",
    "anchor": "",
    "category": "Features",
    "text": "Mit Sites baust du dir eine eigene Website für deine Kandidatur, dein Mandat oder dein Amt. Pro Konto gibt es eine Website. Du beschreibst kurz, worum es geht, die KI schlägt eine fertige Seite vor, und du passt sie im Editor an."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Adresse",
    "anchor": "#adresse",
    "category": "Features",
    "text": "Deine Website erscheint unter grsites.de/ . Den Namen wählst du beim Erstellen; in den Einstellungen kannst du ihn bis zum ersten Veröffentlichen noch ändern, danach nicht mehr. In der Testphase lautet die Adresse beta.grsites.de/ ."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Bearbeiten",
    "anchor": "#bearbeiten",
    "category": "Features",
    "text": "Der Editor zeigt links deine Einstellungen und rechts eine Live-Vorschau. Ein Klick auf einen Teil der Vorschau öffnet direkt das passende Feld. Du kannst unter anderem: eine Farbvariante wählen, Abschnitte aus- und einblenden, bei Bildern den Bildausschnitt über einen Fokuspunkt festlegen, die Angaben für das Impressum eintragen. Deine Änderungen sind zunächst nur ein Entwurf. Die veröffentlichte Website ändert sich erst, wenn du Änderungen veröffentlichen wählst. Der Editor zeigt dir, ob die Website „Nicht veröffentlicht“, „Website veröffentlicht“ oder „Änderungen nicht veröffentlicht“ ist."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Deutschland und Österreich",
    "anchor": "#deutschland-und-österreich",
    "category": "Features",
    "text": "Sites gilt für beide Länder. Das Impressum richtet sich nach dem Land deines Kontos, und die Texte sind entsprechend formuliert: Wer sich mit einem österreichischen Konto anmeldet, bekommt das österreichische Impressum, sonst das deutsche. Auch der Fuß der Website nennt die Partei passend zum Land, und der Link zur Mitgliedschaft führt zur jeweiligen Seite von Die Grünen in Deutschland bzw. Österreich. Prüfe in beiden Fällen, ob alles zu deiner Situation passt."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Impressum und Datenschutz",
    "anchor": "#impressum-und-datenschutz",
    "category": "Features",
    "text": "Für Impressum und Datenschutzerklärung legt Sites Vorlagen an. Die Pflichtangaben trägst du selbst ein, denn du bist für dein Impressum verantwortlich. Die Vorlagen sind keine Rechtsberatung; prüfe sie vor dem Veröffentlichen sorgfältig. Fehlen Angaben, weist dich der Editor darauf hin."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Melden",
    "anchor": "#melden",
    "category": "Features",
    "text": "Wer auf einer Website einen Verstoß sieht, kann ihn melden. In der Testphase geschieht das über einen Melde-Link per E-Mail."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Testphase",
    "anchor": "#testphase",
    "category": "Features",
    "text": "Solange Sites in der Testphase ist, sind alle Websites mit noindex markiert: Suchmaschinen sollen sie nicht in ihre Ergebnisse aufnehmen."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Veröffentlichen, zurückziehen, löschen",
    "anchor": "#veröffentlichen-zurückziehen-löschen",
    "category": "Features",
    "text": "Veröffentlichen: Beim ersten Mal geht die Website damit online; später übernimmst du mit Änderungen veröffentlichen neue Änderungen. Veröffentlichung zurückziehen: Die Website ist nicht mehr öffentlich erreichbar, dein Entwurf bleibt erhalten. Löschen: Die Website ist sofort offline und liegt 30 Tage im Papierkorb. Stellst du sie wieder her, kommt sie als unveröffentlichter Entwurf zurück."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Website erstellen",
    "anchor": "#website-erstellen",
    "category": "Features",
    "text": "Beim ersten Öffnen von Sites wählst du, wie du startest: Aus einer kurzen Beschreibung: Du schreibst, wer du bist und wofür du antrittst; die KI erstellt daraus die Website. Aus einem Flyer: Du lädst deinen Flyer als PDF hoch (höchstens 20 MB und 100 Seiten); die KI liest ihn aus und übernimmt Inhalte und Themen. Beides setzt die Einwilligung zur KI-Nutzung voraus, weil dein Text oder Flyer an einen KI-Anbieter geht. Prüfe den Entwurf anschließend, KI-Texte können Fehler enthalten."
  },
  {
    "url": "/docs/features/texte-dokumente/sites",
    "pageTitle": "Sites",
    "heading": "Wer Sites nutzen kann",
    "anchor": "#wer-sites-nutzen-kann",
    "category": "Features",
    "text": "Sites ist in der Testphase nur für Konten verfügbar, die eine Instanz-Admin freigeschaltet hat, sowie für Instanz-Admins selbst. Ohne Freischaltung siehst du Sites nirgends im Grünerator. Wenn du es ausprobieren möchtest, melde dich beim Support."
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "pageTitle": "Tabellen",
    "heading": "Tabellen",
    "anchor": "",
    "category": "Features",
    "text": "Eine Grünerator-Tabelle ist eine vollwertige Kalkulationstabelle: Formeln, Filter, Sortierung, Auswahllisten, bedingte Formatierung. Du legst sie über Leere Tabelle auf der Office-Startseite an — oder du lässt sie dir im Chat gleich mit Inhalt erzeugen."
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "pageTitle": "Tabellen",
    "heading": "Bestehende Dateien importieren",
    "anchor": "#bestehende-dateien-importieren",
    "category": "Features",
    "text": "Über Tabelle importieren kannst du vorhandene Dateien hochladen. Unterstützt sind , bis pro Datei. Die Umwandlung passiert vollständig in deinem Browser — die Datei wird dafür nicht an einen Server geschickt. Aus dem Import entsteht eine neue Grünerator-Tabelle. Die Ursprungsdatei bleibt unberührt."
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "pageTitle": "Tabellen",
    "heading": "Eine Tabelle mit Inhalt entstehen lassen",
    "anchor": "#eine-tabelle-mit-inhalt-entstehen-lassen",
    "category": "Features",
    "text": "Der schnellste Weg zu einer gefüllten Tabelle führt über den Chat, nicht über das leere Blatt: „Erstell mir eine Tabelle mit allen Ortsverbänden im Kreis, je einer Spalte für Ansprechperson, E-Mail und Mitgliederzahl.\" Daraus entsteht eine fertige Tabelle, die du danach ganz normal weiterbearbeitest. Genauso funktioniert es im Anschluss an eine Recherche: „Mach mir daraus eine Tabelle\" nimmt die Ergebnisse des vorherigen Schritts als Grundlage."
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "pageTitle": "Tabellen",
    "heading": "Exportieren",
    "anchor": "#exportieren",
    "category": "Features",
    "text": "Über das Menü lädst du die Tabelle als .xlsx herunter. Dabei gilt eine Einschränkung, die du kennen solltest: Farben, Schriftschnitte, bedingte Formatierung und Auswahllisten gehen beim Export verloren. Die Zahlen und Formeln kommen vollständig in Excel an, das Aussehen musst du dort neu setzen. Wenn das Aussehen zählt, teile stattdessen die Grünerator-Tabelle selbst per Link — dort bleibt alles erhalten."
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "pageTitle": "Tabellen",
    "heading": "Ordnung in großen Tabellen",
    "anchor": "#ordnung-in-großen-tabellen",
    "category": "Features",
    "text": "Filter blenden Zeilen aus, ohne sie zu löschen — praktisch, um nur einen Ortsverband anzusehen. Sortieren bringt einen Bereich in Reihenfolge, etwa nach Datum oder Betrag. Auswahllisten legen fest, was in einer Spalte stehen darf. Statt frei getippter Status-Wörter gibt es dann ein Klappmenü mit „offen\", „in Arbeit\", „erledigt\" — das hält die Spalte auswertbar. Bedingte Formatierung färbt Zellen automatisch nach einer Regel. Die Farbe folgt dem Wert und aktualisiert sich mit, wenn sich die Zahl ändert. Kommentare und Notizen hängen an einzelnen Zellen, für Rückfragen an Mitschreibende."
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "pageTitle": "Tabellen",
    "heading": "Rechnen",
    "anchor": "#rechnen",
    "category": "Features",
    "text": "Formeln funktionieren wie gewohnt — =SUMME(B2:B20), =MITTELWERT(C:C) — und lassen sich auch diktieren: „Rechne in D2 die Summe der Spalte B\". Wichtig ist der Unterschied zwischen Wert und Darstellung: Eine Zahl als Euro-Betrag zu formatieren ändert nur, wie sie aussieht. Der gespeicherte Wert bleibt gleich, und Rechnungen darauf stimmen weiterhin. Tabellen wandeln „01067\" gern in die Zahl 1067 um und „2-2\" in ein Datum. Sag beim Eintragen dazu, dass es Text bleiben soll: „Trag die Postleitzahlen als Text ein.\" Dann bleiben führende Nullen erhalten."
  },
  {
    "url": "/docs/features/texte-dokumente/tabellen",
    "pageTitle": "Tabellen",
    "heading": "Was der Grünerator in der Tabelle ändern kann",
    "anchor": "#was-der-grünerator-in-der-tabelle-ändern-kann",
    "category": "Features",
    "text": "Schreib in der Chat-Seitenleiste, was passieren soll. Du musst keine Fachbegriffe treffen — die Beispielsätze unten zeigen die Formulierungen, die zuverlässig funktionieren. Pro Auftrag führt der Grünerator bis zu Änderungen aus; größere Umbauten teilst du besser auf. Änderungen des Grünerators landen im normalen Rückgängig-Verlauf. Ein Strg + Z (bzw. Cmd + Z ) nimmt sie zurück wie eine eigene Eingabe. Welche Änderungen möglich sind, stammt direkt aus dem Programmcode. Kommt eine neue Fähigkeit dazu, meldet sich die Doku-Prüfung automatisch, bis sie hier mit einem Beispielsatz beschrieben ist — und was abgeschaltet wurde, verschwindet von selbst aus der Liste."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Notebooks",
    "anchor": "",
    "category": "Features",
    "text": "Ein Notebook bündelt Dokumente zu einem Thema und macht ihren Inhalt im Grünerator durchsuchbar. Wie du dein erstes anlegst, steht im Guide Eigenes Notebook erstellen. Diese Seite beschreibt alles, was danach kommt: die weiteren Quellarten, das Teilen und Veröffentlichen, die Verwaltung."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Auf „Öffentlich\" listen",
    "anchor": "#auf-öffentlich-listen",
    "category": "Features",
    "text": "Im Modus „Mit Anmeldung\" kannst du zusätzlich den Schalter „Auf ‚Öffentlich' listen\" aktivieren. Dann erscheint dein Notebook für andere im Marktplatz unter Notebooks: Dort können sie es finden, liken, kommentieren und merken. Was du dort gemerkt hast, steht auf der Wissen-Seite hinter der Kachel „Meine Notebooks\". Du kannst ein eigenes Notebook auch im Marktplatz über das Plus (Element hinzufügen) öffentlich machen. Sobald du den Schalter aktivierst, musst du eine der beiden Aussagen bestätigen: „Ich besitze die Daten\" — … oder habe die Rechte zur Veröffentlichung; z.&nbsp;B. eigene Texte, Beschlüsse deines Verbands, Material, das du selbst veröffentlichen darfst. „Daten sind öffentlich verfügbar\" — z.&nbsp;B. offizielle Dokumente, Pressemitteilungen, frei zugängliche Veröffentlichungen. Ohne diese Bestätigung lässt sich das Notebook nicht listen. Hintergrund: Damit stellen wir sicher, dass nur Inhalte mit klarer Rechtelage veröffentlicht werden. Wenn du dir bei den Rechten unsicher bist, lass das Notebook privat — du kannst die Sichtbarkeit jederzeit später ändern."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Docs importieren",
    "anchor": "#docs-importieren",
    "category": "Features",
    "text": "Über die Kachel „Aus Docs importieren\" verknüpfst du eigene Docs als Quelle — sie werden beim Import in durchsuchbaren Text umgewandelt und lassen sich später per Sync aktualisieren."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Eine Website einlesen",
    "anchor": "#eine-website-einlesen",
    "category": "Features",
    "text": "Über die Kachel „Von einer Website\" bindest du die Inhalte einer WordPress-Website ein — etwa die Seite deines Kreis- oder Landesverbands. Du gibst die Adresse ein, der Grünerator sieht nach, welche Beiträge und Seiten es dort gibt, und du wählst aus, was ins Notebook soll. Rubriken lassen sich dabei gezielt an- und abwählen, statt alles auf einmal zu übernehmen. Der Import setzt voraus, dass die Website mit WordPress läuft und ihre Inhalte maschinenlesbar bereitstellt. Bei anderen Systemen bleibt der Weg über heruntergeladene Dateien. Websites, die du einmal hinterlegt hast, merkt sich dein Konto — du kannst sie später für weitere Notebooks wiederverwenden, ohne die Adresse erneut einzutragen."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Häufige Fragen",
    "anchor": "#häufige-fragen",
    "category": "Features",
    "text": "Wo schalte ich ein Notebook öffentlich? Nicht mehr in der Erstellung. Öffne das Notebook über Bearbeiten und klicke oben rechts auf „Teilen\". Wähle im Dialog die Sichtbarkeit „Mit Anmeldung\" und aktiviere „Auf ‚Öffentlich' listen\", damit es im Marktplatz unter Notebooks auffindbar wird. Alternativ im Marktplatz über das Plus → Notebook. Was passiert mit Dokumenten, wenn ich ein Notebook lösche? Die Dokumente bleiben in deiner persönlichen Dokumenten-Bibliothek erhalten — nur die Sammlung wird gelöscht. Kann ich dasselbe Dokument in mehrere Notebooks aufnehmen? Ja. Beim Bearbeiten eines Notebooks kannst du beliebige Dokumente aus deiner Bibliothek auswählen. Wie lange dauert die Indexierung? Bei Text-PDFs und reinen Textdateien meist nur Sekunden. Eingescannte PDFs (mit OCR) und sehr große Dateien können einige Minuten brauchen. Das Notebook ist trotzdem sofort nutzbar — neue Dokumente erscheinen in den Antworten, sobald die Indexierung abgeschlossen ist. Mein Dokument wird nicht akzeptiert. Prüfe die Dateiendung (PDF, DOCX, PPTX, TXT, MD, CSV, XLSX, XLS, ODS, PNG, JPG, AVIF) und die Dateigröße (max. 50 MB)."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Häufige Fragen",
    "anchor": "#häufige-fragen",
    "category": "Features",
    "text": "Andere Formate — darunter .doc, .odt und .rtf — musst du vorher als PDF oder DOCX speichern. Ein Dokument ist rot als „Nicht durchsuchbar\" markiert. Dann ließ sich beim Verarbeiten kein Text daraus gewinnen; der Grund steht in der Zeile. Häufigster Fall ist eine leere oder beschädigte Datei. Das Dokument bleibt im Notebook, taucht aber in keiner Antwort auf — entferne es und lade es in einem anderen Format erneut hoch."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Quellen jenseits des Uploads",
    "anchor": "#quellen-jenseits-des-uploads",
    "category": "Features",
    "text": "Neben hochgeladenen Dateien kennt der Editor drei weitere Quellarten. Alle drei tragen ein „Experimentell\"-Badge: sie funktionieren, aber die Sync-Logik kann sich noch ändern."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Teilen und veröffentlichen",
    "anchor": "#teilen-und-veröffentlichen",
    "category": "Features",
    "text": "Sichtbarkeit und Veröffentlichung sind aus der Erstellung herausgelöst. Der Einstieg ist der „Teilen\"-Button: Öffne dein Notebook über Bearbeiten, dann findest du oben rechts — neben „Alle Quellen aktualisieren\" — den Button „Teilen\". Er ist nur für die Eigentümer*in sichtbar und öffnet den Dialog „Notebook teilen\", in dem du die gesamte Sichtbarkeit steuerst. (Das „Teilen\"-Untermenü im Drei-Punkte-Menü der Notebook-Übersicht ist davon getrennt: Es bietet nur „Link kopieren\" und das direkte Hinzufügen zu einem Projekt, aber nicht die Sichtbarkeits- und Veröffentlichungseinstellungen.) Im Dialog „Notebook teilen\" stellst du die Sichtbarkeit ein: „Privat — nur ich\" — Standard. Nur du siehst das Notebook. „Mit Projekten geteilt\" — sichtbar für ausgewählte Projekte. Du fügst Projekte hinzu und legst unter „Wer darf bearbeiten?\" fest, wer Änderungen vornehmen darf („Nur ich\" / „Admins der geteilten Projekte\" / „Alle Mitglieder der geteilten Projekte\"). „Mit Anmeldung — alle eingeloggten Nutzer*innen\" — sichtbar für alle eingeloggten Nutzer*innen aus deinem Land."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Verwalten",
    "anchor": "#verwalten",
    "category": "Features",
    "text": "Unter Projekte → Deine Notebooks findest du eigene und mit dir geteilte Notebooks. Geteilte Notebooks kannst du auch über @ im Chat auswählen. Projektchats können die im Projekt geteilten Notebooks automatisch berücksichtigen. Die Wissen-Seite bietet weiterhin Meine Notebooks, darunter auch im Marktplatz gemerkte Notebooks. Ein Klick auf die Karte öffnet die Notebook-Detailseite, von der aus du chatten und durchsuchen kannst. Über das Drei-Punkte-Menü der Karte erreichst du weitere Aktionen: Bearbeiten — öffnet wieder den Editor (Quellen, Details, Labels, Wolke, Docs). Auf der Bearbeiten-Seite kannst du Name und Beschreibung auch direkt im Kopfbereich ändern und alle Quellen per „Alle Quellen aktualisieren\" neu synchronisieren. Teilen — Untermenü mit „Link kopieren\" und — falls du in Projekten bist — Optionen, das Notebook direkt zu einem Projekt hinzuzufügen. Die volle Sichtbarkeitssteuerung liegt dagegen im „Teilen\"-Button auf der Bearbeiten-Seite (siehe oben). Löschen — entfernt das Notebook unwiderruflich. Wichtig: Die enthaltenen Dokumente bleiben in deiner persönlichen Bibliothek erhalten und können in andere Notebooks aufgenommen werden."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Verwandte Themen",
    "anchor": "#verwandte-themen",
    "category": "Features",
    "text": "Wolke einbinden — Voraussetzung, um Wolke-Ordner an Notebooks zu hängen. Deine Daten im Grünerator — Hintergrund zu Notebooks für Landesverbände und Abgeordnetenbüros."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Welche Dateien hineinpassen",
    "anchor": "#welche-dateien-hineinpassen",
    "category": "Features",
    "text": "Unterstützt werden PDF, DOCX, PPTX, TXT, MD und Tabellen (CSV, XLSX, XLS, ODS, bis 20.000 Zeilen, ausgeblendete Blätter bleiben außen vor) sowie Bilder (PNG, JPG, AVIF, die per Texterkennung gelesen werden) — bis zu 1.000 Dokumente pro Notebook und maximal 50 MB pro Datei. Ältere Office-Formate — .doc, .odt und .rtf — kann der Grünerator nicht lesen und nimmt sie deshalb gar nicht erst an. Öffne solche Dateien einmal in Word oder LibreOffice und speichere sie als PDF oder DOCX. Dateien in einem nicht unterstützten Format oder über 50 MB kommen gar nicht erst in die Vorschau — egal ob du sie über den Dateidialog auswählst oder per Drag & Drop ablegst. Unter der Kachel steht dann, welche Datei aus welchem Grund nicht übernommen wurde. Scheitert ein Dokument später doch noch bei der Verarbeitung — etwa ein PDF ohne erkennbaren Text —, bleibt es in der Dokumentenliste stehen und ist rot als „Nicht durchsuchbar\" markiert, mit dem Grund daneben. Über den Hinweis oberhalb der Liste entfernst du alle betroffenen Dokumente auf einmal."
  },
  {
    "url": "/docs/features/wissen-projekte/notebooks",
    "pageTitle": "Notebooks",
    "heading": "Wolke-Ordner anbinden",
    "anchor": "#wolke-ordner-anbinden",
    "category": "Features",
    "text": "Wenn du bereits einen Freigabe-Link aus der Grünen Wolke eingerichtet hast, hängst du über die Kachel „Aus der Wolke verbinden\" einen Cloud-Ordner an dein Notebook. Dokumente daraus werden automatisch importiert und mit der Wolke synchronisiert. Nach der Auswahl einer Verbindung öffnet sich ein Ordner-Browser: Du hängst entweder die ganze Freigabe an oder gezielt einen Unterordner daraus — praktisch, wenn nur ein Teil der Freigabe ins Notebook gehört. Mehrere Ordner derselben Freigabe lassen sich nebeneinander anbinden. Jede Ordner-Karte hat außerdem einen Schalter „Unterordner einbeziehen\": standardmäßig aus, dann wird nur die oberste Ebene importiert; eingeschaltet zieht der Sync auch alles aus den Unterordnern mit. Schlägt beim Sync eine Datei fehl, wird sie samt Grund benannt statt stillschweigend übersprungen. Mehr zur Einrichtung des Wolke-Links: → Wolke einbinden."
  },
  {
    "url": "/docs/features/wissen-projekte/papierkorb",
    "pageTitle": "Papierkorb",
    "heading": "Papierkorb",
    "anchor": "",
    "category": "Features",
    "text": "Was du im Grünerator löschst, ist nicht sofort weg: Es liegt zunächst 30 Tage im Papierkorb. Bis dahin kannst du es wiederherstellen; danach wird es endgültig gelöscht. Du erreichst den Papierkorb über dein Konto-Menü unten in der Seitenleiste (Papierkorb), über Zuletzt auf der Startseite oder in den Einstellungen."
  },
  {
    "url": "/docs/features/wissen-projekte/papierkorb",
    "pageTitle": "Papierkorb",
    "heading": "Im Papierkorb",
    "anchor": "#im-papierkorb",
    "category": "Features",
    "text": "Wiederherstellen legt den Inhalt wieder an seinen alten Platz. Endgültig löschen entfernt ihn sofort und ohne Rückweg. Papierkorb leeren löscht alles darin endgültig. Jede Zeile zeigt, wann der Inhalt endgültig gelöscht wird. Über den Filter grenzt du die Liste auf eine Art ein, etwa Dokumente, Chats, Notebooks oder Medien. Solange ein Inhalt im Papierkorb liegt, ist er für alle anderen unsichtbar: Er taucht in keiner Liste und keiner Suche auf, und öffentliche Links darauf funktionieren nicht mehr. Nach dem Wiederherstellen gilt alles wieder wie vorher."
  },
  {
    "url": "/docs/features/wissen-projekte/papierkorb",
    "pageTitle": "Papierkorb",
    "heading": "Rückgängig direkt nach dem Löschen",
    "anchor": "#rückgängig-direkt-nach-dem-löschen",
    "category": "Features",
    "text": "Nach dem Löschen erscheint kurz eine Meldung „… wurde in den Papierkorb verschoben.\" mit der Schaltfläche Rückgängig. Ein Klick darauf holt den Inhalt sofort zurück — der Umweg über den Papierkorb ist dann nicht nötig."
  },
  {
    "url": "/docs/features/wissen-projekte/papierkorb",
    "pageTitle": "Papierkorb",
    "heading": "Was nicht im Papierkorb landet",
    "anchor": "#was-nicht-im-papierkorb-landet",
    "category": "Features",
    "text": "Leere Chats ohne eine einzige Nachricht werden sofort gelöscht — es gibt nichts wiederherzustellen. Der Chat an einem Dokument wird beim Löschen sofort geleert. Geschützt ist hier das Dokument selbst: Löschst du das Dokument, landet es im Papierkorb."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Projekte",
    "anchor": "",
    "category": "Features",
    "text": "In einem Projekt sammelst du, was zu einer Aufgabe gehört. Die Klima-AG kann zum Beispiel ihre Beschlüsse hinterlegen, Einladungen nach einem gemeinsamen Rezept schreiben und Entwürfe im Austausch besprechen. Du kannst ein Projekt erst allein nutzen und später Menschen einladen."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Entscheiden, wer den Chat sieht",
    "anchor": "#entscheiden-wer-den-chat-sieht",
    "category": "Features",
    "text": "Unter dem Eingabefeld ist Im Projekt teilen beim Start eingeschaltet. So können die Projektmitglieder den Chat öffnen und darin weiterschreiben. Schalte die Freigabe vor dem Senden aus, wenn du den Entwurf zunächst für dich behalten willst. Dein privater Projektchat kann weiterhin Projektwissen verwenden. Geteilt: Privat:"
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Ergebnisse im Projekt ablegen",
    "anchor": "#ergebnisse-im-projekt-ablegen",
    "category": "Features",
    "text": "Bitte im geteilten Projektchat zum Beispiel „Lege die Einladung als Doc an“. Das erstellte Doc erscheint im Chat und im Projekt. Im Beispiel steht die Einladung danach unter Dateien. Für Aufgaben kannst du fragen „Welche offenen Karten gibt es auf unseren Boards?“. Der Projektchat sucht dann in den offenen Aufgaben der Projekt-Boards."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Im Projekt chatten",
    "anchor": "#im-projekt-chatten",
    "category": "Features",
    "text": "Öffne dein Projekt und schreibe unter Neuen Chat im Projekt starten. Die Projektanweisungen laufen mit. Der Chat kann durchsuchbare Projektdateien und geteilte Notebooks berücksichtigen. Für passende Schreibaufträge stehen die Rezepte des Projekts bereit."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Mit Projektwissen arbeiten",
    "anchor": "#mit-projektwissen-arbeiten",
    "category": "Features",
    "text": "Die Klima-AG hat ihre Beschlüsse als Notebook geteilt und ein Rezept für Einladungen hinterlegt. Eine mögliche Anfrage lautet: Fasse die Beschlüsse aus unserem Notebook „Klima-AG – Beschlüsse“ zusammen und entwirf daraus eine Einladung zum nächsten Treffen. Nenne die Quellen für die Beschlüsse. Du kannst das Notebook auch über @ und die Datei oder den gespeicherten Text über @docs („Dokument einfügen“) auswählen. Geteilte Notebooks findest du unter Notebooks → aus deinen Projekten. Bei einer fehlenden Quelle zeigt dir der Abschnitt Dateien, ob eine Datei bereits durchsuchbar ist. Wenn ein bestimmtes Rezept gelten soll, wähle es ausdrücklich per @. In einem Projekt mit eingestelltem Landesverband kannst du auch dessen Rezepte und Wissensdatenbank verwenden."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Was du unter Projekte findest",
    "anchor": "#was-du-unter-projekte-findest",
    "category": "Features",
    "text": "Öffne Projekte in der Seitenleiste oder gehe zu gruenerator.eu/projekte. Unter Zuletzt findest du bereits genutzte Projekte und Notebooks. Darunter stehen Deine Projekte, Deine Notebooks und Deine Rezepte. Über das Feld oben kannst du ein Projekt suchen oder anlegen."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Was in einem Projekt liegt",
    "anchor": "#was-in-einem-projekt-liegt",
    "category": "Features",
    "text": "Chats startest du direkt auf der Projektseite. Unter Bisherige Chats öffnest du ein Gespräch erneut. Anweisungen geben den Chats im Projekt gemeinsame Vorgaben. Projekt-Admins können sie anpassen. Notebooks zeigt die Notebooks, die im Projekt geteilt sind. Chats im Projekt suchen darin. Dateien enthält alles andere, was Chats im Projekt nutzen können, zum Beispiel hochgeladene Dateien, Texte und Docs. Die Anzeige durchsuchbar hilft dir zu sehen, was der Chat bereits durchsuchen kann. Rezepte sind Schreibanleitungen für wiederkehrende Textsorten. Teile ein vorhandenes Rezept über Hinzufügen oder lege ein neues direkt im Abschnitt Rezepte an. Bei einem Projekt mit eingestelltem Landesverband erscheinen dort auch seine Rezepte. Austausch ist der Ort für Beiträge und Kommentare. Er erscheint, sobald weitere Personen im Projekt sind oder es dort bereits etwas zu besprechen gibt. Geplant führt die wiederkehrenden Aufgaben auf, die dem Projekt zugeordnet sind."
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Features",
    "text": "Ein Projekt erstellen und andere einladen Dateien hinzufügen Ein eigenes Rezept erstellen Landesverband-Rezepte"
  },
  {
    "url": "/docs/features/wissen-projekte/projekte",
    "pageTitle": "Projekte",
    "heading": "Wer Zugriff hat",
    "anchor": "#wer-zugriff-hat",
    "category": "Features",
    "text": "Projekt-Admins können im Menü Projektoptionen einladen, Mitglieder verwalten und das Projekt archivieren. Mitglieder können Dateien und Notebooks hinzufügen. Eine Freigabe aus dem Projekt entfernen dürfen Projekt-Admins sowie die Person, die den Inhalt geteilt hat. Schreibrechte hängen vom Inhalt und seiner Freigabe ab. Admins können ein Projekt zur Aufnahme weiterer Mitglieder unter Öffentliche Projekte sichtbar machen. Interessierte stellen dort eine Beitrittsanfrage. Das System-Projekt Grünerator hat eigene Regeln: Instanz-Admins teilen Inhalte und schreiben Beiträge, Mitglieder können kommentieren. Archivierte Projekte findest du auf der Projektübersicht unter Archiviert. Während ein Projekt archiviert ist, kannst du seine Inhalte lesen. Wiederkehrende Aufgaben pausieren bis zur Wiederherstellung."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Wie erstelle ich KI-Bilder?",
    "anchor": "",
    "category": "Guides",
    "text": "Am Ende hast du ein eigenes KI-Bild als Datei oder eine Grundlage für ein Sharepic. Du brauchst keine Bildbearbeitungskenntnisse; entscheidend ist eine gute Beschreibung."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Ausgabe",
    "anchor": "#ausgabe",
    "category": "Guides",
    "text": "Herunterladen: Der Button oben rechts speichert die gerade ausgewählte Version als Bilddatei. Im Editor öffnen: Öffnet die ausgewählte Version im Studio-Canvas, etwa um daraus ein Sharepic mit Text und Gestaltungselementen zu machen. Neu starten: Das Pfeil-Symbol oben rechts löscht alle Versionen und führt zurück ins Studio."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Bild bearbeiten",
    "anchor": "#bild-bearbeiten",
    "category": "Guides",
    "text": "Sobald ein Bild da ist, bearbeitet jede Nachricht im Chat dieses Bild: Schreibe nur die gewünschte Änderung in das Feld, zum Beispiel: „Entferne die Autos im Vordergrund und ergänze einen Zebrastreifen.“ Falls sich die KI an einem anderen Bild orientieren soll, hänge es über das Bild-Symbol neben dem Pfeil als Referenzbild an. Schicke die Anweisung mit dem Pfeil ab. Das Original bleibt erhalten; die Änderung erscheint im Chat und als neue Version in der Vorschau. Möchtest du eine ältere Version anders weiterbearbeiten, wählst du zuerst ihr Vorschaubild in der Versionsleiste unter der Vorschau und gibst dann die neue Anweisung ein. So entsteht ein neuer Zweig, ohne spätere Versionen zu löschen. Du kannst statt eines KI-Bildes auch ein eigenes Foto bearbeiten: Klicke im Studio links im Eingabefeld auf das Plus-Symbol (Importieren), wähle Foto hochladen … (JPEG, PNG oder WebP, bis 10 MB) und schreibe, was sich ändern soll. Mit Foto bedeutet Bild Bearbeiten statt Neuerstellen; das Foto öffnet sich im Bild-Editor und wird nach deiner Anweisung verändert. Der Bild-Editor hat keine eigene Startseite: Jedes neue Bild beginnt im Studio. Danach funktioniert das Bearbeiten genauso."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Damit die Bilder glaubwürdig werden",
    "anchor": "#damit-die-bilder-glaubwürdig-werden",
    "category": "Guides",
    "text": "Beschreibe, was zu sehen sein soll — nicht nur das Thema. Wer ist im Bild? Wo spielt es? Welche Tageszeit, Perspektive und Stimmung soll es haben? Nenne Stil und Format im Text. „Illustration, Querformat“ oder „Story im Hochformat“ reicht. Keine falschen Tatsachenbilder. Ein KI-Bild darf nicht den Eindruck erwecken, es dokumentiere ein reales Ereignis, eine echte Person oder einen tatsächlichen Zustand, wenn das nicht stimmt. Prüfe Rechte und Privatsphäre. Lade nur Bilder hoch, die du verwenden darfst. Bei bearbeiteten Fotos brauchst du insbesondere die Rechte am Ausgangsbild und solltest abgebildete Personen nicht täuschend echt verändern."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Einzelne Elemente gezielt ändern (Expertenmodus)",
    "anchor": "#einzelne-elemente-gezielt-ändern-expertenmodus",
    "category": "Guides",
    "text": "Manchmal soll nur ein Ding im Bild anders werden: ein Sonnenschirm weg, ein E-Scooter durch ein Lastenrad ersetzt. Dafür gibt es oben rechts den Expertenmodus (experimentell). Klicke auf Expertenmodus. Die KI erkennt die Elemente des Bildes und legt um jedes einen dezenten Rahmen. Fährst du mit der Maus darüber, erscheint sein Name, etwa „Sonnenschirm 2“. Klicke auf das Element, das sich ändern soll. Daneben öffnet sich ein kleines Menü. Schreibe unter Ersetzen durch …, was stattdessen dort sein soll, oder klicke auf Entfernen. Ziehst du den Rahmen, wandert das Element an die neue Stelle; der Punkt unten rechts ändert die Größe. Rückgängig setzt das Element zurück. Mit + in der Leiste unter dem Bild fügst du ein neues Element hinzu und beschreibst, was dort entstehen soll. Klicke auf Anwenden. Die Änderungen erscheinen im Chat, zum Beispiel „E-Scooter → ein Lastenrad mit grünem Rahmen“, und als neue Version. Die Erkennung startet erst, wenn du den Expertenmodus zum ersten Mal einschaltest, und dauert je nach Bild bis zu einer halben Minute. Danach wird jede neue Version im Hintergrund erkannt."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Einzelne Elemente gezielt ändern (Expertenmodus)",
    "anchor": "#einzelne-elemente-gezielt-ändern-expertenmodus",
    "category": "Guides",
    "text": "Schreibst du im Expertenmodus eine Nachricht in den Chat, nimmt sie die geänderten Rahmen mit. Auf dem Handy wechselt die Ansicht beim Einschalten in die Vorschau."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Format und Größe einstellen",
    "anchor": "#format-und-größe-einstellen",
    "category": "Guides",
    "text": "Beim Erstellen wählt die KI das Format aus deinem Text (Standard 4:5). Das Studio verwendet dafür diese Größen: 4:5: 1088 × 1360 Pixel 1:1: 1216 × 1216 Pixel 4:3: 1408 × 1056 Pixel 3:4: 1056 × 1408 Pixel 16:9: 1792 × 1008 Pixel 9:16: 1008 × 1792 Pixel Brauchst du ein anderes Format, nenne es in einer neuen Beschreibung im Studio."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Studio öffnen. Öffne im Bereich Arbeiten das Studio. Dort gibt es ein einziges Eingabefeld, in dem du nur tippst, was du brauchst. Schreibe dabei „Bild“, „Foto“ oder „Illustration“, dann erkennt Auto rechts im Feld ein KI-Bild („Auto · KI-Bild“). Du kannst den Modus auch selbst auf Bild stellen. Bild konkret beschreiben. Du nennst Motiv, Ort, Perspektive, Licht und Stimmung. Zum Beispiel: „Eine schöne Stadt“ ist zu allgemein. „Geschützte Radwege“, die Tageszeit und der dokumentarische Stil geben dem Bild dagegen eine klare Richtung. Stil und Format im Text nennen. Du wählst beides nicht mehr aus, die KI liest es aus deiner Beschreibung. Ohne Hinweis entsteht ein realistisches Foto im Format 4:5. „Aquarell“, „Zeichnung“ oder „Comic“ ergeben eine Illustration, „Banner“ oder „Titelbild“ ein breites Bild (16:9), „Story“ ein schmales (9:16), „Profilbild“ ein quadratisches (1:1). Ein genanntes Seitenverhältnis gilt immer. Eigenes Foto verändern: Klicke links im Feld auf das Plus-Symbol (Importieren), wähle Foto hochladen … (JPEG, PNG oder WebP, bis 10 MB) und beschreibe die Änderung. Im Modus Bild wird dann dieses Foto bearbeitet statt ein neues Bild erzeugt. Absenden."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Drücke Enter oder klicke auf den lila Pfeil. Das Bild entsteht im Bild-Editor, der sich in einem neuen Tab öffnet: links der Chat mit deinen Anweisungen, rechts die Vorschau. Solange das Bild entsteht, zeigt die Vorschau eine Platzhalter-Karte. Auf dem Handy wechselst du über die Reiter Chat und Vorschau. Kennzeichnung. Jedes Bild aus dem Bild-Editor trägt sichtbar „KI-Generiert mit dem Grünerator“; die maschinenlesbare Kennzeichnung steht zusätzlich in den Metadaten. Ergebnis prüfen. Prüfe anschließend Format und Kennzeichnung sowie Menschen, Gegenstände, Schilder und die politische Aussage: KI-Bilder können überzeugend wirken und trotzdem falsche oder unplausible Details enthalten."
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie erstelle ich ein Sharepic? — mit einer Vorlage, im Studio oder direkt im Chat starten Kennzeichnungs-Guide — Kennzeichnung von KI-Bildern und -Videos Bildnachweise & Lizenzen — Quellen und Lizenzen der Icons und Illustrationen im Canvas"
  },
  {
    "url": "/docs/guides/bilder-videos/ki-bilder-erstellen",
    "pageTitle": "Wie erstelle ich KI-Bilder?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Das Bild trifft die Idee nicht? Formuliere die Beschreibung konkreter und ändere nur einen Aspekt pro neuer Variante. So erkennst du, welche Anweisung wirkt. Eine Änderung geht zu weit? Wähle in der Versionsleiste wieder die passende frühere Version und arbeite von dort weiter. Das Ergebnis soll ein Social-Media-Motiv werden? Öffne es mit „Im Editor öffnen“ und ergänze dort Überschrift, Absender und weitere Gestaltung."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Wie erstelle ich ein Sharepic?",
    "anchor": "",
    "category": "Guides",
    "text": "Am Ende hast du ein fertiges Sharepic oder Karussell im Grünen-Design. Du kannst mit einer Vorlage beginnen, deinen Text im Studio eingeben oder das Sharepic direkt im Chat anfordern. Du möchtest zuerst sehen, was möglich ist? Unter Sharepics: alle Varianten auf einen Blick findest du sämtliche Formen und Gestaltungsmöglichkeiten für Deutschland und Österreich."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Beispiele für gute Eingaben",
    "anchor": "#beispiele-für-gute-eingaben",
    "category": "Guides",
    "text": "Sag möglichst konkret, welche Form, Zielgruppe, Kernaussage und Handlungsaufforderung du brauchst. Bei Zahlen oder Diagrammen gehören Quelle und Zeitraum in die Eingabe."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Direkt im Chat erstellen",
    "anchor": "#direkt-im-chat-erstellen",
    "category": "Guides",
    "text": "Schreibe im normalen Chat zum Beispiel: „Erstelle dazu ein Sharepic“ oder „Mach daraus ein Karussell mit drei Slides“. Der Grünerator erzeugt das Sharepic direkt in der Antwort. Während das Sharepic entsteht, sagt der Grünerator in einem Satz, wie er es gestaltet; sobald es fertig ist, klappt dieser Satz unter „Gearbeitet für …“ ein. Fährst du mit der Maus über das Sharepic, erscheinen zwei Knöpfe (auf dem Handy sind sie immer sichtbar): „Bearbeiten“ (oder ein Klick aufs Bild) öffnet die Seitenleiste. Dort findest du „Herunterladen“, „Text bearbeiten“, „Im Studio öffnen“ und die Versionen. Solange die Seitenleiste offen ist, ändern weitere Nachrichten wie „Kürze die zweite Folie“ oder „Mach die Überschrift sachlicher“ genau dieses Sharepic. Das Download-Symbol speichert das Bild direkt. Im Chat vorgeschlagene Designs erscheinen unter „Diese Design-Optionen passen zu deinem Beitrag“. Mit „Mit meinem Text erstellen“ wird dein Beitrag in die gewählte Vorlage eingesetzt; „Kopie bearbeiten“ öffnet eine unveränderte Kopie."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Feinschliff ohne neue KI-Runde",
    "anchor": "#feinschliff-ohne-neue-ki-runde",
    "category": "Guides",
    "text": "Mit „Feinschliff“ änderst du den Look sofort. Je nach Inhalt erscheinen dort „Zeilenboxen“, „Navigation“, „Nummerierung“, „Schluss-Slide“, „Liste“, „Zahl“, „Schlagzeile“ und „Diagramm“. Nicht passende Varianten sind ausgegraut. „Wie entworfen“ stellt den KI-Entwurf wieder her. Für Deutschland gibt es Tanne, Dunkeltanne, Grasgrün, Mint, Hellgrau, Creme, Aubergine und Weiß. Die eigene Österreich-Palette besteht aus Dunkelgrün, Hellgrün und Weiß. Bei mehreren Slides kannst du außerdem helle und dunkle Farben abwechseln lassen. Die nächste Chat-Nachricht baut auf deinem umgestalteten Stand auf. Beispiel mit erfundenen Terminen, KI-generiert mit dem Grünerator."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Im Editor weiterarbeiten",
    "anchor": "#im-editor-weiterarbeiten",
    "category": "Guides",
    "text": "Mit „Herunterladen“ speicherst du ein einzelnes Sharepic als PNG. Bei einem Karussell heißt der Button „Als ZIP herunterladen“. Mit „Im Editor öffnen“ wird das Ergebnis als bearbeitbare Leinwand angelegt; bei einem Karussell wird jede Slide zu einer eigenen Seite. Dort kannst du Texte, Größen, Positionen und weitere Gestaltungselemente einzeln ändern. Aus dem normalen Chat erreichst du den Editor über „Bearbeiten“ und dann „Im Studio öffnen“. Die einzelnen Schritte mit Screenshots findest du im Guide Wie bearbeite ich Sharepics im Editor?."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Im Sharepic-Creator überarbeiten",
    "anchor": "#im-sharepic-creator-überarbeiten",
    "category": "Guides",
    "text": "Jede weitere Nachricht bearbeitet den aktuellen Entwurf. Beschreibe nur die gewünschte Änderung, zum Beispiel: Im Web kannst du im Creator über „Eigenes Foto anhängen“ weitere Fotos ergänzen, solange insgesamt höchstens vier verwendet werden. Nach einem Neuladen stellt der Browser die letzte Creator-Unterhaltung samt Gestaltung wieder her."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Im Studio aus Text erstellen",
    "anchor": "#im-studio-aus-text-erstellen",
    "category": "Guides",
    "text": "Studio öffnen. Öffne im Bereich Arbeiten das Studio. In der Mitte steht das Eingabefeld „Erstellen oder suchen“. Sharepic auswählen. Rechts im Eingabefeld steht zunächst „Auto“. Sobald dein Text nach einem Sharepic klingt, erscheint „Auto · Sharepic“. Du kannst über „Modus wählen“ auch direkt „Sharepic“ einstellen. Ist unklar, was entstehen soll, wird es ein Sharepic; ein falsch erkannter Modus lässt sich dort ebenfalls umstellen. Auftrag eingeben. Beschreibe Thema, Form, Zielgruppe und Kernaussage. Nenne zum Beispiel „Einzelbild“, „Karussell“, „Zitat“, „Termine“, „Große Zahl“ oder „Diagramm“. Über Importieren und Foto hochladen … kannst du im Web bis zu vier eigene Fotos anhängen. Erstellen. Klicke auf „Erstellen“ oder drücke Enter. Der Sharepic-Creator öffnet sich in einem neuen Tab als „Sharepic aus Freitext“. Links siehst du den Chat, rechts die Vorschau. Entwurf prüfen. Bei einem Karussell blätterst du durch mehrere Slides. Im Chat steht außerdem, ob eine Illustration KI-generiert ist, ein eigenes Foto verwendet wurde oder von wem ein Stockfoto auf Unsplash stammt."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "In der App",
    "anchor": "#in-der-app",
    "category": "Guides",
    "text": "Öffne „Arbeiten“, tippe auf „Neu erstellen“ und wähle „Bild erstellen“. Stelle im Eingabefeld den Modus auf „Sharepic“ und schicke deine Beschreibung ab. Danach wischst du im Chat durch die Slides, öffnest „Feinschliff“ über das Regler-Symbol und wechselst über „Im Editor öffnen“ oben rechts in den Editor. Im Feinschliff heißt die Rückkehr zum ursprünglichen Entwurf in der App „Zurücksetzen“. In der App kannst du derzeit keine eigenen Fotos anhängen. Die Creator-Sitzung wird dort außerdem nicht gespeichert."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Mit einer Vorlage beginnen",
    "anchor": "#mit-einer-vorlage-beginnen",
    "category": "Guides",
    "text": "Vorlagen öffnen. Öffne Vorlagen. Die Seite heißt „Vorlagen-Datenbank“. Unter „Filter“ kannst du „Grünerator“ auswählen; über „Vorlagen durchsuchen …“ suchst du nach Thema oder Form. Vorlage ansehen. Klicke auf eine Vorlage. Die Detailansicht zeigt alle Seiten, das Land und die Sharepic-Form. Enthält die Vorlage ein Unsplash-Foto, steht dort auch der Fotonachweis. Vorlage verwenden. Mit „Kopie bearbeiten“ öffnest du eine eigene Kopie direkt im Studio-Editor. Unter „Im Chat erstellen“ findest du außerdem passende Beispiel-Eingaben. Klicke auf eine Eingabe, um sie im Sharepic-Creator zu öffnen, oder nutze „Kopieren“. Eine Kopie übernimmt zunächst Aufbau, Farben und Texte der Vorlage. Im Editor kannst du jedes Element einzeln ändern. Eine Übersicht aller möglichen Sharepic-Formen findest du im Beitrag unter Features."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Vor dem Veröffentlichen prüfen",
    "anchor": "#vor-dem-veröffentlichen-prüfen",
    "category": "Guides",
    "text": "Stimmen Zahlen, Namen, Daten, Zitate und politische Aussagen mit deinen Quellen überein? Darfst du eigene oder gefundene Fotos verwenden, und ist der nötige Fotonachweis dabei? Ist die sichtbare KI-Kennzeichnung korrekt? Lass sie auch bei Änderungen im Editor stehen. Sind alle Texte gut lesbar und auf jeder Slide vollständig? Beispielrechnung ohne echte Messwerte, KI-generiert mit dem Grünerator."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Sharepics: alle Varianten auf einen Blick — alle Formen und Gestaltungsmöglichkeiten mit Beispielen Wie erstelle ich KI-Bilder? — eigene Bilder erzeugen und bearbeiten Kennzeichnungs-Guide — KI-Inhalte richtig kennzeichnen Bildnachweise & Lizenzen — Rechte und Quellen bei Bildern"
  },
  {
    "url": "/docs/guides/bilder-videos/sharepic-erstellen",
    "pageTitle": "Wie erstelle ich ein Sharepic?",
    "heading": "Welcher Einstieg passt zu mir?",
    "anchor": "#welcher-einstieg-passt-zu-mir",
    "category": "Guides",
    "text": "Vorlage verwenden Du suchst zuerst einen passenden Look und ersetzt anschließend die Inhalte. Im Studio erstellen Du hast schon ein Thema oder einen Text und möchtest daraus gezielt ein Sharepic machen. Im Chat erstellen Du arbeitest ohnehin an einem Beitrag und möchtest im selben Gespräch ein Sharepic dazu erzeugen."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten",
    "pageTitle": "Wie bearbeite ich Sharepics im Editor?",
    "heading": "Wie bearbeite ich Sharepics im Editor?",
    "anchor": "",
    "category": "Guides",
    "text": "In etwa fünf bis zehn Minuten passt du Texte, Farben und Anordnung eines vorhandenen Sharepics an und lädst das Ergebnis herunter. Dieser Guide zeigt den Editor im Browser; die Screenshots stammen aus einem österreichischen Beispiel-Karussell."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten",
    "pageTitle": "Wie bearbeite ich Sharepics im Editor?",
    "heading": "Damit die Bearbeitung gelingt",
    "anchor": "#damit-die-bearbeitung-gelingt",
    "category": "Guides",
    "text": "Kurze Texte bleiben lesbar. Prüfe nach jeder Änderung Zeilenumbrüche und Abstände auf jeder Seite. Gezielt stapeln. Über das Rechtsklick-Menü kannst du ein Objekt beispielsweise Ganz nach vorne holen oder Ganz nach hinten legen. KI gezielt einsetzen. Unter Chat kannst du Änderungen beschreiben. Prüfe anschließend das Ergebnis auf allen betroffenen Seiten."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten",
    "pageTitle": "Wie bearbeite ich Sharepics im Editor?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Sharepic öffnen. Öffne dein vorhandenes Sharepic im Studio. Du siehst die bearbeitbaren Seiten und unten ihre Miniaturen. Klicke auf die gewünschte Seite. Wenn du noch keinen Entwurf hast, beginne mit Sharepic erstellen. Text ändern. Doppelklicke auf einen Text auf der Leinwand und schreibe deine Korrektur. Mit einem Klick außerhalb beendest du die Eingabe. Alternativ öffnest du links Text und bearbeitest die vorhandenen Textfelder. Dort kannst du auch neue Texte hinzufügen. Gestaltung anpassen. Klicke ein Element an: Oben erscheint die dazu passende Werkzeugleiste, etwa für Textfarbe, Schriftgröße, Ausrichtung und Deckkraft. Ziehe das Element an seine neue Position oder nutze die Griffe am Auswahlrahmen zum Vergrößern und Verkleinern. Während der direkten Texteingabe kannst du Textstellen markieren und die angebotene Textformatierung verwenden. Bilder oder Elemente ergänzen. Unter Elemente findest du unter anderem Formen, Icons und Fotos. Eigene Bilder fügst du über Uploads hinzu. Anschließend wählst du das eingefügte Objekt auf der Leinwand aus und passt Größe und Position an. Karussell ordnen. Wechsle über die Miniaturen zwischen den Seiten."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten",
    "pageTitle": "Wie bearbeite ich Sharepics im Editor?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Die Pfeile oberhalb einer Seite verschieben sie nach oben oder unten. Seite duplizieren übernimmt ihren Aufbau in eine weitere Seite. Mit dem Plus unten ergänzt du eine Seite; Seite löschen entfernt eine Seite. Ergebnis herunterladen. Öffne oben rechts Teilen, dann Download. Für eine einzelne Seite wählst du PNG, JPG oder WebP und einfache oder doppelte Auflösung. Für das gesamte Karussell wählst du im Seitenmenü alle Seiten als ZIP und startest den Download. Das ZIP enthält PNG-Dateien mit festen Einstellungen; Formatwahl, Auflösung und Transparenz gelten dafür nicht."
  },
  {
    "url": "/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten",
    "pageTitle": "Wie bearbeite ich Sharepics im Editor?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Sharepics: alle Varianten auf einen Blick Kennzeichnungs-Guide Bildnachweise & Lizenzen"
  },
  {
    "url": "/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten",
    "pageTitle": "Wie bearbeite ich Sharepics im Editor?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Ein Objekt lässt sich nicht bewegen? Prüfe das Schloss in der Auswahlleiste und entsperre es bei Bedarf. Eine versehentliche Änderung machst du über den Rückwärtspfeil oben rückgängig. Die Verbindung ist getrennt? Änderungen werden automatisch synchronisiert. Stelle die Verbindung wieder her, bevor du den Editor verlässt. Vor dem Veröffentlichen: Prüfe Namen, Zahlen und Zitate, Bildrechte und Fotonachweise. Erhalte die erforderliche KI-Kennzeichnung."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Wie schneide und exportiere ich ein Video?",
    "anchor": "",
    "category": "Guides",
    "text": "Im Video Editor kannst du kurze Clips schneiden, Text einblenden und Untertitel gestalten. Am Ende hältst du ein MP4 zum Veröffentlichen in der Hand. Der Editor ist in der Beta."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Ein Projekt öffnen",
    "anchor": "#ein-projekt-öffnen",
    "category": "Guides",
    "text": "Öffne Neues Video, wähle Video Editor und füge einen oder mehrere Clips hinzu. Über Im Editor öffnen landest du mit automatisch erzeugten Untertiteln im Projekt. Du kannst auch Ohne Video starten: leeres Projekt öffnen wählen und deine Clips unter Uploads hinzufügen. Hast du bereits ein Video mit Auto-Untertitel bearbeitet, wähle auf der Fertig-Seite Im Video Editor öffnen."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Exportieren und später weiterarbeiten",
    "anchor": "#exportieren-und-später-weiterarbeiten",
    "category": "Guides",
    "text": "Klicke auf Video exportieren und lass den Tab geöffnet, bis der Export fertig ist. Öffne dann die Glocke neben dem Exportknopf. Unter Letzte Exporte lädst du die MP4-Datei über das Download-Symbol herunter. Spiele sie vor dem Veröffentlichen einmal ab. Dein bearbeitbares Projekt findest du danach unter Studio → Videoprojekte."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "In der App",
    "anchor": "#in-der-app",
    "category": "Guides",
    "text": "Auf dem iPhone und iPad steht der Video Editor ab iOS beziehungsweise iPadOS 26 zur Verfügung. Auf Android hängt der Export davon ab, ob das Gerät den benötigten Video-Encoder unterstützt. Lass die App beim Export im Vordergrund."
  },
  {
    "url": "/docs/guides/bilder-videos/video-schneiden",
    "pageTitle": "Wie schneide und exportiere ich ein Video?",
    "heading": "Schneiden und kontrollieren",
    "anchor": "#schneiden-und-kontrollieren",
    "category": "Guides",
    "text": "Ziehe den Abspielkopf in der Zeitleiste an die gewünschte Schnittstelle. Klicke mit der rechten Maustaste auf den Clip und wähle An Abspielposition teilen. Wähle das überflüssige Stück aus und lösche es. Für eine Kürzung am Anfang oder Ende kannst du auch den jeweiligen Clip-Rand ziehen. Spiele die Schnittstelle ab. Kontrolliere die Untertitel auf ihrer eigenen Spur. Über Untertitel links kannst du die Darstellung bearbeiten. Über Text fügst du zum Beispiel einen Titel hinzu."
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
    "heading": "Text oder Darstellung korrigieren",
    "anchor": "#text-oder-darstellung-korrigieren",
    "category": "Guides",
    "text": "Auf der Fertig-Seite öffnet Bearbeiten (Stift) den Untertitel-Editor. Bei einem gespeicherten Projekt erscheint daneben Im Video Editor öffnen (Filmklappe). Dort kannst du das Video weiter schneiden. Die Untertitel kommen als bearbeitbare Spur mit. Klicke auf eine Untertitel-Karte. Die Vorschau springt an die passende Stelle. Ändere den Text und drücke Enter oder klicke außerhalb des Feldes. Öffne bei Bedarf Einstellungen (Zahnrad). Dort änderst du Stil, Position und Qualität. Tiefer ist die Standardposition. Mittig setzt die Untertitel weiter nach oben. Klicke auf Download (1080p) oder Download (HD). Der Grünerator rendert deine Änderungen und öffnet wieder die Fertig-Seite."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Video hochladen und herunterladen",
    "anchor": "#video-hochladen-und-herunterladen",
    "category": "Guides",
    "text": "Öffne Neues Video und wähle Untertitel. Wähle ein oder mehrere Videos aus. Unterstützt werden MP4, MOV, AVI, MKV und WebM bis 500 MB je Datei. Bei mehreren Clips legst du unter Reihenfolge fest, wie sie aneinandergefügt werden. Du kannst sie mit den Pfeilknöpfen nach oben und unten verschieben. Klicke auf Untertitel erstellen. Der Grünerator lädt die Videos hoch, transkribiert die Tonspur und rendert das Video. Lass den Tab geöffnet, bis „Dein Video ist fertig!“ erscheint. Spiele das Ergebnis ab. Wenn die Untertitel stimmen, klicke auf Herunterladen."
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie schneide und exportiere ich ein Video? Barrierefreiheit Kennzeichnungs-Guide"
  },
  {
    "url": "/docs/guides/bilder-videos/video-untertiteln",
    "pageTitle": "Wie untertitele ich ein Video automatisch?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Ein Name oder eine Zahl ist falsch. Korrigiere die Stelle in Bearbeiten und prüfe sie vor der Veröffentlichung noch einmal im Video. Die Bearbeitungs-Vorschau zeigt nur den ersten Clip. Öffne das gespeicherte Video noch einmal im Studio unter Deine Inhalte. Der Upload schlägt fehl. Prüfe Format und Größe. Bei einer problematischen Datei hilft häufig ein erneuter Export als MP4. Der Download startet nicht. Warte auf die Fertig-Seite und klicke dort auf Herunterladen."
  },
  {
    "url": "/docs/guides/einrichten/agent-umwandeln",
    "pageTitle": "Wie wandle ich einen bestehenden Agent um?",
    "heading": "Wie wandle ich einen bestehenden Agent um?",
    "anchor": "",
    "category": "Guides",
    "text": "Eigene Grünerator-Agents, die du bereits angelegt hast, kannst du weiter verwenden. Für neue Aufgaben legst du ein Rezept oder Projekt an. Willst du die Anleitung eines bisherigen Agents übernehmen, dauert die Umwandlung nur wenige Minuten. Der ursprüngliche Agent bleibt dabei erhalten."
  },
  {
    "url": "/docs/guides/einrichten/agent-umwandeln",
    "pageTitle": "Wie wandle ich einen bestehenden Agent um?",
    "heading": "So geht’s",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Öffne die bisherige Übersicht Grüneratoren unter gruenerator.eu/grueneratoren. Wähle deinen Agent unter Agents laufen aus oder öffne seine Bearbeitungsseite und klicke auf Umwandeln. In der App findest du In Rezept oder Projekt umwandeln im Editor deines Agents. Wähle Rezept, wenn du vor allem eine wiederverwendbare Schreibanleitung brauchst. Wähle Projekt, wenn auch Notebooks, Projektanweisungen oder wiederkehrende Aufgaben dazugehören. Lies unter Was passiert, was der Grünerator bei deiner Auswahl übernimmt. Wechsel zwischen den beiden Zielen, um die Angaben zu vergleichen. Bestätige mit In Rezept umwandeln oder In Projekt umwandeln. Öffne den Nachfolger und probiere ihn mit einer typischen Anfrage aus. Später kommst du über Nachfolger ansehen wieder dorthin."
  },
  {
    "url": "/docs/guides/einrichten/agent-umwandeln",
    "pageTitle": "Wie wandle ich einen bestehenden Agent um?",
    "heading": "Was kommt mit?",
    "anchor": "#was-kommt-mit",
    "category": "Guides",
    "text": "| Rezept | Projekt | ----------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | Anleitung | Die Rolle wird zur Rezept-Anleitung. | Die Rolle wird zur Projektanweisung. Eine längere Rolle kommt als eigenes Rezept ins Projekt. | Notebooks und wiederkehrende Aufgaben | Sie bleiben beim bisherigen Agent. | Notebooks werden ins Projekt geteilt. Eigene wiederkehrende Aufgaben können dort weiterlaufen. | Freigaben an Projekte | Der Grünerator versucht, das Rezept in dieselben Projekte zu teilen. | Das neue Projekt startest du allein. Weitere Personen kannst du danach einladen. | Prüfe die Angaben im Dialog besonders bei öffentlichen Agents und Agents mit fester Werkzeug- oder Modellwahl. Eine öffentliche Listung, Begrüßung und Startfragen werden bei der Umwandlung nicht übernommen. Wenn beim Anlegen weniger mitkam als angekündigt, zeigt der Dialog, was fehlt."
  },
  {
    "url": "/docs/guides/einrichten/agent-umwandeln",
    "pageTitle": "Wie wandle ich einen bestehenden Agent um?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie erstelle ich ein eigenes Rezept? Projekte Im Projekt chatten"
  },
  {
    "url": "/docs/guides/einrichten/android-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf Android?",
    "heading": "Wie installiere ich die Grünerator-App auf Android?",
    "anchor": "",
    "category": "Guides",
    "text": "In wenigen Minuten installierst du die experimentelle Grünerator-App direkt über Google Play. Der Play Store prüft automatisch, ob dein Smartphone oder Tablet kompatibel ist. Die App kann noch Fehler enthalten und sich kurzfristig ändern. Installiere angebotene Updates deshalb zeitnah und melde Probleme möglichst mit Gerätetyp und Android-Version."
  },
  {
    "url": "/docs/guides/einrichten/android-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf Android?",
    "heading": "Damit die App aktuell bleibt",
    "anchor": "#damit-die-app-aktuell-bleibt",
    "category": "Guides",
    "text": "Google Play aktualisiert die App normalerweise automatisch. Du kannst auf der Store-Seite auch selbst auf Aktualisieren tippen, sobald eine neue Version angeboten wird. Weil die App noch experimentell ist, können sich Oberfläche und Funktionen zwischen zwei Versionen verändern."
  },
  {
    "url": "/docs/guides/einrichten/android-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf Android?",
    "heading": "Installation vom Computer aus",
    "anchor": "#installation-vom-computer-aus",
    "category": "Guides",
    "text": "Bist du am Computer bei Google Play angemeldet, heißt die Schaltfläche Auf weiteren Geräten installieren. Wähle dort dein Android-Gerät aus. Dafür muss auf dem Gerät derselbe Google-Account verwendet werden; die Installation startet anschließend automatisch."
  },
  {
    "url": "/docs/guides/einrichten/android-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf Android?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Store-Seite öffnen. Öffne auf deinem Android-Gerät die Seite Apps & Connect und tippe bei Android auf Bei Google Play. Du kannst auch direkt die Grünerator-App bei Google Play öffnen. App installieren. Prüfe, dass als App Grünerator und als Anbieter Moritz Wächter angezeigt werden. Tippe anschließend auf Installieren. Google Play lädt die passende Version und legt die App auf deinem Gerät ab. App öffnen und anmelden. Tippe nach der Installation auf Öffnen, gehe durch die kurze Einführung und melde dich mit deinem Grünerator-Zugang an."
  },
  {
    "url": "/docs/guides/einrichten/android-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf Android?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie installiere ich die Grünerator-App auf iPhone oder iPad? Was kann ich den KI-Chat fragen?"
  },
  {
    "url": "/docs/guides/einrichten/android-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf Android?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "„Installieren“ fehlt: Prüfe, ob du im Play Store mit einem Google-Account angemeldet bist und ob die Seite dein Gerät als kompatibel anzeigt. Das falsche Gerät wird ausgewählt: Öffne die Store-Seite direkt auf dem gewünschten Android-Gerät oder wähle es am Computer unter Auf weiteren Geräten installieren aus. Die App startet nicht oder verhält sich unerwartet: Installiere zuerst das neueste Update. Bleibt der Fehler bestehen, nutze den Support-Button im Grünerator und nenne Gerätetyp, Android-Version und die Schritte bis zum Fehler. Weitere Hinweise zur Installation enthält Google Play-Hilfe: Apps und digitale Inhalte herunterladen."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Wie erstelle ich ein eigenes Rezept?",
    "anchor": "",
    "category": "Guides",
    "text": "Ein Rezept ist eine Schreibvorgabe für eine bestimmte Textsorte: Aufbau, Ton und Länge, einmal festgelegt und danach per @mention auf jeden Agenten anwendbar. Anders als ein Agent ist ein Rezept kein eigenständiges Gegenüber — es ist eine Vorlage, die du im Chat kurz aktivierst, etwa @presse für eine Pressemitteilung oder ein selbst gebautes @einladung für Einladungen zur Mitgliederversammlung. Unter Projekte kannst du dir eigene Rezepte für Textsorten anlegen, die du häufiger schreibst."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Als Standard-Rezept an einem eigenen Agenten hinterlegen",
    "anchor": "#als-standard-rezept-an-einem-eigenen-agenten-hinterlegen",
    "category": "Guides",
    "text": "Bei einem bestehenden eigenen Agent kannst du im Tab Grundlagen unter Standard-Rezept (optional) eines deiner Rezepte auswählen. Der Agent verwendet es dann automatisch, sobald du im Chat kein anderes Rezept per @mention wählst. Die Anleitung eines bestehenden Agents kannst du auch in ein Rezept oder Projekt umwandeln."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Ein mitgeliefertes Rezept anpassen",
    "anchor": "#ein-mitgeliefertes-rezept-anpassen",
    "category": "Guides",
    "text": "Rezepte, die der Grünerator mitbringt (z. B. Presse, Instagram, Facebook, Landesverbands-Rezepte), kannst du mit deinem eigenen Stil überschreiben, ohne sie neu zu bauen: Such das Rezept im Marktplatz (mitgelieferte Rezepte findest du dort über die Suche), öffne Alle Details und klicke auf seiner Detailseite auf „Mit eigenen Beispielen anpassen\". Das öffnet denselben Editor — Name und @mention sind dabei fest vorgegeben, Anleitung und Beispiele füllst du selbst. Danach zeigt die Detailseite des Rezepts das Abzeichen „Du hast diesen Stil angepasst\", und die Schaltfläche heißt fortan „Angepassten Stil bearbeiten\"."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 1: Deine Rezepte öffnen",
    "anchor": "#schritt-1-deine-rezepte-öffnen",
    "category": "Guides",
    "text": "Öffne Projekte in der Seitenleiste und klicke neben Deine Rezepte auf Neues Rezept. Soll das Rezept sofort im Projekt liegen, öffne das Projekt und klicke unter Rezepte auf + Rezept. Nach dem Speichern wird es mit dem Projekt geteilt."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 2: Einen Weg wählen",
    "anchor": "#schritt-2-einen-weg-wählen",
    "category": "Guides",
    "text": "Auf der Startseite des Rezept-Erstellers stehen dir zwei Wege offen: Beschreiben: Schreibe ins Eingabefeld, wofür das Rezept gedacht ist — zum Beispiel „Ein Rezept für Einladungen zur Mitgliederversammlung: förmlicher Ton, mit Tagesordnung und Anmeldehinweis.\" Der Grünerator erstellt daraus einmalig einen Entwurf und öffnet den Editor. Manuell: Über „Lieber manuell anlegen?\" öffnest du denselben Editor mit leeren Feldern. Gespeichert ist das Rezept in keinem der beiden Fälle, solange du nicht auf Speichern klickst. Du kannst ein Rezept auch im Chat anlegen, etwa mit „Erstell mir ein Rezept für Einladungen zur Mitgliederversammlung\". Der Chat speichert es dann sofort und zeigt dir die Anleitung sowie einen Link zum Bearbeiten. Prüfe sie im Editor, wie ab Schritt 3 beschrieben. Auch Name, Beschreibung und Anleitung eines eigenen Rezepts kannst du im Chat ändern lassen."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 3: Grundlagen prüfen",
    "anchor": "#schritt-3-grundlagen-prüfen",
    "category": "Guides",
    "text": "Links siehst du das Formular, rechts die Vorschau. Das Formular ist nicht aufgeteilt — alle Felder stehen untereinander. Oben legst du fest: Name: So erscheint das Rezept unter Deine Rezepte. Über die Schaltfläche daneben kannst du sein Symbol ändern. @mention: Der Name, mit dem du das Rezept im Chat aufrufst (z. B. @einladung). Er wird beim Anlegen aus dem Namen abgeleitet und lässt sich danach nicht mehr ändern. Beschreibung: Ein kurzer Satz, der erklärt, wofür das Rezept gedacht ist. Speichern bleibt deaktiviert, solange Name oder Anleitung leer sind."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 4: Die Anleitung schreiben",
    "anchor": "#schritt-4-die-anleitung-schreiben",
    "category": "Guides",
    "text": "Unter Anleitung trägst du die eigentliche Schreibvorgabe ein: Ton, Aufbau, Länge und alles, was das Ergebnis konsequent einhalten soll. Dieser Text wird dem Modell als Schreibvorgabe gegeben. Baue je Textsorte ein eigenes Rezept, statt mehrere Anlässe in eine Anleitung zu mischen — das hält die Vorgabe eindeutig und das Ergebnis vorhersehbar. Die Anleitung beschreibt Stil und Aufbau — nicht Inhalte. Konkrete Fakten, Namen oder Themen gibst du beim Aufruf im Chat mit (@einladung Klimaschutz-AG, 12. März), nicht fest in der Anleitung. So bleibt das Rezept für jeden Anlass wiederverwendbar."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 5: Optional aus Beispielen anlernen",
    "anchor": "#schritt-5-optional-aus-beispielen-anlernen",
    "category": "Guides",
    "text": "Statt die Anleitung selbst zu schreiben, kannst du sie aus vorhandenen Texten ableiten lassen. Öffne dazu unterhalb des Anleitungsfeldes die Klappe „Aus Beispielen lernen\": Füge mehrere Beispieltexte in das eine Textfeld ein — hintereinander, getrennt durch eine Zeile aus ---, eine Überschrift wie „Beispiel 2\", eine Nummerierung oder doppelte Leerzeilen. Alternativ lädst du PDF-, Word-, PowerPoint-, Bild- oder Textdateien hoch. Klicke auf „Gemeinsamkeiten erkennen\". Der Grünerator leitet daraus eine Anleitung ab und trägt sie in das Feld Anleitung darüber ein. Der Knopf bleibt gesperrt, solange das Rezept keinen Namen hat — der Name beschriftet den erkannten Stil. Prüfe und passe das Ergebnis dort an — die KI liefert einen Entwurf, keine endgültige Vorgabe. Steht schon eine Anleitung im Feld, fragt der Grünerator vorher nach: die Analyse schreibt sie komplett neu."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Schritt 6: Speichern und testen",
    "anchor": "#schritt-6-speichern-und-testen",
    "category": "Guides",
    "text": "Klicke oben rechts auf Speichern. Anschließend kannst du das Rezept über Im Chat verwenden direkt ausprobieren. Teste dabei, ob Ton, Aufbau und Länge der Anleitung entsprechen — passt etwas nicht, passe die Anleitung an und speichere erneut."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Teilen",
    "anchor": "#teilen",
    "category": "Guides",
    "text": "Unter Teilen am Ende des Formulars (nur bei bereits gespeicherten eigenen Rezepten) legst du die Sichtbarkeit fest: Privat — nur du siehst das Rezept. Mit Projekten geteilt — du wählst eines oder mehrere deiner Projekte aus; alle Mitglieder können das Rezept dann im Chat nutzen. Das geht auch im Chat („Teile mein Rezept @einladung mit der Klima-AG\"); der Chat zeigt dir dann eine Karte, und geteilt wird erst, wenn du sie bestätigst. Mit Anmeldung — alle eingeloggten Nutzer*innen können es aufrufen. Zusätzlich kannst du dein Rezept „Öffentlich\" listen, damit es andere im Marktplatz finden. Dafür bestätigst du einmal, dass du die Inhalte besitzt (oder zur Veröffentlichung berechtigt bist) oder dass sie öffentlich verfügbar sind — dieses Attest erscheint, sobald du die Listung aktivierst."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Tipps für die Nutzung",
    "anchor": "#tipps-für-die-nutzung",
    "category": "Guides",
    "text": "Ein Rezept je Textsorte — mische nicht mehrere Anlässe in eine Anleitung. Keine Fakten oder Namen in die Anleitung — die gibst du beim Aufruf im Chat mit. Kombiniere Rezept + Quelle + Thema im Chat, z. B. @presse @grundsatz Klimaschutz in Kommunen. Schau dir ähnliche Rezepte im Marktplatz an, bevor du eines neu baust — vielleicht reicht ein angepasster Stil eines mitgelieferten Rezepts."
  },
  {
    "url": "/docs/guides/einrichten/eigene-rezepte-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Rezept?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie wandle ich einen bestehenden Agent um? Marktplatz: mitgelieferte und öffentliche Rezepte finden Projekte: Rezepte gemeinsam nutzen"
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Wie erstelle ich Erinnerungen?",
    "anchor": "",
    "category": "Guides",
    "text": "Am Ende weiß der Grünerator wichtige, wiederkehrende Dinge über deine Arbeit auch in einem neuen Chat — zum Beispiel deine Funktion oder wie du Texte am liebsten formulierst. Du behältst dabei die Kontrolle: Jede Erinnerung lässt sich ansehen, ändern, exportieren oder löschen."
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Erinnerungen importieren",
    "anchor": "#erinnerungen-importieren",
    "category": "Guides",
    "text": "Du hast schon mit einem anderen Assistenten gearbeitet oder einen eigenen Export? Unter Verwalten klickst du bei Erinnerungen importieren auf Importieren. Text einfügen: Mit Prompt kopieren bekommst du eine fertige Frage für deinen bisherigen Assistenten (etwa ChatGPT oder Claude). Füge seine Antwort in das Feld ein und klicke auf Vorschau. Datei: Lege eine JSON-Datei ab, die du vorher mit Exportieren aus dem Grünerator geladen hast. In der Vorschau wählst du aus, was ins Gedächtnis soll, und kannst bei jedem Eintrag zwischen Anweisung und Fakt wechseln. Was du schon gespeichert hast, ist mit Schon gespeichert markiert. Gespeichert wird erst, wenn du auf Importieren klickst. Importierte Erinnerungen gelten in jedem Chat, nicht nur in einem Projekt."
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Projekt-Gedächtnis",
    "anchor": "#projekt-gedächtnis",
    "category": "Guides",
    "text": "In einem Projekt kannst du dir Dinge merken lassen, die nur dort gelten — etwa die Laufzeit einer Kampagne. Sag dafür im Projekt-Chat „Merk dir, dass …\". Was du dort speicherst, gilt standardmäßig nur in den Chats dieses Projekts; sagst du ausdrücklich, dass es überall gelten soll, landet es in deinen allgemeinen Erinnerungen. Auf der Seite des Projekts findest du die Karte Gedächtnis. Dort siehst du deine Einträge für dieses Projekt, kannst mit Hinzufügen neue anlegen und sie bearbeiten oder löschen. Die Einträge sind nur für dich: andere Mitglieder sehen sie nicht, und in Chats anderer Projekte oder außerhalb von Projekten kommen sie nicht vor. Deine allgemeinen Erinnerungen gelten auch in Projekt-Chats. Verlässt du ein Projekt, werden deine Einträge dafür gelöscht."
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Einstellungen öffnen. Klicke unten in der Seitenleiste auf dein Profilbild und wähle Einstellungen. Direkt dorthin führt auch /settings/erinnerungen. Erinnerungen auswählen. Klicke links auf Erinnerungen. Lass den Schalter Gedächtnis eingeschaltet, damit der Grünerator gespeicherte Erinnerungen verwendet und neue anlegen kann. Klicke anschließend oben rechts auf Hinzufügen. Art wählen und Inhalt eintragen. Entscheide zuerst, wie der Grünerator die Erinnerung verwenden soll: Fakt wird genutzt, wenn er zu deiner Frage passt — etwa deine Funktion oder dein Ortsverband. Anweisung gilt bei jeder Antwort — etwa eine dauerhaft gewünschte Ansprache oder Schreibweise. Trage anschließend eine einzelne, kurze Aussage ein, zum Beispiel als Fakt: Klicke danach auf Speichern. Eine Erinnerung darf höchstens 400 Zeichen lang sein. Erinnerungen pflegen. Mit dem Stift auf einer Erinnerung kannst du ihren Text berichtigen. Mit dem Papierkorb entfernst du sie einzeln. Über das Suchfeld und die Filter Alle, Anweisung, Fakt und Automatisch findest du Einträge schnell wieder. Unter Verwalten lädt Exportieren alle Erinnerungen als JSON-Datei herunter."
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "„Ich bin im Kreisverband Beispielstadt und möchte kurze Pressemitteilungen\" speicherst du besser als zwei Erinnerungen. Dann kannst du eine davon ändern, ohne die andere anzufassen. Im Chat speichert der Grünerator nur etwas, wenn du ihn ausdrücklich darum bittest — zum Beispiel mit „Merk dir, dass …\" —, außer du schaltest Von selbst merken ein (siehe unten). Schau gelegentlich in diesen Bereich, korrigiere Veraltetes und lösche, was der Grünerator nicht mehr berücksichtigen soll. Alle löschen entfernt sämtliche gespeicherten Erinnerungen nach einer Sicherheitsabfrage."
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Temporärer Chat",
    "anchor": "#temporärer-chat",
    "category": "Guides",
    "text": "Für ein Gespräch, das keine Spuren hinterlassen soll, klickst du in einem neuen Chat unter dem Eingabefeld auf Temporärer Chat. Ein Hinweis über dem Chat zeigt dann an, dass er läuft. Der Chat erscheint nicht im Verlauf und nicht in der Suche, und der Grünerator greift später nicht darauf zurück. Er läuft ohne Gedächtnis: Der Grünerator verwendet keine Erinnerungen und speichert keine neuen, auch nicht auf „Merk dir …\" hin. Er lässt sich nicht teilen. 24 Stunden nach der letzten Nachricht wird er endgültig gelöscht, ohne Umweg über den Papierkorb. Was du in einem temporären Chat erstellst — etwa Dokumente, Sharepics oder Dateien —, wird mit dem Chat nicht gelöscht. Es liegt danach an der gewohnten Stelle und bleibt, bis du es selbst löschst."
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Von selbst merken",
    "anchor": "#von-selbst-merken",
    "category": "Guides",
    "text": "Mit dem Schalter Von selbst merken im Bereich Gedächtnis liest der Grünerator ab und zu mit, was du selbst in den Chat schreibst, und merkt sich Dauerhaftes über dich — etwa deine Funktion oder wie du Antworten haben möchtest. Der Schalter ist zu Beginn ausgeschaltet; er lässt sich nur einschalten, wenn Gedächtnis an ist. Was er liest: nur, was du selbst in den Chat getippt hast. Anhänge und lange eingefügte Texte liest er dafür nicht. Was er sich nicht merken soll: Inhalte des Textes, an dem ihr gerade arbeitet, Angaben über andere Menschen, Gesundheit, Religion oder Weltanschauung und ähnlich sensible Angaben, Passwörter, Telefonnummern und Adressen. Im Zweifel merkt er sich nichts. Wo du es siehst: Im Chat zeigt der Grünerator davon nichts. Was er sich gemerkt hat, steht hier in der Liste — du erkennst es am Filter Automatisch und kannst es dort ändern oder löschen. In einem temporären Chat und in jedem Chat, den du mit anderen geteilt hast, merkt er sich nichts von selbst. In der App merkt er sich ebenfalls nichts von selbst."
  },
  {
    "url": "/docs/guides/einrichten/erinnerungen-erstellen",
    "pageTitle": "Wie erstelle ich Erinnerungen?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Den Grünerator personalisieren — allgemeine Hinweise für jede Antwort hinterlegen Einstellungen — alle Funktionen des Bereichs im Überblick"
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
    "url": "/docs/guides/einrichten/iphone-ipad-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf iPhone oder iPad?",
    "heading": "Wie installiere ich die Grünerator-App auf iPhone oder iPad?",
    "anchor": "",
    "category": "Guides",
    "text": "In wenigen Minuten installierst du die Grünerator-App direkt über den App Store auf einem iPhone oder iPad. Du benötigst iOS oder iPadOS 16.4 oder neuer und einen Apple Account. Die App kann noch Fehler enthalten und sich kurzfristig ändern. Installiere angebotene Updates deshalb zeitnah und melde Probleme möglichst mit Gerätetyp und iOS-Version."
  },
  {
    "url": "/docs/guides/einrichten/iphone-ipad-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf iPhone oder iPad?",
    "heading": "Damit die App aktuell bleibt",
    "anchor": "#damit-die-app-aktuell-bleibt",
    "category": "Guides",
    "text": "Der App Store aktualisiert die App normalerweise automatisch. Du kannst auf der Store-Seite auch selbst auf Aktualisieren tippen, sobald eine neue Version angeboten wird. Weil die App noch experimentell ist, können sich Oberfläche und Funktionen zwischen zwei Versionen verändern."
  },
  {
    "url": "/docs/guides/einrichten/iphone-ipad-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf iPhone oder iPad?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Store-Seite öffnen. Öffne auf deinem iPhone oder iPad die Seite Apps & Connect und tippe auf Im App Store öffnen. Du kannst auch direkt die Grünerator-App im App Store öffnen. App installieren. Prüfe, dass als App Grünerator angezeigt wird, und tippe auf Laden. Je nach Einstellung bestätigst du die Installation mit Face ID, Touch ID oder deinem Passwort. App öffnen und anmelden. Tippe nach der Installation auf Öffnen, gehe durch die kurze Einführung und melde dich mit deinem Grünerator-Zugang an. Die TestFlight-Beta wird nicht mehr weitergeführt. Installiere die App aus dem App Store; die TestFlight-Version kannst du danach löschen."
  },
  {
    "url": "/docs/guides/einrichten/iphone-ipad-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf iPhone oder iPad?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie installiere ich die Grünerator-App auf Android? Was kann ich den KI-Chat fragen?"
  },
  {
    "url": "/docs/guides/einrichten/iphone-ipad-app-installieren",
    "pageTitle": "Wie installiere ich die Grünerator-App auf iPhone oder iPad?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "„Laden“ fehlt oder die App ist nicht kompatibel: Prüfe unter Einstellungen → Allgemein → Info, ob mindestens iOS oder iPadOS 16.4 installiert ist. Die App startet nicht oder verhält sich unerwartet: Installiere zuerst das neueste Update. Bleibt der Fehler bestehen, nutze den Support-Button im Grünerator und nenne Gerätetyp, iOS-Version und die Schritte bis zum Fehler."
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
    "text": "Die Geschäftsstellen-Rolle schaltet Inhalte für dein persönliches Profil frei. Wenn ihr dieselben Rezepte und Quellen im Team verwenden wollt, kann ein Projekt-Admin auf der Projektseite Projektoptionen → Bearbeiten öffnen und den Landesverband einstellen. Die Rezepte und das Notebook stehen dann in Projektchats auch Mitgliedern ohne Geschäftsstellen-Rolle zur Verfügung. Der Landesverband des Projekts hat dort Vorrang vor der aktiven Profilrolle. Für Österreich heißt der Eintrag im selben Menü Österreich. Mehr dazu unter Landesverband-Rezepte im Projekt."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Noch persönlicher",
    "anchor": "#noch-persönlicher",
    "category": "Guides",
    "text": "Drei Stellschrauben, die unabhängig vom Landesverband für dich arbeiten: Einstellungen → Personalisierung → Anweisungen — kurze Hinweise, die bei jeder Antwort mitlaufen („Duze die Leser*innen und schreibe knapp.“). Einstellungen → Erinnerungen — was sich der Grünerator aus euren Gesprächen merken darf. Einstellungen → Hintergrund und Allgemein — Aussehen und Startseite. Alles gilt für dein Konto, also auf allen Geräten, an denen du angemeldet bist. Mehr dazu unter Einstellungen."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Schritt 1: Deine Rolle eintragen",
    "anchor": "#schritt-1-deine-rolle-eintragen",
    "category": "Guides",
    "text": "Öffne die Einstellungen — über dein Profilbild unten in der Seitenleiste oder direkt über /settings. Geh zu Personalisierung. Wenn du den Grünerator zum ersten Mal benutzt, ist das gleich der erste Schritt der Einrichtung („Was machst du bei den Grünen?“). Unter Deine Rollen auf Hinzufügen. Wähle nacheinander: Ebene: Land Bundesland: dein Landesverband Rolle: Mitarbeiter*in Landesgeschäftsstelle (in Österreich: Mitarbeiter*in Landesorganisation) Der Assistent zeigt dir zum Schluss die freigeschalteten Rezepte und das Notebook deines Landesverbands. Speichere die Rolle. Danach steht unter deinen Rollen ein Knopf „Zu deinem Landesverband“, der den Marktplatz direkt bei deinem Landesverband öffnet. Im eigenen Profil schaltet die Geschäftsstellen-Rolle die Rezepte und das Notebook des Landesverbands frei. Für gemeinsame Chats kann ein Projekt-Admin den Landesverband fürs Projekt einstellen. Du kannst mehrere Rollen anlegen (etwa Landesgeschäftsstelle und Kreisverband). Im Chat wählst du dann über das + links im Eingabefeld aus, in welcher Rolle du gerade schreibst; das Kürzel der aktiven Rolle steht als Chip daneben (z. B. LGS)."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Schritt 2: Was du jetzt hast",
    "anchor": "#schritt-2-was-du-jetzt-hast",
    "category": "Guides",
    "text": "Eine eigene Herkunft im Marktplatz. Sie trägt den Namen deines Landesverbands (bei Hessen also „Grüne Hessen“). Darunter stehen die Rezepte deines Verbands, etwa für Öffentlichkeitsarbeit, Bürger*innenanfragen und Wahlprüfsteine. Im Chat erreichst du die Rezepte außerdem über @ (siehe unten). Mit Zu meinen Grüneratoren fügst du Rezepte deiner Bibliothek hinzu. Du findest sie danach unter Projekte → Deine Rezepte. Den Herkunftsfilter gibt es auch in der App. Eure Rezepte im Chat. Die Presse- und Instagram-Rezepte deines Landesverbands tauchen jetzt in der Rezept-Liste des Chats auf und lassen sich mit @ erwähnen, etwa @presse-hessen-partei oder @insta-hessen. Welche es je Landesverband gibt, steht unter Landesverband-Rezepte. Euer Notebook. Die Wissensdatenbank deines Landesverbands (Pressemitteilungen, Beschlüsse, Wahlprogramme) erscheint in der Auswahl und lässt sich im Chat als Quelle erwähnen. Und die Automatik: Bittest du den Chat einfach um „eine Pressemitteilung zu …“, nimmt er von selbst eure Vorlage statt der allgemeinen. Du musst dafür nichts erwähnen und nichts einstellen — die Rolle in deinem Profil genügt."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Schritt 2: Was du jetzt hast",
    "anchor": "#schritt-2-was-du-jetzt-hast",
    "category": "Guides",
    "text": "Das gilt im normalen Chat genauso wie dann, wenn du gerade in einer Rolle aus der Auswahlliste schreibst. Rollen, die du selbst formuliert hast, statt sie aus der Liste zu wählen, bringen ihre eigene Beschreibung mit — und die hat dann Vorrang vor der Automatik. Solange so eine Rolle im Chat aktiv ist, schlägt der Grünerator von sich aus keine Vorlage vor, auch nicht die allgemeine. Erwähnst du eine ausdrücklich (@presse-hessen-partei), gilt sie trotzdem. Wenn du die Automatik willst, wählst du eine Rolle aus der Liste — oder „Chat“ ganz ohne Rolle. Unter der fertigen Antwort steht dann, welches Rezept gewirkt hat: Wo es zwei Presse-Rezepte gibt, schreibt das eine für den Landesverband, das andere für die Landtagsfraktion. Die Automatik nimmt die Partei-Variante. Willst du den Fraktionsstil, erwähne das Rezept ausdrücklich (@presse-hessen-fraktion) — eine ausdrückliche Wahl wird nie übersteuert."
  },
  {
    "url": "/docs/guides/einrichten/landesverband-einrichten",
    "pageTitle": "Wie richte ich den Grünerator für meinen Landesverband ein?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Dein Bundesland ist nicht dabei. Die verfügbaren Rezepte und Notebooks unterscheiden sich je nach Landesverband. Welche Landesverbände abgedeckt sind, steht aktuell auf der Seite Landesverband-Rezepte. Die allgemeinen Rezepte (@presse, @instagram, @facebook, …) stehen dir wie allen anderen offen. Du hast die Rolle gerade erst angelegt. Der Einstieg zu deinem Landesverband erscheint, sobald die Einstellungen gespeichert sind; ein Neuladen der Seite hilft, wenn ein Tab schon länger offen stand. In der App genügt es, sie einmal neu zu starten. --- Beispiele für Pressemitteilungen, Bürger*innenanfragen und Wahlprüfsteine findest du unter Landesverband-Rezepte."
  },
  {
    "url": "/docs/guides/intro",
    "pageTitle": "Guides",
    "heading": "Guides",
    "anchor": "",
    "category": "Guides",
    "text": "Kurze Schritt-für-Schritt-Anleitungen für eine bestimmte Aufgabe. Sie sind nach dem sortiert, was du erledigen willst. Wenn du lieber nachschlägst, was eine Funktion kann, findest du das unter Features. Fang mit einem Social-Media-Beitrag, einem Sharepic oder einem eigenen Notebook an. Guides mit der Markierung Einstieg brauchen kein Vorwissen."
  },
  {
    "url": "/docs/guides/texte-dokumente/antrag-stadtrat",
    "pageTitle": "Wie erstelle ich einen Antrag für meinen Stadt- oder Gemeinderat?",
    "heading": "Wie erstelle ich einen Antrag für meinen Stadt- oder Gemeinderat?",
    "anchor": "",
    "category": "Guides",
    "text": "In etwa zehn Minuten erstellst du einen fertigen Antragsentwurf, der genau die Struktur erfüllt, die dein Gremium erwartet: Beschlussvorschlag, Sachverhalt, Begründung und finanzielle Auswirkungen."
  },
  {
    "url": "/docs/guides/texte-dokumente/antrag-stadtrat",
    "pageTitle": "Wie erstelle ich einen Antrag für meinen Stadt- oder Gemeinderat?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Chat starten. Nutze einfach das Eingabefeld auf der Startseite unter /start, direkt unter der Begrüßung. Präzisen Auftrag schreiben. Die Qualität des Entwurfs hängt von deinen Angaben ab. Definiere klar: Wer soll was tun, bis wann, woher kommt das Geld und was ist der konkrete Anlass? Gib zudem die gewünschten Abschnitte an. Wichtig: Vage Formulierungen wie „Wir wollen was zu Trinkwasser\" führen zu unpräzisen Ergebnissen. Nur wenn Zieljahr, Menge und Zuständigkeit im Auftrag stehen, landen sie auch im Beschlussvorschlag — und genau über den wird abgestimmt. Verwende die Begriffe, die euer Gremium verwendet. In Österreich heißt das Gremium Gemeinderat und der Haushalt Budget oder Voranschlag. Nenne beides im Auftrag beim Namen. Beschlussvorschlag prüfen. Dies ist der einzige Teil, über den tatsächlich abgestimmt wird. Er muss in sich geschlossen und ohne den Rest des Dokuments verständlich sein: eine Handlung, eine Zuständigkeit, eine Frist. Alle Erklärungen gehören stattdessen in den Sachverhalt oder die Begründung. Ergebnis verfeinern. Nutze den Chat, um Details nachzuschärfen."
  },
  {
    "url": "/docs/guides/texte-dokumente/antrag-stadtrat",
    "pageTitle": "Wie erstelle ich einen Antrag für meinen Stadt- oder Gemeinderat?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Zum Beispiel: „Formuliere den Beschlussvorschlag präziser\", „Ergänze einen Prüfauftrag zur Barrierefreiheit\" oder „Wandle den Antrag in eine Anfrage um\"."
  },
  {
    "url": "/docs/guides/texte-dokumente/antrag-stadtrat",
    "pageTitle": "Wie erstelle ich einen Antrag für meinen Stadt- oder Gemeinderat?",
    "heading": "Vor dem Veröffentlichen prüfen",
    "anchor": "#vor-dem-veröffentlichen-prüfen",
    "category": "Guides",
    "text": "Zu allgemeine Formulierungen? Wenn der Antrag zu vage bleibt, fehlten im Auftrag Details. Zurück zu Schritt 2: Frist, Menge, Zuständigkeit, Deckung. Fakten-Check. Paragrafen und Zahlen musst du zwingend selbst prüfen — Gemeindeordnungen unterscheiden sich je Bundesland und je Land stark, einen zitierten Paragrafen nie ungeprüft einreichen (Risiken & Gefahren). Interne Beschlusslagen. Eure eigenen lokalen Vereinbarungen kennt der Grünerator nicht. Hinterlege sie in einem Notebook, dann kann der Antrag darauf aufbauen."
  },
  {
    "url": "/docs/guides/texte-dokumente/antrag-stadtrat",
    "pageTitle": "Wie erstelle ich einen Antrag für meinen Stadt- oder Gemeinderat?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "KI-Chat — alle Rezepte, Quellen und Werkzeuge im Überblick Was kann ich fragen? — Musterfragen zu jeder Fähigkeit"
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Wie bearbeite ich ein Dokument?",
    "anchor": "",
    "category": "Guides",
    "text": "Im Dokumenteditor gibt es drei verschiedene Wege: Du kannst Text direkt bearbeiten, den Chat um eine KI-Änderung bitten oder Änderungen für andere nachvollziehbar vorschlagen. Dieser Guide zeigt, wann du welchen Weg nutzt."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Änderungen für andere vorschlagen",
    "anchor": "#änderungen-für-andere-vorschlagen",
    "category": "Guides",
    "text": "Mit „Änderungen nachverfolgen (Experimentell)“ arbeitest du ähnlich wie im Änderungsmodus einer Textverarbeitung: Deine Bearbeitungen werden markiert und können später angenommen oder abgelehnt werden. Klicke oben rechts auf die drei Punkte („Mehr Aktionen“). Wähle „Änderungen nachverfolgen (Experimentell)“. Ein Häkchen im Menü zeigt, dass der Modus aktiv ist. Bearbeite den Text wie gewohnt. Einfügungen, Löschungen und Formatierungen werden nun als Vorschläge markiert. Der Modus gilt für das ganze Dokument und wird auch mit anderen Bearbeiter*innen synchronisiert. Klicke auf eine markierte Änderung, um „Annehmen“ oder „Ablehnen“ direkt am Text zu wählen. In der Seitenleiste „Änderungen“ kannst du zu jedem Vorschlag springen und ihn einzeln prüfen. Mit „Alle annehmen“ oder „Alle ablehnen“ entscheidest du über sämtliche offenen Vorschläge auf einmal; anschließend musst du die Auswahl noch bestätigen. Auf einem kleinen Bildschirm öffnet sich die Seitenleiste nicht automatisch. Öffne dann erneut „Mehr Aktionen“ und wähle „Änderungen prüfen“. KI-Bearbeitung und Änderungsmodus können nicht gleichzeitig verwendet werden. Übernimm oder verwirf zuerst einen offenen KI-Vorschlag."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Änderungen für andere vorschlagen",
    "anchor": "#änderungen-für-andere-vorschlagen",
    "category": "Guides",
    "text": "Beende umgekehrt den Änderungsmodus, bevor du den Chat um eine Bearbeitung bittest."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Das Dokument mit dem Chat bearbeiten",
    "anchor": "#das-dokument-mit-dem-chat-bearbeiten",
    "category": "Guides",
    "text": "Der Chat rechts kennt den aktuellen Inhalt des geöffneten Dokuments. Er kann Fragen zum Text beantworten, Hintergründe recherchieren und auf Wunsch direkt Änderungen vorschlagen. Klicke oben rechts auf das Chat-Symbol. Prüfe den Schalter mit dem Stift neben dem Eingabefeld: An: Der Chat darf Änderungen im Dokument vorschlagen. Diese Einstellung ist bei einem neuen Dokument vorausgewählt. Aus: Der Chat kann den Inhalt lesen und Fragen beantworten, darf ihn aber nicht bearbeiten. Wenn nur eine bestimmte Stelle geändert werden soll, markiere sie zuerst im Dokument. Über dem Eingabefeld erscheint dann „Auswahl: …“. Ohne Auswahl bezieht sich der Chat auf das gesamte Dokument. Schreibe möglichst genau, was passieren soll, zum Beispiel: „Formuliere den ausgewählten Absatz kürzer und klarer.“ Mit „An“ wird nicht jede Nachricht automatisch zu einer Änderung. Für eine Bearbeitung solltest du ausdrücklich schreiben, was im Dokument geändert werden soll."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Dokument öffnen und direkt bearbeiten",
    "anchor": "#dokument-öffnen-und-direkt-bearbeiten",
    "category": "Guides",
    "text": "Öffne Office und klicke auf das gewünschte Dokument. Klicke an die Stelle im Dokument, die du ändern möchtest. Du kannst sofort schreiben, Text löschen oder neue Absätze mit Enter anlegen. Es gibt keinen Speichern-Button: Deine Änderungen werden automatisch synchronisiert. Markiere Text, um die schwebende Werkzeugleiste zu öffnen. Dort kannst du unter anderem den Absatztyp ändern, Text fett oder kursiv setzen, ausrichten, verlinken oder kommentieren. Für einen neuen Block kannst du auch / tippen und anschließend zum Beispiel eine Überschrift oder Liste auswählen. Den Dokumenttitel änderst du mit einem Klick auf den Titel oben links. Mit den Pfeilen oben rechts machst du deine letzte Bearbeitung rückgängig oder stellst sie wieder her. Auf der Tastatur funktionieren dafür auch Strg/⌘ + Z und Strg/⌘ + Umschalt + Z."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "KI-Vorschlag prüfen",
    "anchor": "#ki-vorschlag-prüfen",
    "category": "Guides",
    "text": "Während „KI schreibt …“ angezeigt wird, wartest du, bis der Vorschlag fertig ist. Danach siehst du Einfügungen und Löschungen direkt im Text: Übernehmen schreibt den Vorschlag dauerhaft in das gemeinsame Dokument. Verwerfen entfernt den Vorschlag und lässt den bisherigen Text unverändert. Prüfe den geänderten Text immer vollständig, bevor du ihn übernimmst. Wenn du während der Prüfung den Tab schließt oder die Seite neu lädst, kann der noch nicht übernommene KI-Vorschlag verloren gehen."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Dokumente: was der Editor kann KI im Editor: alle KI-Funktionen im Überblick"
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Welcher Weg passt wann?",
    "anchor": "#welcher-weg-passt-wann",
    "category": "Guides",
    "text": "Direkt bearbeiten: für eigene, sofort gültige Korrekturen und neue Inhalte. Chat mit „An“: wenn die KI einen Abschnitt umformulieren, kürzen oder ergänzen soll. Du entscheidest anschließend über den gesamten KI-Vorschlag. Änderungen nachverfolgen: wenn andere Personen deine einzelnen manuellen Änderungen prüfen sollen. Chat mit „Aus“: wenn du nur eine Frage zum Dokument stellen oder recherchieren möchtest."
  },
  {
    "url": "/docs/guides/texte-dokumente/dokument-bearbeiten",
    "pageTitle": "Wie bearbeite ich ein Dokument?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Du kannst nicht tippen? Prüfe, ob oben „Lesezugriff“ angezeigt wird. Dann fehlen dir Bearbeitungsrechte. Der Chat ändert nichts? Prüfe, ob der Stift-Schalter auf „An“ steht, und formuliere ausdrücklich eine Bearbeitungsanweisung. Die KI bearbeitet die falsche Stelle? Markiere zuerst den gewünschten Text und prüfe, ob „Auswahl: …“ über dem Chatfeld erscheint. KI-Bearbeitung ist nicht verfügbar? Beende zuerst „Änderungen nachverfolgen“. Beide Funktionen verwenden dieselben Änderungsmarkierungen. Der Export ist blockiert? Nimm alle offenen Änderungen an oder lehne sie ab. Dokumente mit offenen Änderungsvorschlägen können nicht exportiert werden."
  },
  {
    "url": "/docs/guides/texte-dokumente/social-media-beitrag",
    "pageTitle": "Wie schreibe ich einen Social Media Beitrag?",
    "heading": "Wie schreibe ich einen Social Media Beitrag?",
    "anchor": "",
    "category": "Guides",
    "text": "In etwa fünf Minuten erstellst du einen fertigen Post für Instagram, Facebook, LinkedIn, X oder ein Reel — im Ton der Plattform, in der passenden Länge, auf Wunsch mit Sharepic."
  },
  {
    "url": "/docs/guides/texte-dokumente/social-media-beitrag",
    "pageTitle": "Wie schreibe ich einen Social Media Beitrag?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Chat starten. Nutze einfach das Eingabefeld auf der Startseite unter /start, direkt unter der Begrüßung. Präzisen Auftrag schreiben. Der Post kann nur so konkret werden wie deine Angaben. Nenne Anlass, Ort, Uhrzeit, wer kommt, was es gibt — und für wen du schreibst. Wichtig: Dass „Instagram-Beitrag\" im Auftrag steht, genügt — die Plattform musst du nicht extra auswählen. „Schreib was zum Stadtfest\" liefert dagegen Floskeln: Uhrzeit, Adresse und Namen erfindet der Grünerator nicht. Ergebnis verfeinern. „Kürzer\", „weniger Emojis\", „anderer Einstieg\" — die Angaben musst du dabei nicht wiederholen. Bild dazuholen. „Mach ein Sharepic daraus\" oder @sharepic. Zum Feinschliff öffnet sich der Editor, der Text bleibt erhalten."
  },
  {
    "url": "/docs/guides/texte-dokumente/social-media-beitrag",
    "pageTitle": "Wie schreibe ich einen Social Media Beitrag?",
    "heading": "Vor dem Veröffentlichen prüfen",
    "anchor": "#vor-dem-veröffentlichen-prüfen",
    "category": "Guides",
    "text": "Der Post klingt beliebig? Dann fehlten Angaben. Zurück zu Schritt 2: konkreter Anlass, Ort, Datum, Namen. Zahlen, Zitate und Namen prüfst du selbst — siehe Risiken & Gefahren. Kennzeichnung nicht vergessen, wenn der Beitrag KI-generiert ist: Kennzeichnungs-Guide. In Gesprächen von vor August 2026 steht ein Social-Media-Post in einer eigenen Karte mit dem Kennzeichen Experimentell. Diese Karten kannst du weiterhin im Chat überarbeiten. Neu geschriebene Posts kommen als normaler Text — den Weg über die Karte gibt es nicht mehr."
  },
  {
    "url": "/docs/guides/texte-dokumente/social-media-beitrag",
    "pageTitle": "Wie schreibe ich einen Social Media Beitrag?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "KI-Chat — alle Rezepte, Quellen und Werkzeuge im Überblick Was kann ich fragen? — Musterfragen zu jeder Fähigkeit"
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Wie vertone ich einen Text?",
    "anchor": "",
    "category": "Guides",
    "text": "Mit Grünerator Voice verwandelst du Text in eine Audiodatei. Du kannst damit eine Vorlesefassung, eine Ansage für den Anrufbeantworter oder eine Audiodeskription erstellen. Am Ende kannst du das Ergebnis anhören, herunterladen oder per Link teilen."
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Damit die Aufnahme natürlich klingt",
    "anchor": "#damit-die-aufnahme-natürlich-klingt",
    "category": "Guides",
    "text": "Schreibe fürs Ohr. Kurze Sätze und klare Übergänge lassen sich leichter verstehen als verschachtelte Schriftsprache. Schreibe Abkürzungen aus. Aus „OV“, „z. B.“ oder einer Webadresse entsteht sonst nicht immer die gewünschte Aussprache. Prüfe Eigennamen besonders sorgfältig. Bei ungewöhnlichen Namen kann eine lautnahe Schreibweise helfen. Höre das Ergebnis danach noch einmal vollständig an. Nutze Pausen gezielt. Eine Pause zwischen Begrüßung, Information und Kontaktmöglichkeit macht besonders Anrufbeantworter-Ansagen verständlicher. Kontrolliere KI-Entwürfe. Der Entwurfsassistent hilft beim Formulieren, kennt aber nicht automatisch eure tatsächlichen Erreichbarkeiten oder Kontaktdaten."
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Voice öffnen. Öffne im Bereich Arbeiten unter Weitere den Eintrag Voice. Direkt erreichbar ist das Werkzeug auch unter /voice. Text einfügen und für das Hören prüfen. Trage in das Textfeld den Text ein, der gesprochen werden soll. Voice liest grundsätzlich das vor, was dort steht. Schreibe deshalb Abkürzungen aus und entferne Links, Fußnoten oder Zeichen, die nicht mitgesprochen werden sollen. Wenn du noch keinen fertigen Text hast, klicke unter dem Textfeld auf „Text mit KI entwerfen“ (auf dem Handy das Funkel-Symbol). Je nach Aufnahmeart fragt der Grünerator nach den nötigen Angaben und setzt anschließend einen Entwurf in das Textfeld. Der Entwurf wird noch nicht vertont: Lies ihn vollständig durch und korrigiere Namen, Telefonnummern, Uhrzeiten und Aussprache. Liegt der Text schon als Datei vor, etwa ein Antrag oder eine Pressemitteilung, klicke auf „Datei einfügen“ (auf dem Handy das Dokument-Symbol) und wähle eine PDF- oder Word-Datei (DOCX). Der Text landet an der Stelle des Cursors. Seitenzahlen, am Zeilenende getrennte Wörter und Zeilenumbrüche aus dem Layout räumt Voice dabei auf; Kopf- und Fußzeilen, Fußnoten und Tabellen prüfst du selbst."
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Ist die Datei länger als das, was ins Textfeld passt, fügt Voice nur den Anfang ein und sagt dir, wie viel fehlt. Pausen setzen. Setze den Cursor an die gewünschte Stelle und klicke auf „Pause einfügen“ (auf dem Handy das Pause-Symbol). Im Text erscheint [Pause]; in der fertigen Aufnahme dauert diese Pause eine halbe Sekunde. Für eine längere Pause kannst du die Schaltfläche mehrfach verwenden. Einstellungen prüfen. Unter dem Textfeld steht in einer Zeile, was gerade eingestellt ist, zum Beispiel „Vorlesefassung · Männlich 1 · Normal“. Klicke darauf, um die Einstellungen aufzuklappen (auf dem Handy öffnen sie sich von unten): Art der Aufnahme: Vorlesefassung macht aus einem geschriebenen Text eine Hörfassung und ist voreingestellt. Anrufbeantworter erstellt eine Ansage für ein Büro, eine Ortsgruppe oder ein Abgeordnetenbüro. Audiodeskription beschreibt ein Sharepic, Plakat oder Video für Menschen, die es nicht sehen. Die Art ändert die Hinweise im Textfeld und die erlaubte Textlänge. Stimme: Mit dem Lautsprecher neben der Auswahl hörst du eine Probe. Tempo: „Langsam“, „Normal“ oder „Schnell“."
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Neben der Schaltfläche „Vertonen“ zeigt Voice während des Schreibens die ungefähr erwartete Audiodauer an. Audio erzeugen. Klicke auf „Vertonen“ und warte, bis die Aufnahme fertig ist. Längere Vorlesefassungen teilt Voice automatisch in mehrere Abschnitte und setzt sie wieder zu einer Datei zusammen. Ergebnis prüfen und verwenden. Spiele die Aufnahme zuerst direkt im Browser ab. Über „Herunterladen“ wählst du das passende Format: MP3 eignet sich für Messenger, Websites und Podcasts. Telefon-WAV ist für Telefonanlagen wie Fritz!Box, Asterisk und 3CX vorbereitet. Mit „Link kopieren“ teilst du eine abspielbare Version. Das Ergebnis wird außerdem automatisch in der Mediathek gespeichert; über „Zuletzt vertont“ findest du es später wieder. Änderst du danach Text oder Einstellungen, weist Voice darauf hin — mit „Neu vertonen“ entsteht eine aktualisierte Datei."
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Barrierefreiheit — Inhalte für möglichst viele Menschen zugänglich machen Deine Daten im Grünerator — wie der Grünerator mit Inhalten und Daten umgeht"
  },
  {
    "url": "/docs/guides/texte-dokumente/text-vertonen",
    "pageTitle": "Wie vertone ich einen Text?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "„Vertonen“ ist ausgegraut? Das Textfeld ist leer oder eine Aufnahme wird bereits erzeugt. Der Text wird an einer Stelle falsch gesprochen? Ändere die Schreibweise im Textfeld und erzeuge eine neue Aufnahme. Satzzeichen und ausgeschriebene Begriffe helfen bei Betonung und Aussprache. „Datei einfügen“ klappt nicht? Unterstützt werden PDF und DOCX mit höchstens 20 Seiten. Eine ODT-Datei speicherst du vorher als PDF oder DOCX. Der Text ist zu lang? Beachte den Zeichenzähler unter dem Textfeld. Die Vorlesefassung erlaubt bis zu 24.576 Zeichen; Anrufbeantworter und Audiodeskription haben niedrigere, in der Oberfläche angezeigte Grenzen. Das Tagesbudget ist aufgebraucht? Voice zeigt nach einer Aufnahme die verbleibenden Bäume an. Neue Vertonungen sind wieder möglich, sobald das tägliche Budget zurückgesetzt wurde. Der Download schlägt fehl? Die Aufnahme bleibt in der Mediathek gespeichert. Öffne „Zuletzt vertont“ und versuche den Download dort erneut."
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Wie übersetze ich Texte und Dokumente?",
    "anchor": "",
    "category": "Guides",
    "text": "Der Übersetzer überträgt eingegebenen Text oder eine vollständige Datei mit DeepL in eine andere Sprache. Das Grünen-Glossar wird automatisch verwendet, wenn für das gewählte Sprachpaar eines hinterlegt ist."
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Ein vollständiges Dokument übersetzen",
    "anchor": "#ein-vollständiges-dokument-übersetzen",
    "category": "Guides",
    "text": "Wechsle oben zum Bereich „Dokument“. Klicke auf „Datei auswählen oder hierher ziehen“ oder ziehe die Datei in das Upload-Feld. Unterstützt werden unter anderem Word-, PowerPoint-, Excel-, PDF-, Text-, HTML-, Untertitel- und Bilddateien; die vollständige Liste steht direkt unter dem Feld. Die Datei darf höchstens 30 MB groß sein. Wähle Ausgangssprache und Zielsprache. Wenn für die Zielsprache ein Grünen-Glossar vorhanden ist, musst du die Ausgangssprache ausdrücklich auswählen. „Automatisch erkennen“ ist dann deaktiviert und die Oberfläche erklärt den Grund. Bei einer PDF-Datei kannst du zusätzlich „Als bearbeitbare Word-Datei (.docx) ausgeben“ auswählen. Ohne diese Option bleibt das Ausgabeformat eine PDF. Klicke auf „Dokument übersetzen“. Die Seite zeigt den Fortschritt und gegebenenfalls die geschätzte Restzeit an. Sobald „Fertig“ erscheint, klicke auf „Herunterladen“. Der Dateiname wird automatisch für die übersetzte Fassung angepasst. Dokumente werden von DeepL mit mindestens 50.000 Zeichen abgerechnet. Der Übersetzer zeigt dein verbleibendes tägliches Baum-Budget direkt auf der Seite an; 20.000 Zeichen entsprechen einem Baum."
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Einen Text übersetzen",
    "anchor": "#einen-text-übersetzen",
    "category": "Guides",
    "text": "Übersetzer öffnen. Öffne im Bereich Arbeiten unter Weitere den Eintrag Übersetzer. Direkt erreichbar ist das Werkzeug auch unter /uebersetzer. Der Bereich „Text“ ist beim Öffnen bereits ausgewählt. Sprachen wählen. Links unter „Von“ legst du die Ausgangssprache fest. In den meisten Fällen kannst du „Automatisch erkennen“ ausgewählt lassen. Rechts unter „Nach“ wählst du die gewünschte Zielsprache. Häufig verwendete Sprachen stehen direkt in der Leiste; über den Pfeil öffnest du die vollständige Liste. Wenn die Zielsprache verschiedene Anreden unterstützt, erscheint rechts ein Regler-Symbol mit dem Namen „Anrede“. Dort kannst du „Standard“, „Förmlich (Sie)“ oder „Vertraut (du)“ wählen. Text eingeben oder einfügen. Schreibe den Ausgangstext in das linke Feld. Bei Texten mit höchstens 2.000 Zeichen beginnt die Übersetzung automatisch, sobald du kurz nicht mehr tippst. Du musst keine Schaltfläche drücken. Lange Texte bewusst starten. Hat der Text mehr als 2.000 Zeichen, erscheint der Hinweis „Langer Text — auf Knopfdruck übersetzen.“ Klicke dann auf „Übersetzen“. Insgesamt sind bis zu 50.000 Zeichen möglich. Ergebnis prüfen und kopieren. Die Übersetzung erscheint rechts."
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Einen Text übersetzen",
    "anchor": "#einen-text-übersetzen",
    "category": "Guides",
    "text": "Bei automatischer Erkennung wird darunter die erkannte Ausgangssprache angezeigt. Dort siehst du auch, ob das Grünen-Glossar angewendet wurde. Klicke auf „Kopieren“, um die Übersetzung in die Zwischenablage zu übernehmen. Mit der Schaltfläche „Sprachen tauschen“ kannst du Ausgangs- und Zielsprache wechseln. Wenn die Ausgangssprache automatisch erkannt wird, ist die Schaltfläche verfügbar, sobald die erste Übersetzung fertig ist."
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Gute Übersetzungen prüfen",
    "anchor": "#gute-übersetzungen-prüfen",
    "category": "Guides",
    "text": "Namen, Zahlen und Links kontrollieren. Sie sollten in der Übersetzung unverändert oder passend formatiert sein. Anrede bewusst festlegen. „Sie“ und „du“ prägen den ganzen Text. Prüfe trotzdem, ob die Übersetzung durchgängig zur Zielgruppe passt. Fachbegriffe nicht blind übernehmen. Der Hinweis „Grünen-Glossar angewendet“ bestätigt, dass hinterlegte Begriffe verwendet wurden. Er ersetzt nicht die inhaltliche Schlussprüfung. Layout von Dokumenten ansehen. Öffne die heruntergeladene Datei und kontrolliere Seitenumbrüche, Tabellen, Textfelder und Schriftgrößen. Übersetzter Text kann länger oder kürzer als das Original sein. Besonders wichtige Inhalte gegenlesen lassen. Bei rechtlichen, finanziellen oder öffentlich sensiblen Texten sollte eine sprachkundige Person die Fassung freigeben."
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie bearbeite ich ein Dokument? — übersetzten Text im Office weiterbearbeiten Deine Daten im Grünerator — wie der Grünerator mit Inhalten und Daten umgeht"
  },
  {
    "url": "/docs/guides/texte-dokumente/texte-dokumente-uebersetzen",
    "pageTitle": "Wie übersetze ich Texte und Dokumente?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Es erscheint keine Übersetzung? Warte nach dem Tippen einen kurzen Moment. Bei mehr als 2.000 Zeichen musst du „Übersetzen“ anklicken. „Dokument übersetzen“ ist ausgegraut? Prüfe, ob eine unterstützte Datei gewählt ist und ob Ausgangs- und Zielsprache vollständig festgelegt sind. Für ein Glossar kann eine ausdrücklich gewählte Ausgangssprache nötig sein. Die Datei wird abgelehnt? Prüfe Dateiendung und Größe. Zulässige Formate und die Grenze von 30 MB stehen unter dem Upload-Feld. Das Tagesbudget ist aufgebraucht? Die Seite zeigt die verbleibenden Bäume an. Neue Übersetzungen sind wieder möglich, sobald das tägliche Budget zurückgesetzt wurde. Der Download schlägt fehl? Klicke nach der Fehlermeldung erneut auf „Herunterladen“. Das fertige Ergebnis bleibt für einen weiteren Versuch verfügbar."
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
    "text": "Öffne im Grünerator Account-Menü → Konnektoren oder Einstellungen → Konnektoren. Suche unter Dienste verbinden nach deinem Anbieter und klicke auf Verbinden. Prüfe im Anmeldefenster, welches Konto du verbindest und welche Berechtigungen angefragt werden. Dienst | Welchen Eintrag wählst du? | Anmeldung | ----------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------ | Tally | Tally | Anmeldung bei Tally; alternativ oder API-Key | Typeform | Typeform für das reguläre Rechenzentrum | Anmeldung bei Typeform | Typeform mit EU-Hosting | Typeform (EU – .com) oder Typeform (EU – .eu) passend zu eurem Konto | Anmeldung bei Typeform | Die beiden EU-Einträge sind nicht austauschbar. EU-Hosting wird durch dein Typeform-Konto bestimmt, nicht durch die Sprache oder deinen Wohnort. Wenn du unsicher bist, kläre das mit eurer Administration oder dem Typeform-Support. Einzelheiten stehen in der Typeform-Anleitung zur MCP-Verbindung. Nach der Anmeldung erscheint der Dienst unter Verbunden. Prüfe Aktiv und klicke auf Testen. Wenn der Dienst schon verbunden ist, reicht diese Prüfung."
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
    "text": "Problem | Nächster Schritt | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | Der Chat liefert nur einen Textvorschlag | Wähle den verbundenen Dienst über @ aus und fordere ausdrücklich einen Entwurf in diesem Dienst an. | Es gibt nur einen leeren Entwurf | Prüfe, ob weitere Freigaben für Felder oder Einstellungen ausstehen. | Eine Pflichtangabe oder Auswahl stimmt nicht | Nenne das betroffene Feld und die gewünschte Änderung; lasse nur den vorhandenen Entwurf ändern. | Der Chat will noch einmal ein Formular anlegen | Lehne die Doppelanlage ab. Stoppe den Lauf und verweise in einer neuen Anfrage auf den bestehenden Entwurf. | Typeform meldet Konto- oder Zugriffsprobleme | Prüfe verbundenes Konto, Workspace und den zum Rechenzentrum passenden Eintrag. | Eine Typeform-Funktion ist nicht verfügbar | Prüfe die Meldung des Dienstes; manche Funktionen hängen vom Tarif und den Kontoberechtigungen ab. |"
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Wie binde ich die Grüne Wolke ein?",
    "anchor": "",
    "category": "Guides",
    "text": "Die Grüne Wolke ist unser sicherer Cloud-Speicher für alle grünen Organisationen. Über einen öffentlichen Freigabe-Link kann der Grünerator deine Wolke-Dateien lesen: Du kannst Ordner durchstöbern, Dateien in Notebooks importieren, Dokumente aus der Wolke in den Docs-Editor holen und Dateien im Chat erwähnen. Der Zugriff ist ausschließlich lesend — der Grünerator schreibt, ändert und löscht nichts in deiner Wolke."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Im Chat",
    "anchor": "#im-chat",
    "category": "Guides",
    "text": "Sobald eine Verbindung steht, kann der Chat damit arbeiten, ohne dass du erst eine Datei aussuchst. Frag einfach: „Welche Wolke-Ordner habe ich?\", „Was liegt in Anträge?\", „Such mir die Datei mit Parteitag im Namen\" oder „Lies mir rede.pdf vor\" — Zitate aus der Datei erscheinen wie bei jeder anderen Quelle. Du kannst auch eine neue Verbindung direkt im Chat anlegen: füge den Freigabe-Link in eine Nachricht ein — oder häng ihn über @link an. Der Grünerator prüft ihn zuerst und fragt dich dann, ob er ihn hinzufügen soll — gespeichert wird nichts, bevor du zustimmst. Über @wolke bleibt daneben die Dateiauswahl im Eingabefeld, wenn du genau eine bestimmte Datei anhängen willst. Auch hier gilt der Zugriff von oben: Der Chat liest, listet und sucht — er legt nichts an, ändert nichts und löscht nichts in deiner Wolke. Und er sieht ausschließlich das, was in den freigegebenen Ordnern liegt; deine übrige Wolke bleibt unsichtbar."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Schritt 1: Ordner auswählen",
    "anchor": "#schritt-1-ordner-auswählen",
    "category": "Guides",
    "text": "Öffne die Grüne Wolke in einem neuen Tab, melde dich an und wähle den Ordner aus, dessen Inhalte du im Grünerator nutzen möchtest. Ein eigener Ordner wie \"Grünerator\" oder \"Teilen\" hilft dabei, den Zugriff überschaubar zu halten — der Grünerator sieht nur, was in dem freigegebenen Ordner liegt."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Schritt 2: Öffentlichen Link erstellen",
    "anchor": "#schritt-2-öffentlichen-link-erstellen",
    "category": "Guides",
    "text": "Wähle den Ordner aus und klicke rechts auf „Teilen\". Klicke dann unten auf „Öffentlichen Link erstellen\", um einen Freigabe-Link zu generieren. Die Standard-Berechtigung „Nur anzeigen\" genügt — mehr Rechte braucht der Grünerator nicht. Wichtig: Wähle nicht „Dateien ablegen\" — eine solche Upload-Freigabe erlaubt kein Lesen, der Grünerator kann daraus nichts abrufen."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Schritt 3: Link kopieren und verwenden",
    "anchor": "#schritt-3-link-kopieren-und-verwenden",
    "category": "Guides",
    "text": "Der öffentliche Link wurde erstellt! Im Grünerator führt dich unter Einstellungen → Wolke (erreichbar über das Konto-Menü am unteren Rand der Seitenleiste) ein Einrichtungs-Assistent Schritt für Schritt durch die Verbindung: Link einfügen, optional benennen — der Grünerator testet die Verbindung dann automatisch und zeigt dir bei Problemen konkrete Lösungshinweise. Der Link sollte etwa so aussehen: https://wolke.netzbegruenung.de/s/AbCdEfGhIj"
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Was du benötigst",
    "anchor": "#was-du-benötigst",
    "category": "Guides",
    "text": "Für die Einrichtung brauchst du Zugang zur Grünen Wolke unter wolke.netzbegruenung.de, einen Ordner mit den Dateien, die der Grünerator sehen soll, und etwa 5 Minuten Zeit."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Weitere Tipps für die Nutzung",
    "anchor": "#weitere-tipps-für-die-nutzung",
    "category": "Guides",
    "text": "Organisiere deine Dateien in thematischen Ordnern und nutze aussagekräftige Namen — etwa \"Anträge\", \"Pressemitteilungen\" oder \"Reden\". So findet der Grünerator (und du) die richtigen Dokumente schneller, zum Beispiel beim Import in ein Notebook oder beim Erwähnen einer Datei im Chat."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Wie erstelle ich ein eigenes Notebook? Dateien im Chat hinzufügen"
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Falls die Verbindung nicht klappt, prüfe, ob der Link über „Öffentlichen Link erstellen\" erzeugt wurde, ob der Ordner noch existiert und ob der Link passwortgeschützt ist — passwortgeschützte Links kann der Grünerator nicht öffnen. Meldet der Grünerator, die Verbindung sei abgelaufen oder abgewiesen, wurde der Link in der Wolke gelöscht, ist abgelaufen oder nachträglich mit einem Passwort versehen worden. Erstelle dann einen neuen Link und verbinde ihn unter Einstellungen → Wolke neu. Meldet er eine Upload-Freigabe („Dateien ablegen\"), erstelle einen neuen Link mit der Berechtigung „Nur anzeigen\" — aus einer reinen Upload-Freigabe kann er nichts lesen. Öffne die Grüne Wolke und folge der Anleitung Schritt für Schritt."
  },
  {
    "url": "/docs/guides/verbinden/gruene-wolke-einbinden",
    "pageTitle": "Wie binde ich die Grüne Wolke ein?",
    "heading": "Wichtige Hinweise",
    "anchor": "#wichtige-hinweise",
    "category": "Guides",
    "text": "Der Grünerator greift nur lesend auf deine Wolke zu. Ein Link mit der Berechtigung „Nur anzeigen\" reicht deshalb aus. Links mit „Kann bearbeiten\" funktionieren ebenfalls — der Grünerator nutzt die Schreibrechte nie, du kannst die Berechtigung in der Wolke bedenkenlos auf „Nur anzeigen\" zurückstellen. Nicht geeignet ist dagegen die Berechtigung „Dateien ablegen\": Eine reine Upload-Freigabe erlaubt kein Lesen. Der Link darf nicht passwortgeschützt sein. Er funktioniert auch ohne Ablaufdatum, und du kannst ihn in der Wolke jederzeit deaktivieren — damit endet auch der Zugriff des Grünerators. Beachte: Ein öffentlicher Freigabe-Link ist für alle nutzbar, die ihn kennen. Teile ihn nur dort, wo das in Ordnung ist, und gib nur Ordner frei, deren Inhalte dafür geeignet sind."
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
    "text": "Öffne in Claude Settings → Connectors. Klicke auf Add custom connector. Trage Grünerator als Namen und https://mcp.gruenerator.eu als Server-Adresse ein. Speichere die Verbindung, melde dich beim Grünerator an und bestätige den Zugriff. Aktiviere den Grünerator im Chat unter Search and tools. Bei Team- und Enterprise-Konten muss eine organisationsweite Verbindung zunächst von einer administrierenden Person angelegt werden. Details stehen in der offiziellen Claude-Anleitung."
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
    "heading": "OpenWebUI",
    "anchor": "#openwebui",
    "category": "Guides",
    "text": "Für diese Schritte brauchst du Administrationsrechte in deiner OpenWebUI-Installation. Die Installation muss externe MCP-Server über Streamable HTTP unterstützen. Öffne Admin Settings → Integrations. Klicke unter External Tool Servers auf + Add Connection. Wähle MCP (Streamable HTTP). Trage Grünerator als Namen und https://mcp.gruenerator.eu als Server-Adresse ein. Wähle OAuth 2.1, speichere und bestätige die Anmeldung beim Grünerator. Aktiviere den Server anschließend in der Werkzeugauswahl des Chats. Die Menünamen können sich je nach installierter Version unterscheiden. Maßgeblich ist die OpenWebUI-Dokumentation."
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
    "text": "ein Grünerator-Konto ein Konto bei einem KI-Chat, der eigene MCP-Verbindungen unterstützt bei Arbeits- oder Organisationskonten gegebenenfalls die Freigabe einer administrierenden Person Für alle Anwendungen verwendest du dieselbe Server-Adresse: Ältere Anleitungen nennen zusätzlich /mcp oder /v2. Diese Adressen werden weiterhin weitergeleitet; für eine neue Verbindung genügt die Adresse oben."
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
    "text": "Suche unter Dienste verbinden nach dem Namen. Du kannst die Liste zusätzlich über die Kategorien filtern. Das kuratierte Verzeichnis enthält aktuell Einträge:"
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
    "text": "Diese Dienste benötigen keine eigene Anmeldung. Sie stehen wie jeder andere Dienst als Karte unter Dienste verbinden. Ein Klick auf Verbinden genügt, danach erscheint der Dienst unter Verbunden: Welche Einträge tatsächlich angezeigt werden, hängt von der aktuellen Bereitstellung ab. Der Schalter Aktiv entscheidet, ob der Chat einen Dienst verwenden darf. Mit Testen kannst du prüfen, ob dessen Werkzeuge erreichbar sind, und mit Entfernen trennst du den Dienst wieder — dann steht er wieder im Verzeichnis. Erwähne den gewünschten Dienst in deiner ersten Anfrage möglichst ausdrücklich mit @, zum Beispiel: Wie wird das Wetter am Samstag in Münster? Nutze @wetter. Ohne @ verwendet der Chat einen bereitgestellten Dienst nur, wenn du ihn angeheftet oder im selben Gespräch schon verwendet hast. Allein am Namen erkennt er ihn nicht — „Wetter\" oder „Gesetze\" kommen in vielen Anfragen vor, die gar keinen Dienst meinen."
  },
  {
    "url": "/docs/guides/verbinden/konnektoren-einrichten",
    "pageTitle": "Wie richte ich Konnektoren für den Chat ein?",
    "heading": "Einen eigenen MCP-Server hinzufügen",
    "anchor": "#einen-eigenen-mcp-server-hinzufügen",
    "category": "Guides",
    "text": "Für einen Server außerhalb des Verzeichnisses öffnest du Eigenen MCP-Server hinzufügen und trägst Name sowie Server-URL ein. Der aktuelle manuelle Dialog bindet den Server ohne zusätzlichen Anmeldeablauf ein. Verwende ihn deshalb nur für einen Server, der keine Anmeldung benötigt und dessen Herkunft du kennst. Benötigt ein Server OAuth oder einen Token, nutze nach Möglichkeit seinen Eintrag im Verzeichnis. Dort kann der Grünerator den passenden Anmeldeablauf anzeigen."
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
    "text": "Weil die Verbindung an deinem Konto hängt, erreicht dein Assistent auch das, was im Grünerator dir gehört: Dokumente, Tabellen und Präsentationen, Boards und Aufgaben, Notebooks, Projekte und Medien — je nachdem, wozu du beim Verbinden zugestimmt hast. „Liste meine Notebooks auf\" „Was steht in meinem Wahlkampf-Notebook zur Verkehrswende?\" „Welche Aufgaben sind bei mir noch offen?\" „Leg mir ein Dokument mit einer Rede zum Thema X an\" Beim Notebook bekommst du eine belegte Antwort samt Quellenliste zurück. Die Suche im Parteikorpus liefert dagegen die gefundenen Textstellen und keine fertig formulierte Antwort — die schreibt dein KI-Assistent selbst daraus. Das ist der Unterschied zum Grünerator-Chat, der die Synthese übernimmt. Aktionen, die etwas löschen oder nach außen sichtbar machen, fragen immer zuerst nach. Erst nach deinem Ja werden sie ausgeführt."
  },
  {
    "url": "/docs/guides/verbinden/mcp-was-kann-ich-fragen",
    "pageTitle": "Was kann ich den Grünerator in ChatGPT & Co. fragen?",
    "heading": "Ergebnisse filtern",
    "anchor": "#ergebnisse-filtern",
    "category": "Guides",
    "text": "Du kannst die Suchergebnisse nach Kategorien einschränken. Sag der KI einfach, wonach du filtern möchtest: „Zeig mir nur Praxishilfen im KommunalWiki zum Thema Haushalt\" „Europa-Analysen der Böll-Stiftung\" „Nur Fachtexte der Bundestagsfraktion zur Energiewende\""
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
    "text": "Erstellt plattformgerechte Inhalte für Presse und soziale Medien. Plattform | Format | Länge | -------------------- | ------------------------------------------- | ------------------ | Pressemitteilung | Journalistisch mit Lead-Absatz und W-Fragen | ca. 2.000 Zeichen | Instagram | Visuell ansprechend mit Hashtags | max. 600 Zeichen | Facebook | Locker, Community-fokussiert | 300–700 Zeichen | Twitter / X | Prägnant und direkt | max. 280 Zeichen | LinkedIn | Professionell, analytisch | max. 600 Zeichen | Reel / TikTok | 3-Akt-Skript (Hook → Main → CTA) | max. 1.500 Zeichen | Aktionsideen gehören trotz thematischer Nähe nicht in diese Tabelle: Sie sind ein Rezept des universellen Textassistenten, keine Plattform-Variante der Öffentlichkeitsarbeit. Frag einfach direkt danach. „Schreibe eine Pressemitteilung zum neuen Radverkehrskonzept\" „Erstelle einen Instagram-Post zur Verkehrswende\" „Schreibe ein Reel-Skript über bezahlbares Wohnen\" ---"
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
    "text": "Die Suche funktioniert in drei Modi — du musst den Modus normalerweise nicht angeben, denn der Standardmodus (Hybrid) liefert die besten Ergebnisse: Modus | Wann sinnvoll? | Beispiel | --------------------- | ------------------------------------ | ---------------------------------------------- | Hybrid (Standard) | Für fast alle Anfragen | „Was sagen die Grünen zu Klimaschutz?\" | Text | Exakte Begriffe, Paragraphen, Zahlen | „Finde §20a GG\", „Regierungsprogramm 2025\" | Semantisch | Abstrakte Konzepte, Argumente | „Argumente für die Verkehrswende\" | ---"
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
    "heading": "Verfügbare Filter je Sammlung",
    "anchor": "#verfügbare-filter-je-sammlung",
    "category": "Guides",
    "text": "Sammlung | Filterbar nach | -------------------------------------------- | ------------------------------------------------------------------ | Alle | Themenbereich (primarycategory) | KommunalWiki | + Inhaltstyp (z.B. Praxishilfe, Artikel), Unterkategorien | Böll-Stiftung | + Inhaltstyp, Unterkategorien, Region (z.B. Europa, Asien, Nahost) | Bundestagsfraktion, gruene.de, gruene.at | + Land (DE/AT) | Landesverbände | + Inhaltstyp (Typ), Themenbereich (Kategorie) | Die KI fragt automatisch die verfügbaren Filterwerte ab, bevor sie filtert. Du musst dir also keine exakten Werte merken — beschreib einfach, was du suchst. ---"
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
    "text": "Der Server durchsucht verschiedene Dokumentensammlungen — überregionale Sammlungen und Landesverbände: Beispielfragen: „Was steht im Grundsatzprogramm zu X?\" · „Bundestags-Position zu X\" · „Wie macht man X in der Kommune?\" · „Wie hat Abgeordnete*r X bei Y abgestimmt?\""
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
    "text": "Konnektoren einrichten erklärt Verbindung, Werkzeugfreigaben und Verwaltung im Grünerator. Sally: Allgemeines MCP-Setup beschreibt die Einrichtung auf Sally-Seite. Grünerator mit ChatGPT & Co. verbinden beschreibt den umgekehrten Weg: Grünerator-Funktionen in einem anderen KI-Chat verwenden. Oberflächen und Sally-Verbindung am 26. Oktober 2026 geprüft. Die Screenshots zeigen Einrichtung, Konnektorstatus und gekennzeichnete fiktive Chat-Beispiele; persönliche Kontodaten, echte Meetinginhalte und vorhandene Schlüssel sind nicht abgebildet."
  },
  {
    "url": "/docs/guides/verbinden/sally-meetings-transkribieren",
    "pageTitle": "Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Problem | Nächster Schritt | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | Sally ist verbunden, wird im Chat aber nicht genutzt | Prüfe Aktiv und wähle Sally ausdrücklich über die @-Vorschläge aus. | Die Anmeldung öffnet sich nicht | Erlaube Pop-ups für den Grünerator und starte Verbinden erneut. | Der Token wird abgelehnt | Prüfe Vollständigkeit und Ablaufdatum. Verwende den Token aus Integrationen → MCP ohne Bearer im Grünerator-Feld. | Token erstellen fehlt oder Sally MCP ist deaktiviert | Lass die Freigabe im Sally-Unternehmenskonto durch eure Administration prüfen. | Das Gespräch wird nicht gefunden | Prüfe Titel, Zeitraum, Unternehmenskonto und deinen Zugriff direkt in Sally. Suche zunächst nach wenigen markanten Stichwörtern. | Die Zusammenfassung lässt einen wichtigen Punkt aus | Bitte ausdrücklich um Prüfung des Transkripts und um eine Belegstelle. |"
  },
  {
    "url": "/docs/guides/wissen-projekte/eigenes-notebook-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Notebook?",
    "heading": "Wie erstelle ich ein eigenes Notebook?",
    "anchor": "",
    "category": "Guides",
    "text": "In etwa zehn Minuten legst du ein eigenes Notebook an, das eure Dokumente bündelt und ihren Inhalt im Grünerator durchsuchbar macht — für Anträge, Beschlüsse, Programme oder Pressemitteilungen. Du brauchst dafür ein paar Dateien."
  },
  {
    "url": "/docs/guides/wissen-projekte/eigenes-notebook-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Notebook?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Editor öffnen. Im Arbeiten-Tab steht neben „Zuletzt\" der Knopf „Neu erstellen\"; dort wählst du Notebook, und der Editor öffnet sich (/notebooks/neu). Deine fertigen Notebooks findest du danach unter Projekte im Abschnitt „Deine Notebooks\". Dateien hochladen. Der Editor führt dich durch drei Schritte: Quellen → Details → Überprüfen. Im ersten wählst du die Kachel Dateien hochladen und ziehst deine Dokumente ins Fenster oder suchst sie im Dateibrowser. Sie sammeln sich als Vorschau „Bereit zum Hochladen\", wo du einzelne wieder entfernen kannst, dann startest du mit „Hochladen\". Angenommen werden PDF, DOCX, PPTX, TXT, MD, Tabellen (CSV, XLSX, XLS, ODS) und Bilder (PNG, JPG, AVIF), bis 50 MB pro Datei. Ältere Formate wie .doc oder .odt speicherst du vorher einmal als PDF. Neben dem Upload gibt es drei weitere Quellarten — Wolke, Docs und WordPress-Websites —, die auf der Seite Notebooks beschrieben sind. Name, Beschreibung, Labels. Den Namen schlägt der Editor aus deiner ersten Datei vor; du kannst ihn überschreiben. Die Beschreibung ist optional, hilft aber später beim Wiederfinden — genau wie die bis zu zehn frei wählbaren Labels. Erstellen."
  },
  {
    "url": "/docs/guides/wissen-projekte/eigenes-notebook-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Notebook?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Im dritten Schritt siehst du die Zusammenfassung. „Notebook erstellen\" wird aktiv, sobald ein Name steht und mindestens ein Dokument hochgeladen ist. Danach landest du direkt im Bearbeiten-Bereich. Das Hochladen ist sofort durch; damit der Inhalt durchsuchbar wird, läuft die Indexierung im Hintergrund weiter (erkennbar am Hinweis „Wird verarbeitet…\"). Du kannst das Notebook trotzdem schon erstellen und benutzen — neue Dokumente tauchen in den Antworten auf, sobald sie fertig sind. Beim Erstellen gehört das Notebook nur dir. Ob und für wen es sichtbar wird, entscheidest du danach im „Teilen\"-Menü — beschrieben unter Notebooks."
  },
  {
    "url": "/docs/guides/wissen-projekte/eigenes-notebook-erstellen",
    "pageTitle": "Wie erstelle ich ein eigenes Notebook?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Notebooks — Quellarten, Teilen, Verwaltung, häufige Fragen Wie binde ich die Grüne Wolke ein? — Voraussetzung, um Wolke-Ordner anzuhängen Landesverband-Rezepte — Österreich: vorgefertigte Wissensdatenbank der Grünen Österreich"
  },
  {
    "url": "/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen",
    "pageTitle": "Wie nutze ich Magic Search in einem Notebook?",
    "heading": "Wie nutze ich Magic Search in einem Notebook?",
    "anchor": "",
    "category": "Guides",
    "text": "Mit Magic Search findest du passende Quellen oder lässt Fragen aus einem Notebook beantworten, ohne Suche oder Chat zu wählen."
  },
  {
    "url": "/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen",
    "pageTitle": "Wie nutze ich Magic Search in einem Notebook?",
    "heading": "Damit du schneller zum Ziel kommst",
    "anchor": "#damit-du-schneller-zum-ziel-kommst",
    "category": "Guides",
    "text": "Quellen finden: Nutze kurze Begriffe wie Hitzeschutz, Mietendeckel oder Radverkehr. Das zeigt Originalquellen und Fundstellen ohne KI. Treffer eingrenzen: Nutze über der Liste Suchart, Sortierung, Zeitraum und — wenn vorhanden — Personen. Rechts wechselst du zwischen Kacheln und Liste. Inhalte verstehen: Stelle eine ausformulierte Frage, wenn du eine Erklärung, Zusammenfassung oder Gegenüberstellung möchtest. Exakt arbeiten: Fragen nach der Zahl der Quellen, nach Seitenzahlen oder danach, wie oft ein Begriff vorkommt, beantwortet der Chat aus allen Quellen. Eine bestimmte Seite liest er nach, wenn du Dokument und Seite nennst, zum Beispiel „Was steht auf Seite 3 der Satzung?“."
  },
  {
    "url": "/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen",
    "pageTitle": "Wie nutze ich Magic Search in einem Notebook?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "Notebook öffnen. Gehe zu Notebooks und öffne das Notebook Berlin. Im Tab Chat findest du das Eingabefeld. Magic Search auswählen. Klicke rechts im Eingabefeld auf den aktuellen Antwortmodus und wähle Magic Search. Der Modus ist als „Empfohlen“ gekennzeichnet und passt sich deiner Eingabe an. Mit Stichworten suchen. Gib Hitzeschutz ein. Beim Tippen erscheinen passende Beschlüsse, Pressemitteilungen, Wahlprogramme und Wahlprüfsteine. Die Treffer kommen direkt aus den Quellen — ohne KI-Zusammenfassung. Volltext und Fundstellen lesen. Klicke auf eine Trefferkarte. Der Volltext öffnet sich im Notebook: relevante Textstellen sind farbig hinterlegt und nummeriert, der Suchbegriff ist darin fett markiert. Rechts stehen alle relevanten Stellen. Klicke sie an oder nutze „Vorherige Stelle“ und „Nächste Stelle“. „Im Web öffnen“ führt zum Original, „Ergebnisse“ zurück. Darunter bringen dich zwei Buttons mit dem Dokument in den Chat: „Mit KI zusammenfassen“ startet einen neuen Chat und lässt das Dokument gleich zusammenfassen. „Im Chat besprechen“ hängt es an einen neuen Chat, und du stellst deine Fragen selbst."
  },
  {
    "url": "/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen",
    "pageTitle": "Wie nutze ich Magic Search in einem Notebook?",
    "heading": "So geht's",
    "anchor": "#so-gehts",
    "category": "Guides",
    "text": "In beiden Fällen bleibt das Dokument für das ganze Gespräch angehängt, auch für Folgefragen. Eine Frage stellen. Formuliere stattdessen eine vollständige Frage, zum Beispiel: Magic Search erkennt die Frage am Satzbau oder Fragezeichen. Der Button „Suchen“ wird zu „Nachricht senden“; beim Absenden öffnet sich die Unterhaltung in einem neuen Browser-Tab. Deine Trefferliste bleibt im bisherigen Tab erhalten."
  },
  {
    "url": "/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen",
    "pageTitle": "Wie nutze ich Magic Search in einem Notebook?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Notebooks — Quellen, Teilen, Verwaltung und häufige Fragen Wie erstelle ich ein eigenes Notebook? — eigene Dokumente durchsuchbar machen"
  },
  {
    "url": "/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen",
    "pageTitle": "Wie nutze ich Magic Search in einem Notebook?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Keine Treffer? Probiere weniger oder andere Begriffe und entferne Filter. Falscher Weg erkannt? Wähle über den Modus-Schalter Manuell, wenn du nur die Quellen sehen willst. Eine ausformulierte Frage startet immer den Chat. Antwort statt Originalquelle? Prüfe die angegebenen Fundstellen. KI-generierte Antworten können ungenau sein; Zahlen und Zitate solltest du immer in der Quelle kontrollieren."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Wie erstelle ich ein Projekt und lade andere ein?",
    "anchor": "",
    "category": "Guides",
    "text": "Am Ende hast du ein Projekt, in dem du Dateien und Notebooks ablegst, mit Chats darauf zugreifst und bei Bedarf andere Menschen einlädst. Es gibt nur eine Art von Projekt: Du legst es immer auf demselben Weg an, nutzt es allein oder mit anderen und kannst jederzeit Mitglieder einladen."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Austausch: Beiträge, Kommentare und Erwähnungen",
    "anchor": "#austausch-beiträge-kommentare-und-erwähnungen",
    "category": "Guides",
    "text": "Sobald außer dir noch andere im Projekt sind oder es bereits etwas zu besprechen gibt, erscheint unter den Chats der Abschnitt Austausch. Dort schreibst du über + Beiträge, teilst Inhalte mit einer Notiz und kommentierst. Suchen kannst du im Austausch über „…“ → „Im Austausch suchen“. Klicke auf + neben Austausch. Der Beitragseditor öffnet sich. Schreibe deinen Text, hänge bei Bedarf über „Dateien“ Anhänge an und klicke auf „Posten“. Ein Beitrag darf bis zu 5.000 Zeichen und zehn Dateien mit jeweils höchstens 25 MiB enthalten; auch ein Beitrag nur mit Dateien ist möglich. Über „Aus meinen Inhalten“ hängst du einen vorhandenen Inhalt an deinen Entwurf. Mit „Posten“ veröffentlichst du ihn im Austausch. Bei einem Eintrag im Wissen holt „Im Austausch besprechen“ ihn in den Austausch, damit ihr darüber schreiben könnt. Über die Sprechblase unter einem Beitrag öffnest du die Kommentare. Schreibe ins Feld „Kommentieren …“ und klicke auf „Senden“. Auf vorhandene Kommentare kannst du antworten; Antworten werden als Thread zusammengefasst. Kommentare dürfen bis zu 2.000 Zeichen enthalten. Über das Stecknadel-Symbol können Admins bis zu drei Einträge anheften."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Austausch: Beiträge, Kommentare und Erwähnungen",
    "anchor": "#austausch-beiträge-kommentare-und-erwähnungen",
    "category": "Guides",
    "text": "Eine weitere Anheftung löst die älteste. Angeheftete Einträge stehen im Austausch oben. Die anderen Mitglieder bekommen eine Benachrichtigung, wenn jemand einen Beitrag schreibt oder einen Inhalt teilt. Tippe @ und wähle eine Person aus der Liste, um sie gezielt anzusprechen. Sie bekommt eine eigene Benachrichtigung. Mit @alle benachrichtigst du alle Mitglieder des Projekts. Antwortest du auf einen Kommentar, ist die Person, der du antwortest, schon erwähnt. Wie viele Benachrichtigungen du bekommst und welche auch per E-Mail kommen, stellst du in den Einstellungen unter Benachrichtigungen ein. „Benachrichtigungen stummschalten“ im Menü „Projektoptionen“ stoppt die E-Mails dieses Projekts; in der Glocke erscheinen sie weiterhin."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Dateien und Notebooks hinzufügen",
    "anchor": "#dateien-und-notebooks-hinzufügen",
    "category": "Guides",
    "text": "Rechts stehen die Abschnitte Notebooks und Dateien. Unter Dateien findest du alles außer Notebooks, zum Beispiel hochgeladene Dateien, Texte und Docs. Geteilte Rezepte haben ihren eigenen Abschnitt Rezepte. Wie der Chat darauf zugreift, zeigt der Artikel Im Projekt chatten. Klicke oben rechts auf „Hinzufügen“ oder im Abschnitt Notebooks auf „+“. Wähle „Vorhandenes hinzufügen …“, um etwas aus deinen eigenen Inhalten zu übernehmen, zum Beispiel ein Notebook. Mit „Neues Doc“, „Neues Sheet“, „Neue Präsentation“ oder „Neues Board“ legst du direkt im Projekt etwas Neues an. „Datei hochladen“, „Text“ und „Link“ (nur für Admins) bringen weiteres Material ein. Wähle im Auswahlfenster das Notebook aus, das du freigeben möchtest. Mitglieder des Projekts können das Notebook danach öffnen und lesen; durch das Hinzufügen erhalten sie keine Schreibrechte. Die Projektübersicht im Feature-Artikel zeigt, wo der Knopf Hinzufügen und die Abschnitte Notebooks und Dateien liegen. Unter der Überschrift Dateien steht, wie viel davon Chats tatsächlich durchsuchen können, zum Beispiel „3 von 4 durchsuchbar“. Bei Dateien, die noch eingelesen werden oder sich nicht auslesen ließen, ist die Zahl niedriger."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Dateien und Notebooks hinzufügen",
    "anchor": "#dateien-und-notebooks-hinzufügen",
    "category": "Guides",
    "text": "Nach sechs Einträgen zeigt „Alle anzeigen“ den Rest, und die Lupe neben der Überschrift öffnet die Suche."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Inhalte wieder entfernen",
    "anchor": "#inhalte-wieder-entfernen",
    "category": "Guides",
    "text": "Jede Zeile im Wissen hat ein Menü „Weitere Aktionen für …“. Dort nimmst du den Inhalt mit „Aus dem Projekt entfernen“ wieder heraus, wenn du dazu berechtigt bist. Das löscht das ursprüngliche Notebook nicht, nur seine Freigabe im Projekt wird entfernt. Dasselbe Menü legt auch fest, ob Mitglieder den Inhalt „Bearbeiten“ oder „Nur lesen“ dürfen."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Menschen einladen",
    "anchor": "#menschen-einladen",
    "category": "Guides",
    "text": "Du kannst jederzeit einladen, auch wenn du das Projekt zunächst allein genutzt hast. Öffne oben rechts auf der Projektseite das Drei-Punkte-Menü „Projektoptionen“ und wähle „Per E-Mail einladen“. Den Eintrag sehen nur Admins. Gib im Dialog „Einladen“ E-Mail-Adressen ein (Platzhalter: name@beispiel.de) und bestätige jede mit Enter oder einem Komma. Eingeladene erhalten eine E-Mail mit einem Beitrittslink zu diesem Projekt. Klicke auf „Einladen“, um die E-Mails zu verschicken. Wenn du die Einladung selbst verschicken möchtest, öffne Projektoptionen → Einladungslink kopieren. Im selben Menü kannst du auch Mitglieder verwalten. In einem archivierten Projekt kannst du nicht einladen."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Projekt anlegen",
    "anchor": "#projekt-anlegen",
    "category": "Guides",
    "text": "Öffne Projekte in der Seitenleiste. Direkt erreichbar ist sie auch unter /projekte. Klicke neben Deine Projekte auf das Plus (Neues Projekt). Du kannst auch im Feld oben einen Namen eingeben und „… als Projekt erstellen“ wählen. Es öffnet sich der Dialog „Neues Projekt“. Gib unter Name den Namen des Projekts ein. Er darf höchstens 100 Zeichen lang sein. Optional beschreibst du unter „Worum geht es in diesem Projekt?“ das Thema in ein bis zwei Sätzen. Optional hängst du über „Dateien auswählen“ gleich Dateien an. Optional gibst du E-Mail-Adressen ein, um Menschen einzuladen. Bestätige jede Adresse mit Enter oder einem Komma. Klicke auf „Projekt erstellen“. Hast du Adressen eingetragen, heißt der Knopf „Erstellen & einladen“. Das neue Projekt öffnet sich automatisch. Du bist Admin und kannst Mitglieder und Inhalte verwalten."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Projekt archivieren oder verlassen",
    "anchor": "#projekt-archivieren-oder-verlassen",
    "category": "Guides",
    "text": "Im Menü „Projektoptionen“ findest du „Archivieren“ (und später „Wiederherstellen“) sowie „Projekt verlassen“. Archivierte Projekte stehen auf der Seite Projekte unter Archiviert."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Weiterlesen",
    "anchor": "#weiterlesen",
    "category": "Guides",
    "text": "Projekte Wie erstelle ich ein eigenes Notebook? — Quellen sammeln und ein Notebook aufbauen"
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Wenn etwas nicht klappt",
    "anchor": "#wenn-etwas-nicht-klappt",
    "category": "Guides",
    "text": "Kein „Einladen“-Knopf? Dann bist du kein Admin des Projekts, das Projekt ist archiviert, oder es ist das System-Projekt „Grünerator“. Kein Abschnitt „Austausch“? Er erscheint erst, wenn außer dir jemand im Projekt ist oder es Beiträge gibt. Lade zuerst jemanden ein. Notebooks fehlen im Auswahlfenster? Es zeigt nur Inhalte, die dir gehören. Erstelle dafür zuerst ein Notebook. „Hinzufügen“ fehlt? Im System-Projekt „Grünerator“ dürfen nur Instanz-Admins Inhalte teilen und Beiträge schreiben. In allen anderen Projekten dürfen Mitglieder Inhalte hinzufügen. Entfernen können sie ihre eigenen Freigaben. Projekt-Admins können auch Freigaben anderer entfernen."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Wolke & Drive verbinden (experimentell)",
    "anchor": "#wolke--drive-verbinden-experimentell",
    "category": "Guides",
    "text": "Als Admin eines Projekts kannst du Dateien aus einer Ablage mit dem Projekt verbinden. Sie erscheinen im Wissen und bleiben aktuell. Das geht in der Karte Wolke & Drive unter dem Wissen über „+ Quelle“: Wolke-Ordner: Füge den Freigabelink eines Nextcloud-Ordners ein. Den Link bekommst du in der Wolke über „Teilen“ und „Link kopieren“. Neue Dateien im Ordner kommen von selbst dazu, gelöschte verschwinden aus dem Projekt. Pro Ordner werden höchstens 200 Dateien übernommen; bei einem großen Ordner kommen sie über mehrere Abgleiche herein. In der App heißt der Knopf „+ Ordner“. Dateien aus Google Drive: Wähle im Google-Dateiwähler eine oder mehrere Dateien aus. Dafür muss Google Drive in den Einstellungen unter Konnektoren verbunden sein. Der Grünerator darf in Google Drive nur ausgewählte Dateien lesen, keine ganzen Ordner. Neue Dateien musst du deshalb selbst nachwählen. Geänderte Dateien liest er neu ein. Gelöschte Dateien und solche, die du ihm entziehst, verschwinden aus dem Projekt. Dieser Weg geht nur im Browser, nicht in der App. Der Grünerator gleicht jede Quelle einmal pro Stunde ab. Gelesen wird mit dem Zugang der Person, die die Quelle verbunden hat."
  },
  {
    "url": "/docs/guides/wissen-projekte/projekt-erstellen",
    "pageTitle": "Wie erstelle ich ein Projekt und lade andere ein?",
    "heading": "Wolke & Drive verbinden (experimentell)",
    "anchor": "#wolke--drive-verbinden-experimentell",
    "category": "Guides",
    "text": "Verlässt sie das Projekt, pausiert der Abgleich, und die schon eingelesenen Dateien bleiben. Über das Menü an der Zeile kannst du „Jetzt abgleichen“ oder die Quelle „Trennen“. In der Wolke oder in Google Drive ändert keiner der beiden Schritte etwas."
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
    "text": "Alles, was du am Grünerator für dich einstellen kannst, liegt in einem Fenster: Einstellungen. Du öffnest es über dein Profilbild unten in der Seitenleiste oder direkt über die Adresse /settings. Es legt sich über die Seite, auf der du gerade bist — du verlierst also nichts, was du angefangen hast. Was du hier änderst, gilt für dein Konto und damit auf allen Geräten, an denen du angemeldet bist. Gespeichert wird sofort; nur bei längeren Texten wie den Anweisungen gibt es einen Speichern-Knopf. Zwei Dinge werden häufig hier gesucht und sind woanders: Was der Chat kann — steht unter KI-Chat Einstellungen einzelner Agents (Region, Modell, Werkzeuge) — die gehören zum jeweiligen Agenten, nicht zu deinem Konto, siehe Bestehende Agents umwandeln"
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
    "text": "Aussehen: Farbschema der Oberfläche Sprache & Region: Wortwahl und Inhalte für Deutschland oder Österreich Aufbau der Startseite: Alles auf einer Seite oder Chat und Arbeiten als Tabs Startseite: Welcher Bereich sich auf der Startseite zuerst zeigt Stimme: Mit welcher Stimme dir der Grünerator Texte vorliest Support-Button: Darstellung des schwebenden Support-Buttons: mit Text, nur als Icon oder ganz ausgeblendet — er lässt sich in jede Bildschirmecke ziehen Animationen reduzieren: Schaltet dekorative Animationen und Übergänge ab — folgt sonst automatisch der Einstellung deines Betriebssystems Transparenz reduzieren: Entfernt durchscheinende Flächen und Unschärfe-Effekte — folgt sonst automatisch der Einstellung deines Betriebssystems Einführungs-Touren zurücksetzen: Zeigt die Touren durch Workplace, Dokumente, Tabellen, Präsentationen und das Sharepic-Studio beim nächsten Öffnen wieder an. Geplante Aufgaben: Der Grünerator führt eine Aufgabe regelmäßig von selbst aus, etwa jeden Montag. Experimentell. Aus: keine neuen Aufgaben, weder im Chat noch in den Grüneratoren oder Projekten. Bestehende Aufgaben laufen weiter und lassen sich unter /wiederkehrend verwalten."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Einrichtung erneut starten: Holt den Bereich „Onboarding\" zurück und führt noch einmal durch Rolle, Friend und Hintergrund. Tagesbriefing im Chat: Wenn du es einschaltest, schreibt dir der Grünerator beim ersten Besuch des Tages als neuer Chat eine kurze Übersicht: deine offenen Aufgaben, Schlagzeilen aus Partei und Welt mit Quelle, woran du zuletzt gearbeitet hast, und Ideen für heute. Aussehen: Hell, Dunkel, System Sprache & Region: Deutsch (Deutschland), Deutsch (Österreich) Startseite: Chat, Arbeiten Dein Profilbild ist ein Grünerator Friend — ausgewählt wird er im Bereich „Friends\". Die Sprachwahl entscheidet nicht nur über Wortwahl, sondern auch über Inhalte: Mit „Deutsch (Österreich)\" bekommst du österreichische Quellen und Begriffe statt deutscher. Animationen reduzieren und Transparenz reduzieren (Gruppe „Bedienungshilfen\") schalten dekorative Bewegung bzw. durchscheinende Flächen und Unschärfe ab — hilfreich bei Reizempfindlichkeit oder auf schwächerer Hardware. Sie folgen zunächst den Vorgaben deines Betriebssystems, gelten auf allen Geräten, an denen du angemeldet bist, und greifen sofort."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Der Link /settings/barrierefreiheit führt weiterhin hierher — bis zum 28.08.2026 war das ein eigener Bereich, danach die untere Hälfte von „Datenschutz\". Tagesbriefing im Chat (Gruppe „Funktionen\") entscheidet, ob dir der Grünerator beim ersten Besuch des Tages zuerst schreibt. Es ist aus, bis du es einschaltest, und braucht deine Einwilligung in die KI-Verarbeitung. Das Briefing erscheint als neuer Chat in der Seitenleiste; eines, auf das du nicht geantwortet hast, wird am nächsten Tag durch das neue ersetzt. Der Link /settings/tagesbriefing führt hierher. Konto. Wer du bist und was am Konto hängt. Hier steht nichts, was du einstellen müsstest — es ist der Ort für den Papierkorb und fürs endgültige Löschen. Konto: Name, Benutzername und E-Mail stammen aus deinem Grünen Login und werden dort geändert Papierkorb: Gelöschte Inhalte 30 Tage lang wiederherstellen oder vorher endgültig löschen Die Gruppe Grüner Login zeigt Anzeigename, Benutzername und E-Mail. Die drei kommen aus deinem Grünen Login und lassen sich nur dort ändern, wo du dich anmeldest. Die Zeile Papierkorb öffnet die Seite mit allem, was du gelöscht hast."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Dort bleibt es 30 Tage, lässt sich wiederherstellen oder vorher endgültig löschen. Erreichbar ist sie auch über das Kontomenü in der Seitenleiste und über „Zuletzt\" im Workplace. Ganz unten kannst du dein Konto endgültig löschen. Das entfernt deine Inhalte und lässt sich nicht rückgängig machen. Hintergrund. Der farbige Schimmer auf deiner Startseite — der Fläche, auf der du nach dem Anmelden stehst. Jede Kachel zeigt den Verlauf, den sie einstellt; ein Klick übernimmt ihn sofort. Startseiten-Hintergrund: Färbt den Schimmer hinter dem Chat-Start und den Senden-Button darauf Die Auswahl ist zweigeteilt: Bunt verteilt mehrere Farben über die Fläche, Einfarbig legt einen Ton darüber. Innerhalb von „Bunt\" unterscheiden sich Nebel, Klarer Kern und Dunst von unten nicht in der Farbe — sie nutzen dieselben vier Töne hinter unterschiedlich viel weißem Schleier. Der Senden-Button unter dem Composer übernimmt die Farbe des gewählten Hintergrunds — die Kachel zeigt ihn als Punkt mit an. Neutral schaltet den Verlauf ganz ab; dann steht dort die normale Seitenfläche. Im Dunkelmodus bleiben dieselben Presets, nur gedämpft — die Kacheln zeigen die Fassung, die zu deinem Farbschema gehört."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Friends. Dein Profilbild: eine Galerie gezeichneter Grünerator-Figuren, aus der du deinen „Friend\" wählst. Er erscheint überall dort, wo du auftauchst — in Chats, Projekten und Kommentaren. Dein Friend: Das Profilbild, das dich in Chats, Projekten und Kommentaren vertritt Solange die Einrichtung läuft, stehen drei zur Wahl — Feuri, Robosam und Schildi. Die übrige Truppe kommt dazu, sobald du sie abgeschlossen hast. Ein Klick auf eine Figur übernimmt sie sofort; ein Foto-Upload ist nicht vorgesehen. Wolki ist zunächst gesperrt und wird freigeschaltet, sobald du deine Grüne Wolke verbunden hast. Benachrichtigungen. Worüber und wie du informiert wirst. Am einfachsten wählst du eine der drei Stufen; wer es genauer mag, schaltet jede Meldungsart einzeln pro Kanal. Wie viel wir melden: Wenig meldet nur Kritisches und Persönliches, Mittel die wichtigen Ereignisse, Viele alles. E-Mail-Zustellung testen: Sendet dir sofort eine Test-E-Mail an deine Profil-Adresse, um die Zustellung zu prüfen."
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
    "text": "eingereichte Vorlage abgelehnt wird Neue Wolke-Dateien: Neue Dateien in den Wolke-Ordnern deiner Notebooks Tagesbriefing: Deine Übersicht beim ersten Besuch des Tages Friends: Wenn dir ein Friend von sich aus schreibt Friends: braucht dich: Wenn ein Friend nach Fehlern pausiert und du ihn wieder einschalten musst KI-Schnitt fertig: Wenn dein KI-Schnitt zur Vorschau bereitsteht KI-Schnitt fehlgeschlagen: Wenn ein KI-Schnitt nicht erstellt werden konnte Support (Admin): Wenn jemand dem Support schreibt Antworten vom Support: Wenn der Support auf dein Anliegen antwortet Neue Avatare: Wenn neue Profil-Avatare verfügbar sind Datenschutz. Die beiden Einwilligungen, die der Grünerator von dir einholt, und unter „Deine Daten\" alles, was du über deine gespeicherten Inhalte wissen und mitnehmen willst. Die Einwilligungen gelten mit Wirkung für die Zukunft und lassen sich jederzeit zurücknehmen — was bereits verarbeitet wurde, bleibt davon unberührt. Reichweitenmessung: Anonyme Statistik mit Umami (eigene Server, EU). Nur nach Einwilligung — jederzeit widerrufbar Einwilligung in die KI-Verarbeitung: Ausdrückliche Einwilligung nach Art."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "9 DSGVO, weil sich aus deinen Eingaben politische Meinungen ergeben können Daten exportieren: Deine Chats, Erinnerungen, Dokumente, Agents, Rezepte und Vorlagen als ZIP. Medien lädst du in der Mediathek herunter Geteilte Inhalte: Alles, was du per Link oder öffentlich teilst. Hier kannst du jede Freigabe beenden Hochgeladene Dateien: Dateien, die du in Chats angehängt hast Gedächtnis: Was sich der Grünerator über dich merkt Konto: Gelöschtes aus dem Papierkorb zurückholen oder dein Konto mit allen Daten löschen Reichweitenmessung steuert die anonyme Statistik mit Umami, die wir auf eigenen Servern in der EU betreiben. Ohne deine Zustimmung wird das Skript gar nicht erst geladen; der Schalter gilt für den Browser, in dem du ihn umlegst. Einwilligung in die KI-Verarbeitung ist die ausdrückliche Einwilligung nach Art. 9 DSGVO: Weil über den Grünerator politische Inhalte entstehen, können sich aus deinen Eingaben politische Meinungen ergeben. Nimmst du sie zurück, fragen wir beim nächsten Aufruf der KI-Funktionen erneut. Daten exportieren lädt deine Chats, Erinnerungen, Dokumente, Agents, Rezepte, Vorlagen, Freigaben und deine Nutzung als ZIP herunter (Art. 15 und 20 DSGVO)."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Bilder, Videos und Audios stehen darin als Liste; die Dateien selbst lädst du in der Mediathek herunter. Geteilte Inhalte zeigt alles, was du per Link oder öffentlich teilst — Chats, Dokumente, Explainables, Notebooks, Datei-Transfers, Websites, Agents, Rezepte und Vorlagen — und beendet jede Freigabe mit einem Klick. Was du in Projekten teilst, siehst du im jeweiligen Projekt. Hochgeladene Dateien listet die Dateien, die du in Chats angehängt hast. Löschst du eine, verschwinden die Datei und ihr ausgelesener Text; Antworten, die der Grünerator schon daraus geschrieben hat, bleiben im Chat stehen. Anweisungen. Dauerhafte Hinweise, die der Grünerator bei jeder Antwort mitdenkt — ohne dass du sie jedes Mal neu schreiben musst. Ein freies Textfeld für Vorlieben wie „Duze die Leserinnen und schreibe knapp.\" Rollen. Deine Ämter und Ebenen: Ebene (Bund, Land, Kommune), Bundesland und Funktion. Daraus weiß der Grünerator, aus welcher Perspektive du schreibst, und schlägt passende Quellen und Formulierungen vor. Rollen: Deine Ämter und Ebenen — der Grünerator richtet Ansprache und Inhalte danach aus. Anlegen und Ändern am Rechner. Landesverband. Der Bereich für deinen Landesverband."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Er erscheint nur, wenn dir einer zugeteilt ist — über eine Rolle in der Landesgeschäftsstelle oder als Admin eines Landesverbands — und trägt dann dessen Namen. Oben führen drei Kacheln zu Notebook, Projekt und Rezepten deines Landesverbands. Der Schalter In der Seitenleiste blendet den Eintrag mit diesen drei Zielen in der linken Leiste ein oder aus. Darunter folgt, nur für Admins des Landesverbands, die Verwaltung: wer im Landesvorsitz in Pressemitteilungen zitiert werden darf, die Lage im Land (Regierungschefin, Koalition, ob die Grünen im Landtag vertreten sind), die Rezepte des Landesverbands mit Vorgaben für alle, was für den ganzen Landesverband geteilt ist, und die Liste der Nutzerinnen. Erinnerungen. Was sich der Grünerator aus euren Gesprächen dauerhaft gemerkt hat. Du siehst jeden Eintrag, kannst suchen, einzelne löschen oder eigene hinzufügen. Gedächtnis: Der Grünerator merkt sich, was du ihm ausdrücklich sagst („merk dir …\") — und berücksichtigt es in jedem Chat. Aus: nichts wird gespeichert oder verwendet. Von selbst merken: Der Grünerator liest ab und zu mit, was du selbst in den Chat schreibst, und merkt sich Dauerhaftes über dich."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Anhänge und lange eingefügte Texte liest er dafür nicht. Was er behalten hat, findest du unten mit dem Filter „Automatisch“; dort kannst du es ändern oder löschen. Erinnerungen entstehen im Gespräch von selbst — dieser Bereich ist die Kontrolle darüber, nicht die einzige Quelle. Alles auf einmal löschen ist möglich und wird vorher abgefragt. Briefe. Absenderangaben für den PDF-Export von Briefen. Du kannst mehrere Briefköpfe anlegen — etwa einen für den Kreisverband und einen für die Fraktion — und beim Export auswählen, welcher oben links erscheint. Genau ein Briefkopf ist der Standard; der Export schlägt ihn vor. Löschst du den Standard, rückt automatisch ein anderer nach. Konnektoren. Externe Dienste, die der Chat mitbenutzen darf. Ist einer verbunden, kannst du ihn im Gespräch ansprechen — wie das im Detail geht, steht unter Konnektoren. Konnektoren: Verbundene Dienste, die im Chat als eigene Quelle ansprechbar sind Microsoft 365 (experimentell) verbindet dein OneDrive; danach wählst du Dateien im Chat über die Erwähnung aus. Google Workspace (experimentell) verbindet dein Google Drive."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Im Chat öffnet sich dafür die Dateiauswahl von Google; der Grünerator liest nur die Dateien, die du dort auswählst. Immer erlaubte Werkzeuge listet, was du im Chat mit „Immer erlauben\" freigegeben hast — diese Werkzeuge laufen ohne Rückfrage. Entfernst du eines, fragt der Chat vor der nächsten Ausführung wieder nach. Die Liste erscheint erst, wenn es eine solche Freigabe gibt. Wolke & Grüne Tools. Die Verbindung zur Grünen Wolke (Nextcloud) und die Grünen Tools, die der Grünerator für dich bedient. Über einen Freigabe-Link liest der Grünerator die Dateien eines Ordners — im Chat per Erwähnung, in Notebooks und im Docs-Editor. Er liest nur, er schreibt nichts zurück. Ein Assistent führt durch die Einrichtung. Antragsgrün (experimentell): die Seiten, die der Grünerator für dich auf antragsgruen.de angelegt hat. Solange er dort Admin ist, kann er im Chat Anträge einreichen und die Tagesordnung pflegen — jeweils erst, wenn du bestätigst. Der Abschnitt erscheint nur, wo der Grünerator Antragsgrün-Seiten anlegen kann oder du schon eine hast. Antragsgrün lässt den Grünerator sich nicht selbst austragen."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Zugriff entziehen zeigt, welches Konto du in der Personenverwaltung deiner Seite entfernst, und prüft danach, ob der Zugriff weg ist. Aus der Liste entfernen löscht nur unseren Eintrag: Der Grünerator speichert danach nichts mehr über die Seite, die Seite selbst bleibt bestehen. Umfragen (experimentell): die Umfragen und Terminfindungen, die der Grünerator für dich auf nuudel.digitalcourage.de angelegt hat. Im Chat kann er ihr Ergebnis lesen und sie nach deiner Freigabe ändern oder löschen. Öffnen führt zur Umfrage, wie die Teilnehmenden sie sehen; Verwalten zur Admin-Seite bei nuudel. Bei Umfragen löscht Aus der Liste entfernen ebenfalls nur unseren Eintrag: Der Grünerator vergisst den Admin-Link, die Umfrage bleibt bei nuudel bestehen, bis sie abläuft. Meine Websites. Eigene Websites verbinden, damit ihre Beiträge in Notebooks zur Verfügung stehen — etwa die Seite deines Kreisverbands als Quelle für Recherche und Textentwürfe. Funktioniert mit WordPress-Websites, deren REST-Schnittstelle öffentlich erreichbar ist. Die Kategorien der Website werden einmal abgefragt und stehen danach überall zur Auswahl. Nutzung."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Dein Stand heute und was du mit dem Grünerator gemacht hast: oben die Bäume, darunter deine Werke über die gesamte Zeit und der KI-Verbrauch der letzten 7, 30 oder 90 Tage — Anfragen, Bilder, Transkriptionen, Web-Recherchen und Sprachausgabe. Bäume: Dein tägliches Kontingent für Bilder, Sprachausgabe, Übersetzungen und Tiefenrecherche Nutzung: Was du erstellt hast und wie viele Anfragen, Bilder und Recherchen auf dein Konto gehen Bäume sind dein tägliches Guthaben für alles, was spürbar Rechenleistung braucht: KI-Bilder, Grünerator Voice, den Übersetzer und die Tiefenrecherche. Jedes Konto hat 10 Bäume am Tag; sie werden um Mitternacht (UTC) zurückgesetzt, angezeigt in deiner Ortszeit. Wer den Grünerator-Newsletter abonniert hat, bekommt 5 Bäume mehr — 15 statt 10. Das zählt nur, wenn die abonnierte Adresse dieselbe ist wie die deines Grünerator-Kontos. Ein Baum entspricht einem KI-Bild mit dem Standardmodell (0,5 beim kleinen, 2 beim großen), 3 Minuten Sprachausgabe, 20.000 Zeichen Übersetzung (2,5 für ein ganzes Dokument) oder einer Tiefenrecherche. Auf manchen Instanzen (etwa bgst) ist das Kontingent unbegrenzt."
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Die Bereiche im Einzelnen",
    "anchor": "#die-bereiche-im-einzelnen",
    "category": "Sonstiges",
    "text": "Der Vergleich mit ChatGPT zeigt, wie viel CO₂ und Strom dieselbe Textarbeit dort gekostet hätte; „So rechnen wir\" klappt die Herleitung auf. Welche Modelle und Anbieter dahinter arbeiten, steht auf der Transparenz-Seite, nicht hier. Hier gibt es nichts einzustellen — der Bereich zeigt nur an. Automatische Hintergrundprozesse zählen nicht mit. Der Link /settings/baeume führt weiterhin hierher. Support. Kontaktwege, wenn etwas klemmt oder dir etwas fehlt: der Chat-Kanal der Community und eine E-Mail-Adresse. Hier gibt es nichts einzustellen. Support: Wo du Hilfe bekommst und Rückmeldung loswirst"
  },
  {
    "url": "/docs/sonstiges/einstellungen",
    "pageTitle": "Einstellungen",
    "heading": "Wenn etwas fehlt",
    "anchor": "#wenn-etwas-fehlt",
    "category": "Sonstiges",
    "text": "Manche Bereiche brauchen eine Verbindung. Wolke, Websites und Konnektoren zeigen erst etwas, wenn du dort einen Dienst verbunden hast — vorher stehen sie leer da, das ist kein Fehler. Name und E-Mail lassen sich hier nicht ändern. Sie stammen aus deinem Grünen Login. Änderst du sie dort, sind sie nach der nächsten Anmeldung auch hier aktuell. Nicht jede Umgebung zeigt alle Bereiche. Einzelne Funktionen werden schrittweise freigegeben; fehlt ein Bereich bei dir, ist er für deinen Zugang noch nicht aktiv. --- Die Bereiche, Beschriftungen und Auswahlmöglichkeiten auf dieser Seite stammen direkt aus dem Programmcode des Grünerators. Kommt eine Einstellung dazu oder ändert sich ihre Bezeichnung, meldet sich die Doku-Prüfung von selbst — die Seite kann also nicht stillschweigend veralten."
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
    "text": "Für die Teile, die reine Aufzählung sind, gibt es keine abgetippte Kopie in der Doku. Ein Skript liest die Konfigurationsdateien des Grünerators und schreibt daraus eine Datenliste, die die Doku-Seite beim Bauen einbindet: Was | Woraus | Wo du es siehst | ------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | Chat-Fähigkeiten | Die Liste der Absichten, die der Chat erkennen kann, plus die @-Erwähnungen | Was kann ich fragen? | Einstellungen | Der Aufbau des Einstellungen-Dialogs und alle Schalter darin | Einstellungen | Office-Funktionen | Die Verträge zwischen App und KI — und was der Editor davon wirklich ausführt | Office-Überblick | Dateilimits, Sammlungen, Konnektoren | Die Upload-Prüfung und die Konnektor-Registry | Dateien hinzufügen, Konnektoren | Namen von Werkzeugen und Menüpunkten im Fließtext | Dieselben Konfigurationen | überall dort, wo ein Name genannt wird | Zwei Eigenschaften dieses Verfahrens sind entscheidend: Es wird nichts geraten."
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
    "text": "Profil: Wie du einen Account erstellst und konfigurierst Eigene Agents: Wie du dir deinen ersten eigenen Agenten erstellst Wolke: Wie du unsere Grüne Nextcloud einbindest"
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
    "text": "Du möchtest Pressemitteilungen schneller erstellen oder Deine Social-Media-Präsenz stärken? Der Grünerator macht's möglich. Im Webinar zeige ich Dir, wie Du das KI-Tool optimal einsetzt, um Deine Arbeit vor Ort zu unterstützen. Der Grünerator ist ein speziell für die Grünen entwickeltes KI-Tool, das grüne Inhalte nach Wahl erstellen kann. Das Tool ist einfach und selbsterklärend. Du gibst Deine Stichworte in die vorgegebenen Felder ein – der Grünerator erstellt unter Berücksichtigung grüner Sprache und Werte Grünen Content. Das Ergebnis ist ein Vorschlag, den Du weiterbearbeiten kannst. Egal ob für die tägliche Fraktionsarbeit, Wahlkampf oder Social Media – der Grünerator ist Dein digitaler Partner. Das lernst Du im Webinar: Erste Hands-on Übungen: Gemeinsam erstellen wir Pressemitteilungen und Social Media Posts Workflow-Optimierung: Wir lernen zusammen, wie du den Grünerator in deine Workflows einbaust Praktische Tipps und Tricks: Wie Du die KI optimal für Deine kommunalpolitische Arbeit nutzt Über den Referenten Moritz Wächter ist der Entwickler des Grünerators."
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "GRÜNERATOR – KI für die kommunalpolitische Arbeit nutzen",
    "anchor": "#grünerator--ki-für-die-kommunalpolitische-arbeit-nutzen",
    "category": "Allgemein",
    "text": "Er ist Kreisvorsitzender der Grünen im Rhein-Sieg-Kreis und seit zehn Jahren ehrenamtlich auf kommunaler Ebene unterwegs. ---"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Grünerator Advanced",
    "anchor": "#grünerator-advanced",
    "category": "Allgemein",
    "text": "| | ------------------- | ------------------------------------------ | Dauer | 90 Minuten | Level | Fortgeschritten | Voraussetzungen | Grundkenntnisse erforderlich | Referent | Moritz Wächter, Entwickler des Grünerators | Du kennst den Grünerator schon? Dann lerne jetzt die fortgeschrittenen Funktionen kennen. Im Webinar zeige ich dir, wie du einen Account erstellst und konfigurierst, wie du dir deinen ersten eigenen Agenten erstellst und wie du unsere Grüne Nextcloud einbindest."
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "GRÜNERATOR Advanced – Eigene KI-Tools erstellen",
    "anchor": "#grünerator-advanced--eigene-ki-tools-erstellen",
    "category": "Allgemein",
    "text": "Du hast bereits Erfahrung mit dem Grünerator und möchtest noch mehr aus dem Tool herausholen? In diesem fortgeschrittenen Webinar zeige ich Dir, wie Du eigene Agents erstellst und die Cloud-Anbindung optimal nutzt. Der Grünerator ist ein speziell für die Grünen entwickeltes KI-Tool, das grüne Inhalte nach Wahl erstellen kann. In diesem zweiten Webinar gehen wir über die Grundlagen hinaus und tauchen in die erweiterten Funktionen ein. Du lernst, wie Du das Tool an Deine spezifischen Bedürfnisse anpasst und noch effizienter in Deiner politischen Arbeit einsetzt. Das lernst du im Webinar: Profil: Wie du einen Account erstellst und konfigurierst Eigene Agents: Wie du dir deinen ersten eigenen Agenten erstellst Wolke: Wie du unsere Grüne Nextcloud einbindest Über den Referenten Moritz Wächter ist der Entwickler des Grünerators. Er ist Kreisvorsitzender der Grünen im Rhein-Sieg-Kreis und seit zehn Jahren ehrenamtlich auf kommunaler Ebene unterwegs. ---"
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
    "text": "Moritz Wächter ist der Entwickler des Grünerators. Er ist Kreisvorsitzender der Grünen im Rhein-Sieg-Kreis und seit zehn Jahren ehrenamtlich auf kommunaler Ebene unterwegs. Muster-Einladungstext zum Kopieren"
  },
  {
    "url": "/docs/webinare",
    "pageTitle": "Webinare",
    "heading": "Über den Referenten",
    "anchor": "#über-den-referenten",
    "category": "Allgemein",
    "text": "Moritz Wächter ist der Entwickler des Grünerators. Er ist Kreisvorsitzender der Grünen im Rhein-Sieg-Kreis und seit zehn Jahren ehrenamtlich auf kommunaler Ebene unterwegs. Muster-Einladungstext zum Kopieren"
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
    "text": "Grüne in Ortsverbänden und Fraktionen Alle, die ihre ehrenamtliche Arbeit effizienter gestalten möchten Einsteiger ohne technische Vorkenntnisse Alle, die KI verantwortungsvoll und klimabewusst einsetzen möchten Über den Referenten Moritz Wächter ist der Entwickler des Grünerators. Er ist Kreisvorsitzender der Grünen im Rhein-Sieg-Kreis und seit zehn Jahren ehrenamtlich auf kommunaler Ebene unterwegs. ---"
  }
];
