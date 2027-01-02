/**
 * Welche der montierten Werkzeuge dieser Turn dem Modell tatsächlich ZEIGT.
 *
 * Der Katalog wird weiter vollständig gebaut — hier wird nur entschieden, was
 * davon in den Request wandert (`activeTools`, AI SDK v7). Der Unterschied ist
 * der Punkt: ein zurückgestelltes Werkzeug existiert, ist aufrufbar, und kostet
 * bis dahin nichts.
 *
 * ── Warum: gemessen am 25.08.2026 ──
 *
 * Der Werkzeugkatalog ist der grösste Einzelposten jedes werkzeugtragenden
 * Aufrufs. Gemessen mit `scripts/measureToolCatalog.ts` (Serialisierung über
 * `asSchema`, also das, was der Provider sieht) und gegengeprüft an den echten
 * `prompt_tokens`, die `mistral-medium-2604` zurückmeldet
 * (`scripts/measureCatalogPromptTokens.ts`). Turn: "Was steht im Wahlprogramm
 * zu Windkraft?"
 *
 *                          Werkzeuge   prompt_tokens
 *   vorher                        20           6.777
 *   nachher (inkl. Lader)         13           4.131   −2.646 (39 %)
 *
 * Die acht Werkzeuge für die eigenen Inhalte der Person hingen bis dahin an
 * `state.enabledTools` — also an einer Einstellung, die kaum jemand umlegt —
 * und gingen damit auf JEDEM Turn mit, auch auf einer reinen Programmfrage.
 *
 * Mitgemessen, weil es die Annahme unter allem ist: derselbe Aufruf mit dem
 * VOLLEN Katalog plus `prepareStep`-Schnitt kommt auf denselben Wert wie die
 * vorgefilterte Menge (4.131 = 4.131). Das SDK wendet `activeTools` also VOR
 * dem Request an; die Ersparnis ist gemessen, nicht angenommen.
 *
 * Die Rechnung dahinter: 95,7 % aller Tokens der Plattform sind Eingabe
 * (83,5 von 87,3 Mio. in 90 Tagen, `/api/transparency/usage`), und nichts davon
 * wird zwischengespeichert — GreenPT macht nur
 * serverseitiges Prefix-Caching, das Latenz spart und nicht Tokens.
 *
 * ── Warum ein Lader und nicht bloss ein Tor ──
 *
 * Ein Tor, das aus dem Text schliesst, hat einen Rückruf: erkennt es den Turn
 * nicht, fehlt dem Modell eine Fähigkeit, und es antwortet "deine Dokumente
 * sehe ich nicht" — der teuerste denkbare Fehler für 2.646 gesparte Tokens.
 * Deshalb bleibt IMMER ein Lader montiert (gemessen 188 Tokens; die 2.834 der
 * Gruppe minus dieser Rückweg sind die 2.646 oben). Ein Fehlschluss des Tors
 * kostet damit einen zusätzlichen Schritt, nie die Fähigkeit.
 *
 * ── Erst Schatten, dann scharf ──
 *
 * Der Chat läuft produktiv, und die Trefferquote des Tors war nur an acht
 * Sätzen gemessen. Deshalb entscheidet das Tor standardmässig nur und schneidet
 * nichts ab (`LOOP_TOOL_SCOPE_ENFORCE`, flags.ts). Die Turn-Zeile trägt dann
 * `scope=shadow deferred=N`, und `scopeMiss=<werkzeug>`, wenn der Turn ein
 * Werkzeug gerufen hat, das scharf zurückgestellt gewesen wäre — jede solche
 * Zeile ist ein echter Fehlschluss aus dem Betrieb, gesammelt ohne dass ihn
 * jemand bezahlt. Scharf zeigt `scopeMiss` den Lader-Aufruf.
 *
 * Bekannte Grenze, gemessen: eine Frage nach einem eigenen Inhalt, die weder
 * ein Substantiv aus den Listen unten noch einen Selbstbezug trägt — "Wo liegt
 * eigentlich die Rede von letzter Woche?" — bleibt zu, und der Planer sucht
 * dann im Web. "Rede" aufzunehmen wäre falsch: das öffnete die Gruppe auf jedem
 * Redenschreib-Turn.
 *
 * F1 (CLAUDE.md): Gruppen-IDs und der Name des Laders sind interne IDs und
 * werden nicht umbenannt.
 */
