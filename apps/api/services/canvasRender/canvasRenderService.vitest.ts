import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const envMock = {
  CANVAS_RENDER_URL: 'http://canvas-render:3020' as string | undefined,
  CANVAS_RENDER_TOKEN: 'service-token' as string | undefined,
  CANVAS_RENDER_ASSET_SECRET: 'asset-secret' as string | undefined,
};
vi.mock('../../config/env.js', () => ({ env: envMock }));

const getCanvas = vi.fn();
vi.mock('../canvas/canvasRepository.js', () => ({ getCanvas }));
const getCurrentDeckState = vi.fn();
const getCurrentCanvasState = vi.fn();
vi.mock('../canvas/canvasStateService.js', () => ({ getCurrentDeckState, getCurrentCanvasState }));

const {
  CanvasRenderFailedError,
  CanvasRenderUnavailableError,
  renderCanvasDocument,
  renderCreatorSharepic,
  renderHtmlDocument,
} = await import('./canvasRenderService.js');
const { verifyRenderAssetToken } = await import('./assetToken.js');

const PNG = 'data:image/png;base64,' + Buffer.from('png-bytes').toString('base64');
const fetchMock = vi.fn();

function answer(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

function sentBody(): { job: Record<string, unknown>; assetToken: string } {
  const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
  return JSON.parse(init.body as string) as { job: Record<string, unknown>; assetToken: string };
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('renderCreatorSharepic', () => {
  it('sends the job with the service token and an asset token for the person', async () => {
    fetchMock.mockResolvedValue(answer(200, { images: [PNG, PNG] }));
    const images = await renderCreatorSharepic({ creatorSpec: {} } as never, 'user-1');

    expect(images.map((b) => b.toString())).toEqual(['png-bytes', 'png-bytes']);
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe('http://canvas-render:3020/render');
    expect((init.headers as Record<string, string>)['x-internal-token']).toBe('service-token');
    const body = sentBody();
    expect(body.job.kind).toBe('creator');
    expect(verifyRenderAssetToken(body.assetToken)).toBe('user-1');
  });

  it('is unavailable when not configured, unreachable or not ready', async () => {
    envMock.CANVAS_RENDER_URL = undefined;
    await expect(renderCreatorSharepic({} as never, 'u')).rejects.toBeInstanceOf(
      CanvasRenderUnavailableError
    );
    envMock.CANVAS_RENDER_URL = 'http://canvas-render:3020';
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(renderCreatorSharepic({} as never, 'u')).rejects.toBeInstanceOf(
      CanvasRenderUnavailableError
    );
    fetchMock.mockResolvedValueOnce(answer(503, { error: 'browser crashed' }));
    await expect(renderCreatorSharepic({} as never, 'u')).rejects.toBeInstanceOf(
      CanvasRenderUnavailableError
    );
  });

  it('fails loudly when the page could not draw the picture', async () => {
    fetchMock.mockResolvedValueOnce(answer(422, { error: 'assets did not load: 404 /x.jpg' }));
    await expect(renderCreatorSharepic({} as never, 'u')).rejects.toThrow(
      new CanvasRenderFailedError('assets did not load: 404 /x.jpg')
    );
    fetchMock.mockResolvedValueOnce(answer(200, { images: [] }));
    await expect(renderCreatorSharepic({} as never, 'u')).rejects.toBeInstanceOf(
      CanvasRenderFailedError
    );
    fetchMock.mockResolvedValueOnce(answer(413, { error: 'body larger than 5242880 bytes' }));
    await expect(renderCreatorSharepic({} as never, 'u')).rejects.toThrow(/too large/);
  });
});

describe('renderCanvasDocument', () => {
  it('renders nothing for a canvas the person cannot read', async () => {
    getCanvas.mockResolvedValue({ kind: 'not_found' });
    expect(await renderCanvasDocument('c1', 'user-1')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends every page of a deck with its format', async () => {
    getCanvas.mockResolvedValue({
      kind: 'ok',
      canvas: { template_type: 'freeform', format: '4:5' },
    });
    const pages = [
      { id: 'p1', configId: 'freeform', state: { a: 1 } },
      { id: 'p2', configId: 'freeform', state: { a: 2 } },
    ];
    getCurrentDeckState.mockResolvedValue({ pages });
    fetchMock.mockResolvedValue(answer(200, { images: [PNG, PNG] }));

    expect(await renderCanvasDocument('c1', 'user-1')).toHaveLength(2);
    expect(sentBody().job).toEqual({ kind: 'pages', pages, formatId: '4:5' });
    expect(getCurrentCanvasState).not.toHaveBeenCalled();
  });

  it('renders a flat canvas as one page of its template', async () => {
    getCanvas.mockResolvedValue({ kind: 'ok', canvas: { template_type: 'zitat', format: null } });
    getCurrentDeckState.mockResolvedValue({ pages: [] });
    getCurrentCanvasState.mockResolvedValue({ state: { quote: 'x' } });
    fetchMock.mockResolvedValue(answer(200, { images: [PNG] }));

    await renderCanvasDocument('c1', 'user-1');
    expect(sentBody().job).toEqual({
      kind: 'pages',
      pages: [{ id: 'c1', configId: 'zitat', state: { quote: 'x' } }],
      formatId: null,
    });
  });
});

describe('renderHtmlDocument', () => {
  const request = { html: '<p>x</p>', width: 1080, height: 1350 };

  it('comes back when the queue is full, and gives up when it stays full', async () => {
    vi.useFakeTimers();
    try {
      const full = () => new Response('{}', { status: 503, headers: { 'retry-after': '5' } });
      const drawn = { image: PNG, bare: PNG, texts: [] };
      fetchMock.mockResolvedValueOnce(full()).mockResolvedValueOnce(answer(200, drawn));
      const job = renderHtmlDocument(request);
      await vi.advanceTimersByTimeAsync(4_999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(job).resolves.toEqual(drawn);

      fetchMock.mockReset().mockImplementation(async () => full());
      const stuck = expect(renderHtmlDocument(request)).rejects.toBeInstanceOf(
        CanvasRenderUnavailableError
      );
      await vi.advanceTimersByTimeAsync(60_000);
      await stuck;
      expect(fetchMock).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not wait for a service that is down', async () => {
    fetchMock.mockResolvedValue(answer(503, {}));
    await expect(renderHtmlDocument(request)).rejects.toBeInstanceOf(CanvasRenderUnavailableError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('posts the document without any asset token', async () => {
    const drawn = { image: PNG, bare: PNG, texts: [] };
    fetchMock.mockResolvedValue(answer(200, drawn));
    await expect(renderHtmlDocument(request)).resolves.toEqual(drawn);
    const [url] = fetchMock.mock.calls[0] as [URL];
    expect(url.toString()).toBe('http://canvas-render:3020/render-html');
    expect(sentBody()).toEqual(request);
  });

  it('is unavailable on a service without the endpoint, failed on a render error', async () => {
    fetchMock.mockResolvedValueOnce(answer(404, { error: 'not found' }));
    await expect(renderHtmlDocument(request)).rejects.toBeInstanceOf(CanvasRenderUnavailableError);
    fetchMock.mockResolvedValueOnce(answer(422, { error: 'render timed out' }));
    await expect(renderHtmlDocument(request)).rejects.toBeInstanceOf(CanvasRenderFailedError);
  });
});
