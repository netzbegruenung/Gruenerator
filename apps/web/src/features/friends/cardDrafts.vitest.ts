import { expect, it } from 'vitest';

import { cardDraft } from './cardDrafts';

it('fragt nach den ersten drei Themen oder Meldungen', () => {
  expect(cardDraft('themen', ['Klima', 'Verkehr'])).toBe(
    'Was steckt hinter den Meldungen zu Klima und Verkehr von heute?'
  );
  for (const card of ['wichtig', 'gruene', 'landesverbaende'] as const) {
    expect(cardDraft(card, ['A', 'B', 'C', 'D'])).toBe(
      'Was steckt hinter diesen Meldungen: „A“, „B“ und „C“?'
    );
  }
  expect(cardDraft('wichtig', ['A'])).toBe('Was steckt hinter dieser Meldung: „A“?');
});

it('bittet Soli um einen Post', () => {
  const items = ['kuba', 'israel', 'usa', 'tote'];
  for (const card of ['keywords', 'trends'] as const) {
    expect(cardDraft(card, items)).toBe(
      'Mach mir einen Vorschlag für einen Post zu kuba, israel oder usa.'
    );
  }
});
