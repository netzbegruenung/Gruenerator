import { type Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  explainable: vi.fn(),
  mediaShare: vi.fn(),
  expired: vi.fn(),
  moderation: vi.fn(),
  videoShare: vi.fn(),
  template: vi.fn(),
  doc: vi.fn(),
  query: vi.fn(),
  poll: vi.fn(),
}));

vi.mock('../explainables/explainableRepository.js', () => ({
  getExplainableByShareToken: mocks.explainable,
}));
vi.mock('../../routes/share/shareServices.js', () => ({
  getSharedMediaService: async () => ({ getShareByToken: mocks.mediaShare }),
}));
vi.mock('../../routes/share/shareFileRouter.js', () => ({
  shareLinkExpired: mocks.expired,
  moderationAccess: mocks.moderation,
}));
vi.mock('../subtitler/shareService.js', () => ({
  getSubtitlerShareService: () => ({
    ensureInitialized: async () => {},
    getShareByToken: mocks.videoShare,
  }),
}));
vi.mock('../templates/sharedTemplateLoader.js', () => ({ loadSharedTemplate: mocks.template }));
vi.mock('./docPreview.js', () => ({ loadDocPreview: mocks.doc }));
vi.mock('../../database/services/PostgresService/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: mocks.query }),
}));

vi.mock('../schedulePolls/pollService.js', () => ({ openPoll: mocks.poll }));

const { PollError } = await import('../schedulePolls/pollError.js');
const { matchSharePage } = await import('./resolvers.js');

const req = {} as Request;
const UUID = '0b7c2f7e-3c1a-4a8e-9a53-2f6f1f0f9d11';
const TOKEN = 'a'.repeat(32);

async function preview(path: string) {
  const lookup = matchSharePage(path);
  if (!lookup) throw new Error(`${path} is not a share page`);
  return lookup(req);
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.expired.mockReturnValue(false);
  mocks.moderation.mockResolvedValue('open');
});

describe('matchSharePage', () => {
  it.each([
    '/',
    '/e',
    '/e/',
    `/e/${TOKEN}/extra`,
    '/office',
    '/office/not-a-uuid',
    `/chat/${UUID}`,
    `/boards/${UUID}`,
    '/share/../etc/passwd',
  ])('does not treat %s as a share page', (path) => {
    expect(matchSharePage(path)).toBeNull();
  });
});

describe('explainable', () => {
  const row = (share_mode: string) => ({
    user_id: 'owner',
    share_mode,
    deleted_at: null,
    title: 'Wärmepumpe',
    content: {
      summary: 'Kurz erklärt.',
      sections: [{ image: { status: 'failed' } }, { image: { status: 'done' } }],
    },
  });

  it('shows title, summary and the first drawn image of a public one', async () => {
    mocks.explainable.mockResolvedValue(row('public'));
    expect(await preview(`/e/${TOKEN}`)).toEqual({
      title: 'Wärmepumpe',
      description: 'Kurz erklärt.',
      image: `/api/explainables/shared/${TOKEN}/images/1`,
    });
  });

  it.each(['authenticated', 'private'])('shows nothing for a %s one', async (mode) => {
    mocks.explainable.mockResolvedValue(row(mode));
    expect(await preview(`/e/${TOKEN}`)).toBeNull();
  });

  it('shows nothing for a deleted or unknown one', async () => {
    mocks.explainable.mockResolvedValue({ ...row('public'), deleted_at: new Date() });
    expect(await preview(`/e/${TOKEN}`)).toBeNull();
    mocks.explainable.mockResolvedValue(null);
    expect(await preview(`/e/${TOKEN}`)).toBeNull();
  });
});

