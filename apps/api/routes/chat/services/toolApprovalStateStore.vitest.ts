import { describe, expect, it, vi } from 'vitest';

import { type StoredApprovalState } from './toolApprovalStateStore.js';

const saved = new Map<string, string>();
vi.mock('../../../utils/redis/client.js', () => ({
  default: {
    setEx: vi.fn(async (k: string, _ttl: number, v: string) => {
      saved.set(k, v);
      return 'OK';
    }),
    get: vi.fn(async (k: string) => saved.get(k) ?? null),
  },
}));

const { toolApprovalStateStore } = await import('./toolApprovalStateStore.js');

/**
 * Since image turns can reach the loop (#3841), a paused loop turn can carry
 * several MB of photos for 24 h. The bytes are kept once, in the request
 * context, and put back on read — the resumed loop needs them to mount
 * `bild_ansehen`.
 */
describe('suspended turn store — image bytes', () => {
  it('stores the image bytes once and restores them into the state', async () => {
    const image = { name: 'plakat.png', type: 'image/png', data: 'X'.repeat(1000) };
    const data = {
      approvalTurnId: 't1',
      calls: [],
      priorSteps: [],
      partialText: '',
      pausedMessageId: null,
      classifiedState: { intent: 'produktion', imageAttachments: [image] },
      requestContext: { imageAttachments: [image], processedMeta: [] },
    } as unknown as Omit<StoredApprovalState, 'createdAt'>;

    expect(await toolApprovalStateStore.store('thread-1', data)).toBe(true);
    const raw = [...saved.values()][0] ?? '';
    expect(raw.split('X'.repeat(1000)).length - 1).toBe(1);

    const back = await toolApprovalStateStore.get('thread-1');
    expect(back?.classifiedState.imageAttachments).toEqual([image]);
  });
});

/**
 * #6174, live 01.12.2026: the table texts are dropped from the stored state; a
 * resumed loop without them no longer saw that the PDF had a derived CSV and
 * put the PDF's table rows back as a source.
 */
describe('suspended turn store — table texts', () => {
  it("restores this turn's tables from processedMeta, the derived CSV included", async () => {
    const csv = {
      name: 'Umfrage (Tabelle).csv',
      mimeType: 'text/csv',
      sizeBytes: 9,
      isImage: false,
      extractedText: 'ID\n1\n',
    };
    const pdf = { ...csv, name: 'Umfrage.pdf', mimeType: 'application/pdf', extractedText: 'x' };
    const data = {
      approvalTurnId: 't2',
      calls: [],
      priorSteps: [],
      partialText: '',
      pausedMessageId: null,
      classifiedState: {
        intent: 'agentic',
        turnTabularTexts: [{ name: csv.name, text: 'ID\n1\n' }],
      },
      requestContext: { processedMeta: [pdf, csv] },
    } as unknown as Omit<StoredApprovalState, 'createdAt'>;

    expect(await toolApprovalStateStore.store('thread-2', data)).toBe(true);
    const back = await toolApprovalStateStore.get('thread-2');
    expect(back?.classifiedState.turnTabularTexts).toEqual([
      { name: csv.name, text: 'ID\n1\n', mimeType: 'text/csv' },
    ]);
  });
});
