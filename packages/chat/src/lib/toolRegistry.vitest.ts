import { describe, expect, it } from 'vitest';

import { INTENT_TO_TOOL, DEEP_TOOL_MAP, toolCountLabel } from './toolMappings';
import { getToolQuery, toolResultSummary } from './toolResults';
import {
  parseGenericFallback,
  resolveToolEntry,
  TOOL_REGISTRY,
  UI_TOOL_NAMES,
} from './toolRegistry';

// ---------------------------------------------------------------------------
// Drift guard: every tool name the SSE mappings can produce must have a
// registry entry. This is what keeps the tool list in ONE place — adding a
// tool to the mappings without a registry entry fails CI.
// ---------------------------------------------------------------------------

describe('tool registry drift guard', () => {
  it('covers every INTENT_TO_TOOL value', () => {
    for (const toolName of Object.values(INTENT_TO_TOOL)) {
      expect(UI_TOOL_NAMES.options, `missing registry entry for ${toolName}`).toContain(toolName);
    }
  });

  it('covers every DEEP_TOOL_MAP value', () => {
    for (const toolName of Object.values(DEEP_TOOL_MAP)) {
      expect(UI_TOOL_NAMES.options, `missing registry entry for ${toolName}`).toContain(toolName);
    }
  });

  /**
   * INTENT_TO_TOOL is consulted ONLY on the non-agentic path
   * (`agentic ? undefined : INTENT_TO_TOOL[intent]`, parseSSEStream), so an
   * entry here is a promise that the SINGLE-PASS path actually ran that tool.
   *
   * `hilfe` broke that promise: the docs tool is mounted in the agentic loop's
   * catalog only, while CHITCHAT_RE pins "hilfe" / "was kannst du" to
   * single-pass, where respondNode injects a documentation page map into the
   * prompt instead of retrieving anything. The card announced a search that
   * never happened — and then "disappeared on reload", which is simply what
   * correctly persisting nothing looks like.
   */
  it('maps no intent to a tool that exists only inside the agentic loop', () => {
    const agenticOnlyTools = ['gruenerator_docs_search'];
    for (const [intent, toolName] of Object.entries(INTENT_TO_TOOL)) {
      expect(agenticOnlyTools, `${intent} → ${toolName} would be a ghost card`).not.toContain(
        toolName
      );
    }
  });

  it('every registry entry has a label and matching kind', () => {
    for (const name of UI_TOOL_NAMES.options) {
      const entry = TOOL_REGISTRY[name];
      expect(entry.meta.label.length).toBeGreaterThan(0);
      expect(resolveToolEntry(name)).toBe(entry);
    }
  });
});

// ---------------------------------------------------------------------------
// Parse fixtures — shapes lifted from the live SSE payloads
// (intentExecutionService / sseHelpers ThinkingStepPayload).
// ---------------------------------------------------------------------------

describe('per-tool parsers', () => {
  it('search tools → citations', () => {
    const result = {
      results: [
        { title: 'Wahlprogramm', url: 'https://gruene.de/programm', snippet: 'Auszug …' },
        { title: 'Beschluss', url: 'https://gruene.de/beschluss', content: 'Text …' },
      ],
    };
    for (const name of ['gruenerator_search', 'search_sources', 'search_user_content'] as const) {
      const vm = TOOL_REGISTRY[name].parse({}, result);
      expect(vm.kind).toBe('citations');
      if (vm.kind === 'citations') {
        expect(vm.citations).toHaveLength(2);
        expect(vm.citations[0].href).toBe('https://gruene.de/programm');
      }
    }
  });

  it('web_search → citations', () => {
    const vm = TOOL_REGISTRY.web_search.parse(
      { query: 'klimageld' },
      { results: [{ title: 'Artikel', url: 'https://example.org/a', snippet: 's' }] }
    );
    expect(vm.kind).toBe('citations');
    if (vm.kind === 'citations') expect(vm.citations[0].type).toBe('webpage');
  });

  it('research → markdown report with citations, confidence, follow-ups', () => {
    const vm = TOOL_REGISTRY.research.parse(
      { query: 'Wärmepumpen-Förderung' },
      {
        answer: '## Lage\nDie Förderung …',
        citations: [
          { id: 1, title: 'BMWK', url: 'https://bmwk.de/x', domain: 'bmwk.de', snippet: 's' },
        ],
        confidence: 'high',
        followUpQuestions: ['Wie hoch ist die Förderung 2026?'],
        searchSteps: [{ tool: 'web_search', query: 'förderung wärmepumpe', resultsCount: 8 }],
      }
    );
    expect(vm.kind).toBe('markdown-report');
    if (vm.kind === 'markdown-report') {
      expect(vm.answer).toContain('## Lage');
      expect(vm.citations[0].domain).toBe('bmwk.de');
      expect(vm.confidence).toBe('high');
      expect(vm.followUpQuestions).toHaveLength(1);
      expect(vm.stepsList[0].resultsCount).toBe(8);
    }
  });

  it('examples → snippets', () => {
    const vm = TOOL_REGISTRY.gruenerator_examples_search.parse(
      {},
      { examples: [{ platform: 'instagram', content: 'Post-Text' }] }
    );
    expect(vm.kind).toBe('snippets');
    if (vm.kind === 'snippets') expect(vm.items[0].platform).toBe('instagram');
  });

  it('pressemitteilung examples → press-examples', () => {
    const vm = TOOL_REGISTRY.gruenerator_pressemitteilung_examples.parse(
      {},
      {
        examples: [
          {
            id: 'pm-1',
            title: 'PM Titel',
            body: 'Text',
            lv: 'BY',
            publishedAt: '2026-05-01T10:00:00Z',
            url: 'https://gruene-bayern.de/pm',
          },
        ],
      }
    );
    expect(vm.kind).toBe('press-examples');
    if (vm.kind === 'press-examples') expect(vm.examples[0].lv).toBe('BY');
  });

  it('person search → person', () => {
    const vm = TOOL_REGISTRY.gruenerator_person_search.parse(
      { query: 'Lang' },
      {
        isPersonQuery: true,
        person: { name: 'Ricarda Lang', fraktion: 'Grüne', wahlkreis: 'Backnang' },
      }
    );
    expect(vm.kind).toBe('person');
    if (vm.kind === 'person') {
      expect(vm.found).toBe(true);
      expect(vm.name).toBe('Ricarda Lang');
    }
  });

  it('scrape_url → link preview', () => {
    const vm = TOOL_REGISTRY.scrape_url.parse(
      { url: 'https://taz.de/artikel' },
      'Langer Seiteninhalt …'
    );
    expect(vm.kind).toBe('link-preview');
    if (vm.kind === 'link-preview') {
      expect(vm.href).toBe('https://taz.de/artikel');
      expect(vm.domain).toBe('taz.de');
    }
  });

  it('generate_image → image (ThinkingStepPayload result.image shape)', () => {
    const vm = TOOL_REGISTRY.generate_image.parse(
      { prompt: 'Solarpark Sonnenaufgang' },
      { image: { url: 'https://cdn.gruenerator.eu/img/1.png' } }
    );
    expect(vm.kind).toBe('image');
    if (vm.kind === 'image') {
      expect(vm.url).toBe('https://cdn.gruenerator.eu/img/1.png');
      expect(vm.prompt).toBe('Solarpark Sonnenaufgang');
    }
  });

  it('memory tools → text note', () => {
    expect(TOOL_REGISTRY.recall_memory.parse({}, 'Nutzer mag kurze Antworten')).toEqual({
      kind: 'text-note',
      text: 'Nutzer mag kurze Antworten',
    });
    const vm = TOOL_REGISTRY.save_memory.parse({}, { summary: 'Gespeichert.' });
    expect(vm).toEqual({ kind: 'text-note', text: 'Gespeichert.' });
  });

  it('ask_human → interactive (platforms render their own component)', () => {
    expect(TOOL_REGISTRY.ask_human.parse({ question: '?' }, undefined)).toEqual({
      kind: 'interactive',
    });
  });
});

