import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  checkCanvasWriteAccess,
  getLatestCanvasVersionNumber,
  getCanvasVersion,
  getCurrentCanvasState,
  getCurrentDeckState,
  applyCanvasStatePatch,
  applyDeckChanges,
} = vi.hoisted(() => ({
  checkCanvasWriteAccess: vi.fn(),
  getLatestCanvasVersionNumber: vi.fn(),
  getCanvasVersion: vi.fn(),
  getCurrentCanvasState: vi.fn(),
  getCurrentDeckState: vi.fn(),
  applyCanvasStatePatch: vi.fn(),
  applyDeckChanges: vi.fn(),
}));

vi.mock('../../../services/canvas/canvasRepository.js', () => ({ checkCanvasWriteAccess }));
vi.mock('../../../services/canvas/canvasVersionRepository.js', () => ({
  getLatestCanvasVersionNumber,
  getCanvasVersion,
}));
vi.mock('../../../services/canvas/canvasStateService.js', () => ({
  getCurrentCanvasState,
  getCurrentDeckState,
  applyCanvasStatePatch,
  applyDeckChanges,
}));

import { bridgeConfirmedAltToCanvas } from './sharepicAltBridge.js';

const TEXT = 'Eine Radfahrerin auf einem neuen Radweg';
const PHOTO = '/api/share/rad/download';
const single = (version: number, slide = 0) =>
  bridgeConfirmedAltToCanvas({
    canvasId: 'c1',
    canvasType: 'dreizeilen',
    userId: 'u1',
    version,
    slide,
    text: TEXT,
  });

beforeEach(() => {
  vi.clearAllMocks();
  checkCanvasWriteAccess.mockResolvedValue({ kind: 'ok' });
  getLatestCanvasVersionNumber.mockResolvedValue(1);
  getCanvasVersion.mockResolvedValue({ version: 1, state: { currentImageSrc: PHOTO } });
  getCurrentCanvasState.mockResolvedValue({ state: { currentImageSrc: PHOTO, line1: 'Rad' } });
});

describe('bridgeConfirmedAltToCanvas (#6405)', () => {
  it('writes the text confirmed on the image as generated (chat version 0 = mint)', async () => {
    expect(await single(0)).toBe('written');
    expect(getCanvasVersion).toHaveBeenCalledWith('c1', 1);
    expect(applyCanvasStatePatch).toHaveBeenCalledWith(
      'c1',
      { currentImageAlt: TEXT },
      expect.objectContaining({ seedState: expect.objectContaining({ currentImageAlt: TEXT }) })
    );
  });

  it('writes the text confirmed for the head version', async () => {
    getLatestCanvasVersionNumber.mockResolvedValue(3);
    getCanvasVersion.mockResolvedValue({ version: 3, state: { currentImageSrc: PHOTO } });
    expect(await single(3)).toBe('written');
  });

  it('drops a text confirmed for an older version', async () => {
    getLatestCanvasVersionNumber.mockResolvedValue(2);
    expect(await single(0)).toBe('stale');
    expect(await single(1)).toBe('stale');
    expect(applyCanvasStatePatch).not.toHaveBeenCalled();
  });

  // A studio edit makes no version: the head is the same, the photo is not.
  it('drops the text when the page shows another photo than the version', async () => {
    getCurrentCanvasState.mockResolvedValue({ state: { currentImageSrc: '/anderes.jpg' } });
    expect(await single(0)).toBe('stale');
    expect(applyCanvasStatePatch).not.toHaveBeenCalled();
  });

  it('writes nothing to a page without a background photo', async () => {
    getCanvasVersion.mockResolvedValue({ version: 1, state: { currentImageSrc: '' } });
    expect(await single(0)).toBe('no_photo');
    expect(applyCanvasStatePatch).not.toHaveBeenCalled();
  });

  it('writes nothing to a canvas the person may not write', async () => {
    checkCanvasWriteAccess.mockResolvedValue({ kind: 'forbidden' });
    expect(await single(0)).toBe('not_writable');
    expect(applyCanvasStatePatch).not.toHaveBeenCalled();
  });

  it('writes the text of a carousel slide onto that page only', async () => {
    const pages = [
      { id: 'p0', configId: 'slider', state: { currentImageSrc: '/eins.jpg' } },
      { id: 'p1', configId: 'slider', state: { currentImageSrc: PHOTO } },
    ];
    getCanvasVersion.mockResolvedValue({ version: 1, state: { pages } });
    getCurrentDeckState.mockResolvedValue({ pages });

    const outcome = await bridgeConfirmedAltToCanvas({
      canvasId: 'c1',
      canvasType: 'slider',
      userId: 'u1',
      version: 0,
      slide: 1,
      text: TEXT,
    });

    expect(outcome).toBe('written');
    const changes = applyDeckChanges.mock.calls[0]![1];
    expect(changes.pagePatches).toEqual([
      { pageId: 'p1', patch: { currentImageAlt: TEXT }, base: {} },
    ]);
    expect(changes.newPages[0].state).not.toHaveProperty('currentImageAlt');
    expect(changes.newPages[1].state.currentImageAlt).toBe(TEXT);
  });
});
