import { describe, expect, it, vi } from 'vitest';

import { makeMediaTool } from '../chat/agents/personalDataTools.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { McpServer } from '@modelcontextprotocol/server';

const searchReels = vi.fn<(...a: unknown[]) => unknown>();
const getReelTranscript = vi.fn<(...a: unknown[]) => unknown>();

vi.mock('../../services/subtitler/reelSearch.js', () => ({
  searchReels: (...a: unknown[]) => searchReels(...a),
  getReelTranscript: (...a: unknown[]) => getReelTranscript(...a),
  reelUrl: (id: string) => `/studio/video?project=${id}`,
}));

vi.mock('../workplace/recentActivityController.js', () => ({ aggregateRecentActivity: vi.fn() }));
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: vi.fn() }),
}));

vi.mock('../../services/canvas/canvasContext.js', () => ({}));
vi.mock('../../services/canvas/canvasRepository.js', () => ({}));

type Handler = (args: Record<string, unknown>) => Promise<{
  content: Array<{ text: string }>;
  isError?: boolean;
}>;

function register(): Handler {
  let handler: Handler | null = null;
  const server = {
    registerTool: (_n: string, _c: unknown, h: Handler) => {
      handler = h;
    },
  } as unknown as McpServer;
  registerAiTool(server, 'media', makeMediaTool(makeMcpPersonalCtx('u1', 'de-DE')), {
    title: 'Eigene Medien lesen',
    actions: ['list', 'search', 'transcript'],
    readOnly: true,
  });
  return handler!;
}

describe('mcp media search/transcript', () => {
  it('search passes the term and maps rows', async () => {
    searchReels.mockResolvedValue([
      {
        id: 'r1',
        title: 'Windkraft',
        url: '/studio/video?project=r1',
        snippet: '[0:01] Wind',
        matchedTranscript: true,
      },
    ]);
    const out = await register()({ action: 'search', query: 'Wind', limit: 5 });
    expect(searchReels).toHaveBeenCalledWith('u1', 'Wind', 5);
    expect(out.content[0].text).toContain('Windkraft');
  });

  it('transcript of a foreign or missing reel is not found', async () => {
    getReelTranscript.mockResolvedValue(null);
    const out = await register()({ action: 'transcript', ref: 'reel:x' });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain('nicht gefunden');
  });

  it('transcript returns the text for an owned reel', async () => {
    getReelTranscript.mockResolvedValue({ title: 'T', transcript: 'Hallo Welt', segmentCount: 1 });
    const out = await register()({ action: 'transcript', ref: 'reel:x' });
    expect(out.content[0].text).toContain('Hallo Welt');
  });
});
