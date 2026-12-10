import { beforeEach, describe, expect, it, vi } from 'vitest';

const createSeededCanvas = vi.fn(async () => 'canvas-1');
const uploadMediaFile = vi.fn(async () => ({ shareToken: 'tok123' }));
const updateCanvas = vi.fn(async () => ({ kind: 'ok' }));

vi.mock('../../routes/chat/services/sharepicEditService.js', () => ({ createSeededCanvas }));
vi.mock('../sharedMediaService.js', () => ({
  getSharedMediaService: () => ({ uploadMediaFile }),
}));
vi.mock('../canvas/canvasRepository.js', () => ({ updateCanvas }));

const { saveWidgetSharepic, SharepicSaveRejected, WIDGET_THUMBNAIL_MAX_BYTES } =
  await import('./saveWidgetSharepic.js');

const jpeg = `data:image/jpeg;base64,${Buffer.from('fake-jpeg').toString('base64')}`;
const body = {
  canvasType: 'freeform' as const,
  initialProps: { pages: [{ id: 'seed-0' }] },
  format: '4:5',
  title: 'Klimaschutz jetzt',
  thumbnail: jpeg,
};

describe('saveWidgetSharepic', () => {
  beforeEach(() => vi.clearAllMocks());

  it('mints an unbound canvas and sets its thumbnail', async () => {
    await expect(saveWidgetSharepic('user-1', body)).resolves.toEqual({
      canvasId: 'canvas-1',
      studioUrl: '/studio/canvas/canvas-1',
    });
    expect(createSeededCanvas).toHaveBeenCalledWith({
      userId: 'user-1',
      canvasType: 'freeform',
      initialProps: body.initialProps,
      format: '4:5',
      title: 'Klimaschutz jetzt',
      summary: 'Über MCP erstellt',
    });
    expect(uploadMediaFile).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ mimeType: 'image/jpeg', uploadSource: 'canvas-thumbnail' })
    );
    expect(updateCanvas).toHaveBeenCalledWith('canvas-1', 'user-1', {
      thumbnail_url: '/api/share/tok123/download',
    });
  });

  it('refuses an unknown template before touching the database', async () => {
    await expect(
      saveWidgetSharepic('user-1', { ...body, canvasType: 'nope' as 'freeform' })
    ).rejects.toBeInstanceOf(SharepicSaveRejected);
    expect(createSeededCanvas).not.toHaveBeenCalled();
  });

  it.each([
    ['not an image', 'data:text/html;base64,PGgxPg=='],
    [
      'too large',
      `data:image/png;base64,${Buffer.alloc(WIDGET_THUMBNAIL_MAX_BYTES + 1).toString('base64')}`,
    ],
    ['empty', 'data:image/png;base64,'],
  ])('refuses a thumbnail that is %s', async (_label, thumbnail) => {
    await expect(saveWidgetSharepic('user-1', { ...body, thumbnail })).rejects.toBeInstanceOf(
      SharepicSaveRejected
    );
    expect(createSeededCanvas).not.toHaveBeenCalled();
  });

  it('keeps the canvas when the thumbnail upload fails', async () => {
    uploadMediaFile.mockRejectedValueOnce(new Error('disk full'));
    await expect(saveWidgetSharepic('user-1', body)).resolves.toMatchObject({
      canvasId: 'canvas-1',
    });
    expect(updateCanvas).not.toHaveBeenCalled();
  });
});
