import { describe, expect, it } from 'vitest';

import { orderedToolNames, STABLE_CORE_TOOLS } from './toolOrder.js';

const CORE = [...STABLE_CORE_TOOLS];

describe('orderedToolNames', () => {
  it('keeps the always-on prefix identical whatever extra tools a turn adds', () => {
    const base = [...CORE, 'rezept_laden'];
    const withExtras = [
      'bild_ansehen',
      'web_search',
      'scrape_url',
      'gruenerator_search',
      'bundestag',
      'sharepic',
      'landtag',
      'meine_inhalte_laden',
      'briefing_lesen',
      'github__issues',
      'gruenerator_examples_search',
      'summarize',
    ];
    const a = orderedToolNames(base);
    const b = orderedToolNames(withExtras, new Set(['github__issues']));
    expect(a.slice(0, CORE.length)).toEqual(CORE);
    expect(b.slice(0, CORE.length)).toEqual(CORE);
  });

  it('is independent of insertion order', () => {
    const names = [
      'sharepic',
      'web_search',
      'edit_document_text',
      'gruenerator_search',
      'umfragen',
    ];
    expect(orderedToolNames(names)).toEqual(orderedToolNames([...names].reverse()));
  });

  it('puts native, then deferrable groups and loaders, then connectors last', () => {
    const out = orderedToolNames(
      ['zz__mcp', 'umfragen', 'meine_inhalte_laden', 'sharepic', 'web_search'],
      new Set(['zz__mcp'])
    );
    expect(out).toEqual(['web_search', 'sharepic', 'meine_inhalte_laden', 'umfragen', 'zz__mcp']);
  });

  it('skips core names a turn does not mount', () => {
    expect(orderedToolNames(['web_search', 'sharepic'])).toEqual(['web_search', 'sharepic']);
  });
});
