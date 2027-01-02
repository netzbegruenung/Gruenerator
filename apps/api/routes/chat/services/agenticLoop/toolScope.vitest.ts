import { describe, it, expect } from 'vitest';

import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { heuristicClassify } from '../../../../agents/langgraph/ChatGraph/nodes/classifierHeuristics.js';

import { createToolScope, DEFERRABLE_GROUPS } from './toolScope.js';

const PERSONAL = DEFERRABLE_GROUPS[0].tools;
const LOADER = DEFERRABLE_GROUPS[0].loaderTool;

/** Ein realistischer Katalog: Recherche-Familie + die persönliche Gruppe. */
const MOUNTED = ['gruenerator_search', 'web_search', 'scrape_url', 'summarize', ...PERSONAL];

const scopeFor = (userText: string) =>
  createToolScope({ toolNames: MOUNTED, userText, enforce: true });

describe('createToolScope — wann die Gruppe zu bleibt', () => {
  // Der Turn spricht NICHT über eigene Inhalte → Gruppe zurückgestellt.
  const geschlossen = [
    'Was steht im Wahlprogramm zu Windkraft?',
    'Fasse mir die Debatte zum Heizungsgesetz zusammen',
    'Schreib eine Pressemitteilung zum Radentscheid',
    'Wer ist Bundesministerin für Umwelt?',
    'Wie hoch war die Wahlbeteiligung 2025?',
    'Mach ein Sharepic zum Tempolimit',
    // Erstellen ist kein Abrufen: `create_document` ist ohnehin montiert.
    'Schreib mir ein Dokument über Windkraft',
    '',
  ];
  // Der Turn spricht über eigene Inhalte → Gruppe von Anfang an offen.
  const offen = [
    'Welche Aufgaben stehen auf meinem Board?',
    'Zeig mir meine Dokumente zum Thema Verkehr',
    'Leg das in mein Notizbuch',
    'Was liegt in meinen Projekten?',
    'Welche Sharepics habe ich schon gemacht?',
    'Durchsuche meine früheren Unterhaltungen nach dem Haushaltsbeschluss',
    'Welche Dokumente habe ich zu Windkraft?',
    'Zeig unsere Gruppe an',
    'meine Notizbücher bitte',
    'Welche Notebooks gibt es?',
    'Sortier meine Quellen im Klima-Notebook',
    // Live am 25.08.2026 daneben gegangen, bevor das Tor zwei Wortklassen
    // unterschied: der Planer suchte im Web bzw. ERFAND die Antwort, statt den
    // Lader zu rufen. Siehe scripts/probeToolScopeRecall.ts.
    'Zeig mir die Aufgabe zum Radentscheid',
    'Welche Notizbücher gibt es?',
    'Öffne das Dokument Haushaltsrede',
    'Leg eine Karte auf das Klimaboard',
    // Selbstbezug ohne Substantiv. Hier erfand der Planer eine FEHLANZEIGE
    // ("Ich sehe keine offenen Aufgaben für dich") — die teuerste Ausfallform.
    'Steht da noch was Offenes für mich drin?',
    'Ich suche was, das ich neulich abgelegt hatte',
  ];

  // Fehlalarme, die wir bewusst in Kauf nehmen: sie kosten den vollen Katalog,
  // nie eine Fähigkeit. Hier festgehalten, damit niemand sie für Absicht hält
  // und damit ihr Wachsen auffällt.
  const fehlalarme = [
    'Welche Aufgaben hat die Bundesregierung?',
    'Zeig mir die Inhalte des Koalitionsvertrags',
    // "board" öffnet allein — der Preis dafür, dass "Welche Notizbücher gibt
    // es?" nicht mehr erfunden wird. Erstellen bräuchte die Gruppe nicht.
    'Erstelle ein Board für die Kampagne',
  ];

  it.each(fehlalarme)('öffnet zu grosszügig (bekannt, kostet nur Tokens): %j', (text) => {
    expect(scopeFor(text).activeTools()).toBeUndefined();
  });

  it.each(geschlossen)('stellt zurück: %j', (text) => {
    const active = scopeFor(text).activeTools();
    expect(active).toBeDefined();
    for (const t of PERSONAL) expect(active).not.toContain(t);
    // Der Rückweg bleibt IMMER offen — sonst wäre ein Fehlschluss ein
    // Fähigkeitsverlust statt eines zusätzlichen Schritts.
    expect(active).toContain(LOADER);
    expect(active).toContain('gruenerator_search');
  });

  it.each(offen)('lässt offen: %j', (text) => {
    // `undefined` heisst "kein Eingriff": alle montierten Werkzeuge gehen mit.
    expect(scopeFor(text).activeTools()).toBeUndefined();
  });

  it('montiert den Lader nur, solange die Gruppe zu ist', () => {
    expect(Object.keys(scopeFor('Was steht im Wahlprogramm?').loaderTools())).toEqual([LOADER]);
    expect(Object.keys(scopeFor('Zeig mir meine Dokumente').loaderTools())).toEqual([]);
  });
});

