import { beforeEach, describe, expect, it, vi } from 'vitest';

const checkCanvasWriteAccess = vi.hoisted(() => vi.fn());
const getCurrentDeckState = vi.hoisted(() => vi.fn());
const getLatestCanvasVersionNumber = vi.hoisted(() => vi.fn());
const getCanvasVersion = vi.hoisted(() => vi.fn());
vi.mock('../../../services/canvas/canvasRepository.js', () => ({ checkCanvasWriteAccess }));
vi.mock('../../../services/canvas/canvasStateService.js', () => ({ getCurrentDeckState }));
vi.mock('../../../services/canvas/canvasVersionRepository.js', () => ({
  getCanvasVersion,
  getLatestCanvasVersionNumber,
}));

import { canvasCanFollowVariant } from './sharepicCanvasFollow.js';

const page = (headline: string, extra: Record<string, unknown> = {}) => ({
  configId: 'freeform',
  state: { elements: [{ id: 'h', text: headline, x: 10 }], ...extra },
});

/** The newest version holds `written`; the live document holds `live`. */
function canvas(written: unknown[], live: unknown[]) {
  getLatestCanvasVersionNumber.mockResolvedValue(1);
  getCanvasVersion.mockResolvedValue({ version: 1, state: { pages: written }, summary: null });
  getCurrentDeckState.mockResolvedValue({
    pages: live.map((p, i) => ({ id: `seed-${i}`, ...(p as object) })),
    source: 'yjs',
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  checkCanvasWriteAccess.mockResolvedValue({ kind: 'ok' });
});

describe('canvasCanFollowVariant', () => {
  it('follows while the live pages are the pages of the newest version', async () => {
    canvas([page('Bus für alle')], [page('Bus für alle')]);
    expect(await canvasCanFollowVariant('c1', 'u1')).toBe(true);
  });

  it('does not follow once the editor changed a page', async () => {
    canvas([page('Bus für alle')], [page('Bus für alle!')]);
    expect(await canvasCanFollowVariant('c1', 'u1')).toBe(false);
  });

  it('does not follow once the editor added a page', async () => {
    canvas([page('A')], [page('A'), page('B')]);
    expect(await canvasCanFollowVariant('c1', 'u1')).toBe(false);
  });

  it('ignores the photo description the chat wrote past the history', async () => {
    canvas([page('A')], [page('A', { currentImageAlt: 'Ein Bus' })]);
    expect(await canvasCanFollowVariant('c1', 'u1')).toBe(true);
  });

  it('does not follow a canvas the user may not write', async () => {
    checkCanvasWriteAccess.mockResolvedValue({ kind: 'forbidden' });
    canvas([page('A')], [page('A')]);
    expect(await canvasCanFollowVariant('c1', 'u1')).toBe(false);
  });

  it('counts an unreadable canvas as touched', async () => {
    getLatestCanvasVersionNumber.mockResolvedValue(1);
    getCanvasVersion.mockResolvedValue({ version: 1, state: { pages: [page('A')] } });
    getCurrentDeckState.mockRejectedValue(new Error('hocuspocus down'));
    expect(await canvasCanFollowVariant('c1', 'u1')).toBe(false);
  });

  it('counts a canvas without versions as touched', async () => {
    getLatestCanvasVersionNumber.mockResolvedValue(null);
    expect(await canvasCanFollowVariant('c1', 'u1')).toBe(false);
  });
});
