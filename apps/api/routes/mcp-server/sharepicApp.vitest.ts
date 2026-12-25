import { beforeEach, describe, expect, it, vi } from 'vitest';

const draftSharepic = vi.fn();
const reviewSharepic = vi.fn();
const saveWidgetSharepic = vi.fn();

vi.mock('../../services/sharepicCreator/draftAgent.js', () => {
  class DraftFailedError extends Error {}
  return { DraftFailedError, draftSharepic: (...a: unknown[]) => draftSharepic(...a) };
});
const drawFreehand = vi.fn();
vi.mock('../../services/sharepicCreator/freehand/draw.js', () => {
  class FreehandFailedError extends Error {}
  return { FreehandFailedError, drawFreehand: (...a: unknown[]) => drawFreehand(...a) };
});
vi.mock('../../services/sharepicCreator/freehand/photos.js', () => ({
  photoCredits: async (names: string[]) => names.map((n) => `${n} (Unsplash)`),
}));
const htmlRender = vi.fn(() => true);
vi.mock('../../services/canvasRender/canvasRenderService.js', () => {
  class CanvasRenderUnavailableError extends Error {}
  class CanvasRenderFailedError extends Error {}
  return {
    CanvasRenderUnavailableError,
    CanvasRenderFailedError,
    isHtmlRenderConfigured: () => htmlRender(),
  };
});
vi.mock('sharp', () => ({
  default: () => ({ jpeg: () => ({ toBuffer: async () => Buffer.from('jpg') }) }),
}));
vi.mock('../../services/sharepicCreator/draftFailure.js', () => ({
  draftFailedBody: () => ({ error: 'Der Entwurf ist nicht gelungen.' }),
}));
vi.mock('../../services/sharepicCreator/review.js', () => ({
  reviewSharepic: (...a: unknown[]) => reviewSharepic(...a),
}));
vi.mock('../../services/sharepicCreator/saveWidgetSharepic.js', () => {
  class SharepicSaveRejected extends Error {}
  return {
    SharepicSaveRejected,
    saveWidgetSharepic: (...a: unknown[]) => saveWidgetSharepic(...a),
    saveFreehandImages: (...a: unknown[]) => saveFreehandImages(...a),
  };
});
vi.mock('../../services/sharepicCreator/widgetPhotoUrls.js', () => ({
  widgetPhotoUrls: async () => ({
    'wald.jpg': 'https://app.test/api/thumbs/sharepic-photo/x/1?sig=s',
  }),
}));
const draftFromVorlage = vi.fn();
vi.mock('../../services/sharepicCreator/vorlageDraft.js', () => ({
  draftFromVorlage: (...a: unknown[]) => draftFromVorlage(...a),
}));
const vorlagen = [
  {
    id: 'zitat-de',
    titel: 'Zitat',
    form: 'zitat',
    locale: 'de-DE',
    anlass: 'die Aussage einer Person',
    beschreibung: 'b',
    thumbVersion: 'v1',
    spec: { slides: [{}] },
  },
  {
    id: 'termin-at',
    titel: 'Termin',
    form: 'termin',
    locale: 'de-AT',
    beschreibung: 'Termin mit Datum',
    spec: { slides: [{}, {}] },
  },
];
vi.mock('../../services/sharepicVorlagen/catalog.js', () => ({
  listSharepicVorlagen: (locale: string) => vorlagen.filter((v) => v.locale === locale),
  getSharepicVorlage: (id: string) => vorlagen.find((v) => v.id === id) ?? null,
}));
const drafts = new Map<string, unknown>();
const freeDrafts = new Map<string, unknown>();
const saveFreehandImages = vi.fn();
const draftStore = { writable: true };
const loadFreehandImage = vi.fn(async (): Promise<Buffer | null> => Buffer.from('jpg'));
vi.mock('../../services/sharepicCreator/freehand/imageStore.js', () => ({
  freehandImagePath: (id: string) => `/api/thumbs/sharepic-frei/${id}`,
  loadFreehandImage: () => loadFreehandImage(),
}));
vi.mock('../../services/sharepicCreator/mcpDraftStore.js', () => ({
  storeMcpFreehandDraft: async (
    userId: string,
    { images, ...draft }: { images: Buffer[] } & Record<string, unknown>
  ) => {
    if (!draftStore.writable) return null;
    const ref = `sharepic-draft:frei-${freeDrafts.size + 1}`;
    freeDrafts.set(`${userId}|${ref}`, { ...draft, imageIds: images.map((_, i) => `bild-${i}`) });
    return ref;
  },
  loadSavedSlides: async () => ['t1'],
  storeSavedSlides: async () => undefined,
  loadMcpFreehandDraft: async (userId: string, ref: string) =>
    freeDrafts.get(`${userId}|${ref}`) ?? null,
  storeMcpSharepicDraft: async (userId: string, draft: unknown) => {
    const ref = `sharepic-draft:${drafts.size + 1}`;
    drafts.set(`${userId}|${ref}`, draft);
    return ref;
  },
  loadMcpSharepicDraft: async (userId: string, ref: string) =>
    drafts.get(`${userId}|${ref}`) ?? null,
}));
vi.mock('../../services/sharepicCreator/cutOut.js', () => ({
  createCutOutPainter: () => null,
  createPhotoLoader: () => null,
}));
vi.mock('../../services/sharepicCreator/brandWords.js', () => ({
  requestedBrand: (t: string) => (t.includes('Grünen Jugend') ? 'gruene-jugend' : null),
}));
vi.mock('../../config/mcpServer.js', () => ({ APP_BASE_URL: 'https://app.test' }));