import { LINK_PAGE_NAME, SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { isAllowed } from '@gruenerator/shared/products';
import { tool } from 'ai';
import { z } from 'zod';

import { CURRENT_PRODUCT } from '../../../../config/product.js';
import { productText } from '../../../../utils/productText.js';

import type { ToolSet } from 'ai';

/**
 * Das frühere engere Rezept-Werkzeug (Enum nur über Methoden-Rezepte), bis
 * 11/2026 nur im erzwungenen Recherche-Schritt montiert. Heute nicht mehr
 * montiert; der Name bleibt, weil gespeicherte Schritte ihn tragen (F0) und
 * beim Fortsetzen und im Verlauf als Rezept-Aufruf gelesen werden.
 */
export const METHOD_RECIPE_TOOL = 'methode_laden';

/**
 * Wann die eigenen Inhalte gemeint sind.
 *
 * Live gemessen am 25.08.2026 gegen den damaligen Loop-Planer (GreenPT)
 * (`scripts/probeToolScopeRecall.ts`): ein blosser Possessiv-Test reichte NICHT.
 * Von fünf Turns ohne Possessiv fand der Planer den Lader dreimal — und lag
 * zweimal daneben, davon einmal auf die teuerste Art:
 *
 *   "Zeig mir die Aufgabe zum Radentscheid"  → web_search
 *   "Welche Notizbücher gibt es?"            → "Ich kenne folgende Notizbücher:"
 *
 * Der zweite Fall ist der Grund für diese Aufteilung: das Modell ERFAND die
 * Antwort, statt den Rückweg zu nehmen. Der Lader ist ein Netz, kein Tor.
 *
 * ── Zwei Klassen von Substantiven, und warum ──
 *
 * PRODUKT: Wörter, die in diesem Produkt fast nur eigene Objekte meinen. Sie
 * öffnen allein. `sharepic` und `reel` stehen bewusst NICHT dabei — "mach ein
 * Sharepic zum Tempolimit" ist ein Erstellungs-Turn, und der hat sein eigenes,
 * immer montiertes Werkzeug.
 *
 * ALLGEMEIN: Wörter, die genauso gut Parteiinhalte meinen ("das Wahlprogramm
 * ist ein Dokument", "die Aufgabe der Politik"). Sie öffnen nur zusammen mit
 * einem Possessiv, einem ABRUF-Verb oder "… habe ich".
 *
 * Die Richtung der Fehler ist Absicht: ein Treffer zu viel kostet den vollen
 * Katalog, ein Treffer zu wenig kostet einen Schritt — und im schlimmsten Fall
 * eine erfundene Antwort. Deshalb im Zweifel öffnen.
 *
 * KEIN `\b` hinter den Substantiven: `\b` gilt zwischen Wort- und
 * Nicht-Wort-Zeichen, und Umlaute sind für JS-Regex Nicht-Wort-Zeichen — ein
 * `\b` hinter `notizb\w*` würde ausgerechnet bei "Notizbücher" greifen wollen
 * und tut es nicht. Am Wortende bleibt das Muster deshalb offen; das lässt
 * zugleich Zusammensetzungen wie "Klimaboard" durch.
 *
 * `notizb` steht neben `notebook`, obwohl das Produktwort seit 27.08.2026
 * Notebook heisst: dieses Tor liest, was Leute TIPPEN (wie `PERSONAL_DATA_RE`
 * in routing.ts).
 */
const PRODUKT_SUBSTANTIV = String.raw`(notebook|notizb|board|chatverlauf|unterhaltung|thread)`;
const ALLGEMEINES_SUBSTANTIV = String.raw`(dokument|aufgab|task|to-?do|projekt|datei|gruppe|inhalt|medi|sammlung|sharepic|reel|karte|quelle|notiz)`;
/**
 * Wortgrenzen von Hand, weil `\b` hier zweimal falsch ist: `ä`, `ö`, `ü` und `ß`
 * sind für JS-Regex NICHT-Wort-Zeichen. `\b(öffne)` scheitert am Satzanfang (vor
 * `ö` steht nichts, also verlangt `\b` dort ein Wort-Zeichen — es gibt keins),
 * und `(meine)\b` würde vor einem Umlaut fälschlich greifen. Genau daran ist der
 * erste Entwurf gescheitert: "Öffne das Dokument Haushaltsrede" blieb zu.
 */
const VOR = String.raw`(?<![\wäöüß])`;
const NACH = String.raw`(?![\wäöüß])`;
const POSSESSIV = `${VOR}(mein|meine|meiner|meinem|meinen|unser|unsere|unserer|unserem|unseren)${NACH}`;
/** Abrufen, nicht erstellen: "zeig", "welche", "öffne" — NICHT "schreib", "mach". */
const ABRUF = `${VOR}(zeig|zeige|öffne|oeffne|finde|find|such|suche|durchsuche|durchsuch|liste|list|leg|lege|füge|fuege|nenne|nenn|welche|welches|welcher|wieviele|hab|habe)${NACH}`;
const LUECKE = String.raw`[\s\wäöüß-]{0,40}`;

/**
 * Selbstbezug ohne jedes Substantiv — "steht da noch was Offenes für mich?",
 * "ich suche was, das ich neulich abgelegt hatte". Live am 25.08.2026 die
 * einzige Klasse, in der der Planer ohne Not eine NEGATIVE Antwort erfand
 * ("Ich sehe keine offenen Aufgaben für dich"), statt den Lader zu rufen. Eine
 * erfundene Fehlanzeige ist schlimmer als eine erfundene Auskunft: sie sieht
 * aus wie eine geprüfte Antwort.
 */
const SELBSTBEZUG = String.raw`(für mich|fuer mich|bei mir|von mir|ich${LUECKE}(abgelegt|gespeichert|angelegt|erstellt|geschrieben|hinterlegt))`;

const MEINE_INHALTE_RE = new RegExp(
  [
    PRODUKT_SUBSTANTIV,
    SELBSTBEZUG,
    `${POSSESSIV}${LUECKE}${ALLGEMEINES_SUBSTANTIV}`,
    `${ABRUF}${LUECKE}${ALLGEMEINES_SUBSTANTIV}`,
    `${ALLGEMEINES_SUBSTANTIV}${LUECKE}${POSSESSIV}`,
  ].join('|'),
  'i'
);

/**
 * Eine Gruppe, die erst auf Zuruf mitgeschickt wird.
 *
 * `hint` entscheidet, ob sie schon zu Beginn offen steht. Es ist bewusst
 * grosszügig: ein falsch POSITIVER Treffer kostet Tokens (den Zustand von
 * vorher), ein falsch negativer nur einen Schritt.
 */
interface DeferrableGroup {
  readonly id: string;
  readonly loaderTool: string;
  readonly tools: readonly string[];
  readonly hint: RegExp;
  /**
   * Werkzeuge AUSSERHALB der Gruppe, die sie öffnen: ein Pin darauf (@-Erwähnung),
   * ein Aufruf in diesem Turn oder in einem früheren Turn des Threads. Für Gruppen,
   * die Folgewerkzeuge eines immer sichtbaren Einstiegs tragen (`bundestag` →
   * `parlament_lesen`): sie werden erst gebraucht, wenn der Einstieg gelaufen ist.
   */
  readonly opensOn?: readonly string[];
  /**
   * Was der Lader verspricht. Als Funktion bekommt sie die MONTIERTEN Werkzeuge
   * der Gruppe: ein Lader, der ein fehlendes Werkzeug ankündigt, lädt das Modell
   * ein, dessen Wirkung zu behaupten (#5804 — „Seite angelegt" ohne
   * `antragsgruen_seite_anlegen`).
   */
  readonly loaderDescription: string | ((present: readonly string[]) => string);
  /** Ist dieses andere Werkzeug montiert, gelten der engere `hint` und die andere Beschreibung. */
  readonly narrowedBy?: {
    readonly tool: string;
    readonly hint: RegExp;
    readonly loaderDescription: string;
  };
}

/**
 * Was der Lader zurückgibt, wenn er die Gruppe geöffnet hat. Aus `tools`
 * abgeleitet, nie von Hand geschrieben: ein handgeschriebener Text driftete
 * (bei `parlament` fehlte `landtag`, #5567), und das Modell liest nur ihn.
 */
function openedText(tools: readonly string[]): string {
  return `Jetzt verfügbar: ${tools.join(', ')}. Rufe im nächsten Schritt das passende auf.`;
}

export const DEFERRABLE_GROUPS = [
  {
    id: 'meine_inhalte',
    loaderTool: 'meine_inhalte_laden',
    tools: [
      'find_content',
      'search_threads',
      'documents',
      'read_artifact',
      'boards_tasks',
      'groups',
      'media',
      'notebooks',
      'notebook_quellen',
    ],
    hint: MEINE_INHALTE_RE,
    loaderDescription:
      'Schaltet die Werkzeuge für die EIGENEN Inhalte der Person frei: Dokumente, Boards/Aufgaben, Notebooks samt Quellen, Projekte, Medien und frühere Unterhaltungen.\n\nNUTZE WENN die Frage sich auf Inhalte der Person selbst bezieht ("meine Aufgaben", "welches Dokument habe ich zu X", "leg das in mein Notebook"). Sie stehen dann im nächsten Schritt bereit. NICHT für Partei-Recherche oder Websuche.',
  },
  {
    // Der Browser-Agent wird selten gebraucht; seine Beschreibung soll nicht
    // auf jeden werkzeugtragenden Aufruf einzahlen.
    id: 'website',
    loaderTool: 'website_werkzeug_laden',
    tools: ['website_erkunden'],
    hint: /erkunde|klick|screenshot|bildschirmfoto|durchsuch.*(seite|website)/i,
    loaderDescription:
      'Schaltet website_erkunden frei: ein echter Browser, der eine Website bedient (klicken, Suchfeld nutzen, Cookie-Banner ablehnen, Screenshots speichern).\n\nNUTZE WENN eine Seite bedient oder abfotografiert werden muss. NICHT zum bloßen Lesen einer URL — dafür scrape_url.',
  },
  {
    // Parlamentsdaten: `bundestag` (Liste, Zählung) bleibt als Einstieg immer
    // sichtbar, seine Leser und die Reden stehen erst, wenn der Turn davon
    // handelt. Ein weiteres Parlament (`landtag`, nur Deutschland — der Katalog
    // montiert es wie `bundestag`) ist ebenfalls ein Einstieg: immer sichtbar,
    // nur in `opensOn`. Hinter dem Lader fand eine Berliner Frage ohne Stichwort
    // („was liegt im AGH vor") ihn nicht (#5567). `abgeordnetenwatch` gehört dazu, obwohl es ein
    // eigener Einstieg ist (Abstimmungen, Nebentätigkeiten, auch Landtagsabgeordnete):
    // seine Fragen tragen fast immer eines der Wörter im `hint`, und ein
    // Fehlschluss kostet nur den Lader-Schritt. `umfragen` (Sonntagsfrage, auch
    // Österreich) fährt mit: gleiche Art Frage, und es gilt auch dort, wo die
    // Bundestagswerkzeuge fehlen.
    id: 'parlament',
    loaderTool: 'parlament_werkzeuge_laden',
    tools: ['parlament_lesen', 'bundestag_reden', 'abgeordnetenwatch', 'umfragen'],
    // `nationalrat` ist für Österreich, was `bundestag` für Deutschland ist: der immer sichtbare Einstieg.
    opensOn: ['bundestag', 'landtag', 'nationalrat'],
    hint: /bundestag|drucksache|plenar|parlament|landtag|abgeordnet|ab(ge)?stimm|gestimmt|stimmverhalten|prognose|wahltrend|hochrechnung|nebent[aä]tig|nebenjob|nebeneink|mandat|umfrage|sonntagsfrage|nationalrat|(?<![\w/])(?:BE|NW)\s?\d{1,2}\/S?\d{1,6}(?![\d/])|(?<![\w/])NR\s?\d{1,2}\/[A-Z]{1,6}\d{1,5}(?![\d/])|(?<![\d/])2[01]\/\d{1,5}(?![\d/])/i,
    loaderDescription:
      'Schaltet die Parlaments-Werkzeuge frei, soweit vorhanden: parlament_lesen (Drucksachen/Plenarprotokolle lesen), bundestag_reden (Reden im Plenum), abgeordnetenwatch (Abstimmungen, Nebentätigkeiten, Mandate) und umfragen (Sonntagsfrage).\n\nNUTZE WENN Parlamentsdokumente gelesen, Reden gesucht, Abgeordnete nachgeschlagen oder Umfragen gebraucht werden. Die Liste liefern bundestag und landtag (Österreich: nationalrat), immer bereit.',
  },
  {
    // Antragsgrün GRÜNE NRW (`@antragsgruennrw`): nur NRW-Parteitage, für die
    // meisten Turns ohne Belang — deshalb die ganze Familie hinter dem Lader,
    // auch der Einstieg. Die Erwähnung heftet `antragsgruen` an und öffnet damit.
    id: 'antragsgruen',
    loaderTool: 'antragsgruen_werkzeuge_laden',
    // `antragsgruen_seite_anlegen` gilt nicht nur für NRW; es steht hier, weil
    // dieselben Wörter es aufrufen und es sonst in jedem Turn ein Platz wäre.
    tools: [
      'antragsgruen',
      'antragsgruen_lesen',
      'antragsgruen_auswerten',
      'antragsgruen_seite_anlegen',
      'antragsgruen_antrag_stellen',
      'antragsgruen_tagesordnung',
      'antragsgruen_seite_lesen',
    ],
    hint: /antragsgr[üu]n|parteitag|landesdelegiertenkonferenz|\bldk\b|landesparteirat|\blpr\b|[äa]nderungsantr[äa]g|antragskommission|verfahrensvorschlag/i,
    // Die Seiten-Werkzeuge montiert der Katalog nur mit Zugangsdaten des
    // Grünerator-Kontos (`siteCreationConfigured`), alle vier zusammen.
    loaderDescription: (present: readonly string[]) => {
      const nrw = present.includes('antragsgruen');
      const site = present.includes('antragsgruen_seite_anlegen');
      return [
        'Schaltet die Antragsgrün-Werkzeuge frei.',
        nrw
          ? ' Parteitage der GRÜNEN NRW: antragsgruen (finden), antragsgruen_lesen, antragsgruen_auswerten (exakte Zahlen).'
          : '',
        site
          ? ' Eigene Seite auf antragsgruen.de: antragsgruen_seite_anlegen, antragsgruen_antrag_stellen, antragsgruen_tagesordnung (lesen/setzen), antragsgruen_seite_lesen (Anträge mit Zeilennummern, für Änderungsanträge).'
          : '',
        '\n\nNUTZE WENN es um ',
        nrw
          ? 'Parteitage der GRÜNEN NRW geht: LDK, Landesparteirat, Anträge, Änderungsanträge, Beschlüsse, Verfahrensvorschläge der Antragskommission'
          : '',
        nrw && site ? ' — oder um ' : '',
        site ? 'eine eigene Antragsgrün-Seite für eine Versammlung' : '',
        nrw && !site
          ? '. Eine eigene Antragsgrün-Seite anlegen kann der Grünerator hier nicht.'
          : '.',
      ].join('');
    },
  },
  {
    // nuudel-Umfragen (Terminfindung, Auswahl): für die meisten Turns ohne Belang.
    id: 'nuudel',
    loaderTool: 'nuudel_werkzeuge_laden',
    tools: [
      'nuudel_umfrage_anlegen',
      'nuudel_umfrage_lesen',
      'nuudel_umfrage_bearbeiten',
      'nuudel_umfrage_loeschen',
    ],
    // Kein bloßes „Umfrage": das meint meist Wahlumfragen (Werkzeug `umfragen`).
    // Nur Wörter, die eine selbst gestellte Abstimmung meinen; alles andere
    // entscheidet das Modell über den Lader.
    hint: /nuudel|doodle|dudle|termin(?:umfrage|abstimmung|findung|suche|vorschl[äa]ge)|termin\s+(?:finden|abstimmen)|datumsumfrage|abstimmungslink|umfragelink/i,
    loaderDescription:
      "Schaltet die nuudel-Werkzeuge frei: nuudel_umfrage_anlegen (Terminfindung oder Auswahl auf nuudel.digitalcourage.de anlegen), nuudel_umfrage_lesen (Ergebnis einer eigenen Umfrage: wer kann wann), nuudel_umfrage_bearbeiten (Titel, Beschreibung, Ablauf, Termine einer eigenen Umfrage ändern), nuudel_umfrage_loeschen (eigene Umfrage endgültig löschen).\n\nNUTZE WENN die Person für eine Gruppe eine Terminabstimmung (wie Doodle) oder eine eigene Abstimmung erstellen, auswerten, ändern oder löschen will. NICHT für Wahl- oder Meinungsumfragen (dafür 'umfragen').",
    // Mit eigenen Terminumfragen gehört die Terminfindung der Gruppe `terminumfragen`.
    narrowedBy: {
      tool: 'terminumfrage_anlegen',
      hint: /nuudel|dudle|abstimmungslink|umfragelink/i,
      loaderDescription: `Schaltet die nuudel-Werkzeuge frei: Umfragen auf nuudel.digitalcourage.de anlegen, lesen, bearbeiten und löschen.\n\nNUTZE NUR, wenn die Person ausdrücklich nuudel nennt oder über Optionen OHNE Termine abstimmen lassen will. Für Terminfindungen gibt es die Umfragen (${SCHEDULE_POLL_COPY.plural}) des Grünerators (terminumfragen_werkzeuge_laden).`,
    },
  },
  {
    // Terminumfragen des Grünerators, nur mit `schedulePollsEntitled` montiert.
    // `terminumfragen_lesen` ist der immer sichtbare Einstieg: „die Umfrage zur
    // Klausur" oder ein bloßer Titel trifft keinen Hinweis (27.12.2026: in 3 von
    // 4 Fällen hieß es „kein Zugriff"). Kalender und Meetings haben aus demselben
    // Grund keine Gruppe: wer sie nutzen darf, hat sie in jedem Turn.
    id: 'terminumfragen',
    loaderTool: 'terminumfragen_werkzeuge_laden',
    opensOn: ['terminumfragen_lesen'],
    tools: [
      'terminumfrage_anlegen',
      'terminumfrage_bearbeiten',
      'terminumfrage_antworten',
      'terminumfrage_kalender_abgleichen',
      'terminumfrage_teilen',
      'terminumfrage_festlegen',
      'terminumfrage_loeschen',
    ],
    hint: new RegExp(
      [
        ...SCHEDULE_POLL_COPY.searchWords,
        'doodle',
        'termin(?:abstimmung|findung|suche|vorschl[äa]ge)',
        'termin\\s+(?:finden|abstimmen)',
        'datumsumfrage',
        '\\/termine\\/[a-f0-9]{32}',
      ].join('|'),
      'i'
    ),
    loaderDescription: productText(
      `Schaltet die Umfragen (${SCHEDULE_POLL_COPY.plural}) des Grünerators frei: anlegen, lesen (wer kann wann), bearbeiten, selbst antworten,${isAllowed(CURRENT_PRODUCT.chatTools, 'terminumfrage_kalender_abgleichen') ? ' mit den eigenen Kalendern abgleichen,' : ''} in ein Projekt teilen, den Termin festlegen, löschen.\n\nNUTZE WENN eine Gruppe einen gemeinsamen Termin finden soll oder es um eine bestehende Umfrage („${SCHEDULE_POLL_COPY.name}“, „Terminabfrage“) geht. NICHT für Wahl- oder Meinungsumfragen${isAllowed(CURRENT_PRODUCT.chatTools, 'umfragen') ? ' (dafür umfragen)' : ''}.`
    ),
  },
  {
    // Sites (Websites unter grsites.de): nur mit Freischaltung montiert (`sitesEntitled`), und
    // auch dann für die meisten Turns ohne Belang.
    id: 'sites',
    loaderTool: 'sites_werkzeuge_laden',
    tools: [
      'sites_lesen',
      'site_anlegen',
      'site_form_anlegen',
      'site_bearbeiten',
      'site_neu_aufbauen',
      'site_veroeffentlichen',
      'blog_lesen',
      'blog_artikel_schreiben',
      'blog_artikel_veroeffentlichen',
      'blog_artikel_loeschen',
      'chatbot_lesen',
      'chatbot_einrichten',
      'chatbot_entfernen',
    ],
    // Nur das Produktwort und die eigene Website; ein „Webseite" in einer Recherche meint fast
    // immer eine fremde Seite (scrape_url, website_erkunden). „Visitenkarte" allein meint die
    // gedruckte, deshalb nur mit „digital" oder „grün"; „Linktree" ist das Suchwort für die
    // Linkseite.
    hint: new RegExp(
      [
        /\bsites?\b|grsites|(?:meine|eigene|unsere)[nrs]?\s+website|kandidat\w*[- ]?(?:website|seite)/,
        /website\s+(?:bauen|erstellen|anlegen|veröffentlichen)|\bblog/,
        /link-?tree|(?:digital|grün)\w*\s+visitenkarte/,
      ]
        .map((part) => part.source)
        .concat(LINK_PAGE_NAME)
        .join('|'),
      'i'
    ),
    loaderDescription: `Schaltet die Sites-Werkzeuge frei: sites_lesen, site_anlegen, site_form_anlegen (Linktree, digitale Visitenkarte), site_bearbeiten, site_neu_aufbauen, site_veroeffentlichen, blog_* und, falls freigeschaltet, chatbot_*.\n\nNUTZE WENN die Person ihre eigene Website (auch für ein Projekt), ihren Linktree (${LINK_PAGE_NAME}), ihre digitale Visitenkarte, deren Blog oder Chatbot bauen, ändern oder veröffentlichen will. NICHT zum Lesen fremder Webseiten (dafür scrape_url) und nicht für gedruckte Visitenkarten: Dafür nennst du die Druckvorlagen, [Visitenkarten drucken](/vorlagen?cat=print&druck=visitenkarte).`,
  },
] as const satisfies readonly DeferrableGroup[];

/** Der Ausschnitt eines abgeschlossenen Schritts, den der Umfang liest. */
export interface ToolScopeStep {
  content: ReadonlyArray<{ type: string; toolName?: string }>;
}

export interface ToolScope {
  /** Ob dieser Umfang wirklich zurückstellt (sonst nur Schattenbetrieb). */
  readonly enforced: boolean;
  /**
   * Die Namen, die dieser Schritt mitschickt — oder `undefined`, wenn nichts
   * zurückgestellt ist oder der Umfang nur beobachtet. `undefined` heisst "kein
   * Eingriff": genau dann verhält sich der Turn wie vor dieser Datei.
   */
  activeTools(steps?: ReadonlyArray<ToolScopeStep>): readonly string[] | undefined;
  /** Die Lader-Werkzeuge der noch geschlossenen Gruppen, fertig zum Montieren. */
  loaderTools(): ToolSet;
  /** Was das Tor zu Beginn des Turns zurückgestellt hat (bzw. hätte). */
  deferredToolNames(): readonly string[];
  /**
   * Welche der gerufenen Werkzeuge beweisen, dass das Tor falsch lag: ein
   * Werkzeug aus einer zurückgestellten Gruppe (nur im Schattenbetrieb
   * möglich) oder ein Lader (nur scharf). Beides heisst: der Turn brauchte, was
   * das Tor ihm vorenthalten wollte.
   */
  misses(calledToolNames: readonly string[]): string[];
}

/**
 * @param toolNames  Was der Katalog für diesen Turn WIRKLICH montiert hat. Die
 *   Gruppen werden dagegen geschnitten — eine Gruppe, deren Werkzeuge ohnehin
 *   nicht montiert sind (abgeschaltet, kein Loop), gibt es hier nicht.
 * @param userText  Der Text der Person, ohne Erwähnungs-Label — dieselbe Form,
 *   die auch `toolCatalog` für seine Tore liest.
 * @param pinnedTool  Ein von einer @-Erwähnung festgezurrtes Werkzeug
 *   (`mentionPinnedTool`). MUSS die Gruppe öffnen, in der es liegt: das Label
 *   der Erwähnung ist aus `userText` entfernt, das Tor sieht die Absicht also
 *   gar nicht — und `buildPinnedToolNote` kündigt dieses Werkzeug dem Modell an.
 * @param priorToolNames  Die Werkzeuge, die frühere Turns dieses Threads
 *   gerufen haben. Hat einer davon in einer Gruppe gelegen, bleibt sie offen:
 *   nach "Zeig meine Aufgaben" trägt "und die vom Radentscheid?" kein einziges
 *   Wort mehr, an dem das Tor die Absicht erkennen könnte.
 * @param previousUserText  Die Nachricht der Person im Turn davor. Passte der
 *   `hint` dort, bleibt die Gruppe einen Turn länger offen: die Antwort auf eine
 *   Rückfrage („KMV Köln März 2027, die Adresse schlag du vor") trägt kein
 *   Stichwort mehr, und ohne Werkzeugaufruf im Turn davor greift auch
 *   `priorToolNames` nicht. Gemessen 16.11.2026: die Gruppe war zu, Gemma rief
 *   den Lader nicht und kündigte das Anlegen nur an.
 * @param enforce  `false` = Schattenbetrieb: das Tor entscheidet und wird
 *   protokolliert, schneidet aber nichts ab. Siehe `isToolScopeEnforced`.
 */
export function createToolScope(params: {
  toolNames: readonly string[];
  userText: string;
  pinnedTool?: string | null;
  priorToolNames?: readonly string[];
  previousUserText?: string | null;
  /**
   * Werkzeuge, die dieser Turn von Anfang an sehen muss, auch wenn ihre Gruppe
   * geschlossen bleibt — nur sie, nicht die Gruppe: `notebook_quellen` für
   * einen Agenten mit eigenem Notebook, ohne dass damit Dokumente, Boards und
   * Medien der Person mit aufgehen.
   */
  keepVisible?: readonly string[];
  enforce: boolean;
}): ToolScope {
  const mounted = new Set(params.toolNames);
  const keepVisible = new Set(params.keepVisible ?? []);
  const text = params.userText ?? '';
  const pinned = params.pinnedTool ?? null;
  const prior = new Set(params.priorToolNames ?? []);

  // Nur Gruppen, die diesen Turn überhaupt etwas zurückhalten könnten.
  const closed = new Map<string, DeferrableGroup>();
  for (const entry of DEFERRABLE_GROUPS as readonly DeferrableGroup[]) {
    const { narrowedBy } = entry;
    const group = narrowedBy && mounted.has(narrowedBy.tool) ? { ...entry, ...narrowedBy } : entry;
    // `tools` ist ein Literal-Tupel, die Namen kommen als beliebige Strings aus
    // dem Zustand — die Verbreiterung ist die Grenze, nicht ein Typloch.
    const groupTools = group.tools as readonly string[];
    const present = groupTools.filter((t) => mounted.has(t) && !keepVisible.has(t));
    if (present.length === 0) continue;
    if (group.hint.test(text)) continue;
    if (params.previousUserText && group.hint.test(params.previousUserText)) continue;
    const opening = [...groupTools, ...(group.opensOn ?? [])];
    if (pinned && opening.includes(pinned)) continue;
    if (opening.some((t) => prior.has(t))) continue;
    closed.set(group.id, { ...group, tools: present });
  }
  // Der Anfangsstand, für `misses`: ein Lader öffnet `closed` mitten im Lauf.
  const initiallyClosed = [...closed.values()];

  return {
    enforced: params.enforce,
    activeTools(steps) {
      // Ein Einstieg ist in diesem Turn gelaufen: seine Folgewerkzeuge öffnen.
      const called = new Set<string>();
      for (const step of steps ?? []) {
        for (const part of step.content) {
          if (part.type === 'tool-result' && part.toolName) called.add(part.toolName);
        }
      }
      if (called.size > 0) {
        for (const group of [...closed.values()]) {
          if (group.opensOn?.some((t) => called.has(t))) closed.delete(group.id);
        }
      }
      if (!params.enforce || closed.size === 0) return undefined;
      const hidden = new Set<string>();
      for (const group of closed.values()) for (const t of group.tools) hidden.add(t);
      // Die Lader stehen nicht in `toolNames` — sie werden erst nach diesem
      // Aufruf montiert. Deshalb ausdrücklich anhängen, sonst schneidet
      // `activeTools` genau den Rückweg weg.
      const loaders = [...closed.values()].map((g) => g.loaderTool);
      return [...params.toolNames.filter((t) => !hidden.has(t)), ...loaders];
    },
    loaderTools() {
      const tools: ToolSet = {};
      if (!params.enforce) return tools;
      for (const group of DEFERRABLE_GROUPS) {
        const open = closed.get(group.id);
        if (!open) continue;
        const describe = open.loaderDescription;
        tools[group.loaderTool] = tool({
          description: typeof describe === 'function' ? describe(open.tools) : describe,
          inputSchema: z.object({}),
          execute: async () => {
            closed.delete(group.id);
            return { geoeffnet: true, hinweis: openedText(open.tools) };
          },
        });
      }
      return tools;
    },
    deferredToolNames() {
      return initiallyClosed.flatMap((g) => g.tools);
    },
    misses(called) {
      const telling = new Set(initiallyClosed.flatMap((g) => [...g.tools, g.loaderTool]));
      return [...new Set(called.filter((t) => telling.has(t)))];
    },
  };
}
