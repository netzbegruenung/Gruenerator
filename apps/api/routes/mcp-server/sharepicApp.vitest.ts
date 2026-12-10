import { beforeEach, describe, expect, it, vi } from 'vitest';

const draftSharepic = vi.fn();
const reviewSharepic = vi.fn();
const saveWidgetSharepic = vi.fn();

vi.mock('../../services/sharepicCreator/draftAgent.js', () => {
  class DraftFailedError extends Error {}
  return { DraftFailedError, draftSharepic: (...a: unknown[]) => draftSharepic(...a) };
});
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
  };
});
vi.mock('../../services/sharepicCreator/widgetPhotoUrls.js', () => ({
  widgetPhotoUrls: async () => ({
    'wald.jpg': 'https://app.test/api/thumbs/sharepic-photo/x/1?sig=s',
  }),
}));
vi.mock('../../services/sharepicCreator/sceneBackground.js', () => ({
  createScenePainter: () => null,
}));
vi.mock('../../services/sharepicCreator/illustrations.js', () => ({
  createIllustrationPainter: () => null,
}));
vi.mock('../../services/sharepicCreator/cutOut.js', () => ({ createCutOutPainter: () => null }));
vi.mock('../../services/sharepicCreator/brandWords.js', () => ({ requestedBrand: () => null }));
vi.mock('../../config/mcpServer.js', () => ({ APP_BASE_URL: 'https://app.test' }));

const { registerSharepicApp, sharepicWidgetHtml, SHAREPIC_WIDGET_URI, MCP_APP_MIME_TYPE } =
  await import('./sharepicApp.js');
const { DraftFailedError } = await import('../../services/sharepicCreator/draftAgent.js');
const { SharepicSaveRejected } =
  await import('../../services/sharepicCreator/saveWidgetSharepic.js');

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
  beforeEach(() => vi.clearAllMocks());

  it('shows create_sharepic to the model and hides the helpers', () => {
    const { tools } = build();
    expect([...tools.keys()].sort()).toEqual([
      'create_sharepic',
      'sharepic_review',
      'sharepic_save',
    ]);
    const ui = (name: string) => tools.get(name)!.config._meta?.ui as Record<string, unknown>;
    expect(ui('create_sharepic')).toEqual({ resourceUri: SHAREPIC_WIDGET_URI });
    expect(ui('sharepic_review').visibility).toEqual(['app']);
    expect(ui('sharepic_save').visibility).toEqual(['app']);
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
    expect(res.content[0]!.text).toContain('„Klima schützen“');
    expect(res.structuredContent).toEqual({
      spec,
      attributions: [null],
      brief: 'Klimaschutz',
      photoUrls: { 'wald.jpg': 'https://app.test/api/thumbs/sharepic-photo/x/1?sig=s' },
      appBase: 'https://app.test',
    });
    // Images never travel in the result; it stays far below the host cap.
    expect(JSON.stringify(res).length).toBeLessThan(130_000);
  });

  it('turns a failed draft into a readable error', async () => {
    draftSharepic.mockRejectedValue(new DraftFailedError('x'));
    const res = await build().tools.get('create_sharepic')!.handler({ auftrag: 'x' });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toContain('Der Entwurf ist nicht gelungen.');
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