const { registerSharepicApp, sharepicWidgetHtml, SHAREPIC_WIDGET_URI, MCP_APP_MIME_TYPE } =
  await import('./sharepicApp.js');
const { DraftFailedError } = await import('../../services/sharepicCreator/draftAgent.js');
const { SharepicSaveRejected } =
  await import('../../services/sharepicCreator/saveWidgetSharepic.js');
const { FreehandFailedError } = await import('../../services/sharepicCreator/freehand/draw.js');
const { CanvasRenderUnavailableError } =
  await import('../../services/canvasRender/canvasRenderService.js');

interface Registered {
  config: { _meta?: Record<string, unknown>; inputSchema?: Record<string, unknown> };
  handler: (args: Record<string, unknown>) => Promise<{
    content: { text: string }[];
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  }>;
}

function build(locale: 'de-DE' | 'de-AT' = 'de-DE') {
  const tools = new Map<string, Registered>();
  const resources = new Map<string, { config: { mimeType?: string }; read: () => unknown }>();
  const server = {
    registerTool: (name: string, config: Registered['config'], handler: Registered['handler']) =>
      tools.set(name, { config, handler }),
    registerResource: (
      _name: string,
      uri: string,
      config: { mimeType?: string },
      read: () => unknown
    ) => resources.set(uri, { config, read }),
  };
  registerSharepicApp(server as never, { userId: 'user-1', userLocale: locale });
  return { tools, resources };
}

const spec = {
  format: 'post-portrait',
  slides: [
    {
      background: { kind: 'foto', filename: 'wald.jpg' },
      items: [{ type: 'headline', lines: ['Klima', '*schützen*'] }],
    },
  ],
};

