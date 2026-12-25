import { describe, expect, it } from 'vitest';

import { DOCS_PAGES, DOCS_SECTIONS } from '../docs/docsIndex.generated.js';

import {
  buildGlossaryDefinitionsNote,
  buildGlossaryVocabularyNote,
  formatGlossaryDefinitions,
  GLOSSARY_TERM_RE,
  PRODUCT_GLOSSARY,
} from './productGlossary.js';

describe('PRODUCT_GLOSSARY', () => {
  it('links only docs pages and sections that exist in the index', () => {
    // A link points at a page, or at one of its sections (`…#verfügbare-modelle`).
    const targets = new Set([
      ...DOCS_PAGES.map((p) => p.url),
      ...DOCS_SECTIONS.map((s) => `${s.url}${s.anchor}`),
    ]);
    for (const entry of PRODUCT_GLOSSARY) {
      if (entry.docsPath) expect(targets.has(entry.docsPath), entry.id).toBe(true);
    }
  });

  it('derives the model tiers from the model catalog', () => {
    const tiers = PRODUCT_GLOSSARY.find((e) => e.id === 'modellstufen')!.definition;
    for (const name of ['Supergrün', 'Mittel', 'Speed', 'Ultra', 'Panda'])
      expect(tiers).toContain(name);
  });

  it('recognises the terms that failed live, not everyday size words', () => {
    for (const text of [
      'Panda',
      'Ultra',
      'Explainable',
      'Podcast',
      'Öko-Modus',
      'Papierkorb',
      'Was ist ein temporärer Chat?',
      'Wie funktioniert Von selbst merken?',
      'das Projekt-Gedächtnis',
    ]) {
      expect(GLOSSARY_TERM_RE.test(text), text).toBe(true);
    }
    for (const text of ['ein kleiner Ortsverband', 'mittelfristig', 'Kohleausstieg']) {
      expect(GLOSSARY_TERM_RE.test(text), text).toBe(false);
    }
  });

  it('keeps the loop note to names and defines only the terms a message names', () => {
    const names = buildGlossaryVocabularyNote();
    expect(names).toContain('Explainable');
    expect(names).not.toContain('Erklärseite');
    const defs = buildGlossaryDefinitionsNote('Was ist ein Explainable?');
    expect(defs).toContain('Erklärseite');
    expect(defs).not.toContain('30 Tage');
    expect(buildGlossaryDefinitionsNote('Schreib eine Rede zur Verkehrswende')).toBe('');
    expect(formatGlossaryDefinitions()).toContain('30 Tage');
  });
});
