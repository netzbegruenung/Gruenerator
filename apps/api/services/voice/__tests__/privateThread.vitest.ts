/** A lookup in a call that read private content marks the call's thread before it answers. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const markTaskThreadPrivate = vi.hoisted(() => vi.fn());
const reads = vi.hoisted(() => ({ private: true }));

vi.mock('../../recurringTasks/recurringTaskThread.js', () => ({ markTaskThreadPrivate }));
vi.mock('../../../agents/langgraph/ChatGraph/index.js', () => ({
  initializeChatState: async () => ({ agentConfig: {} }),
}));
vi.mock('../../../routes/chat/agents/toolCatalog.js', () => ({
  artifactTool: vi.fn(),
  buildChatToolCatalog: ({ loop }: { loop: { state: { privateContent?: boolean } } }) => ({
    tools: {
      search_threads: {
        inputSchema: z.object({}),
        execute: async () => {
          if (reads.private) loop.state.privateContent = true;
          return { ergebnis: 'Kalenderinhalt' };
        },
      },
    },
  }),
}));
vi.mock('../../../routes/chat/agents/searchTools.js', () => ({ collectionsForLocale: () => [] }));
vi.mock('../../../routes/chat/services/postResponseService.js', () => ({
  persistAssistantResponse: vi.fn(),
}));
vi.mock('../../notebook/NotebookQAService.js', () => ({ notebookQAService: {} }));
vi.mock('../../notebook/notebookToolSearch.js', () => ({ runNotebookSearch: vi.fn() }));

const { runVoicePortTool } = await import('../voicePort.js');

const thread = { id: 't1', req: {} as never, history: [] };
const run = () => runVoicePortTool('u1', 'de-DE', 'search_threads', {}, { thread });

beforeEach(() => {
  markTaskThreadPrivate.mockReset().mockResolvedValue(undefined);
  reads.private = true;
});

describe('runVoicePortTool', () => {
  it('marks the voice thread', async () => {
    expect((await run()).text).toContain('Kalenderinhalt');
    expect(markTaskThreadPrivate).toHaveBeenCalledWith('t1');
  });

  it('keeps the result back when the thread cannot be marked', async () => {
    markTaskThreadPrivate.mockRejectedValue(new Error('db'));
    const result = await run();
    expect(result.isError).toBe(true);
    expect(result.text).not.toContain('Kalenderinhalt');
  });

  it('leaves the thread alone after an ordinary lookup', async () => {
    reads.private = false;
    await run();
    expect(markTaskThreadPrivate).not.toHaveBeenCalled();
  });
});