describe('registerSharepicApp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    drafts.clear();
    freeDrafts.clear();
    htmlRender.mockReturnValue(true);
  });

  it('shows create_sharepic to the model and hides the helpers', () => {
    const { tools } = build();
    expect([...tools.keys()].sort()).toEqual([
      'create_sharepic',
      'sharepic_bild',
      'sharepic_bild_speichern',
      'sharepic_review',
      'sharepic_save',
      'sharepic_ueberarbeiten',
      'sharepic_vorlagen',
    ]);
    const ui = (name: string) => tools.get(name)!.config._meta?.ui as Record<string, unknown>;
    expect(ui('create_sharepic')).toEqual({ resourceUri: SHAREPIC_WIDGET_URI });
    expect(ui('sharepic_review').visibility).toEqual(['app']);
    expect(ui('sharepic_save').visibility).toEqual(['app']);
    expect(ui('sharepic_bild').visibility).toEqual(['app']);
    expect(ui('sharepic_bild_speichern').visibility).toEqual(['app']);
    expect(tools.get('create_sharepic')!.config._meta?.['ui/resourceUri']).toBe(
      SHAREPIC_WIDGET_URI
    );
  });

  it('drafts one slide for the person and hands the widget spec and signed photos', async () => {
    draftSharepic.mockResolvedValue({ spec, attributions: [null], chapters: [] });
    const { tools } = build('de-AT');
    const res = await tools
      .get('create_sharepic')!
      .handler({ auftrag: 'Klimaschutz', groesse: '1:1' });
    const args = draftSharepic.mock.calls[0]!;
    expect(args[0]).toBe('Klimaschutz');
    expect(args[1]).toBe('de-AT');
    expect(args[9]).toBe(true);
    expect(args[14]).toEqual(['1:1']);
    // No AI painting over MCP (connector directory): only the cut-out painter.
    expect(Object.keys(args[4] as object)).toEqual(['cutOut', 'loadPhoto']);
    expect(res.content[0]!.text).toContain('„Klima schützen“');
    expect(res.structuredContent).toEqual({
      spec,
      attributions: [null],
      brief: 'Klimaschutz',
      photoUrls: { 'wald.jpg': 'https://app.test/api/thumbs/sharepic-photo/x/1?sig=s' },
      appBase: 'https://app.test',
      entwurf: 'sharepic-draft:1',
    });
    expect(res.content[0]!.text).toContain('sharepic-draft:1');
    // Images never travel in the result; it stays far below the host cap.
    expect(JSON.stringify(res).length).toBeLessThan(130_000);
  });

  it('passes an ordered form to the draft and names the alternatives', async () => {
    draftSharepic.mockResolvedValue({
      spec,
      attributions: [null],
      chapters: [],
      alternativen: ['zahl', 'faktenbild', 'vergleich'],
    });
    const res = await build().tools.get('create_sharepic')!.handler({
      auftrag: '„Klima schützen“',
      form: 'zitat',
    });
    expect(draftSharepic.mock.calls[0]![5]).toBe('zitat');
    expect(res.content[0]!.text).toContain('zahl, vergleich');
    expect(res.content[0]!.text).not.toContain('faktenbild');
  });

  it('offers no Faktenbild, which needs a painted scene', () => {
    const shape = build().tools.get('create_sharepic')!.config.inputSchema as Record<
      string,
      { unwrap: () => { options: string[] } }
    >;
    expect(shape.form!.unwrap().options).not.toContain('faktenbild');
    expect(shape.form!.unwrap().options).toContain('zitat');
  });

  it("fills a Vorlage of the person's country without painters beyond the cut-out", async () => {
    draftFromVorlage.mockResolvedValue({ spec, attributions: [null], chapters: [] });
    const res = await build().tools.get('create_sharepic')!.handler({
      auftrag: 'Klimaschutz',
      vorlage: 'zitat-de',
    });
    expect(draftSharepic).not.toHaveBeenCalled();
    const args = draftFromVorlage.mock.calls[0]![0] as Record<string, unknown>;
    expect((args.vorlage as { id: string }).id).toBe('zitat-de');
    expect(args.locale).toBe('de-DE');
    expect(Object.keys(args.painters as object)).toEqual(['cutOut', 'loadPhoto']);
    expect(res.content[0]!.text).toContain('aus der Vorlage „Zitat“');
  });

  it('refuses a Vorlage of the other country', async () => {
    const res = await build('de-DE').tools.get('create_sharepic')!.handler({
      auftrag: 'x',
      vorlage: 'termin-at',
    });
    expect(res.isError).toBe(true);
    expect(draftFromVorlage).not.toHaveBeenCalled();
  });

  it("lists the country's Vorlagen with absolute preview links", async () => {
    const res = await build('de-AT').tools.get('sharepic_vorlagen')!.handler({});
    expect(res.content[0]!.text).toContain('termin-at · Termin (termin, 2 Seiten)');
    expect(res.content[0]!.text).not.toContain('zitat-de');
    const listed = (res.structuredContent as { vorlagen: { vorschau: string }[] }).vorlagen;
    expect(listed[0]!.vorschau).toMatch(
      /^https:\/\/app\.test\/api\/sharepic-vorlagen\/termin-at\/thumb/
    );
  });

  it('revises a stored draft with the wish and reports what stayed open', async () => {
    draftSharepic.mockResolvedValueOnce({ spec, attributions: [null], chapters: [] });
    const { tools } = build();
    await tools.get('create_sharepic')!.handler({ auftrag: 'Klimaschutz' });
    const revised = { ...spec, locale: 'de-DE' };
    draftSharepic.mockResolvedValueOnce({
      spec: revised,
      attributions: [null],
      chapters: [],
      offen: 'ein Foto vom Rathaus',
    });
    const res = await tools
      .get('sharepic_ueberarbeiten')!
      .handler({ entwurf: 'sharepic-draft:1', wunsch: 'Kürzere Überschrift' });
    const args = draftSharepic.mock.calls[1]!;
    expect(args[0]).toBe('Kürzere Überschrift');
    expect(args[2]).toEqual(spec);
    expect(Object.keys(args[4] as object)).toEqual(['cutOut', 'loadPhoto']);
    expect(args[13]).toBe(true);
    expect(res.content[0]!.text).toContain('Nicht umgesetzt: ein Foto vom Rathaus');
    expect(res.structuredContent).toMatchObject({
      spec: revised,
      brief: 'Klimaschutz\n\nÄnderung: Kürzere Überschrift',
      entwurf: 'sharepic-draft:2',
    });
  });

  it("finds no draft under another person's or an unknown ref", async () => {
    draftSharepic.mockResolvedValueOnce({ spec, attributions: [null], chapters: [] });
    await build().tools.get('create_sharepic')!.handler({ auftrag: 'Klimaschutz' });
    drafts.set('user-2|sharepic-draft:9', { spec, attributions: [], brief: 'x' });
    for (const entwurf of ['sharepic-draft:9', 'sharepic-draft:7']) {
      const res = await build()
        .tools.get('sharepic_ueberarbeiten')!
        .handler({ entwurf, wunsch: 'x' });
      expect(res.isError).toBe(true);
    }
    expect(draftSharepic).toHaveBeenCalledTimes(1);
  });

  it('turns a failed draft into a readable error', async () => {
    draftSharepic.mockRejectedValue(new DraftFailedError('x'));
    const res = await build().tools.get('create_sharepic')!.handler({ auftrag: 'x' });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain('Der Entwurf ist nicht gelungen.');
  });

  it('tells the model to order a carousel in one call when the slide count broke', async () => {
    const err = Object.assign(new DraftFailedError('x'), { reason: 'carousel_slide_count' });
    draftSharepic.mockRejectedValue(err);
    const res = await build()
      .tools.get('create_sharepic')!
      .handler({ auftrag: 'Slide 2 von 5 eines Instagram-Karussells' });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain('EINEM Auftrag');
    expect(res.content[0]!.text).not.toContain('Sag mir');
  });

  it('lists what each slide says, so a bare slide is visible without the image', async () => {
    draftSharepic.mockResolvedValue({
      spec: {
        ...spec,
        slides: [
          spec.slides[0],
          { background: { kind: 'farbe' }, items: [{ type: 'headline', lines: ['Artenschutz'] }] },
          { background: { kind: 'farbe' }, items: [] },
        ],
      },
      attributions: [null],
      chapters: [],
    });
    const res = await build().tools.get('create_sharepic')!.handler({ auftrag: 'x' });
    const out = res.content[0]!.text;
    expect(out).toContain('Folie 1: Klima · schützen');
    expect(out).toContain('Folie 2: Artenschutz');
    expect(out).toContain('Folie 3: (ohne Text)');
    expect(out).toContain('sharepic_ueberarbeiten');
  });

  it('says in its description that a carousel is one call', () => {
    const desc = (build().tools.get('create_sharepic')!.config as { description?: string })
      .description;
    expect(desc).toContain('nie ein Aufruf je Folie');
  });

  it('reviews only a valid spec', async () => {
    reviewSharepic.mockResolvedValue({ ok: true, issues: [], patch: [] });
    const { tools } = build();
    const bad = await tools
      .get('sharepic_review')!
      .handler({ spec: { nope: 1 }, brief: 'b', image: 'data:image/jpeg;base64,AA' });
    expect(bad.isError).toBe(true);
    expect(reviewSharepic).not.toHaveBeenCalled();
  });

  it('saves for the session user and returns an absolute studio link', async () => {
    saveWidgetSharepic.mockResolvedValue({ canvasId: 'c1', studioUrl: '/studio/canvas/c1' });
    const { tools } = build();
    const body = {
      canvasType: 'freeform',
      initialProps: {},
      format: null,
      title: null,
      thumbnail: 'data:image/jpeg;base64,AA',
    };
    const res = await tools.get('sharepic_save')!.handler(body);
    expect(saveWidgetSharepic).toHaveBeenCalledWith('user-1', body);
    expect(res.structuredContent).toEqual({
      canvasId: 'c1',
      studioUrl: 'https://app.test/studio/canvas/c1',
    });
  });

  it('passes a refused save through as an error', async () => {
    saveWidgetSharepic.mockRejectedValue(new SharepicSaveRejected('Vorschaubild fehlt'));
    const res = await build().tools.get('sharepic_save')!.handler({});
    expect(res).toMatchObject({ isError: true, content: [{ text: 'Vorschaubild fehlt' }] });
  });

  it('serves the widget as an MCP app with the web origin in its CSP', async () => {
    const { resources } = build();
    const res = resources.get(SHAREPIC_WIDGET_URI)!;
    expect(res.config.mimeType).toBe(MCP_APP_MIME_TYPE);
    const { contents } = (await res.read()) as {
      contents: {
        text: string;
        mimeType: string;
        _meta: { ui: { csp: Record<string, string[]> } };
      }[];
    };
    expect(contents[0]!.mimeType).toBe('text/html;profile=mcp-app');
    expect(contents[0]!._meta.ui.csp).toMatchObject({
      resourceDomains: expect.arrayContaining(['https://app.test']),
      connectDomains: ['https://app.test'],
      baseUriDomains: ['https://app.test'],
    });
  });
});

