/**
 * The hand-written half of the "Einstellungen" article: what each area of the
 * settings dialog is for, in the words of someone using it.
 *
 * The other half — which areas exist, how they are labelled, which rows and
 * choices they contain — comes from src/generated/settings.json, generated from
 * the app's own configs. index.tsx joins the two; an area without a note here
 * still renders (with its generated rows), and `settings:audit` files a GitHub
 * issue naming it. So a new settings tab doesn't break any build, but it doesn't
 * stay unexplained in silence either.
 */

export interface TabNote {
  /** Tab id from the manifest (apps/web … settingsDialogStore.ts). */
  tab: string;
  /** What this area is for — one or two sentences. */
  intro: string;
  /** Anything the generated rows don't cover: buttons, lists, side effects. */
  extras?: string[];
}

export const TAB_NOTES: TabNote[] = [
  {
    tab: 'onboarding',
    intro:
      'Die einmalige Einrichtung: drei Schritte, die den Grünerator auf dich einstellen — deine Rolle, dein Friend und der Hintergrund deiner Startseite. Der Bereich steht ganz oben, solange er offen ist, und verschwindet danach aus der Liste.',
    extras: [
      'Jeder Schritt lässt sich überspringen, einzeln oder alle auf einmal — übersprungen heißt: es bleibt beim Standard, nichts wird später nachgefragt.',
      'Die drei Schritte zeigen dieselben Bereiche, die es auch einzeln gibt („Rollen", „Friends", „Hintergrund"). Was du hier einstellst, ist sofort gespeichert und dort später änderbar.',
      'Zurückholen kannst du die Einrichtung jederzeit über **Allgemein → Einrichtung erneut starten**.',
    ],
  },
  {
    tab: 'allgemein',
    intro:
      'Aussehen und Grundverhalten der Oberfläche. Änderungen greifen sofort und gelten auf allen Geräten, an denen du angemeldet bist.',
    extras: [
      'Dein Profilbild ist ein Grünerator Friend — ausgewählt wird er im Bereich „Friends".',
      'Die Sprachwahl entscheidet nicht nur über Wortwahl, sondern auch über Inhalte: Mit „Deutsch (Österreich)" bekommst du österreichische Quellen und Begriffe statt deutscher.',
      '**Animationen reduzieren** und **Transparenz reduzieren** (Gruppe „Bedienungshilfen") schalten dekorative Bewegung bzw. durchscheinende Flächen und Unschärfe ab — hilfreich bei Reizempfindlichkeit oder auf schwächerer Hardware. Sie folgen zunächst den Vorgaben deines Betriebssystems, gelten auf allen Geräten, an denen du angemeldet bist, und greifen sofort.',
      'Der Link **/settings/barrierefreiheit** führt zu **Allgemein**. Dort stehen die Schalter seit dem 17.11.2026 unter **Bedienungshilfen**. Bis zum 28.08.2026 hatten sie einen eigenen Bereich, danach standen sie unter **Datenschutz**.',

      '**Tagesbriefing im Chat** (Gruppe „Funktionen") entscheidet, ob dir der Grünerator beim ersten Besuch des Tages zuerst schreibt. Es ist aus, bis du es einschaltest, und braucht deine Einwilligung in die KI-Verarbeitung. Das Briefing erscheint als neuer Chat in der Seitenleiste; eines, auf das du nicht geantwortet hast, wird am nächsten Tag durch das neue ersetzt. Der Link **/settings/tagesbriefing** führt hierher.',
    ],
  },
  {
    tab: 'konto',
    intro:
      'Wer du bist und was am Konto hängt. Hier steht nichts, was du einstellen müsstest — es ist der Ort für den Papierkorb und fürs endgültige Löschen.',
    extras: [
      'Die Gruppe **Grüner Login** zeigt Anzeigename, Benutzername und E-Mail. Die drei kommen aus deinem Grünen Login und lassen sich nur dort ändern, wo du dich anmeldest.',
      'Die Zeile **Papierkorb** öffnet die Seite mit allem, was du gelöscht hast. Dort bleibt es 30 Tage, lässt sich wiederherstellen oder vorher endgültig löschen. Erreichbar ist sie auch über das Kontomenü in der Seitenleiste und über „Zuletzt" im Workplace.',
      'Ganz unten kannst du dein Konto endgültig löschen. Das entfernt deine Inhalte und lässt sich nicht rückgängig machen.',
    ],
  },
  {
    tab: 'hintergrund',
    intro:
      'Der farbige Schimmer auf deiner Startseite — der Fläche, auf der du nach dem Anmelden stehst. Jede Kachel zeigt den Verlauf, den sie einstellt; ein Klick übernimmt ihn sofort.',
    extras: [
      'Die Auswahl ist zweigeteilt: **Bunt** verteilt mehrere Farben über die Fläche, **Einfarbig** legt einen Ton darüber. Innerhalb von „Bunt" unterscheiden sich **Nebel**, **Klarer Kern** und **Dunst von unten** nicht in der Farbe — sie nutzen dieselben vier Töne hinter unterschiedlich viel weißem Schleier.',
      'Der Senden-Button unter dem Composer übernimmt die Farbe des gewählten Hintergrunds — die Kachel zeigt ihn als Punkt mit an.',
      '**Neutral** schaltet den Verlauf ganz ab; dann steht dort die normale Seitenfläche.',
      'Im Dunkelmodus bleiben dieselben Presets, nur gedämpft — die Kacheln zeigen die Fassung, die zu deinem Farbschema gehört.',
    ],
  },
  {
    tab: 'datenschutz',
    intro:
      'Die Einwilligungen, die der Grünerator von dir einholt, und unter „Deine Daten" alles, was du über deine gespeicherten Inhalte wissen und mitnehmen willst. Die Einwilligungen gelten mit Wirkung für die Zukunft und lassen sich jederzeit zurücknehmen — was bereits verarbeitet wurde, bleibt davon unberührt.',
    extras: [
      '**Reichweitenmessung** steuert die anonyme Statistik mit Umami, die wir auf eigenen Servern in der EU betreiben. Ohne deine Zustimmung wird das Skript gar nicht erst geladen; der Schalter gilt für den Browser, in dem du ihn umlegst.',
      '**Einwilligung in die KI-Verarbeitung** ist die ausdrückliche Einwilligung nach Art. 9 DSGVO: Weil über den Grünerator politische Inhalte entstehen, können sich aus deinen Eingaben politische Meinungen ergeben. Nimmst du sie zurück, fragen wir beim nächsten Aufruf der KI-Funktionen erneut.',
      '**Sharepics zur Qualitätskontrolle** erlaubt uns, Kopien deiner Chat-Sharepics aufzubewahren, damit die Admins die Qualität prüfen können — ohne deinen Namen, höchstens 90 Tage lang. Gespeichert wird nur der Aufbau des Sharepics, kein Bild; Sharepics mit eigenen Fotos oder Gesichtern bleiben außen vor. Gefragt wirst du nach deinem ersten Sharepic im Chat; schaltest du es aus, löschen wir sofort alle Kopien.',
      '**Daten exportieren** lädt deine Chats, Erinnerungen, Dokumente, Agents, Rezepte, Vorlagen, Freigaben und deine Nutzung als ZIP herunter (Art. 15 und 20 DSGVO). Bilder, Videos und Audios stehen darin als Liste; die Dateien selbst lädst du in der Mediathek herunter.',
      '**Geteilte Inhalte** zeigt alles, was du per Link oder öffentlich teilst — Chats, Dokumente, Explainables, Notebooks, Datei-Transfers, Websites, Agents, Rezepte und Vorlagen — und beendet jede Freigabe mit einem Klick. Was du in Projekten teilst, siehst du im jeweiligen Projekt.',
      '**Hochgeladene Dateien** listet die Dateien, die du in Chats angehängt hast. Löschst du eine, verschwinden die Datei und ihr ausgelesener Text; Antworten, die der Grünerator schon daraus geschrieben hat, bleiben im Chat stehen.',
    ],
  },
  {
    tab: 'friends',
    intro:
      'Dein Profilbild: eine Galerie gezeichneter Grünerator-Figuren, aus der du deinen „Friend" wählst. Er erscheint überall dort, wo du auftauchst — in Chats, Projekten und Kommentaren.',
    extras: [
      'Solange die Einrichtung läuft, stehen drei zur Wahl — Feuri, Robosam und Schildi. Die übrige Truppe kommt dazu, sobald du sie abgeschlossen hast.',
      'Ein Klick auf eine Figur übernimmt sie sofort; ein Foto-Upload ist nicht vorgesehen.',
      'Wolki ist zunächst gesperrt und wird freigeschaltet, sobald du deine Grüne Wolke verbunden hast.',
    ],
  },
  {
    tab: 'personalisierung',
    intro:
      'Dauerhafte Hinweise, die der Grünerator bei jeder Antwort mitdenkt — ohne dass du sie jedes Mal neu schreiben musst. Ein freies Textfeld für Vorlieben wie „Duze die Leser*innen und schreibe knapp."',
  },
  {
    tab: 'rollen',
    intro:
      'Deine Ämter und Ebenen: Ebene (Bund, Land, Kommune), Bundesland und Funktion. Daraus weiß der Grünerator, aus welcher Perspektive du schreibst, und schlägt passende Quellen und Formulierungen vor.',
  },
  {
    tab: 'landesverband',
    intro:
      'Der Bereich für deinen Landesverband. Er erscheint nur, wenn dir einer zugeteilt ist — über eine Rolle in der Landesgeschäftsstelle oder als Admin eines Landesverbands — und trägt dann dessen Namen.',
    extras: [
      'Oben führen drei Kacheln zu Notebook, Projekt und Rezepten deines Landesverbands. Der Schalter **In der Seitenleiste** blendet den Eintrag mit diesen drei Zielen in der linken Leiste ein oder aus.',
      'Darunter folgt, nur für Admins des Landesverbands, die Verwaltung: wer im **Landesvorsitz** in Pressemitteilungen zitiert werden darf, die **Lage im Land** (Regierungschef*in, Koalition, ob die Grünen im Landtag vertreten sind), die **Rezepte** des Landesverbands mit Vorgaben für alle, was **für den ganzen Landesverband geteilt** ist, und die Liste der **Nutzer*innen**.',
    ],
  },
  {
    tab: 'reisekosten',
    intro:
      'Reisekosten (experimentell) und Briefköpfe an einem Ort. Jede Zeile zeigt nur, was hinterlegt ist; geändert wird über **Bearbeiten** in einem Dialog. Die festen Angaben für Reisekostenabrechnungen (Funktion, Wahl oder Beschluss, Anschrift, Telefon) gelten für jede Abrechnung, im Reisekosten-Grünerator wie im Chat, der damit das Formular ausfüllt, ohne nachzufragen.',
    extras: [
      'IBAN und BIC stehen unter **Bankverbindung** und bleiben nur in diesem Browser; der Grünerator speichert sie nie. In Dateien aus dem Chat bleibt das Feld deshalb frei zum Eintragen.',
      'Unter **Gliederung** (experimentell) wählst du deinen Landesverband oder den Bundesverband. Der Chat füllt dann dessen Formular aus und rechnet mit dessen Sätzen. Hat die Gliederung noch kein Formular hinterlegt, kannst du dein eigenes (PDF oder Excel) hochladen; die Sätze und die Zuordnung der Felder lassen sich prüfen und korrigieren. LV-Admins hinterlegen das Formular für alle unter **Landesverband**.',
      'Darunter stehen deine **Abrechnungen** als Kacheln, auch die, die der Chat angelegt hat; eine Kachel öffnet die Abrechnung, die letzte legt eine neue an.',
      'Ganz unten die **Briefköpfe** für den PDF-Export von Briefen. Du kannst mehrere anlegen, etwa für Kreisverband und Fraktion, und beim Export auswählen, welcher oben links erscheint. Genau einer ist der Standard; löschst du ihn, rückt ein anderer nach.',
    ],
  },
  {
    tab: 'erinnerungen',
    intro:
      'Was sich der Grünerator aus euren Gesprächen dauerhaft gemerkt hat. Du siehst jeden Eintrag, kannst suchen, einzelne löschen oder eigene hinzufügen.',
    extras: [
      'Erinnerungen entstehen im Gespräch von selbst — dieser Bereich ist die Kontrolle darüber, nicht die einzige Quelle.',
      'Alles auf einmal löschen ist möglich und wird vorher abgefragt.',
    ],
  },
  {
    tab: 'modelle',
    intro:
      'Welche KI-Modelle du im Chat nutzt. Du legst fest, mit welchem Tier ein neuer Chat startet, welches Modell hinter jedem Tier steht, welche Tiere im Modellwähler stehen und womit Bilder gemalt werden.',
    extras: [
      'Jede Stufe bietet nur Modelle an, die zu ihrem Namen passen: Supergrün Gemma 4 (Eco) oder Bienenelfe bei Hetzner, Speed Mistral 5 Nano oder Gemma 4 (Speed), Ultra Mistral 5 Flash oder Amazon Ergo. Fällt das gewählte Modell aus, springt die Voreinstellung der Stufe ein.',
      'Die Wahl gilt im Chat und im Notebook. Dokumente, Sharepics und die übrigen Funktionen haben feste Modelle.',
    ],
  },
  {
    tab: 'benachrichtigungen',
    intro:
      'Worüber und wie du informiert wirst. Am einfachsten wählst du eine der drei Stufen; wer es genauer mag, schaltet jede Meldungsart einzeln pro Kanal.',
  },
  {
    tab: 'wolke',
    intro:
      'Die Verbindung zur Grünen Wolke (Nextcloud) und die Grünen Tools, die der Grünerator für dich bedient. Über einen Freigabe-Link liest der Grünerator die Dateien eines Ordners — im Chat per Erwähnung, in Notebooks und im Docs-Editor. Er liest nur, er schreibt nichts zurück. Ein Assistent führt durch die Einrichtung.',
    extras: [
      '**Antragsgrün** (experimentell): die Seiten, die der Grünerator für dich auf antragsgruen.de angelegt hat. Solange er dort Admin ist, kann er im Chat Anträge einreichen und die Tagesordnung pflegen — jeweils erst, wenn du bestätigst. Der Abschnitt erscheint nur, wo der Grünerator Antragsgrün-Seiten anlegen kann oder du schon eine hast.',
      'Antragsgrün lässt den Grünerator sich nicht selbst austragen. **Zugriff entziehen** zeigt, welches Konto du in der Personenverwaltung deiner Seite entfernst, und prüft danach, ob der Zugriff weg ist. **Aus der Liste entfernen** löscht nur unseren Eintrag: Der Grünerator speichert danach nichts mehr über die Seite, die Seite selbst bleibt bestehen.',
      '**Umfragen** (experimentell): die Umfragen und Terminfindungen, die der Grünerator für dich auf nuudel.digitalcourage.de angelegt hat. Im Chat kann er ihr Ergebnis lesen und sie nach deiner Freigabe ändern oder löschen. **Öffnen** führt zur Umfrage, wie die Teilnehmenden sie sehen; **Verwalten** zur Admin-Seite bei nuudel.',
      'Bei Umfragen löscht **Aus der Liste entfernen** ebenfalls nur unseren Eintrag: Der Grünerator vergisst den Admin-Link, die Umfrage bleibt bei nuudel bestehen, bis sie abläuft.',
    ],
  },
  {
    tab: 'websites',
    intro:
      'Eigene Websites verbinden, damit ihre Beiträge in Notebooks zur Verfügung stehen — etwa die Seite deines Kreisverbands als Quelle für Recherche und Textentwürfe.',
    extras: [
      'Funktioniert mit WordPress-Websites, deren REST-Schnittstelle öffentlich erreichbar ist.',
      'Die Kategorien der Website werden einmal abgefragt und stehen danach überall zur Auswahl.',
    ],
  },
  {
    tab: 'konnektoren',
    intro:
      'Externe Dienste, die der Chat mitbenutzen darf. Ist einer verbunden, kannst du ihn im Gespräch ansprechen — wie das im Detail geht, steht unter Konnektoren.',
    extras: [
      '**Microsoft 365** (experimentell) verbindet dein OneDrive; danach wählst du Dateien im Chat über die Erwähnung aus.',
      '**Google Workspace** (experimentell) verbindet dein Google Drive. Im Chat öffnet sich dafür die Dateiauswahl von Google; der Grünerator liest nur die Dateien, die du dort auswählst.',
      '**Immer erlaubte Werkzeuge** listet, was du im Chat mit „Immer erlauben" freigegeben hast — diese Werkzeuge laufen ohne Rückfrage. Entfernst du eines, fragt der Chat vor der nächsten Ausführung wieder nach. Die Liste erscheint erst, wenn es eine solche Freigabe gibt.',
    ],
  },
  {
    tab: 'nutzung',
    intro:
      'Dein Stand heute und was du mit dem Grünerator gemacht hast: oben die Bäume, darunter deine Werke über die gesamte Zeit und der KI-Verbrauch der letzten 7, 30 oder 90 Tage — Anfragen, Bilder, Transkriptionen, Web-Recherchen und Sprachausgabe.',
    extras: [
      '**Bäume** sind dein tägliches Guthaben für alles, was spürbar Rechenleistung braucht: KI-Bilder, Grünerator Voice, den Übersetzer und die Tiefenrecherche. Jedes Konto hat 10 Bäume am Tag; sie werden um Mitternacht (UTC) zurückgesetzt, angezeigt in deiner Ortszeit.',
      'Wer den Grünerator-Newsletter abonniert hat, bekommt 5 Bäume mehr — 15 statt 10. Das zählt nur, wenn die abonnierte Adresse dieselbe ist wie die deines Grünerator-Kontos.',
      'Ein Baum entspricht einem KI-Bild mit dem Standardmodell (0,5 beim kleinen, 2 beim großen), 3 Minuten Sprachausgabe, 20.000 Zeichen Übersetzung (2,5 für ein ganzes Dokument) oder einer Tiefenrecherche. Auf manchen Instanzen (etwa bgst) ist das Kontingent unbegrenzt.',
      'Der Vergleich mit ChatGPT zeigt, wie viel CO₂ und Strom dieselbe Textarbeit dort gekostet hätte; „So rechnen wir" klappt die Herleitung auf. Welche Modelle und Anbieter dahinter arbeiten, steht auf der Transparenz-Seite, nicht hier.',
      'Hier gibt es nichts einzustellen — der Bereich zeigt nur an. Automatische Hintergrundprozesse zählen nicht mit. Der Link **/settings/baeume** führt weiterhin hierher.',
    ],
  },
  {
    tab: 'support',
    intro:
      'Kontaktwege, wenn etwas klemmt oder dir etwas fehlt: der Chat-Kanal der Community und eine E-Mail-Adresse. Hier gibt es nichts einzustellen.',
  },
];