describe('createToolScope — der Rückweg', () => {
  it('öffnet die Gruppe, wenn das Modell den Lader ruft', async () => {
    const scope = scopeFor('Was steht im Wahlprogramm zu Windkraft?');
    const loader = scope.loaderTools()[LOADER] as {
      execute: (i: unknown, o: unknown) => Promise<unknown>;
    };

    const out = (await loader.execute({}, { toolCallId: 'c1' })) as { geoeffnet: boolean };

    expect(out.geoeffnet).toBe(true);
    // Nichts mehr zurückgestellt → kein Eingriff mehr, alles geht mit.
    expect(scope.activeTools()).toBeUndefined();
    // Der Lader-Aufruf widerlegt das Tor — genau das soll die Turn-Zeile zeigen.
    expect(scope.misses(['web_search', LOADER])).toEqual([LOADER]);
  });
});

describe('createToolScope — eine @-Erwähnung schlägt das Tor', () => {
  // Das Label der Erwähnung ("@[Meine Dokumente](tool:documents)") ist aus
  // `lastUserTextNoMentions` entfernt, das Tor sieht die Absicht also nie.
  // Gleichzeitig erzwingt `pinnedFirstTool` genau dieses Werkzeug auf Schritt 0.
  it('öffnet die Gruppe, in der das festgezurrte Werkzeug liegt', () => {
    const scope = createToolScope({
      enforce: true,
      toolNames: MOUNTED,
      userText: 'fass das mal zusammen',
      pinnedTool: 'documents',
    });
    expect(scope.activeTools()).toBeUndefined();
  });

  it('lässt die Gruppe zu, wenn das festgezurrte Werkzeug woanders liegt', () => {
    const scope = createToolScope({
      enforce: true,
      toolNames: MOUNTED,
      userText: 'fass das mal zusammen',
      pinnedTool: 'web_search',
    });
    expect(scope.activeTools()).not.toContain('documents');
  });
});

describe('createToolScope — was NICHT montiert ist, gibt es hier nicht', () => {
  it('stellt nichts zurück, wenn die Gruppe diesen Turn gar nicht montiert ist', () => {
    // Der Fall "enabledTools hat die persönlichen Werkzeuge abgeschaltet".
    const scope = createToolScope({
      enforce: true,
      toolNames: ['gruenerator_search', 'web_search'],
      userText: 'Was steht im Wahlprogramm zu Windkraft?',
    });
    expect(scope.activeTools()).toBeUndefined();
    expect(Object.keys(scope.loaderTools())).toEqual([]);
  });

  it('nennt nur montierte Namen — activeTools darf nichts erfinden', () => {
    const scope = createToolScope({
      enforce: true,
      toolNames: ['gruenerator_search', 'documents', 'media'],
      userText: 'Was steht im Wahlprogramm zu Windkraft?',
    });
    expect(scope.activeTools()).toEqual(['gruenerator_search', LOADER]);
  });
});

