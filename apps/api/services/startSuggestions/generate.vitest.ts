import { describe, expect, it } from 'vitest';

import { systemPromptFor, validateSuggestions } from './generate.js';
import { isPersonalizable, sourceFingerprint } from './sources.js';

import type { SourceItem, SuggestionSources } from './types.js';

const REFS = new Set(['c1', 'd1', 'm1']);

const entry = (text: string, basedOn: string[] = ['c1'], kind = 'text') => ({
  text,
  kind,
  basedOn,
});

describe('validateSuggestions', () => {
  it('accepts 3 valid entries', () => {
    const result = validateSuggestions(
      {
        suggestions: [
          entry('Schreib eine Pressemitteilung zum Radweg'),
          entry('Mach ein Sharepic zur Kita-Forderung', ['d1'], 'image'),
          entry('Recherchiere Schulstraßen im Programm', ['m1'], 'research'),
        ],
      },
      REFS
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(3);
  });

  it('rejects too few and too many entries', () => {
    const two = [entry('Auftrag eins'), entry('Auftrag zwei')];
    const six = Array.from({ length: 6 }, (_, i) => entry(`Auftrag ${i}`));
    expect(validateSuggestions({ suggestions: two }, REFS).ok).toBe(false);
    expect(validateSuggestions({ suggestions: six }, REFS).ok).toBe(false);
  });

  it('rejects unknown or missing sources', () => {
    const base = [entry('Auftrag eins'), entry('Auftrag zwei')];
    expect(validateSuggestions({ suggestions: [...base, entry('Drei', ['c9'])] }, REFS).ok).toBe(
      false
    );
    expect(validateSuggestions({ suggestions: [...base, entry('Drei', [])] }, REFS).ok).toBe(false);
  });

  it('rejects duplicate texts case-insensitively', () => {
    const result = validateSuggestions(
      { suggestions: [entry('Auftrag eins'), entry('  auftrag EINS '), entry('Auftrag drei')] },
      REFS
    );
    expect(result.ok).toBe(false);
  });

  it('rejects overlong text and unknown kinds', () => {
    const base = [entry('Auftrag eins'), entry('Auftrag zwei')];
    expect(validateSuggestions({ suggestions: [...base, entry('x'.repeat(71))] }, REFS).ok).toBe(
      false
    );
    expect(
      validateSuggestions({ suggestions: [...base, entry('Drei', ['c1'], 'video')] }, REFS).ok
    ).toBe(false);
  });
});

const item = (kind: SourceItem['kind'], n: number): SourceItem => ({
  ref: `${kind[0]}${n}`,
  kind,
  id: `${kind}-${n}`,
  title: kind === 'memory' ? null : `Titel ${n}`,
  excerpt: 'Auszug',
  updatedAt: '2026-12-01T10:00:00.000Z',
});

const sources = (hasConsent: boolean, items: SourceItem[]): SuggestionSources => ({
  userId: 'u1',
  locale: 'de-DE',
  hasConsent,
  memoryEnabled: true,
  items,
});

describe('isPersonalizable', () => {
  it('needs consent', () => {
    const chats = [1, 2, 3, 4, 5].map((n) => item('chat', n));
    expect(isPersonalizable(sources(false, chats))).toBe(false);
  });

  it('needs two pieces of work or one memory', () => {
    expect(isPersonalizable(sources(true, [item('chat', 1)]))).toBe(false);
    expect(isPersonalizable(sources(true, [item('chat', 1), item('document', 1)]))).toBe(true);
    expect(isPersonalizable(sources(true, [item('memory', 1)]))).toBe(true);
  });
});

describe('systemPromptFor', () => {
  it('names the Austrian party for de-AT and the German one for de-DE', () => {
    expect(systemPromptFor('de-AT')).not.toContain('Bündnis 90');
    expect(systemPromptFor('de-AT')).toContain('Die Grünen');
    expect(systemPromptFor('de-DE')).toContain('Bündnis 90/Die Grünen');
  });
});

describe('sourceFingerprint', () => {
  it('changes with the locale, so a switch to de-AT regenerates', () => {
    const items = [item('chat', 1)];
    expect(sourceFingerprint(sources(true, items))).not.toBe(
      sourceFingerprint({ ...sources(true, items), locale: 'de-AT' })
    );
  });
});
