import { describe, expect, it, vi } from 'vitest';

import {
  DECISION_MAX_REQUEST_BYTES,
  type ChoiceAnswer,
  type DecideCall,
} from '../../../services/ai/decide.js';

import {
  DOC_OPTION_LIMIT,
  PAGE_DOC_SHORTLIST,
  decideNotebookTurnNeeds,
  pageDocumentCandidates,
} from './notebookTurnNeeds.js';

import type { InventoryList } from './notebookInventory.js';

const NB = '5a438806-4e76-43c4-bf1e-1751708d123b';

function inventory(n: number, pages = 28): InventoryList[] {
  return [
    {
      notebookId: NB,
      total: n,
      items: Array.from({ length: n }, (_, i) => ({
        ref: `ref-${i}`,
        title: `Dokument ${i}.pdf`,
        detail: '',
        pages,
      })),
    },
  ];
}

const answer = (choice: string, confidence = 0.9): ChoiceAnswer => ({
  choice,
  confidence,
  probabilities: {},
});

type Answers = Partial<Record<string, ChoiceAnswer>>;

/** Ein Entscheidungs-Mock, der die Aufrufe typisiert mitschreibt. */
function decider(...results: Array<Answers | Error>) {
  const calls: DecideCall<string>[] = [];
  const decide = vi.fn(async (call: DecideCall<string>): Promise<Answers> => {
    calls.push(call);
    const next = results[Math.min(calls.length - 1, results.length - 1)]!;
    if (next instanceof Error) throw next;
    return next;
  });
  return { decide, calls };
}

const FIRST_NO = {
  zaehlen: answer('nein'),
  stelle: answer('nein'),
  dokument: answer('keins'),
};

