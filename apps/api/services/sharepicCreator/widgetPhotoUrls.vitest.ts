import { type SharepicSpec } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/mcpServer.js', () => ({ APP_BASE_URL: 'https://gruenerator.test' }));
vi.mock('./catalog.js', () => ({
  stockPhotoFile: (f: string) => (f === 'wald.jpg' ? `/stock/${f}` : null),
  liveStockPhoto: vi.fn(async (f: string) =>
    f === 'unsplash-abc.jpg' ? { url: 'https://images.unsplash.com/photo-abc?q=80' } : null
  ),
}));

process.env.MEDIA_URL_SIGNING_SECRET = 'test-secret';

const { photoRefs, widgetPhotoUrls } = await import('./widgetPhotoUrls.js');
const { resolveThumbnailSource } = await import('../media/thumbnailResolvers.js');

const spec = {
  format: '4:5',
  slides: [
    {
      background: { kind: 'foto', filename: 'wald.jpg' },
      items: [{ type: 'headline', lines: ['Hallo'] }],
    },
    { background: { kind: 'foto', filename: 'unsplash-abc.jpg' }, items: [] },
    { background: { kind: 'szene', filename: 'ki:abcdefghijklmnop1234' }, items: [] },
    { background: { kind: 'foto', filename: 'vorlage:person-1.jpg' }, items: [] },
    { background: { kind: 'foto', filename: 'unbekannt.jpg' }, items: [] },
  ],
} as unknown as SharepicSpec;

describe('widgetPhotoUrls', () => {
  beforeEach(() => vi.clearAllMocks());

  it('collects every photo ref and no plain text', () => {
    expect(photoRefs(spec).sort()).toEqual(
      [
        'ki:abcdefghijklmnop1234',
        'unbekannt.jpg',
        'unsplash-abc.jpg',
        'vorlage:person-1.jpg',
        'wald.jpg',
      ].sort()
    );
  });

  it('signs our own photos, keeps Unsplash public and drops the unknown', async () => {
    const urls = await widgetPhotoUrls(spec);
    const id = (ref: string) => Buffer.from(ref).toString('base64url');
    expect(urls['wald.jpg']).toMatch(
      new RegExp(
        `^https://gruenerator\\.test/api/thumbs/sharepic-photo/${id('wald.jpg')}/1\\?sig=.+&w=1200$`
      )
    );
    expect(urls['vorlage:person-1.jpg']).toContain(
      `/api/thumbs/sharepic-photo/${id('vorlage:person-1.jpg')}/`
    );
    expect(urls['ki:abcdefghijklmnop1234']).toContain(
      '/api/thumbs/media/abcdefghijklmnop1234/1?sig='
    );
    expect(urls['unsplash-abc.jpg']).toBe('https://images.unsplash.com/photo-abc?q=80&w=1200');
    expect(urls).not.toHaveProperty('unbekannt.jpg');
  });
});

describe('sharepic-photo resolver', () => {
  const id = (ref: string) => Buffer.from(ref).toString('base64url');

  it('serves a catalogue stock file', async () => {
    await expect(resolveThumbnailSource('sharepic-photo', id('wald.jpg'))).resolves.toEqual({
      ok: true,
      sourcePath: '/stock/wald.jpg',
      contentType: 'image/jpeg',
    });
  });

  it('refuses paths and files outside the catalogues', async () => {
    for (const ref of ['../../etc/passwd', 'unbekannt.jpg', 'vorlage:../x.jpg']) {
      await expect(resolveThumbnailSource('sharepic-photo', id(ref))).resolves.toEqual({
        ok: false,
        reason: 'not_found',
      });
    }
  });
});