describe('createToolScope — ein früherer Turn hält die Gruppe offen', () => {
  // Nach "Zeig meine Aufgaben" trägt die Anschlussfrage kein Wort mehr, an dem
  // das Tor die Absicht erkennen könnte.
  it('öffnet, wenn der Thread schon ein Werkzeug der Gruppe gerufen hat', () => {
    const scope = createToolScope({
      enforce: true,
      toolNames: MOUNTED,
      userText: 'und die vom Radentscheid?',
      priorToolNames: ['web_search', 'boards_tasks'],
    });
    expect(scope.activeTools()).toBeUndefined();
    expect(scope.deferredToolNames()).toEqual([]);
  });

  it('bleibt zu, wenn frühere Turns nur recherchiert haben', () => {
    const scope = createToolScope({
      enforce: true,
      toolNames: MOUNTED,
      userText: 'und die vom Radentscheid?',
      priorToolNames: ['web_search', 'gruenerator_search'],
    });
    expect(scope.activeTools()).not.toContain('boards_tasks');
  });
});

describe('createToolScope — Schattenbetrieb', () => {
  const shadow = () =>
    createToolScope({
      enforce: false,
      toolNames: MOUNTED,
      userText: 'Was steht im Wahlprogramm zu Windkraft?',
    });

  it('schneidet nichts ab und montiert keinen Lader', () => {
    expect(shadow().activeTools()).toBeUndefined();
    expect(Object.keys(shadow().loaderTools())).toEqual([]);
  });

  it('nennt trotzdem, was scharf zurückgestellt worden wäre', () => {
    expect(shadow().deferredToolNames()).toEqual([...PERSONAL]);
  });

  it('meldet ein gerufenes Werkzeug aus der Gruppe als Fehlschluss', () => {
    expect(shadow().misses(['gruenerator_search', 'documents', 'documents'])).toEqual([
      'documents',
    ]);
    expect(shadow().misses(['gruenerator_search', 'web_search'])).toEqual([]);
  });

  it('meldet nichts, wenn das Tor offen stand', () => {
    const scope = createToolScope({
      enforce: false,
      toolNames: MOUNTED,
      userText: 'Zeig mir meine Dokumente',
    });
    expect(scope.misses(['documents'])).toEqual([]);
  });
});

