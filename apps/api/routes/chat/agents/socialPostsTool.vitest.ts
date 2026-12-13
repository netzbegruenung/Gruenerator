/**
 * `social_posts_lesen` mit `eigene: true`: liest die importierten eigenen Posts
 * der angemeldeten Person statt der Partei-Posts und sagt, wo der Import geht,
 * wenn noch nichts da ist.
 */
import { describe, expect, it, vi } from 'vitest';

const readOwnSocialOverview = vi.fn();
const readOwnSocialPosts = vi.fn();
const readSocialPosts = vi.fn();

vi.mock('../../../services/friends/ownSocialPosts.js', () => ({
  readOwnSocialOverview,
  readOwnSocialPosts,
}));
vi.mock('../../../services/friends/socialPosts.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readSocialPosts,
}));

const { makeSocialPostsTool } = await import('./socialPostsTool.js');

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { SourceRegistry } from '../services/agenticLoop/sourceRegistry.js';

const registered: unknown[] = [];
const sourceRegistry = {
  register: (results: unknown[]) => {
    registered.push(...results);
    return '[1] Quelle';
  },
} as unknown as SourceRegistry;

function run(input: Record<string, unknown>, userId: string | null = 'user-1') {
  const state = {
    userLocale: 'de-DE',
    agentConfig: userId ? { userId } : null,
  } as unknown as ChatGraphState;
  const t = makeSocialPostsTool({ state, sourceRegistry });
  return (t.execute as (i: unknown, o: unknown) => Promise<Record<string, unknown>>)(input, {
    toolCallId: 't',
    messages: [],
  });
}

describe('social_posts_lesen eigene', () => {
  it('reads the own imported posts with an overview, not the party posts', async () => {
    readOwnSocialOverview.mockResolvedValueOnce({
      total: 2,
      oldest: '2026-03-01T10:00:00.000Z',
      newest: '2026-04-01T10:00:00.000Z',
      byKind: { post: 1, reel: 1 },
      byMonth: [{ month: '2026-04', count: 1 }],
      insights: [
        { file: 'profiles_reached', entries: [{ label: 'Erreichte Konten', value: '9' }] },
      ],
    });
    readOwnSocialPosts.mockResolvedValueOnce([
      {
        platform: 'instagram',
        kind: 'reel',
        caption: 'Verkehrswende jetzt',
        mediaCount: 1,
        publishedAt: '2026-04-01T10:00:00.000Z',
      },
    ]);

    const result = await run({ eigene: true });

    expect(readSocialPosts).not.toHaveBeenCalled();
    expect(readOwnSocialPosts).toHaveBeenCalledWith('user-1', {
      since: null,
      until: null,
      limit: 15,
    });
    expect(result).toMatchObject({
      resultCount: 1,
      ueberblick: {
        posts_gesamt: 2,
        je_art: { post: 1, reel: 1 },
        kennzahlen: [{ datei: 'profiles_reached' }],
      },
      results: [{ datum: '2026-04-01', art: 'Reel', text: 'Verkehrswende jetzt' }],
    });
    expect(registered).toContainEqual(
      expect.objectContaining({ title: 'Dein Instagram · Reel · 2026-04-01' })
    );
  });

  it('points to the import when nothing was imported yet', async () => {
    readOwnSocialOverview.mockResolvedValueOnce(null);
    readOwnSocialPosts.mockResolvedValueOnce([]);
    const result = await run({ eigene: true, von: '2026-01-01', bis: '2026-01-31' });
    expect(readOwnSocialPosts).toHaveBeenLastCalledWith('user-1', {
      since: '2026-01-01',
      until: '2026-02-01',
      limit: 15,
    });
    expect(result.resultCount).toBe(0);
    expect(String(result.hinweis)).toContain('Instagram-Export');
  });

  it('refuses without a signed-in person', async () => {
    const result = await run({ eigene: true }, null);
    expect(result).toMatchObject({ resultCount: 0, fehlerArt: 'nicht_verfuegbar' });
  });
});