describe('sharepicWidgetHtml', () => {
  const html = sharepicWidgetHtml('https://app.test');

  it('points root-relative URLs at the web origin and loads the manifest', () => {
    expect(html).toContain('<base href="https://app.test/">');
    expect(html).toContain('"/mcp/sharepic-widget.json"');
    expect(html).toContain('globalThis.GrueneratorSharepicWidget');
    expect(html).toContain('widget.mount(root)');
  });

  it('says so when the module cannot load', () => {
    expect(html).toContain('role="alert"');
    expect(html).toContain('Das Sharepic-Widget konnte nicht geladen werden.');
  });
});

describe('free design (gestaltung "frei")', () => {
  const vorgaben = { texte: [['Frohe Weihnachten', 'Danke für eure Zeit']] };
  const drawing = {
    slides: [{ html: '<div></div>', css: '', photos: { 'foto:1': 'wald.jpg' } }],
    images: [Buffer.from('png')],
    offen: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    drafts.clear();
    freeDrafts.clear();
    htmlRender.mockReturnValue(true);
    drawFreehand.mockResolvedValue(drawing);
  });

  const create = (args: Record<string, unknown>, locale: 'de-DE' | 'de-AT' = 'de-DE') =>
    build(locale)
      .tools.get('create_sharepic')!
      .handler({ auftrag: 'Weihnachtskarte', gestaltung: 'frei', vorgaben, ...args });

  it('draws with the given texts and hands the widget only a ref', async () => {
    const res = await create({ groesse: '1:1' }, 'de-AT');
    expect(draftSharepic).not.toHaveBeenCalled();
    expect(drawFreehand.mock.calls[0]![0]).toEqual({
      auftrag: 'Weihnachtskarte',
      vorgaben,
      locale: 'de-AT',
      groesse: '1:1',
    });
    expect(res.structuredContent).toEqual({
      gestaltung: 'frei',
      entwurf: 'sharepic-draft:frei-1',
      appBase: 'https://app.test',
    });
    expect(res.content[0]!.text).toContain('Frohe Weihnachten · Danke für eure Zeit');
    expect(res.content[0]!.text).toContain('wald.jpg (Unsplash)');
    expect(res.content[0]!.text).toContain('nicht bearbeiten');
    expect(JSON.stringify(res)).not.toContain('data:image');
  });

  it.each([
    ['a form', { form: 'zitat' }, 'nur für den Baukasten'],
    ['a Vorlage', { vorlage: 'zitat-de' }, 'nur für den Baukasten'],
    ['no vorgaben', { vorgaben: undefined }, 'braucht "vorgaben"'],
    ['the Grüne Jugend design', { auftrag: 'Karte der Grünen Jugend' }, 'Grünen Jugend'],
    [
      'the Grüne Jugend design as a wish',
      { vorgaben: { ...vorgaben, stimmung: 'im Look der Grünen Jugend' } },
      'Grünen Jugend',
    ],
  ])('refuses %s', async (_name, args, message) => {
    const res = await create(args);
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain(message);
    expect(drawFreehand).not.toHaveBeenCalled();
  });

  it('refuses vorgaben without gestaltung "frei"', async () => {
    const res = await create({ gestaltung: undefined });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain('nur für gestaltung="frei"');
    expect(draftSharepic).not.toHaveBeenCalled();
  });

  it('says so where no renderer is configured', async () => {
    htmlRender.mockReturnValue(false);
    const res = await create({});
    expect(res.content[0]!.text).toContain('nicht verfügbar');
    expect(drawFreehand).not.toHaveBeenCalled();
  });

  it('passes the failure of the text check and of the renderer on as a sentence', async () => {
    drawFreehand.mockRejectedValueOnce(new FreehandFailedError('Texte stimmen nicht.'));
    expect((await create({})).content[0]!.text).toBe('Texte stimmen nicht.');
    drawFreehand.mockRejectedValueOnce(new CanvasRenderUnavailableError('down'));
    const res = await create({});
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain('gestaltung="baukasten"');
  });

  it('revises a free draft, keeping the texts unless new ones are passed', async () => {
    const { tools } = build();
    await tools
      .get('create_sharepic')!
      .handler({ auftrag: 'Weihnachtskarte', gestaltung: 'frei', vorgaben });
    await tools
      .get('sharepic_ueberarbeiten')!
      .handler({ entwurf: 'sharepic-draft:frei-1', wunsch: 'ruhiger' });
    expect(draftSharepic).not.toHaveBeenCalled();
    expect(drawFreehand.mock.calls[1]![0]).toMatchObject({
      vorgaben,
      previous: { slides: drawing.slides, wunsch: 'ruhiger' },
    });
    const res = await tools.get('sharepic_ueberarbeiten')!.handler({
      entwurf: 'sharepic-draft:frei-2',
      wunsch: 'kürzer',
      texte: [['Frohes Fest']],
    });
    expect(drawFreehand.mock.calls[2]![0]).toMatchObject({
      vorgaben: { texte: [['Frohes Fest']] },
    });
    expect(res.structuredContent).toMatchObject({ entwurf: 'sharepic-draft:frei-3' });
    expect(freeDrafts.get('user-1|sharepic-draft:frei-3')).toMatchObject({
      auftrag: 'Weihnachtskarte\n\nÄnderung: ruhiger\n\nÄnderung: kürzer',
    });
  });

  it('refuses the Grüne Jugend design in a revision and keeps the start of a long order', async () => {
    const { tools } = build();
    await tools
      .get('create_sharepic')!
      .handler({ auftrag: `Thema${'x'.repeat(1995)}`, gestaltung: 'frei', vorgaben });
    const revise = (wunsch: string) =>
      tools.get('sharepic_ueberarbeiten')!.handler({ entwurf: 'sharepic-draft:frei-1', wunsch });
    expect((await revise('im Design der Grünen Jugend')).isError).toBe(true);
    expect(drawFreehand).toHaveBeenCalledTimes(1);
    await revise('ruhiger');
    const { auftrag } = freeDrafts.get('user-1|sharepic-draft:frei-2') as { auftrag: string };
    expect(auftrag).toHaveLength(2000);
    expect(auftrag).toMatch(/^Thema.*\n\nÄnderung: ruhiger$/s);
  });

  it('names no draft when it could not be kept', async () => {
    draftStore.writable = false;
    try {
      const res = await create({});
      expect(res.isError).toBe(true);
      expect(res.content[0]!.text).not.toContain('sharepic-draft:');
      expect(res.structuredContent).toBeUndefined();
    } finally {
      draftStore.writable = true;
    }
  });

  it('refuses texte for a kit draft', async () => {
    draftSharepic.mockResolvedValue({ spec, attributions: [null], chapters: [] });
    const { tools } = build();
    await tools.get('create_sharepic')!.handler({ auftrag: 'Klima' });
    const res = await tools
      .get('sharepic_ueberarbeiten')!
      .handler({ entwurf: 'sharepic-draft:1', wunsch: 'x', texte: [['y']] });
    expect(res.isError).toBe(true);
    expect(draftSharepic).toHaveBeenCalledTimes(1);
  });

  it('hands the widget the pictures and saves them to the Mediathek', async () => {
    const { tools } = build();
    await tools
      .get('create_sharepic')!
      .handler({ auftrag: 'Weihnachtskarte', gestaltung: 'frei', vorgaben });
    const loaded = await tools.get('sharepic_bild')!.handler({ entwurf: 'sharepic-draft:frei-1' });
    expect(loaded.structuredContent).toEqual({
      bilder: ['https://app.test/api/thumbs/sharepic-frei/bild-0'],
    });
    const saved = await tools
      .get('sharepic_bild_speichern')!
      .handler({ entwurf: 'sharepic-draft:frei-1' });
    expect(saveFreehandImages).toHaveBeenCalledWith(
      'user-1',
      [Buffer.from('jpg')],
      vorgaben.texte,
      ['t1'],
      expect.any(Function)
    );
    expect(saved.structuredContent).toEqual({ mediathekUrl: 'https://app.test/workplace' });
    const other = await tools.get('sharepic_bild')!.handler({ entwurf: 'sharepic-draft:nope' });
    expect(other.isError).toBe(true);
  });
});
