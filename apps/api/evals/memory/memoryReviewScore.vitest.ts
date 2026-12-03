import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { isHit, outcomeOf, parseCases, type MemoryReviewCase } from './memoryReviewScore.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

describe('parseCases', () => {
  it('reads the shipped case file with both directions', () => {
    const cases = parseCases(readFileSync(path.join(HERE, 'memoryReviewCases.jsonl'), 'utf8'));
    expect(cases.length).toBeGreaterThanOrEqual(12);
    expect(cases.some((c) => c.expect === 'save')).toBe(true);
    expect(cases.some((c) => c.expect === 'none')).toBe(true);
  });

  it('skips blank and comment lines', () => {
    const text = `// Kommentar\n\n{"id":"a","group":"rolle","expect":"save","turns":["x"]}\n`;
    expect(parseCases(text).map((c) => c.id)).toEqual(['a']);
  });

  it('rejects unknown fields and duplicate ids with the line number', () => {
    expect(() =>
      parseCases('{"id":"a","group":"rolle","expect":"save","turns":["x"],"extra":1}')
    ).toThrow(/Zeile 1/);
    const line = '{"id":"a","group":"rolle","expect":"save","turns":["x"]}';
    expect(() => parseCases(`${line}\n${line}`)).toThrow(/Zeile 2: doppelte id a/);
  });
});

describe('scoring', () => {
  const save: MemoryReviewCase = { id: 's', group: 'rolle', expect: 'save', turns: ['x'] };
  const none: MemoryReviewCase = { id: 'n', group: 'slogan', expect: 'none', turns: ['x'] };
  const add = { action: 'add' as const, kind: 'fakt' as const, text: 'Ist im Gemeinderat.' };
  const replace = { action: 'replace' as const, id: 'r1', text: 'neu' };

  it('counts only an add as saving', () => {
    expect(outcomeOf([])).toBe('none');
    expect(outcomeOf([replace])).toBe('none');
    expect(outcomeOf([add])).toBe('save');
  });

  it('hits when the outcome matches the expectation', () => {
    expect(isHit(save, [add])).toBe(true);
    expect(isHit(save, [])).toBe(false);
    expect(isHit(none, [])).toBe(true);
    expect(isHit(none, [add])).toBe(false);
  });
});