describe('createToolScope — Parlaments-Gruppe', () => {
  const PARLAMENT = DEFERRABLE_GROUPS.find((g) => g.id === 'parlament')!;
  const FOLGE = ['parlament_lesen', 'bundestag_reden', 'abgeordnetenwatch', 'umfragen'];
  // `landtag` ist wie `bundestag` ein Einstieg: immer sichtbar, in keiner Gruppe (#5567).
  const mounted = ['bundestag', 'landtag', 'gruenerator_search', 'web_search', ...FOLGE];
  const scope = (opts: { userText: string; pinnedTool?: string; priorToolNames?: string[] }) =>
    createToolScope({ toolNames: mounted, enforce: true, ...opts });

  it('hält Leser und Reden auf einer allgemeinen Frage zurück, den Einstieg nie', () => {
    const active = scope({ userText: 'Was steht im Wahlprogramm zu Windkraft?' }).activeTools();
    expect(active).toContain('bundestag');
    expect(active).toContain('landtag');
    expect(PARLAMENT.tools as readonly string[]).not.toContain('landtag');
    for (const t of FOLGE) expect(active).not.toContain(t);
    expect(active).toContain(PARLAMENT.loaderTool);
  });

  it('zeigt sie auf Schritt 0, wenn der Text von Parlament handelt', () => {
    for (const userText of [
      'Welche Reden gab es im Bundestag zur Wehrpflicht?',
      'Lies die Drucksache 21/1928',
      'Wie hat Merz abgestimmt?',
    ]) {
      const active = scope({ userText }).activeTools();
      expect(active === undefined || FOLGE.every((t) => active.includes(t))).toBe(true);
    }
  });

  it('öffnet die Gruppe bei einer Berlin-Frage', () => {
    for (const userText of [
      'Was steht in den Drucksachen des Abgeordnetenhauses zu Mietendeckel?',
      'Gibt es im Landtag Berlin eine Anfrage zur Radwegen?',
      'Lies BE 19/3519',
    ]) {
      const active = scope({ userText }).activeTools();
      expect(active === undefined || FOLGE.every((t) => active.includes(t)), userText).toBe(true);
    }
  });

  it('öffnet für Österreich den Leser, sobald nationalrat gelaufen ist oder ein NR-Ref dasteht', () => {
    // Österreich montiert `nationalrat` (Einstieg) und `parlament_lesen`, aber weder `bundestag` noch `landtag`.
    const at = ['nationalrat', 'gruenerator_search', 'web_search', 'parlament_lesen', 'umfragen'];
    const atScope = (opts: { userText: string; priorToolNames?: string[] }) =>
      createToolScope({ toolNames: at, enforce: true, ...opts });
    const opens = (active: readonly string[] | undefined) =>
      active === undefined || active.includes('parlament_lesen');
    const zu = atScope({ userText: 'Schreib einen Instagram-Post zum Klimaschutz' }).activeTools();
    expect(zu).toBeDefined();
    expect(zu).toContain('nationalrat');
    expect(zu).not.toContain('landtag');
    expect(zu).not.toContain('parlament_lesen');
    expect(
      opens(
        atScope({
          userText: 'Und was steht da drin?',
          priorToolNames: ['nationalrat'],
        }).activeTools()
      )
    ).toBe(true);
    expect(opens(atScope({ userText: 'Fasse NR 28/I123 zusammen' }).activeTools())).toBe(true);
  });

  it('erkennt Prognose, Wahltrend, Hochrechnung und Stimmverhalten am Hinweis', () => {
    for (const userText of [
      'Wie sieht die Prognose für die nächste Wahl aus?',
      'Gibt es einen Wahltrend für die Grünen?',
      'Die letzte Hochrechnung bitte',
      'Wie hat Merz gestimmt?',
      'Wie war das Stimmverhalten der AfD?',
    ]) {
      const active = scope({ userText }).activeTools();
      expect(active === undefined || FOLGE.every((t) => active.includes(t)), userText).toBe(true);
    }
  });

  it('zeigt sie auf Schritt 0 bei @bundestag (festgezurrter Einstieg)', () => {
    const active = scope({
      userText: 'Anträge zum Artenschutz',
      pinnedTool: 'bundestag',
    }).activeTools();
    expect(active === undefined || FOLGE.every((t) => active.includes(t))).toBe(true);
  });

  it('öffnet sie, sobald bundestag in diesem Turn ein Ergebnis geliefert hat', () => {
    const s = scope({ userText: 'Anträge zum Artenschutz' });
    expect(s.activeTools()).not.toContain('parlament_lesen');
    const active = s.activeTools([{ content: [{ type: 'tool-result', toolName: 'bundestag' }] }]);
    expect(active === undefined || FOLGE.every((t) => active.includes(t))).toBe(true);
    // bleibt offen, auch wenn der nächste Schritt ohne Ergebnisse gefragt wird
    expect(s.activeTools([])).toEqual(active);
  });

  it('bleibt in einem Folge-Turn offen, wenn bundestag früher im Thread lief', () => {
    const active = scope({
      userText: 'und die dazu?',
      priorToolNames: ['bundestag'],
    }).activeTools();
    expect(active === undefined || FOLGE.every((t) => active.includes(t))).toBe(true);
  });

  it('öffnet über den Lader', async () => {
    const s = scope({ userText: 'Erzähl mir was' });
    const loader = s.loaderTools()[PARLAMENT.loaderTool] as unknown as {
      execute: () => Promise<unknown>;
    };
    await loader.execute();
    const active = s.activeTools();
    expect(active === undefined || FOLGE.every((t) => active.includes(t))).toBe(true);
  });
});