describe('decideNotebookTurnNeeds', () => {
  it('asks every question in one call', async () => {
    const { decide, calls } = decider({ ...FIRST_NO, zaehlen: answer('ja') });
    const needs = await decideNotebookTurnNeeds(
      { question: 'Wie oft kommt Polizei vor?', history: [], inventory: inventory(3) },
      { decide }
    );
    expect(calls).toHaveLength(1);
    expect(Object.keys(calls[0]!.questions).sort()).toEqual(['dokument', 'stelle', 'zaehlen']);
    expect(needs).toEqual({ count: true, page: null, confidence: 0.9 });
  });

  it('asks for the page only when a document was picked', async () => {
    const { decide, calls } = decider(
      { ...FIRST_NO, stelle: answer('ja'), dokument: answer('ref-1') },
      { seite: answer('3', 0.8) }
    );
    const needs = await decideNotebookTurnNeeds(
      { question: 'Was steht auf Seite 3 von Dokument 1?', history: [], inventory: inventory(3) },
      { decide }
    );
    expect(calls).toHaveLength(2);
    expect(Object.keys(calls[1]!.questions.seite!.criteria)).toHaveLength(28);
    expect(needs).toEqual({
      count: false,
      page: { sourceId: 'ref-1', page: 3 },
      confidence: 0.8,
    });
  });

  it('does not ask for the page when no page is wanted', async () => {
    const { decide, calls } = decider({ ...FIRST_NO, dokument: answer('ref-1') });
    const needs = await decideNotebookTurnNeeds(
      { question: 'Was steht zu Kitas drin?', history: [], inventory: inventory(3) },
      { decide }
    );
    expect(calls).toHaveLength(1);
    expect(needs?.page).toBeNull();
  });

  it('beyond DOC_OPTION_LIMIT asks no document question and waits for no search without a page', async () => {
    const { decide, calls } = decider({ zaehlen: answer('ja'), stelle: answer('nein') });
    const searchHits = vi.fn(() => new Promise<readonly string[]>(() => {}));
    const needs = await decideNotebookTurnNeeds(
      {
        question: 'Wie oft kommt Polizei vor?',
        history: [],
        inventory: inventory(DOC_OPTION_LIMIT + 1),
        searchHits,
      },
      { decide }
    );
    expect(Object.keys(calls[0]!.questions)).not.toContain('dokument');
    expect(calls).toHaveLength(1);
    expect(searchHits).not.toHaveBeenCalled();
    expect(needs).toEqual({ count: true, page: null, confidence: 0.9 });
  });

  it('beyond DOC_OPTION_LIMIT picks the page document from a shortlist', async () => {
    const big = inventory(40);
    const items = big[0]!.items.map((it, i) =>
      i === 33 ? { ...it, title: 'Satzung KV Rhein-Sieg.pdf', pages: 9 } : it
    );
    const { decide, calls } = decider(
      { zaehlen: answer('nein'), stelle: answer('ja') },
      { dokument: answer('ref-33', 0.7) },
      { seite: answer('3', 0.8) }
    );
    const needs = await decideNotebookTurnNeeds(
      {
        question: 'Was steht auf Seite 3 der Satzung des KV Rhein-Sieg?',
        history: [],
        inventory: [{ ...big[0]!, items }],
        searchHits: async () => ['ref-5', 'ref-33'],
      },
      { decide }
    );
    expect(calls).toHaveLength(3);
    expect(Object.keys(calls[1]!.questions.dokument!.criteria)).toEqual([
      'ref-33',
      'ref-5',
      'keins',
    ]);
    expect(Object.keys(calls[2]!.questions.seite!.criteria)).toHaveLength(9);
    expect(needs).toEqual({
      count: false,
      page: { sourceId: 'ref-33', page: 3 },
      confidence: 0.7,
    });
  });

  it('beyond DOC_OPTION_LIMIT reads no page without candidates', async () => {
    const { decide, calls } = decider({ zaehlen: answer('nein'), stelle: answer('ja') });
    const needs = await decideNotebookTurnNeeds(
      {
        question: 'Was steht auf Seite 3?',
        history: [],
        inventory: inventory(DOC_OPTION_LIMIT + 1),
        searchHits: async () => [],
      },
      { decide }
    );
    expect(calls).toHaveLength(1);
    expect(needs?.page).toBeNull();
  });

  it('returns null when the decision fails', async () => {
    const { decide } = decider(new Error('timeout'));
    expect(
      await decideNotebookTurnNeeds({ question: 'x', history: [], inventory: [] }, { decide })
    ).toBeNull();
  });

  it('returns null when an answer is missing', async () => {
    const { decide } = decider({ zaehlen: answer('ja') });
    expect(
      await decideNotebookTurnNeeds({ question: 'x', history: [], inventory: [] }, { decide })
    ).toBeNull();
  });

  it('stays inside DECISION_MAX_REQUEST_BYTES with long titles', async () => {
    const long = inventory(DOC_OPTION_LIMIT);
    const items = long[0]!.items.map((it) => ({ ...it, title: 'Ä'.repeat(400) + it.title }));
    const { decide, calls } = decider(FIRST_NO);
    await decideNotebookTurnNeeds(
      { question: 'x', history: [], inventory: [{ ...long[0]!, items }] },
      { decide }
    );
    const { state, questions } = calls[0]!;
    expect(Buffer.byteLength(JSON.stringify({ state, questions }))).toBeLessThan(
      DECISION_MAX_REQUEST_BYTES
    );
  });
});

describe('pageDocumentCandidates', () => {
  const item = (ref: string, title: string, pages: number | null = 10) => ({
    ref,
    title,
    detail: '',
    pages,
  });

  it('puts title matches first, then search hits, without duplicates', () => {
    const items = [
      item('a', 'Wahlprogramm WP-05.pdf'),
      item('b', 'Satzung KV Rhein-Sieg.pdf'),
      item('c', 'Haushalt 2026.pdf'),
    ];
    expect(
      pageDocumentCandidates(items, 'Seite 3 der Satzungen vom KV Rhein-Sieg', ['c', 'b']).map(
        (i) => i.ref
      )
    ).toEqual(['b', 'c']);
  });

  it('matches a document number but not a bare page digit', () => {
    const items = [item('a', 'WP-05.pdf'), item('b', 'Kapitel 3.pdf')];
    expect(pageDocumentCandidates(items, 'Seite 3 von WP-05', []).map((i) => i.ref)).toEqual(['a']);
  });

  it('skips sources without pages and caps the shortlist', () => {
    const items = [
      item('np', 'Satzung ohne Seiten.txt', null),
      ...Array.from({ length: 20 }, (_, i) => item(`s${i}`, `Satzung ${i + 10}.pdf`)),
    ];
    const picked = pageDocumentCandidates(items, 'Satzung Seite 2', []);
    expect(picked).toHaveLength(PAGE_DOC_SHORTLIST);
    expect(picked.map((i) => i.ref)).not.toContain('np');
  });
});
