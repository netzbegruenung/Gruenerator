/**
 * „Von selbst merken": the gate (off by default, turn 1 then every third),
 * what the model may read (typed text only — no paste, no material, no long
 * text), the answer gate (replace only on the review's own entries in the
 * same scope), and apply (origin auto, the 20-entry cap). No real model call —
 * `generate` is injected.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../ai/generate.js', () => ({ aiObject: vi.fn() }));

import {
  buildReviewTranscript,
  countUserTurns,
  createMemoryReview,
  MEMORY_AUTO_MAX_ENTRIES,
  numberReviewEntries,
  reviewableText,
  shouldReview,
  toWireChanges,
  validateReviewAnswer,
  type ReviewGate,
  type ReviewOp,
} from './memoryReview.js';
import { MemoryRejectedError, type MemoryService } from './memoryService.js';

import type { UserMemoryRow } from '../../database/schema/index.js';
import type { AiObjectCall } from '../ai/generate.js';

const MATERIAL = 'Der Kreisverband lädt herzlich zur Mitgliederversammlung ein. '.repeat(6);

function row(over: Partial<UserMemoryRow> = {}): UserMemoryRow {
  return {
    id: 'm1',
    user_id: 'u1',
    kind: 'fakt',
    text: 'Wohnt in Leipzig.',
    source: 'manual',
    thread_id: null,
    group_id: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...over,
  };
}

function fakeService(rows: UserMemoryRow[] = []): MemoryService {
  let n = 0;
  return {
    list: vi.fn(async () => rows),
    listApplicable: vi.fn(async () => rows),
    create: vi.fn(async (input) => ({
      row: row({ id: `new${++n}`, kind: input.kind, text: input.text, source: 'auto' }),
      duplicate: false,
    })),
    update: vi.fn(),
    replaceAuto: vi.fn(async (_u: string, id: string, text: string) =>
      row({ id, text, source: 'auto' })
    ),
    remove: vi.fn(),
    removeAuto: vi.fn(),
    removeAll: vi.fn(),
    removeForGroup: vi.fn(),
    removeGroupVectors: vi.fn(),
  };
}

const gate = (over: Partial<ReviewGate> = {}): ReviewGate => ({
  memoryEnabled: true,
  autoEnabled: true,
  aiConsent: true,
  temporary: false,
  regenerate: false,
  userTurn: 1,
  platform: 'web',
  ...over,
});

const user = (content: string) => ({ role: 'user' as const, content });
const assistant = (content: string) => ({ role: 'assistant' as const, content });

describe('shouldReview', () => {
  it('runs on turn 1, then every third', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((t) => shouldReview(gate({ userTurn: t })))).toEqual([
      true,
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
    expect(shouldReview(gate({ userTurn: 0 }))).toBe(false);
  });

  it('stays off without the switch, the Gedächtnis or the consent', () => {
    expect(shouldReview(gate({ autoEnabled: false }))).toBe(false);
    expect(shouldReview(gate({ memoryEnabled: false }))).toBe(false);
    expect(shouldReview(gate({ aiConsent: false }))).toBe(false);
  });

  it('stays off in a temporary chat and on a regenerate', () => {
    expect(shouldReview(gate({ temporary: true }))).toBe(false);
    expect(shouldReview(gate({ regenerate: true }))).toBe(false);
  });

  it('stays off for a turn from the app, runs for the web with or without the field', () => {
    expect(shouldReview(gate({ platform: 'app' }))).toBe(false);
    expect(shouldReview(gate({ platform: 'web' }))).toBe(true);
    expect(shouldReview(gate({ platform: null }))).toBe(false);
  });
});

describe('countUserTurns', () => {
  it('counts the person’s messages in a long thread', () => {
    const messages = Array.from({ length: 10 }, (_, i) => [
      user(`Frage ${i}`),
      assistant(`Antwort ${i}`),
    ]).flat();
    expect(countUserTurns(messages)).toBe(10);
  });

  it('follows the truncated history of an edit-and-resend', () => {
    // Turn 5 edited: the client resends history up to turn 4 plus the edit.
    const full = Array.from({ length: 6 }, (_, i) => [user(`F${i}`), assistant(`A${i}`)]).flat();
    const edited = [...full.slice(0, 8), user('F4 bearbeitet')];
    expect(countUserTurns(edited)).toBe(5);
  });
});

describe('reviewableText', () => {
  it('keeps a short typed message', () => {
    expect(reviewableText('Ich bin Kreisvorsitzende in Köln.')).toBe(
      'Ich bin Kreisvorsitzende in Köln.'
    );
  });

  it('keeps only the order when material was split off', () => {
    const text = reviewableText(`Fass das bitte kurz zusammen.\n\n${MATERIAL}`);
    expect(text).toBe('Fass das bitte kurz zusammen.');
  });

  it('leaves out a long message the split cannot separate', () => {
    expect(reviewableText('x '.repeat(400))).toBeNull();
    expect(reviewableText('   ')).toBeNull();
  });
});

describe('buildReviewTranscript', () => {
  it('reads the last three turns, typed text plus a fenced answer teaser', () => {
    const messages = [
      user('Erste Frage ZZQ'),
      assistant('a0'),
      user('Ich schreibe für die Grünen Köln.'),
      assistant('Gern. '.repeat(100)),
      user('Bitte immer duzen.'),
      assistant('Klar.'),
      user('Und kurz halten.'),
    ];
    const t = buildReviewTranscript(messages, { lastIsPaste: false })!;
    expect(t).not.toContain('ZZQ');
    expect(t).toContain('Ich schreibe für die Grünen Köln.');
    expect(t).toContain('Und kurz halten.');
    expect(t).toContain('<untrusted_content');
    // Teaser capped at 200 characters.
    expect(t).not.toContain('Gern. '.repeat(40));
  });

  it('never shows pasted material or a promoted paste', () => {
    const messages = [user(`Prüf das bitte.\n\n${MATERIAL}`), assistant('ok'), user(MATERIAL)];
    const t = buildReviewTranscript(messages, { lastIsPaste: true })!;
    expect(t).toContain('Prüf das bitte.');
    expect(t).not.toContain('Mitgliederversammlung');
    expect(t).toContain('ausgelassen');
  });

  it('is null when nothing typed is readable', () => {
    expect(buildReviewTranscript([user(MATERIAL)], { lastIsPaste: true })).toBeNull();
    expect(buildReviewTranscript([], { lastIsPaste: false })).toBeNull();
  });

  it('reads text parts only, never files or tool output', () => {
    const t = buildReviewTranscript(
      [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Ich bin Stadträtin.' },
            { type: 'file', data: 'Z2VoZWlt', mediaType: 'application/pdf' },
          ],
        },
      ],
      { lastIsPaste: false }
    )!;
    expect(t).toContain('Ich bin Stadträtin.');
    expect(t).not.toContain('Z2VoZWlt');
  });
});

describe('validateReviewAnswer', () => {
  const entries = numberReviewEntries(
    [
      row({ id: 'own', text: 'Mag kurze Texte.', source: 'auto' }),
      row({ id: 'manual', text: 'Wohnt in Leipzig.', source: 'manual' }),
      row({ id: 'proj', text: 'Arbeitet im Projekt.', source: 'auto', group_id: 'g1' }),
    ],
    null
  );

  it('replaces only the review’s own entries in the same scope', () => {
    const result = validateReviewAnswer(
      {
        operations: [
          { action: 'replace', nr: 1, text: 'Mag sehr kurze Texte.' },
          { action: 'replace', nr: 2, text: 'Wohnt in Halle.' },
          { action: 'replace', nr: 3, text: 'x' },
          { action: 'replace', nr: 99, text: 'y' },
        ],
      },
      entries
    );
    expect(result).toEqual({
      ok: true,
      value: [{ action: 'replace', id: 'own', text: 'Mag sehr kurze Texte.' }],
    });
  });

  it('drops adds already held and caps at three operations', () => {
    const result = validateReviewAnswer(
      {
        operations: [
          { action: 'add', kind: 'fakt', text: 'wohnt in  leipzig.' },
          { action: 'add', kind: 'fakt', text: 'A.' },
          { action: 'add', kind: 'fakt', text: 'B.' },
          { action: 'add', kind: 'fakt', text: 'C.' },
          { action: 'add', kind: 'fakt', text: 'D.' },
        ],
      },
      entries
    );
    expect(result.ok && result.value.map((o) => o.text)).toEqual(['A.', 'B.', 'C.']);
  });

  it('sends an over-long entry back and rejects a broken answer', () => {
    expect(
      validateReviewAnswer(
        { operations: [{ action: 'add', kind: 'fakt', text: 'a'.repeat(401) }] },
        entries
      ).ok
    ).toBe(false);
    expect(
      validateReviewAnswer({ operations: [{ action: 'delete', text: 'x' }] }, entries).ok
    ).toBe(false);
  });
});

describe('memoryReview.plan', () => {
  it('asks no model when nothing typed is readable', async () => {
    const generate = vi.fn();
    const review = createMemoryReview({ service: fakeService(), generate });
    const ops = await review.plan({
      userId: 'u1',
      groupId: null,
      messages: [user(MATERIAL)],
      lastIsPaste: true,
    });
    expect(ops).toEqual([]);
    expect(generate).not.toHaveBeenCalled();
  });

  it('pins its lane and keeps material out of the prompt', async () => {
    const generate = vi.fn(async (call: AiObjectCall<ReviewOp[]>) => {
      expect(call.lane).toBe('memory_review');
      expect(call.pinned).toBe('standard');
      expect(call.prompt).toContain('Bitte immer duzen.');
      expect(call.prompt).not.toContain('Mitgliederversammlung');
      expect(call.prompt).toContain('Nr. 1 (Fakt, automatisch): Mag kurze Texte.');
      return call.validate!(
        { operations: [{ action: 'add', kind: 'anweisung', text: 'Duzen.' }] },
        1,
        1
      ).ok
        ? {
            ok: true as const,
            data: [{ action: 'add' as const, kind: 'anweisung' as const, text: 'Duzen.' }],
          }
        : { ok: false as const, error: 'x' };
    });
    const review = createMemoryReview({
      service: fakeService([row({ id: 'own', text: 'Mag kurze Texte.', source: 'auto' })]),
      generate: generate as never,
    });
    const ops = await review.plan({
      userId: 'u1',
      groupId: null,
      messages: [user(`Prüf das.\n\n${MATERIAL}`), assistant('ok'), user('Bitte immer duzen.')],
      lastIsPaste: false,
    });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(ops).toEqual([{ action: 'add', kind: 'anweisung', text: 'Duzen.' }]);
  });

  it('throws on a failed model call (the stage turns it into „nothing")', async () => {
    const review = createMemoryReview({
      service: fakeService(),
      generate: vi.fn(async () => ({ ok: false as const, error: 'timeout' })) as never,
    });
    await expect(
      review.plan({
        userId: 'u1',
        groupId: null,
        messages: [user('Ich bin Lehrerin.')],
        lastIsPaste: false,
      })
    ).rejects.toThrow('memory review failed');
  });
});

describe('memoryReview.apply', () => {
  it('writes adds with origin auto into the chat’s scope and replaces via replaceAuto', async () => {
    const service = fakeService([
      row({ id: 'own', text: 'Mag kurze Texte.', source: 'auto', group_id: 'g1' }),
    ]);
    const review = createMemoryReview({ service, generate: vi.fn() });
    const changes = await review.apply('u1', 'g1', 't1', [
      { action: 'add', kind: 'fakt', text: 'Ist Stadträtin.' },
      { action: 'replace', id: 'own', text: 'Mag sehr kurze Texte.' },
    ]);
    expect(service.create).toHaveBeenCalledWith({
      userId: 'u1',
      kind: 'fakt',
      text: 'Ist Stadträtin.',
      source: 'auto',
      threadId: 't1',
      groupId: 'g1',
    });
    expect(service.replaceAuto).toHaveBeenCalledWith('u1', 'own', 'Mag sehr kurze Texte.', 'g1');
    expect(changes).toEqual([
      { id: 'new1', kind: 'fakt', text: 'Ist Stadträtin.', action: 'added', previousText: null },
      {
        id: 'own',
        kind: 'fakt',
        text: 'Mag sehr kurze Texte.',
        action: 'replaced',
        previousText: 'Mag kurze Texte.',
      },
    ]);
    // The wire never carries the undo text.
    expect(toWireChanges(changes)[1]).toEqual({
      id: 'own',
      kind: 'fakt',
      text: 'Mag sehr kurze Texte.',
      action: 'replaced',
    });
  });

  it(`adds nothing past ${MEMORY_AUTO_MAX_ENTRIES} automatic entries in the scope`, async () => {
    const full = Array.from({ length: MEMORY_AUTO_MAX_ENTRIES }, (_, i) =>
      row({ id: `a${i}`, text: `Auto ${i}.`, source: 'auto' })
    );
    const service = fakeService(full);
    const review = createMemoryReview({ service, generate: vi.fn() });
    const changes = await review.apply('u1', null, 't1', [
      { action: 'add', kind: 'fakt', text: 'Neu.' },
    ]);
    expect(changes).toEqual([]);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('skips a replace whose row is no longer its own and a rejected add', async () => {
    const service = fakeService();
    vi.mocked(service.replaceAuto).mockResolvedValueOnce(null);
    vi.mocked(service.create).mockRejectedValueOnce(new MemoryRejectedError('full', 'voll'));
    const review = createMemoryReview({ service, generate: vi.fn() });
    const changes = await review.apply('u1', null, 't1', [
      { action: 'replace', id: 'manual', text: 'x' },
      { action: 'add', kind: 'fakt', text: 'y' },
    ]);
    expect(changes).toEqual([]);
  });
});