describe('createToolScope — enforced', () => {
  it('reports whether it really defers, so the turn line logs the mode it ran', () => {
    const text = 'Schreib eine Pressemitteilung zum Radentscheid';
    expect(createToolScope({ toolNames: MOUNTED, userText: text, enforce: true }).enforced).toBe(
      true
    );
    expect(createToolScope({ toolNames: MOUNTED, userText: text, enforce: false }).enforced).toBe(
      false
    );
  });
});

describe('createToolScope — das Ergebnis des Laders', () => {
  // Der Lader-Text stand von Hand neben `tools` und driftete: bei `parlament`
  // fehlte `landtag` — genau das Werkzeug, das eine Berliner Anfrage braucht (#5567).
  it.each(DEFERRABLE_GROUPS.map((g) => [g.id, g] as const))(
    'nennt für %s jedes Werkzeug der Gruppe',
    async (_id, group) => {
      const scope = createToolScope({
        toolNames: [...group.tools],
        userText: 'xyz',
        enforce: true,
      });
      const loader = scope.loaderTools()[group.loaderTool] as {
        execute: (i: unknown, o: unknown) => Promise<{ hinweis: string }>;
      };
      const out = await loader.execute({}, { toolCallId: 'c1' });
      for (const name of group.tools) expect(out.hinweis).toContain(name);
    }
  );

  it('nennt nur montierte Werkzeuge', async () => {
    const scope = createToolScope({ toolNames: ['umfragen'], userText: 'xyz', enforce: true });
    const loader = scope.loaderTools()['parlament_werkzeuge_laden'] as {
      execute: (i: unknown, o: unknown) => Promise<{ hinweis: string }>;
    };
    const out = await loader.execute({}, { toolCallId: 'c1' });
    expect(out.hinweis).toContain('umfragen');
    expect(out.hinweis).not.toContain('landtag');
  });
});

describe('createToolScope — die Beschreibung des Laders', () => {
  const describeLoader = (toolNames: readonly string[]) => {
    const scope = createToolScope({ toolNames, userText: 'xyz', enforce: true });
    return (scope.loaderTools()['antragsgruen_werkzeuge_laden'] as { description: string })
      .description;
  };
  const NRW = ['antragsgruen', 'antragsgruen_lesen', 'antragsgruen_auswerten'];
  const SITE = [
    'antragsgruen_seite_anlegen',
    'antragsgruen_antrag_stellen',
    'antragsgruen_tagesordnung',
    'antragsgruen_seite_lesen',
  ];

  // #5804: ohne Zugangsdaten fehlen die Seiten-Werkzeuge; ein Lader, der sie
  // ankündigt, liess das Modell „Seite angelegt" melden.
  it('kündigt keine Seiten-Werkzeuge an, die nicht montiert sind', () => {
    const text = describeLoader(NRW);
    for (const name of SITE) expect(text).not.toContain(name);
    expect(text).toContain('antragsgruen_lesen');
    expect(text).toContain('nicht');
  });

  it('nennt beide Teile, wenn alles montiert ist', () => {
    const text = describeLoader([...NRW, ...SITE]);
    for (const name of [...NRW, ...SITE]) expect(text).toContain(name);
    expect(text).not.toContain('kann der Grünerator hier nicht');
  });
});

describe('createToolScope — keepVisible', () => {
  // Ein Agent mit eigenem Notebook: notebook_quellen steht von Anfang an,
  // die übrigen eigenen Inhalte der Person bleiben hinter dem Lader.
  it('hält das eine Werkzeug sichtbar und die Gruppe trotzdem zu', () => {
    const scope = createToolScope({
      enforce: true,
      toolNames: MOUNTED,
      userText: 'Antworte auf diese E-Mail zur Windkraft',
      keepVisible: ['notebook_quellen'],
    });
    const active = scope.activeTools();
    expect(active).toContain('notebook_quellen');
    expect(active).not.toContain('documents');
    expect(active).toContain(LOADER);
    expect(scope.deferredToolNames()).not.toContain('notebook_quellen');
  });
});