describe('shared media', () => {
  const share = { title: 'Sharepic Klima', media_type: 'image', thumbnail_path: 't.jpg' };

  it('uses the image itself for an image share', async () => {
    mocks.mediaShare.mockResolvedValue(share);
    expect(await preview(`/share/${TOKEN}`)).toMatchObject({
      title: 'Sharepic Klima',
      image: `/api/share/${TOKEN}/preview?w=1200`,
    });
  });

  it('uses the thumbnail for a video and names an untitled share by its kind', async () => {
    mocks.mediaShare.mockResolvedValue({ ...share, title: null, media_type: 'video' });
    expect(await preview(`/share/${TOKEN}`)).toMatchObject({
      title: 'Geteiltes Video',
      image: `/api/share/${TOKEN}/thumbnail`,
    });
  });

  it('does not use a file name as headline', async () => {
    mocks.mediaShare.mockResolvedValue({ ...share, title: 'sharepic-thumbnail-6ee0.png' });
    expect(await preview(`/share/${TOKEN}`)).toMatchObject({ title: 'Geteiltes Bild' });
  });

  it('shows nothing for a password-protected transfer', async () => {
    mocks.mediaShare.mockResolvedValue({
      title: 'Wahlkampfunterlagen',
      media_type: 'transfer',
      thumbnail_path: null,
      password_hash: 'salt:hash',
    });
    expect(await preview(`/share/${TOKEN}`)).toBeNull();
  });

  it('shows nothing for an expired, blocked or unknown share', async () => {
    mocks.mediaShare.mockResolvedValue(share);
    mocks.expired.mockReturnValue(true);
    expect(await preview(`/share/${TOKEN}`)).toBeNull();

    mocks.expired.mockReturnValue(false);
    mocks.moderation.mockResolvedValue('blocked');
    expect(await preview(`/share/${TOKEN}`)).toBeNull();

    mocks.moderation.mockResolvedValue('open');
    mocks.mediaShare.mockResolvedValue(null);
    expect(await preview(`/share/${TOKEN}`)).toBeNull();
  });
});

describe('subtitler video', () => {
  it('shows nothing once the link expired', async () => {
    mocks.videoShare.mockResolvedValue({ title: 'Rede', expired: true, thumbnail_path: 't.jpg' });
    expect(await preview(`/subtitler/share/${TOKEN}`)).toBeNull();
  });

  it('shows title and thumbnail while it is live', async () => {
    mocks.videoShare.mockResolvedValue({ title: 'Rede', expired: false, thumbnail_path: 't.jpg' });
    expect(await preview(`/subtitler/share/${TOKEN}`)).toMatchObject({
      title: 'Rede',
      image: `/api/subtitler/share/${TOKEN}/thumbnail`,
    });
  });
});

describe('board, Vorlage and document', () => {
  it('asks for the board as a visitor would and shows nothing without a row', async () => {
    mocks.query.mockResolvedValue([]);
    expect(await preview(`/boards/public/${UUID}`)).toBeNull();
    expect(mocks.query.mock.calls[0][0]).toMatch(/share_mode != 'private' OR cd\.is_public = true/);
    expect(mocks.query.mock.calls[0][0]).toMatch(/is_deleted = false/);

    mocks.query.mockResolvedValue([{ title: 'Wahlkampf' }]);
    expect(await preview(`/boards/public/${UUID}`)).toMatchObject({ title: 'Wahlkampf' });
  });

  it('loads the Vorlage for nobody signed in and hides a login-only one', async () => {
    mocks.template.mockResolvedValue({ kind: 'needs_login' });
    expect(await preview(`/vorlagen/v/${UUID}`)).toBeNull();
    expect(mocks.template).toHaveBeenCalledWith(UUID, null);

    mocks.template.mockResolvedValue({
      kind: 'ok',
      data: { title: 'Plakat', description: null, preview_image_url: '/api/share/x/download' },
    });
    // /download asks for a session; /preview serves the same share to anyone.
    expect(await preview(`/vorlagen/v/${UUID}`)).toEqual({
      title: 'Plakat',
      description: 'Vorlage im Grünerator',
      image: '/api/share/x/preview?w=1200',
    });
  });

  it('serves /office and the legacy /docs path from the document loader', async () => {
    mocks.doc.mockResolvedValue({ title: 'Antrag', description: 'Text' });
    for (const path of [`/office/${UUID}`, `/docs/${UUID}`])
      expect(await preview(path)).toEqual({ title: 'Antrag', description: 'Text', image: null });
    mocks.doc.mockResolvedValue(null);
    expect(await preview(`/office/${UUID}`)).toBeNull();
  });
});

describe('Terminumfrage', () => {
  it('shows the title only of a poll that guests may open', async () => {
    mocks.poll.mockResolvedValue({ title: 'Vorstand im Januar' });
    expect(await preview(`/termine/${TOKEN}`)).toMatchObject({ title: 'Vorstand im Januar' });
    expect(mocks.poll).toHaveBeenCalledWith(TOKEN, { userId: null, guestSecret: null });

    for (const code of ['LOGIN_REQUIRED', 'NOT_FOUND'] as const) {
      mocks.poll.mockRejectedValue(new PollError(code));
      expect(await preview(`/termine/${TOKEN}`)).toBeNull();
    }
    expect(matchSharePage(`/termine/${TOKEN}/bearbeiten`)).toBeNull();
  });
});
