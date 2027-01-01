import { MEMORY_IMPORT_TEXT_MAX_CHARS } from '@gruenerator/contracts';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: vi.fn(),
}));

import { buildChatHistoryMaterial, type TypedMessageRow } from './chatHistorySource.js';

let clock = 0;
const row = (threadId: string, content: string | null): TypedMessageRow => ({
  thread_id: threadId,
  content,
  created_at: new Date(1_800_000_000_000 - clock++ * 1000),
});

/** A sentence of exactly `n` characters that `reviewableText` keeps. */
const sentence = (n: number, seed: string): string =>
  `${seed} ${'a'.repeat(Math.max(n - seed.length - 2, 0))}.`.slice(0, n);

describe('buildChatHistoryMaterial', () => {
  it('keeps typed text and drops pasted or over-long messages', () => {
    const m = buildChatHistoryMaterial([
      row('a', 'Ich bin Sprecherin im KV Bonn.'),
      row('a', 'x'.repeat(601)),
    ]);
    expect(m.text).toBe('Nachricht der Person:\nIch bin Sprecherin im KV Bonn.');
    expect(m.threadsRead).toBe(1);
  });

  it('returns null text when nothing is readable', () => {
    expect(buildChatHistoryMaterial([row('a', ''), row('b', null)])).toEqual({
      text: null,
      threadsRead: 0,
    });
  });

  it('drops a repeated message', () => {
    const m = buildChatHistoryMaterial([
      row('a', 'Duz mich bitte immer.'),
      row('b', 'duz mich   bitte immer.'),
    ]);
    expect(m.text).toBe('Nachricht der Person:\nDuz mich bitte immer.');
    expect(m.threadsRead).toBe(1);
  });

  it('caps one thread at 2000 chars so other threads are read', () => {
    const rows = [
      ...[1, 2, 3, 4, 5].map((i) => row('a', sentence(500, `Satz${i}`))),
      row('b', sentence(100, 'Andere')),
    ];
    const m = buildChatHistoryMaterial(rows);
    const blocks = m.text!.split('\n\n---\n\n');
    expect(blocks.filter((b) => b.includes('Satz'))).toHaveLength(4);
    expect(m.text).toContain('Andere');
    expect(m.threadsRead).toBe(2);
  });

  it('stops at the total cap', () => {
    const rows = Array.from({ length: 60 }, (_, i) => row(`t${i}`, sentence(500, `Chat${i}`)));
    const m = buildChatHistoryMaterial(rows);
    expect(m.text!.length).toBeLessThanOrEqual(MEMORY_IMPORT_TEXT_MAX_CHARS);
    expect(m.threadsRead).toBeLessThan(60);
    expect(m.text).toContain('Chat0 ');
  });

  it('counts only threads that contributed', () => {
    const m = buildChatHistoryMaterial([row('a', 'Ich wohne in Wien.'), row('b', 'y'.repeat(900))]);
    expect(m.threadsRead).toBe(1);
  });
});