// ---------------------------------------------------------------------------
// Generic fallback — unknown/future tools must degrade legibly, never throw.
// ---------------------------------------------------------------------------

describe('parseGenericFallback', () => {
  it('string result → text note', () => {
    expect(parseGenericFallback({}, 'fertig')).toEqual({ kind: 'text-note', text: 'fertig' });
  });

  it('object with results → lifts citations and scalar entries', () => {
    const vm = parseGenericFallback(
      {},
      {
        status: 'ok',
        resultCount: 3,
        results: [{ title: 'A', url: 'https://a.de' }, { note: 'no url, skipped' }],
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.citations).toHaveLength(1);
      expect(vm.entries).toContainEqual({ label: 'status', value: 'ok' });
      expect(vm.entries).toContainEqual({ label: 'resultCount', value: '3' });
    }
  });

  it('object with image → lifts image url', () => {
    const vm = parseGenericFallback({}, { image: { url: 'https://img.de/x.png' }, seed: 42 });
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') expect(vm.imageUrl).toBe('https://img.de/x.png');
  });

  it('long content-only object → markdown text note', () => {
    const vm = parseGenericFallback({}, { content: 'x'.repeat(200) });
    expect(vm.kind).toBe('text-note');
  });

  it('unknown tool name resolves to the fallback entry', () => {
    const entry = resolveToolEntry('future_tool');
    expect(entry.kind).toBe('key-value');
    expect(entry.parse({}, { error: 'nope', status: 'failed' }).kind).toBe('key-value');
  });
});

// ---------------------------------------------------------------------------
// The loop-catalog tools that used to fall through to the raw-name pill.
// Payload shapes are copied from their API implementations (recipeTools.ts,
// domainTools.ts, personalDataTools.ts) — if a backend shape changes, these
// fail rather than the card silently degrading to a <dl> dump again.
// ---------------------------------------------------------------------------