describe('createToolScope — die Antwort auf eine Rückfrage', () => {
  // Live 16.11.2026: „Wir brauchen ein Antragsgrün …" → Rückfrage → „KMV Köln
  // März 2027, die Adresse schlag du vor." Die Gruppe war zu, das Anlegen wurde
  // nur angekündigt.
  it('keeps a group open for the turn right after its hint matched', () => {
    const scope = createToolScope({
      toolNames: MOUNTED,
      userText: 'Die vom Radentscheid, bitte.',
      previousUserText: 'Welche Aufgaben stehen auf meinem Board?',
      enforce: true,
    });
    expect(scope.activeTools([])).toBeUndefined();
  });

  it('does not open a group because of an unrelated earlier message', () => {
    const scope = createToolScope({
      toolNames: MOUNTED,
      userText: 'Die vom Radentscheid, bitte.',
      previousUserText: 'Schreib eine Pressemitteilung zum Radentscheid',
      enforce: true,
    });
    expect(scope.activeTools([])).not.toContain(PERSONAL[0]);
  });
});

describe('createToolScope — nuudel-Gruppe', () => {
  const NUUDEL = DEFERRABLE_GROUPS.find((g) => g.id === 'nuudel')!;
  const mounted = ['gruenerator_search', 'web_search', 'umfragen', ...NUUDEL.tools];
  const opensOnText = (userText: string) => {
    const active = createToolScope({ toolNames: mounted, userText, enforce: true }).activeTools();
    return active === undefined || NUUDEL.tools.every((t) => active.includes(t));
  };

  it('öffnet bei Wörtern, die eine eigene Abstimmung meinen', () => {
    for (const t of [
      'Mach ein Doodle für das OV-Treffen',
      'Erstelle eine Terminumfrage für Dezember',
      'Wir müssen einen Termin finden für die KMV',
      'Leg eine nuudel-Umfrage an',
      'Schick mir den Abstimmungslink nochmal',
    ]) {
      expect(opensOnText(t), t).toBe(true);
    }
  });

  // „Umfrage" allein meint meist Wahlumfragen — dafür gibt es `umfragen`.
  it('bleibt bei Wahl- und Meinungsumfragen zu', () => {
    for (const t of [
      'Wie steht die Umfrage der Grünen in Bayern?',
      'Neue Umfragen zur Landtagswahl',
    ]) {
      expect(opensOnText(t), t).toBe(false);
    }
  });
});

describe('createToolScope — eigene Terminumfragen neben nuudel', () => {
  const NUUDEL = DEFERRABLE_GROUPS.find((g) => g.id === 'nuudel')!;
  const OWN = DEFERRABLE_GROUPS.find((g) => g.id === 'terminumfragen')!;
  const scopeOf = (userText: string, entitled = true) =>
    createToolScope({
      toolNames: ['web_search', 'umfragen', ...NUUDEL.tools, ...(entitled ? OWN.tools : [])],
      userText,
      enforce: true,
    });
  const open = (userText: string, entitled = true) => {
    const active = scopeOf(userText, entitled).activeTools();
    const isOpen = (tools: readonly string[]) => !active || tools.every((t) => active.includes(t));
    return { own: entitled && isOpen(OWN.tools), nuudel: isOpen(NUUDEL.tools) };
  };

  it('gibt Terminfindungen den eigenen Werkzeugen', () => {
    for (const t of [
      'Erstelle eine Terminumfrage für Dezember',
      'Mach ein Doodle für das OV-Treffen',
      'Wir müssen einen Termin finden für die KMV',
      `Wie steht https://gruenerator.eu/termine/${'a'.repeat(32)}?`,
    ]) {
      expect(open(t), t).toEqual({ own: true, nuudel: false });
    }
  });

  it('öffnet die eigenen Werkzeuge bei jedem alten und neuen Namen', () => {
    for (const word of SCHEDULE_POLL_COPY.searchWords) {
      expect(open(`Leg eine ${word} an`).own, word).toBe(true);
    }
  });

  it('gibt nuudel, was nuudel heißt', () => {
    expect(open('Leg eine nuudel-Umfrage an')).toEqual({ own: false, nuudel: true });
  });

  it('lässt ohne Freischaltung alles bei nuudel', () => {
    expect(open('Erstelle eine Terminumfrage für Dezember', false).nuudel).toBe(true);
    const loader = scopeOf('Hallo', false).loaderTools()[NUUDEL.loaderTool];
    expect(loader.description).toContain('Terminabstimmung (wie Doodle)');
  });

  it('verweist im nuudel-Lader auf die eigenen Terminumfragen', () => {
    const loader = scopeOf('Hallo').loaderTools()[NUUDEL.loaderTool];
    expect(loader.description).toContain(OWN.loaderTool);
  });

  it('bleibt bei Wahlumfragen zu', () => {
    expect(open('Neue Umfragen zur Landtagswahl')).toEqual({ own: false, nuudel: false });
  });
});

