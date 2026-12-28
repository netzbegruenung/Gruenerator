import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  precheck: vi.fn(),
  create: vi.fn(),
  generate: vi.fn(),
  query: vi.fn(),
  upload: vi.fn(),
  attachments: vi.fn(),
  imageData: vi.fn(),
}));

vi.mock('../../../services/sites/siteService.js', () => ({
  precheckSiteCreate: m.precheck,
  createSiteFor: m.create,
}));
vi.mock('../../../services/sites/generation/runSiteGeneration.js', () => ({
  runSiteGeneration: m.generate,
  pickImage: vi.fn(),
}));
vi.mock('../../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query: m.query }),
}));
vi.mock('../../../services/sharedMediaService.js', () => ({
  getSharedMediaService: () => ({ uploadMediaFile: m.upload }),
}));
vi.mock('../services/attachmentPersistenceService.js', () => ({
  getThreadAttachments: m.attachments,
  getThreadImageData: m.imageData,
}));
vi.mock('./siteTools.js', () => ({ editorPath: (s: string) => `/sites/${s}` }));
vi.mock('./personalDataTools.js', () => ({
  NO_SESSION: 'no session',
  groundNote: vi.fn(),
  refuseForbiddenAction: () => null,
  requireUserId: () => 'u1',
}));

const { makeSiteCreateTool } = await import('./siteCreateTool.js');

const CONTENT = {
  hero: { heading: 'Kim Muster', text: 'Für Musterstadt' },
  about: { title: 'Über mich', content: 'Ich bin Kim.' },
  hero_image: { imageUrl: '', title: 'Los', subtitle: 'Gemeinsam' },
  themes: [],
  actions: [],
  contact: { title: 'Kontakt', email: '' },
};

const TAKEN = { ok: false, code: 'taken', message: 'Diese Adresse ist bereits vergeben' };

const run = (
  args: Record<string, unknown>,
  { state = {}, signal }: { state?: Record<string, unknown>; signal?: AbortSignal } = {}
) => {
  const tool = makeSiteCreateTool({
    state: { userLocale: 'de-DE', messages: [], ...state },
    threadId: 't1',
    sourceRegistry: {},
  } as never);
  return (tool.execute as (a: unknown, o: unknown) => Promise<Record<string, unknown>>)(
    { beschreibung: 'Kim, Kandidatur in Musterstadt, Radwege', adresse: 'kim', ...args },
    { toolCallId: 't', messages: [], abortSignal: signal }
  );
};

const created = () => m.create.mock.calls[0]?.[1] as Record<string, unknown>;

const photo = { name: 'kim.jpg', type: 'image/jpeg', data: Buffer.from('jpg').toString('base64') };

beforeEach(() => {
  vi.clearAllMocks();
  m.precheck.mockResolvedValue(null);
  m.create.mockImplementation(async (_user: string, body: Record<string, unknown>) => ({
    ok: true,
    site: body,
  }));
  m.generate.mockImplementation(async (_input, emit: (event: unknown) => void) => {
    emit({ type: 'done', content: CONTENT });
  });
  m.query.mockResolvedValue([{ share_token: 'tok1' }]);
  m.upload.mockResolvedValue({ shareToken: 'neu1' });
  m.attachments.mockResolvedValue([]);
});

describe('site_anlegen: the top of the page', () => {
  it('is the full-width one, as in the create field', async () => {
    await run({});
    expect(JSON.stringify(created()['sections'])).toContain('"layout":"vollbild"');
  });
});

describe('site_anlegen: the contact details', () => {
  it('puts the given mail and phone on the site', async () => {
    await run({ email: 'kim@example.org', telefon: '030 1234567' });
    expect(created()).toMatchObject({
      contact_email: 'kim@example.org',
      contact_phone: '030 1234567',
    });
  });
});

describe('site_anlegen: the photo', () => {
  it('puts a library photo on the site', async () => {
    await run({ foto: 'mediathek:tok1' });
    expect(created()['profile_image']).toBe('/api/share/tok1/preview');
  });

  it('refuses a stock photo, nothing is created', async () => {
    const result = await run({ foto: 'stock:Portrait' });
    expect(result['error']).toContain('Stockbild');
    expect(m.generate).not.toHaveBeenCalled();
    expect(m.create).not.toHaveBeenCalled();
  });

  it('stores the photo attached to this message in the library', async () => {
    await run({ foto: 'anhang' }, { state: { imageAttachments: [photo] } });
    expect(m.upload).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ mimeType: 'image/jpeg', originalFilename: 'kim.jpg' })
    );
    expect(created()['profile_image']).toBe('/api/share/neu1/preview');
  });

  it('finds the photo attached earlier in the conversation', async () => {
    m.attachments.mockResolvedValue([
      { id: 'a1', isImage: true, hasFileData: true },
      { id: 'a2', isImage: false, hasFileData: true },
    ]);
    m.imageData.mockResolvedValue({ name: 'kim.png', mimeType: 'image/png', data: photo.data });
    await run({ foto: 'anhang' });
    expect(m.imageData).toHaveBeenCalledWith('t1', 'u1', 'a1');
    expect(created()['profile_image']).toBe('/api/share/neu1/preview');
  });

  it('says so when no photo was attached', async () => {
    const result = await run({ foto: 'anhang' });
    expect(result['error']).toContain('Kein Foto');
    expect(m.create).not.toHaveBeenCalled();
  });

  it('stores nothing when the site is refused', async () => {
    m.precheck.mockResolvedValue({ ok: false, code: 'limit', message: 'Kein Platz' });
    await run({ foto: 'anhang' }, { state: { imageAttachments: [photo] } });
    expect(m.upload).not.toHaveBeenCalled();
  });
});

describe('site_anlegen: a PDF as the description', () => {
  it('takes its whole text', async () => {
    const beschreibung = 'Radwege. '.repeat(540);
    const schema = makeSiteCreateTool({ state: {} } as never).inputSchema as unknown as {
      safeParse: (v: unknown) => { success: boolean };
    };
    expect(schema.safeParse({ beschreibung, adresse: 'kim' }).success).toBe(true);
  });
});

describe('site_anlegen: cancelled', () => {
  it('creates nothing and stores nothing', async () => {
    const abort = new AbortController();
    m.generate.mockImplementation(async (_input, emit: (event: unknown) => void) => {
      emit({ type: 'done', content: CONTENT });
      abort.abort();
    });
    const result = await run(
      { foto: 'anhang' },
      { state: { imageAttachments: [photo] }, signal: abort.signal }
    );
    expect(result['error']).toContain('abgebrochen');
    expect(m.create).not.toHaveBeenCalled();
    expect(m.upload).not.toHaveBeenCalled();
  });
});

describe('site_anlegen: a taken address', () => {
  it('uses the next free one', async () => {
    m.precheck.mockImplementation(async (_u: string, { subdomain }: { subdomain: string }) =>
      subdomain === 'kim' ? TAKEN : null
    );
    const result = await run({});
    expect(result['adresse']).toBe('kim-2');
    expect(m.generate).toHaveBeenCalledTimes(1);
  });

  it('moves on when it is taken while the text is written', async () => {
    m.create.mockResolvedValueOnce(TAKEN);
    const result = await run({});
    expect(result['adresse']).toBe('kim-2');
    expect(m.generate).toHaveBeenCalledTimes(1);
  });
});