describe('loop-catalog tool parsers', () => {
  it('edit_current_sharepic: names the revision, the slide count and the hint', () => {
    const parse = resolveToolEntry('edit_current_sharepic').parse;
    expect(parse({}, { ok: true, slideCount: 3 })).toEqual({
      kind: 'text-note',
      text: 'Sharepic überarbeitet · 3 Folien',
    });
    expect(parse({}, { ok: true, slideCount: 1, hinweis: 'Kein Foto gefunden.' })).toEqual({
      kind: 'text-note',
      text: 'Sharepic überarbeitet · 1 Folie · Kein Foto gefunden.',
    });
    expect(parse({}, { ok: true, unchanged: true, slideCount: 1 })).toEqual({
      kind: 'text-note',
      text: 'Keine Änderung',
    });
    expect(
      parse({}, { ok: true, unchanged: true, hinweis: 'Es gibt keine Quellenangabe.' })
    ).toEqual({ kind: 'text-note', text: 'Keine Änderung · Es gibt keine Quellenangabe.' });
    expect(parse({}, { error: 'Die Änderung am Sharepic konnte nicht geplant werden.' })).toEqual({
      kind: 'text-note',
      text: 'Die Änderung am Sharepic konnte nicht geplant werden.',
    });
  });

  it('rezept_laden shows the recipe TITLE, never the mention id or the model hint', () => {
    const vm = resolveToolEntry('rezept_laden').parse(
      { rezept: 'presse' },
      {
        geladen: true,
        rezept: 'presse',
        titel: 'Pressemitteilung',
        hinweis: 'Die Schreibvorgaben stehen dir ab jetzt zur Verfügung.',
      }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') {
      expect(vm.text).toContain('Pressemitteilung');
      // The instruction is addressed to the model, not to the reader.
      expect(vm.text).not.toContain('Schreibvorgaben stehen dir');
      expect(vm.text).not.toBe('presse');
    }
  });

  it('memory notes name the action only — never the saved text or the model hint', () => {
    const parse = (result: unknown) => resolveToolEntry('memory').parse({}, result);
    expect(
      parse({ gespeichert: true, nr: 3, id: 'm-3', text: 'Schreibt für den KV Köln.' })
    ).toEqual({ kind: 'text-note', text: 'Gemerkt' });
    expect(
      parse({ gespeichert: true, nr: 1, id: 'm-1', text: 'Aus Köln.', hinweis: 'War schon da.' })
    ).toEqual({ kind: 'text-note', text: 'Gemerkt' });
    expect(
      parse({ gespeichert: true, nr: 4, id: 'm-4', text: 'Immer mit #KVKöln.', projekt: 'KV Köln' })
    ).toEqual({ kind: 'text-note', text: 'Gemerkt' });
    expect(parse({ aktualisiert: true, nr: 1, id: 'm-1', text: 'Immer Sie-Form.' })).toEqual({
      kind: 'text-note',
      text: 'Aktualisiert',
    });
    expect(parse({ vergessen: true, nr: 2, id: 'm-2', text: 'Aus Köln.' })).toEqual({
      kind: 'text-note',
      text: 'Vergessen',
    });
    expect(parse({ error: 'Das Gedächtnis ist voll.' })).toEqual({
      kind: 'text-note',
      text: 'Das Gedächtnis ist voll.',
    });
  });

  it('rezept_laden failure reports the reason, not a success line', () => {
    const vm = resolveToolEntry('rezept_laden').parse(
      { rezept: 'presse' },
      { geladen: false, rezept: 'presse', grund: 'Für dieses Rezept liegen keine Vorgaben vor.' }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') expect(vm.text).toContain('keine Vorgaben');
  });

  it('sharepic_edit names the change, never the canvas UUIDs (#3289)', () => {
    const vm = resolveToolEntry('sharepic_edit').parse(
      { query: 'Füge die Bullet Points ein' },
      {
        canvasId: '0b7e2b1a-4d9a-4a4e-8f3b-1c2d3e4f5a6b',
        variantId: 'v-3',
        version: 4,
        summary: 'Drei Bullet Points in Zeile 2 ergänzt',
        canvasType: 'info',
      }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') {
      expect(vm.text).toBe('Drei Bullet Points in Zeile 2 ergänzt');
      expect(vm.text).not.toContain('0b7e2b1a');
    }
  });

  it('create_pdf surfaces every self-check problem as its own row', () => {
    const vm = resolveToolEntry('create_pdf').parse(
      {},
      {
        document: { title: 'Antrag.pdf' },
        geprueft: true,
        felder: ['name', 'datum'],
        probleme: ['Feld „datum" blieb leer', 'Schriftgröße unter 9pt'],
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      const values = vm.entries.map((e) => e.value).join(' | ');
      expect(values).toContain('Antrag.pdf');
      expect(values).toContain('datum');
      expect(values).toContain('Schriftgröße');
    }
  });

  it('vertonen names the file and its length, not the whole text', () => {
    const vm = resolveToolEntry('vertonen').parse(
      { text: 'Ein langer Text, der gesprochen wurde.' },
      { ok: true, fileName: 'ansage.mp3', laenge: '1:23 Minuten' }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') {
      expect(vm.text).toContain('ansage.mp3');
      expect(vm.text).toContain('1:23 Minuten');
    }
  });

  it('vertonen shows the quota message instead of a success line', () => {
    const vm = resolveToolEntry('vertonen').parse(
      {},
      { error: 'Das tägliche Kontingent ist aufgebraucht.' }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') expect(vm.text).toContain('Kontingent');
  });

  it('reisekosten_abrechnung reports totals and the open questions', () => {
    const vm = resolveToolEntry('reisekosten_abrechnung').parse(
      { pdfErstellen: false },
      { ok: true, aufstellung: { gesamt: 325.13, auszahlung: 270.58 }, fehler: ['Name fehlt.'] }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') {
      expect(vm.text).toContain('325,13 €');
      expect(vm.text).toContain('270,58 €');
      expect(vm.text).toContain('1 Angabe(n) fehlen');
    }
  });

  it('reisekosten_abrechnungen counts the list and names the one it read', () => {
    const liste = resolveToolEntry('reisekosten_abrechnungen').parse({}, { ok: true, anzahl: 2 });
    expect(liste).toEqual({ kind: 'text-note', text: '2 gespeicherte Abrechnungen.' });
    const eine = resolveToolEntry('reisekosten_abrechnungen').parse(
      { abrechnung: 'bdk-Ab3xK9' },
      { ok: true, reise: { anlass: 'BDK' } }
    );
    expect(eine).toEqual({ kind: 'text-note', text: 'Abrechnung „BDK" gelesen.' });
  });

  it('reisekosten_abrechnung names the PDF once it is built', () => {
    const vm = resolveToolEntry('reisekosten_abrechnung').parse(
      { pdfErstellen: true },
      {
        ok: true,
        fileName: 'reisekosten-2026-03-01.pdf',
        aufstellung: { gesamt: 100, auszahlung: 100 },
      }
    );
    if (vm.kind === 'text-note') expect(vm.text).toContain('reisekosten-2026-03-01.pdf');
  });

  it('create_board names the board — it has no second surface', () => {
    const vm = resolveToolEntry('create_board').parse(
      {},
      { board: { boardId: 'b-1', title: 'Wahlkampf 2026' }, note: 'Board angelegt.' }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') expect(vm.text).toContain('Wahlkampf 2026');
  });

  it('create_document stays slim — DocumentCreatedCard renders the rich card', () => {
    const vm = resolveToolEntry('create_document').parse(
      {},
      { document: { title: 'Rede zum Haushalt' }, note: 'Dokument erstellt.' }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') expect(vm.text).toContain('Rede zum Haushalt');
  });

  it('read_artifact keeps the ambiguous-match candidates the fallback dropped', () => {
    const vm = resolveToolEntry('read_artifact').parse(
      {},
      {
        candidates: [
          { id: 'a-1', title: 'Entwurf A' },
          { id: 'a-2', title: 'Entwurf B' },
        ],
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries.map((e) => e.label)).toEqual(['Entwurf A', 'Entwurf B']);
    }
  });

  // notebooks: `search` und `get` haben eigene Formen (notebookTools.ts) — ohne
  // Zweig landeten beide im <dl>-Dump, die Antwort als abgeschnittene Zeile.
  it('notebooks search renders the answer as markdown with the citations', () => {
    const vm = resolveToolEntry('notebooks').parse(
      { action: 'search', id: 'n1', query: 'Radweg?' },
      {
        notebook: 'Kreisverband',
        answer: 'Der Radweg wird 2027 gebaut [1].',
        resultCount: 1,
        citations: [{ index: '1', title: 'Antrag Radweg', snippet: 'Der Bau beginnt 2027.' }],
        sources: '[1] Antrag Radweg',
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.markdown).toContain('2027');
      expect(vm.entries).toEqual([{ label: 'Notebook', value: 'Kreisverband' }]);
      expect(vm.citations).toHaveLength(1);
      expect(vm.citations[0].title).toBe('Antrag Radweg');
    }
  });

  it('notebooks get renders the detail rows, not the raw object', () => {
    const vm = resolveToolEntry('notebooks').parse(
      { action: 'get', id: 'n1' },
      {
        notebook: {
          id: 'n1',
          name: 'Kreisverband',
          url: '/notebooks/kreisverband-Ab3xK9',
          documentCount: 12,
          pendingCount: 3,
          wolkeFolders: [{ folderName: '2026', folderPath: 'Anträge/2026' }],
          sharedGroups: [{ id: 'g1', name: 'Fraktion' }],
          documents: [{ id: 'd1', title: 'Antrag Radweg' }],
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries).toEqual([
        { label: 'Notebook', value: 'Kreisverband' },
        { label: 'Dokumente', value: '12' },
        { label: 'Neue Dateien', value: '3' },
        { label: 'Wolke-Ordner', value: '2026' },
        { label: 'Geteilt mit', value: 'Fraktion' },
      ]);
    }
  });

  it('notebooks create names the new notebook', () => {
    const vm = resolveToolEntry('notebooks').parse(
      { action: 'create', name: 'Wahlkampf' },
      { ok: true, notebook: { id: 'n2', name: 'Wahlkampf', url: '/notebooks/wahlkampf-Zz9yX1' } }
    );
    expect(vm.kind).toBe('text-note');
    if (vm.kind === 'text-note') expect(vm.text).toContain('Wahlkampf');
  });

  it('notebooks list still lifts the rows into citations', () => {
    const vm = resolveToolEntry('notebooks').parse(
      { action: 'list' },
      {
        resultCount: 1,
        results: [{ title: 'Kreisverband', url: '/notebooks/x', type: 'Notebook' }],
      }
    );
    expect(vm.kind).toBe('citations');
  });

  // notebook_quellen: vier Formen (notebookSourceTools.ts) — Zeilen, Gliederung,
  // Textscheibe, Passagen mit Fundstelle.
  it('notebook_quellen renders list, outline, read and find in their own shapes', () => {
    const parse = resolveToolEntry('notebook_quellen').parse;
    expect(
      parse({ action: 'list' }, { results: [{ title: 'Antrag', url: '/notebooks/x', ref: 'd1' }] })
        .kind
    ).toBe('citations');

    const outline = parse(
      { action: 'outline' },
      { outline: [{ heading: 'Beschluss', chunkFrom: 1, chunkTo: 2, pageFrom: 2, pageTo: 3 }] }
    );
    expect(outline).toMatchObject({
      kind: 'key-value',
      entries: [{ label: 'Beschluss', value: 'Chunks 1–2 · S. 2–3' }],
    });

    const read = parse(
      { action: 'read' },
      {
        source: { id: 'd1', title: 'Antrag' },
        from: 0,
        to: 22,
        total: 60,
        text: 'Der Radweg kommt 2027.',
      }
    );
    expect(read).toEqual({
      kind: 'text-note',
      text: 'Antrag · Zeichen 0–22 von 60\n\nDer Radweg kommt 2027.',
    });

    const find = parse(
      { action: 'find' },
      {
        notebook: 'Kreisverband',
        passages: [{ title: 'Antrag', pageNumber: 2, excerpt: 'Der Radweg kommt 2027.' }],
      }
    );
    expect(find.kind).toBe('key-value');
    if (find.kind === 'key-value') {
      expect(find.citations[0]).toMatchObject({
        title: 'Antrag, S. 2',
        snippet: 'Der Radweg kommt 2027.',
      });
    }

    expect(
      parse({ action: 'read' }, { error: 'Quelle nicht in diesem Notebook oder kein Zugriff.' })
    ).toEqual({ kind: 'text-note', text: 'Quelle nicht in diesem Notebook oder kein Zugriff.' });
  });

  // notebook_quellen grep/stats/rank/cite (notebookSourceReadActions.ts): Zeilen je
  // Quelle, Zählung als Schlüssel/Wert, Zitatprüfung als Zitatliste. Eine
  // unvollständige Zählung sagt das auch in der Karte.
  it('notebook_quellen renders grep, stats, rank and cite', () => {
    const parse = resolveToolEntry('notebook_quellen').parse;

    expect(
      parse(
        { action: 'grep' },
        {
          phrase: 'Radweg',
          exhaustive: false,
          totalHits: 3,
          perSource: [
            { sourceId: 'd1', title: 'Antrag', count: 2, contexts: [] },
            { sourceId: 'd2', title: 'Protokoll', count: 1, contexts: [] },
          ],
        }
      )
    ).toMatchObject({
      kind: 'key-value',
      entries: [
        { label: '„Radweg"', value: 'mindestens 3 Treffer (nicht alle Quellen gelesen)' },
        { label: 'Antrag', value: '2 Treffer' },
        { label: 'Protokoll', value: '1 Treffer' },
      ],
    });

    expect(
      parse(
        { action: 'stats' },
        {
          exhaustive: true,
          totals: { chars: 49, words: 8, sentences: 3, paragraphs: 2, pages: 2, chunks: 4 },
          lemmas: [{ lemma: 'radweg', pos: 'NOUN', count: 2 }],
          note: 'Lemma-Zählungen sind gerade nicht verfügbar.',
        }
      )
    ).toMatchObject({
      kind: 'key-value',
      entries: [
        { label: 'Wörter', value: '8' },
        { label: 'Zeichen', value: '49' },
        { label: 'Sätze', value: '3' },
        { label: 'Absätze', value: '2' },
        { label: 'Seiten', value: '2' },
        { label: 'Chunks', value: '4' },
        { label: 'Häufigste Lemmata', value: 'radweg 2' },
        { label: 'Hinweis', value: 'Lemma-Zählungen sind gerade nicht verfügbar.' },
      ],
    });

    expect(
      parse(
        { action: 'rank' },
        { ranking: [{ rank: 1, sourceId: 'd2', title: 'Protokoll', value: 9, unit: 'Seiten' }] }
      )
    ).toMatchObject({ kind: 'key-value', entries: [{ label: '1. Protokoll', value: '9 Seiten' }] });

    const found = parse(
      { action: 'cite' },
      { found: true, title: 'Antrag', pageNumber: 2, matched: 'Der Radweg kommt 2027' }
    );
    expect(found.kind).toBe('citations');
    if (found.kind === 'citations') {
      expect(found.citations[0]).toMatchObject({
        title: 'Antrag, S. 2',
        snippet: 'Der Radweg kommt 2027',
      });
    }

    expect(
      parse(
        { action: 'cite' },
        { found: false, candidates: [], note: 'Das Zitat steht so in keiner Quelle.' }
      )
    ).toEqual({ kind: 'text-note', text: 'Das Zitat steht so in keiner Quelle.' });
  });

  // Die Schreibaktionen (notebookSourceWriteActions.ts) liefern {ok, note, …} —
  // die Notiz ist das Ergebnis, nicht ein <dl>-Dump der Zähler.
  it('notebook_quellen renders write outcomes as their note', () => {
    const parse = resolveToolEntry('notebook_quellen').parse;
    const note =
      '1 Quelle(n) aus „Kreisverband" entfernt. Aus dem Notebook entfernt — die Dokumente bleiben in der Bibliothek (rückgängig mit notebooks add_documents).';
    expect(
      parse({ action: 'remove' }, { ok: true, removed: 1, skipped: [], remaining: 1, note })
    ).toEqual({ kind: 'text-note', text: note });
    expect(
      parse(
        { action: 'add_url' },
        {
          ok: true,
          sourceId: 'd9',
          title: 'Seite',
          documentCount: 3,
          note: 'Seite „Seite" liegt jetzt im Notebook „Kreisverband".',
        }
      )
    ).toEqual({ kind: 'text-note', text: 'Seite „Seite" liegt jetzt im Notebook „Kreisverband".' });
  });

  // groups: `get` liefert ein `{group}`-Detailobjekt (groupTools.ts); `content`
  // und `list` bleiben Zeilen → Zitatliste.
  it('groups get renders the detail rows, not the raw object', () => {
    const vm = resolveToolEntry('groups').parse(
      { action: 'get', groupId: 'g1' },
      {
        group: {
          id: 'g1',
          name: 'Klima-AG',
          description: 'Für den Klimaschutz',
          url: '/gruppen/klima-ag-ab12cd',
          role: 'admin',
          isAdmin: true,
          memberCount: 7,
          isPublic: true,
          audience: 'de-DE',
          contentCount: 3,
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries).toEqual([
        { label: 'Projekt', value: 'Klima-AG' },
        { label: 'Beschreibung', value: 'Für den Klimaschutz' },
        { label: 'Rolle', value: 'Admin' },
        { label: 'Mitglieder', value: '7' },
        { label: 'Sichtbarkeit', value: 'Öffentlich gelistet' },
        { label: 'Geteilte Inhalte', value: '3' },
      ]);
    }
  });

  it('groups content lifts the rows into citations', () => {
    const vm = resolveToolEntry('groups').parse(
      { action: 'content', groupId: 'g1' },
      {
        project: 'Klima-AG',
        resultCount: 1,
        results: [{ title: 'Protokoll', url: '/office/d1', type: 'Dokument' }],
      }
    );
    expect(vm.kind).toBe('citations');
    if (vm.kind === 'citations') expect(vm.citations[0].title).toBe('Protokoll');
  });

  // recurring_tasks: `get` liefert `{task, runs}` mit fertigen Etiketten
  // (recurringTaskTools.ts); `list` bleibt Zeilen → Zitatliste.
  it('recurring_tasks get renders the detail rows with the server-side labels', () => {
    const vm = resolveToolEntry('recurring_tasks').parse(
      { action: 'get', taskId: 't1' },
      {
        task: {
          id: 't1',
          title: 'Wochenbericht',
          recurrenceLabel: 'wöchentlich (Montag) um 09:00 Uhr',
          deliveryLabel: 'als Dokument',
          agentIdentifier: 'presse-agent',
          agentTitle: 'Presse-Agent',
          enabled: false,
          url: '/wiederkehrend',
        },
        runs: [{ statusLabel: 'erledigt' }, { statusLabel: 'fehlgeschlagen' }],
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries).toEqual([
        { label: 'Aufgabe', value: 'Wochenbericht' },
        { label: 'Takt', value: 'wöchentlich (Montag) um 09:00 Uhr' },
        { label: 'Zustellung', value: 'als Dokument' },
        { label: 'Agent', value: 'Presse-Agent' },
        { label: 'Status', value: 'Pausiert' },
        { label: 'Letzte Läufe', value: 'erledigt, fehlgeschlagen' },
      ]);
    }
  });

  it('recurring_tasks list lifts the rows into citations', () => {
    const vm = resolveToolEntry('recurring_tasks').parse(
      { action: 'list' },
      {
        resultCount: 1,
        results: [
          { title: 'Wochenbericht', url: '/wiederkehrend', type: 'Wiederkehrende Aufgabe' },
        ],
      }
    );
    expect(vm.kind).toBe('citations');
    if (vm.kind === 'citations') expect(vm.citations[0].title).toBe('Wochenbericht');
    expect(resolveToolEntry('recurring_tasks').meta.label).toBe('Wiederkehrende Aufgaben');
  });

  // user_agents: `get` liefert `{agent}` mit fertigen Etiketten (userAgentTools.ts);
  // `list` bleibt Zeilen → Zitatliste; Karten-Aktionen sind eine Notiz.
  it('user_agents get renders the detail rows with the server-side labels', () => {
    const vm = resolveToolEntry('user_agents').parse(
      { action: 'get', identifier: 'presse-kv-ab12cd' },
      {
        agent: {
          identifier: 'presse-kv-ab12cd',
          title: 'Presse KV',
          description: 'Schreibt Pressemitteilungen.',
          role: 'Du bist die Pressestelle …',
          toolLabels: 'Grünerator-Wissen, Recherche',
          skillMentions: ['presse'],
          notebooks: [{ id: 'nb-1', name: 'Kommunalpolitik' }],
          shareModeLabel: 'Privat',
          sharedFromGroup: null,
          url: '/agents/presse-kv-ab12cd',
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries).toEqual([
        { label: 'Name', value: 'Presse KV' },
        { label: 'Beschreibung', value: 'Schreibt Pressemitteilungen.' },
        { label: 'Werkzeuge', value: 'Grünerator-Wissen, Recherche' },
        { label: 'Rezepte', value: 'presse' },
        { label: 'Notebooks', value: 'Kommunalpolitik' },
        { label: 'Sichtbarkeit', value: 'Privat' },
      ]);
    }
  });

  it('user_agents get on a shared agent shows the group and stops there', () => {
    const vm = resolveToolEntry('user_agents').parse(
      { action: 'get', identifier: 'wahlkampf-xy' },
      {
        agent: {
          identifier: 'wahlkampf-xy',
          title: 'Wahlkampf',
          description: 'Hilft im Wahlkampf.',
          sharedFromGroup: 'Klima-AG',
          readOnly: true,
          url: '/agents/wahlkampf-xy',
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries).toEqual([
        { label: 'Name', value: 'Wahlkampf' },
        { label: 'Beschreibung', value: 'Hilft im Wahlkampf.' },
        { label: 'Geteilt aus', value: 'Klima-AG' },
      ]);
    }
  });

  it('user_agents list lifts the rows into citations; create/share are a note', () => {
    const list = resolveToolEntry('user_agents').parse(
      { action: 'list' },
      {
        resultCount: 1,
        results: [
          { title: 'Presse KV', url: '/agents/presse-kv-ab12cd', type: 'Grünerator-Agent' },
        ],
      }
    );
    expect(list.kind).toBe('citations');
    if (list.kind === 'citations') expect(list.citations[0].title).toBe('Presse KV');

    const card = resolveToolEntry('user_agents').parse(
      { action: 'create', brief: 'x' },
      {
        ok: true,
        needsConfirmation: true,
        note: 'Bestätigung angefordert: Grünerator-Agent „X" anlegen.',
      }
    );
    expect(card).toEqual({
      kind: 'text-note',
      text: 'Bestätigung angefordert: Grünerator-Agent „X" anlegen.',
    });
    expect(resolveToolEntry('user_agents').meta.label).toBe('Grünerator-Agenten');
  });

  // recipes: `get` liefert `{recipe}` (textFormTools.ts) — eigene Textform mit
  // Stilblock, mitgeliefertes Rezept ohne Rumpf; `list` bleibt Zeilen →
  // Zitatliste; create/add_examples/delete sind eine Notiz.
  it('recipes get renders an own text form with kind, type, examples and style', () => {
    const vm = resolveToolEntry('recipes').parse(
      { action: 'get', mention: 'omveinladungen' },
      {
        recipe: {
          mention: 'omveinladungen',
          title: 'OV-Einladungen',
          source: 'user',
          kind: 'custom',
          kindLabel: 'Eigene Textform',
          textType: null,
          textTypeLabel: null,
          overridesSystemRecipe: false,
          exampleCount: 2,
          examples: ['Liebe Mitglieder …'],
          styleBlock: '## STIL: Einladungen …',
          styleTruncated: true,
          analyzedAt: '2026-08-30T10:00:00.000Z',
          sharedFromGroup: null,
          readOnly: false,
          url: '/settings/texte-anlernen',
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries).toEqual([
        { label: 'Name', value: 'OV-Einladungen' },
        { label: 'Mention', value: '@omveinladungen' },
        { label: 'Art', value: 'Eigene Textform' },
        { label: 'Beispiele', value: '2' },
        { label: 'Stil (gekürzt)', value: '## STIL: Einladungen …' },
      ]);
    }
  });

  it('recipes get on a system recipe shows title and description and stops there', () => {
    const vm = resolveToolEntry('recipes').parse(
      { action: 'get', mention: 'presse' },
      {
        recipe: {
          mention: 'presse',
          title: 'Pressemitteilung',
          description: 'PM im Grünen-Stil',
          source: 'system',
          readOnly: true,
          note: 'Das ist ein mitgeliefertes Rezept …',
          url: '/agentura/rezept/presse',
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind === 'key-value') {
      expect(vm.entries).toEqual([
        { label: 'Name', value: 'Pressemitteilung' },
        { label: 'Mention', value: '@presse' },
        { label: 'Beschreibung', value: 'PM im Grünen-Stil' },
        { label: 'Art', value: 'Mitgeliefertes Rezept' },
      ]);
    }
  });

  it('recipes list lifts the rows into citations; create/delete are a note', () => {
    const list = resolveToolEntry('recipes').parse(
      { action: 'list' },
      {
        resultCount: 2,
        results: [
          { title: 'Pressemitteilung', url: '/agentura/rezept/presse', type: 'Rezept' },
          { title: 'OV-Einladungen', url: '/settings/texte-anlernen', type: 'Eigene Textform' },
        ],
      }
    );
    expect(list.kind).toBe('citations');
    if (list.kind === 'citations') expect(list.citations[0].title).toBe('Pressemitteilung');

    // create liefert note UND recipe — die Notiz gewinnt, sie sagt, was passiert ist.
    const created = resolveToolEntry('recipes').parse(
      { action: 'create', title: 'x' },
      {
        ok: true,
        note: 'Textform „X" aus 2 Beispielen angelernt.',
        recipe: { mention: 'x', title: 'X', source: 'user', exampleCount: 2 },
      }
    );
    expect(created).toEqual({
      kind: 'text-note',
      text: 'Textform „X" aus 2 Beispielen angelernt.',
    });

    const ask = resolveToolEntry('recipes').parse(
      { action: 'delete', mention: 'x' },
      { needsConfirmation: true, note: 'Soll die Textform „X" wirklich gelöscht werden?' }
    );
    expect(ask).toEqual({
      kind: 'text-note',
      text: 'Soll die Textform „X" wirklich gelöscht werden?',
    });
    expect(resolveToolEntry('recipes').meta.label).toBe('Rezepte');
  });

  it('every formerly-unregistered tool now resolves to a real label', () => {
    const previouslyBroken = [
      'rezept_laden',
      'sharepic',
      'create_document',
      'create_presentation',
      'create_sheet',
      'create_pdf',
      'create_board',
      'umfragen',
      'abgeordnetenwatch',
      'summarize',
      'product_knowledge',
      'expand_attachment',
      'dokumente_lesen',
      'search_threads',
      'read_artifact',
    ];
    for (const name of previouslyBroken) {
      const { meta } = resolveToolEntry(name);
      // The old symptom was the label BEING the wire name.
      expect(meta.label, `${name} still renders its raw wire name`).not.toBe(name);
      expect(meta.label.length).toBeGreaterThan(0);
    }
  });
});

describe('toolResultSummary precedence', () => {
  it('an error never reads as success', () => {
    expect(toolResultSummary('create_pdf', {}, { error: 'Konvertierung fehlgeschlagen' })).toBe(
      'Konvertierung fehlgeschlagen'
    );
  });

  it('per-tool summarize wins over the backend line for the create_* family', () => {
    // wrapTools' own summariser returns nothing for create_*, which is exactly
    // why meta.summarize must sit ahead of result.summary.
    expect(
      toolResultSummary('create_board', {}, { board: { boardId: 'b', title: 'Klimaplan' } })
    ).toBe('Klimaplan');
  });

  it('falls back to the backend summary, then to a count, then to null', () => {
    expect(toolResultSummary('web_search', {}, { summary: '5 Ergebnisse' })).toBe('5 Ergebnisse');
    expect(toolResultSummary('web_search', {}, { resultCount: 3 })).toBe('3 Suchen');
    expect(toolResultSummary('web_search', {}, {})).toBeNull();
  });

  it('a throwing summarize downgrades the line instead of breaking the card', () => {
    // Defensive: a backend shape change must not throw through the render.
    expect(() => toolResultSummary('create_pdf', {}, { document: null })).not.toThrow();
  });
});

describe('getToolQuery with per-tool keys', () => {
  it('reads rezept_laden’s subject from its own arg name', () => {
    expect(getToolQuery({ rezept: 'presse' }, 'rezept_laden')).toBe('presse');
  });

  it('keeps the old single-argument behaviour', () => {
    expect(getToolQuery({ query: 'Klimageld' })).toBe('Klimageld');
    expect(getToolQuery({ rezept: 'presse' })).toBeNull();
  });
});

describe('bild_ansehen', () => {
  it('has a real label and parses like the other attachment readers', () => {
    const entry = resolveToolEntry('bild_ansehen');
    expect(entry.meta.label).toBe('Bildanalyse');
    expect(entry.kind).toBe('citations');
    expect(entry.kind).toBe(resolveToolEntry('expand_attachment').kind);
  });
});

describe('creating tools never show the note meant for the model', () => {
  const note = 'Sharepic erstellt und dem*der Nutzer*in angezeigt. Rufe das Tool NICHT erneut auf.';

  it.each([
    ['sharepic', { variants: [], note }, 'Sharepic erstellt.'],
    ['sharepic', { ok: true, note }, 'Sharepic erstellt.'],
    ['create_presentation', { document: { title: 'Klima' }, note }, '„Klima" erstellt.'],
    ['create_explainable', { ok: true, note }, 'Erstellt.'],
    ['create_board', { ok: true, note }, 'Board erstellt.'],
  ])('%s', (name, result, text) => {
    expect(resolveToolEntry(name).parse({}, result)).toEqual({ kind: 'text-note', text });
  });

  it('still shows a failure', () => {
    expect(resolveToolEntry('sharepic').parse({}, { error: 'Kein Text.' })).toEqual({
      kind: 'text-note',
      text: 'Kein Text.',
    });
  });
});

describe('bundestag / parlament_lesen cards', () => {
  it('renders query, filters, totals and the document list from uiCard', () => {
    const vm = resolveToolEntry('bundestag').parse(
      { query: 'Heizung' },
      {
        resultCount: 1,
        sources: 'x',
        uiCard: {
          query: 'Heizung',
          filter: ['Wahlperiode: 21', 'Zeitraum: ab 01.01.2025'],
          gesamt: { vorgaenge: 62, drucksachen: 10 },
          dokumente: [
            {
              ref: 'BT-Drs. 21/1928',
              typ: 'Antrag',
              datum: '2025-10-01',
              titel: 'Heizungsgesetz',
              url: 'https://dserver.bundestag.de/btd/21/019/2101928.pdf',
            },
          ],
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind !== 'key-value') return;
    expect(vm.entries).toEqual([
      { label: 'Suche', value: 'Heizung' },
      { label: 'Wahlperiode', value: '21' },
      { label: 'Zeitraum', value: 'ab 01.01.2025' },
      { label: 'Gefunden', value: '62 Vorgänge, 10 Drucksachen' },
    ]);
    expect(vm.citations[0]).toMatchObject({
      title: 'Heizungsgesetz',
      snippet: 'BT-Drs. 21/1928 · Antrag · 01.10.2025',
      href: 'https://dserver.bundestag.de/btd/21/019/2101928.pdf',
    });
  });

  it('lists read documents with statement counts and unread ones with the reason', () => {
    const vm = resolveToolEntry('parlament_lesen').parse(
      {},
      {
        uiCard: {
          frage: 'Was regelt das?',
          gelesen: [{ ref: 'BT-Drs. 21/1', titel: 'T', aussagen: 2, url: null }],
          nichtGelesen: [{ ref: 'BT-Drs. 21/2', titel: 'U', grund: 'kein Volltext verfügbar' }],
        },
      }
    );
    expect(vm.kind).toBe('key-value');
    if (vm.kind !== 'key-value') return;
    expect(vm.citations[0]?.snippet).toBe('BT-Drs. 21/1 · 2 belegte Aussagen');
    expect(vm.citations[0]?.href).toContain('dip.bundestag.de');
    expect(vm.entries).toContainEqual({
      label: 'Nicht gelesen',
      value: 'BT-Drs. 21/2 · U · (kein Volltext verfügbar)',
    });
  });

  it('keeps legacy results without uiCard on the citation list', () => {
    expect(resolveToolEntry('bundestag').parse({}, { results: [] }).kind).toBe('citations');
  });

  it('shows the Beratungsverlauf per Vorgang', () => {
    const vm = resolveToolEntry('bundestag').parse(
      {},
      {
        uiCard: {
          query: 'Jagd',
          verfahren: [
            {
              titel: 'Bundesjagdgesetz',
              zeilen: [
                '3. Beratung (Bundestag) 05.03.2026: Annahme — Plenarprotokoll 21/62 S. 7524B',
              ],
            },
          ],
          dokumente: [],
        },
      }
    );
    if (vm.kind !== 'key-value') throw new Error(vm.kind);
    expect(vm.entries).toEqual([
      { label: 'Suche', value: 'Jagd' },
      { label: 'Verfahren', value: 'Bundesjagdgesetz' },
      {
        label: 'Verlauf',
        value: '3. Beratung (Bundestag) 05.03.2026: Annahme — Plenarprotokoll 21/62 S. 7524B',
      },
    ]);
  });

  it('shows the count mode as a table and the ref mode as a family', () => {
    const count = resolveToolEntry('bundestag').parse(
      {},
      {
        uiCard: {
          query: '',
          modus: 'zaehlen',
          filter: ['Wahlperiode: 21'],
          zaehlung: {
            einheit: 'Drucksachen',
            gesamt: 40,
            gruppen: [{ label: 'Fraktion der SPD', n: 10 }],
            hinweise: ['Hinweis A'],
          },
          dokumente: [],
        },
      }
    );
    if (count.kind !== 'key-value') throw new Error(count.kind);
    expect(count.entries).toEqual([
      { label: 'Wahlperiode', value: '21' },
      { label: 'Modus', value: 'Zählung' },
      { label: 'Gesamt', value: '40 Drucksachen' },
      { label: 'Fraktion der SPD', value: '10' },
      { label: 'Hinweis', value: 'Hinweis A' },
    ]);
    const family = resolveToolEntry('bundestag').parse(
      {},
      { uiCard: { query: 'Familie von BT-Drs. 21/3546', ref: 'BT-Drs. 21/3546', dokumente: [] } }
    );
    if (family.kind !== 'key-value') throw new Error(family.kind);
    expect(family.entries).toEqual([{ label: 'Familie von', value: 'BT-Drs. 21/3546' }]);
  });

  it('shows fokus on parlament_lesen and Wortlaut on bundestag_reden', () => {
    const lesen = resolveToolEntry('parlament_lesen').parse(
      {},
      { uiCard: { frage: 'Was?', fokus: 'Artikel 3', gelesen: [], nichtGelesen: [] } }
    );
    if (lesen.kind !== 'key-value') throw new Error(lesen.kind);
    expect(lesen.entries).toContainEqual({ label: 'Fokus', value: 'Artikel 3' });
    const reden = resolveToolEntry('bundestag_reden').parse(
      {},
      { uiCard: { thema: 'Zeitenwende', wortlaut: true, filter: [], reden: [] } }
    );
    if (reden.kind !== 'key-value') throw new Error(reden.kind);
    expect(reden.entries).toEqual([{ label: 'Wortlaut', value: 'Zeitenwende' }]);
  });

  it('renders landtag with parlament, filters, Trefferzahl, Hinweis, Lizenz-Quelle and PDF links', () => {
    const vm = resolveToolEntry('landtag').parse(
      { parlament: 'berlin' },
      {
        uiCard: {
          parlament: 'Berlin',
          query: 'Verkehrswende',
          filter: ['Art: Antrag', 'Fraktion: Grüne'],
          gesamt: 12,
          hinweise: ['Zu wenige Titeltreffer; zusätzlich im Volltext gesucht.'],
          quelle: 'Quelle: Abgeordnetenhaus Berlin, PARDOK, DL-DE BY 2.0',
          portal: 'https://pardok.parlament-berlin.de/portala/',
          dokumente: [
            {
              ref: 'BE 19/2601',
              typ: 'Antrag',
              datum: '2025-07-08',
              titel: 'Kiezblocks retten',
              url: 'https://pardok.parlament-berlin.de/starweb/adis/citat/VT/19/DruckSachen/d19-2601.pdf',
            },
            {
              ref: 'BE 19/S1',
              typ: 'Schriftliche Anfrage',
              datum: '',
              titel: 'Ohne PDF',
              url: null,
            },
          ],
        },
      }
    );
    if (vm.kind !== 'key-value') throw new Error(vm.kind);
    expect(vm.entries).toEqual([
      { label: 'Parlament', value: 'Berlin' },
      { label: 'Suche', value: 'Verkehrswende' },
      { label: 'Art', value: 'Antrag' },
      { label: 'Fraktion', value: 'Grüne' },
      { label: 'Gefunden', value: '12 Treffer' },
      { label: 'Hinweis', value: 'Zu wenige Titeltreffer; zusätzlich im Volltext gesucht.' },
      { label: 'Quelle', value: 'Abgeordnetenhaus Berlin, PARDOK, DL-DE BY 2.0' },
    ]);
    expect(vm.citations?.map((c) => c.href)).toEqual([
      'https://pardok.parlament-berlin.de/starweb/adis/citat/VT/19/DruckSachen/d19-2601.pdf',
      'https://pardok.parlament-berlin.de/portala/',
    ]);
    expect(vm.citations?.[0]?.snippet).toBe('BE 19/2601 · Antrag · 08.07.2025');
  });

  it('renders bundestag_reden with topic, filters and one citation per speech', () => {
    const vm = resolveToolEntry('bundestag_reden').parse(
      { thema: 'Wärmeplanung' },
      {
        uiCard: {
          thema: 'Wärmeplanung',
          filter: ['Redner*in: Katrin Uhlig'],
          reden: [
            {
              redner: 'Katrin Uhlig',
              partei: 'GRÜNE',
              datum: '2025-05-23',
              protokoll: '21/8',
              top: null,
              url: 'https://dserver.bundestag.de/btp/21/21008.pdf',
            },
          ],
        },
      }
    );
    if (vm.kind !== 'key-value') throw new Error(vm.kind);
    expect(vm.entries).toEqual([
      { label: 'Thema', value: 'Wärmeplanung' },
      { label: 'Redner*in', value: 'Katrin Uhlig' },
    ]);
    expect(vm.citations[0]).toMatchObject({
      title: 'Katrin Uhlig (GRÜNE)',
      snippet: 'Plenarprotokoll 21/8 · 23.05.2025',
      href: 'https://dserver.bundestag.de/btp/21/21008.pdf',
    });
  });
});

describe('sites_lesen note', () => {
  const note = (result: Record<string, unknown>) =>
    resolveToolEntry('sites_lesen').parse({}, result);

  it('names the form of the page that was read', () => {
    const format = { kind: 'links', design: 'klar' };
    expect(note({ subdomain: 'anna-links', page: { format } })).toEqual({
      kind: 'text-note',
      text: 'Linkseite „anna-links" gelesen',
    });
    expect(note({ subdomain: 'anna', page: {} })).toEqual({
      kind: 'text-note',
      text: 'Website „anna" gelesen',
    });
  });
});

describe('site_form_anlegen note', () => {
  const note = (result: Record<string, unknown>) =>
    resolveToolEntry('site_form_anlegen').parse({}, result);

  it('names the form, the title and the editor link, or the refusal', () => {
    const result = { form: 'card', design: 'karte', titel: 'Anna', editor_link: '/sites/anna' };
    expect(note(result)).toEqual({
      kind: 'text-note',
      text: 'Visitenkarte „Anna" angelegt: /sites/anna',
    });
    expect(note({ error: 'Adresse vergeben' })).toEqual({
      kind: 'text-note',
      text: 'Adresse vergeben',
    });
  });
});

describe('toolCountLabel for the site tools', () => {
  it.each([
    'sites_werkzeuge_laden',
    'sites_lesen',
    'site_anlegen',
    'site_form_anlegen',
    'site_bearbeiten',
    'site_neu_aufbauen',
    'site_veroeffentlichen',
    'search_threads',
  ])('names %s instead of printing its id', (tool) => {
    expect(toolCountLabel(tool, 1)).not.toContain(tool);
  });
});