describe('createToolScope — Termine', () => {
  const scope = () =>
    createToolScope({
      toolNames: [
        'web_search',
        'kalender_lesen',
        'termin_anlegen',
        'meetings_lesen',
        'terminumfragen_lesen',
        'terminumfrage_festlegen',
      ],
      userText: 'Trag mir Freitag halb acht den Zahnarzt ein',
      enforce: true,
    });

  it('stellt Kalender und Meetings nie zurück, von den Terminumfragen nur das Schreiben', () => {
    expect(scope().activeTools()).toEqual(
      expect.arrayContaining([
        'kalender_lesen',
        'termin_anlegen',
        'meetings_lesen',
        'terminumfragen_lesen',
      ])
    );
    expect(scope().activeTools()).not.toContain('terminumfrage_festlegen');
  });

  it('öffnet die Terminumfrage-Werkzeuge, sobald einer gelesen wurde', () => {
    const active = scope().activeTools([
      { content: [{ type: 'tool-result', toolName: 'terminumfragen_lesen' }] },
    ]);
    expect(active === undefined || active.includes('terminumfrage_festlegen')).toBe(true);
  });
});

describe('createToolScope — Sites: Linktrees und digitale Visitenkarten', () => {
  const SITES = DEFERRABLE_GROUPS.find((g) => g.id === 'sites')!;
  const deferred = (userText: string, mounted: readonly string[] = SITES.tools) =>
    createToolScope({
      toolNames: [...MOUNTED, ...mounted],
      userText,
      enforce: true,
    }).deferredToolNames();

  it.each([
    'Setz einen neuen Link in meinen Linktree',
    'Bau mir einen Link-Tree',
    'Zeig mir meine Linktrees',
    'Leg eine Linkseite an',
    'Ändere die Telefonnummer auf meiner digitalen Visitenkarte',
    'Mach mir eine grüne Visitenkarte',
  ])('öffnet: %j', (text) => {
    expect(deferred(text)).not.toContain('site_bearbeiten');
  });

  it('macht aus „Bau mir einen Linktree“ kein HTML-Artefakt', () => {
    const { intent } = heuristicClassify('Bau mir einen Linktree', { sitesEntitled: true });
    expect(intent).not.toBe('artifact');
  });

  it('lässt Druck-Visitenkarten zu', () => {
    expect(deferred('Druck mir Visitenkarten')).toContain('site_bearbeiten');
  });

  it('öffnet ohne Sites-Freischaltung nichts', () => {
    const scope = createToolScope({
      toolNames: MOUNTED,
      userText: 'Setz einen neuen Link in meinen Linktree',
      enforce: true,
    });
    expect(Object.keys(scope.loaderTools())).not.toContain(SITES.loaderTool);
  });
});
