/**
 * Die Chat-Vorschau darf erst fotografieren, wenn der Canvas seine Bilder hat.
 * Vorher nahm sie das erste Bild nach 500 ms — beim Dreizeiler war das
 * Stockbild dann noch unterwegs, und die Vorschau zeigte nur die grüne Fläche.
 */
import { useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const handle = vi.hoisted(() => ({
  settled: false,
  toDataURL: vi.fn(() => `data:image/png;base64,${'A'.repeat(200)}`),
}));

const mounts = vi.hoisted(() => ({
  props: [] as Array<Record<string, unknown>>,
  services: [] as Array<Record<string, unknown>>,
}));
const compose = vi.hoisted(() => ({ fn: vi.fn() }));
const failing = vi.hoisted(() => ({ prepare: 'no' as 'no' | 'reject' | 'stall' | 'slow' }));
const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn() }));

vi.mock('@sentry/react', () => ({
  captureException: sentry.captureException,
  captureMessage: sentry.captureMessage,
}));

vi.mock('./freitext/composeForRender', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  composeCreatorSharepic: compose.fn,
}));

vi.mock('@gruenerator/canvas-editor', () => ({
  ensureFontsReady: () => Promise.resolve(),
  loadIconSetsFor: () =>
    failing.prepare === 'reject'
      ? Promise.reject(new Error('icon sets unavailable'))
      : failing.prepare === 'stall'
        ? new Promise<void>(() => undefined)
        : failing.prepare === 'slow'
          ? new Promise<void>((resolve) => setTimeout(resolve, 12_000))
          : Promise.resolve(),
  catalogIconId: (id: string) => id,
  CanvasEditorProvider: ({
    services,
    children,
  }: {
    services: Record<string, unknown>;
    children: ReactNode;
  }) => {
    mounts.services.push(services);
    return children;
  },
  StandaloneCanvas: (props: { canvasRef: (ref: unknown) => void }) => {
    const { canvasRef } = props;
    mounts.props.push(props as unknown as Record<string, unknown>);
    useEffect(() => {
      canvasRef({ toDataURL: handle.toDataURL, imagesSettled: () => handle.settled });
    }, [canvasRef]);
    return null;
  },
}));

import { renderSharepicToImage } from './renderSharepicToImage';
import { webCanvasImageUrls } from './webCanvasImageUrls';

let seq = 0;
const render = () =>
  renderSharepicToImage('dreizeilen', { line1: `x${seq++}` }, { quality: 'preview' });

describe('renderSharepicToImage', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    handle.settled = false;
    handle.toDataURL.mockClear();
    mounts.props.length = 0;
    mounts.services.length = 0;
    compose.fn.mockReset();
    failing.prepare = 'no';
    sentry.captureException.mockClear();
    sentry.captureMessage.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for the canvas images before capturing', async () => {
    const result = render();
    await vi.advanceTimersByTimeAsync(3000);
    expect(handle.toDataURL).not.toHaveBeenCalled();

    handle.settled = true;
    await vi.advanceTimersByTimeAsync(200);
    await expect(result).resolves.toMatch(/^data:image\/png/);
    expect(handle.toDataURL).toHaveBeenCalledTimes(1);
  });

  // A failure before the canvas mounts used to leave the promise open for
  // good, and an identical retry joined it. Now the render ends with no image,
  // reports the cause, and the next render goes through.
  it.each(['reject', 'stall'] as const)(
    'gives up when the steps before the canvas %s, and keeps the queue moving',
    async (mode) => {
      failing.prepare = mode;
      const broken = renderSharepicToImage('dreizeilen', {
        line1: `x${seq++}`,
        iconStates: { a: { iconId: 'x' } },
      });
      await vi.advanceTimersByTimeAsync(mode === 'stall' ? 30_000 : 0);
      await expect(broken).resolves.toBeNull();
      expect(sentry.captureException).toHaveBeenCalledOnce();

      failing.prepare = 'no';
      handle.settled = true;
      const next = render();
      await vi.advanceTimersByTimeAsync(700);
      await expect(next).resolves.toMatch(/^data:image\/png/);
    }
  );

  // GRUENERATOR-M9: the editor import is ~140 chunks. On a slow connection it
  // took longer than ten seconds, the card gave up with no image and never
  // asked again — while the import went on loading in the background.
  it('keeps a chat preview waiting past ten seconds for a slow editor load', async () => {
    failing.prepare = 'slow';
    handle.settled = true;
    const result = render();
    await vi.advanceTimersByTimeAsync(13_000);
    await expect(result).resolves.toMatch(/^data:image\/png/);
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  // The app's attempts have 30 s and the app retries: its render page keeps
  // the short deadline so a stall cannot eat the whole attempt.
  it('gives the app render page ten seconds to load the editor', async () => {
    failing.prepare = 'stall';
    const result = renderSharepicToImage('dreizeilen', { line1: `x${seq++}` }, { quality: 'app' });
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(result).resolves.toBeNull();
    expect(sentry.captureException).toHaveBeenCalledOnce();
  });

  // The hidden Android WebView loses the photo from a capture above 1x, so the
  // app's render page must not inherit the export default of 2x.
  it.each([
    ['preview', 0.7],
    ['app', 1],
    ['full', 2],
  ] as const)('captures %s quality at pixelRatio %s', async (quality, pixelRatio) => {
    handle.settled = true;
    const result = renderSharepicToImage('dreizeilen', { line1: `x${seq++}` }, { quality });
    await vi.advanceTimersByTimeAsync(700);
    await expect(result).resolves.toMatch(/^data:image\/png/);
    expect(handle.toDataURL).toHaveBeenLastCalledWith({ pixelRatio });
  });

  // A sticker Vorlage's preview: the page without its background. The same
  // props with and without it are two renders, not one shared from the queue.
  it('leaves out the page background when asked for a transparent capture', async () => {
    handle.settled = true;
    const props = { line1: `x${seq++}` };
    const result = renderSharepicToImage('dreizeilen', props, { transparent: true });
    await vi.advanceTimersByTimeAsync(700);
    await expect(result).resolves.toMatch(/^data:image\/png/);
    expect(handle.toDataURL).toHaveBeenLastCalledWith({ pixelRatio: 2, includeBackground: false });

    const opaque = renderSharepicToImage('dreizeilen', props);
    await vi.advanceTimersByTimeAsync(700);
    await expect(opaque).resolves.toMatch(/^data:image\/png/);
    expect(handle.toDataURL).toHaveBeenLastCalledWith({ pixelRatio: 2 });
  });

  // Its root inherits no context: without these the canvas would load every
  // share and stock photo as the multi-MB original instead of the WebP tier.
  it("hands a full render the Grünerator's image URLs", async () => {
    handle.settled = true;
    await Promise.all([
      renderSharepicToImage('dreizeilen', { line1: `x${seq++}` }, { quality: 'full' }),
      vi.advanceTimersByTimeAsync(500),
    ]);
    expect(mounts.services).toEqual([{ imageUrls: webCanvasImageUrls }]);
  });

  it('hands a chat preview the 1200 tier, also for a photo filling the frame', async () => {
    handle.settled = true;
    await Promise.all([render(), vi.advanceTimersByTimeAsync(500)]);
    const urls = (mounts.services[0] as { imageUrls: typeof webCanvasImageUrls }).imageUrls;
    const stock = '/api/image-picker/stock-image/a.jpg';
    expect(urls.previewUrl(stock)).toBe(`${stock}?w=1200&fmt=webp`);
    // The editor budgets a box at 2x against previewWidth: a full-width 1080px
    // photo must stay on the preview tier, not fall through to the original.
    expect(1080 * 2).toBeLessThanOrEqual(urls.previewWidth);
  });

  // #5255: a live Unsplash photo can take longer than ten seconds the first
  // time. The card captured the template without it, cached that per version
  // and never rendered again, so only a reload showed the photo.
  it('keeps a chat preview waiting past ten seconds for a photo that is still loading', async () => {
    const result = render();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(handle.toDataURL).not.toHaveBeenCalled();

    handle.settled = true;
    await vi.advanceTimersByTimeAsync(200);
    await expect(result).resolves.toMatch(/^data:image\/png/);
    expect(handle.toDataURL).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['preview', 30_500],
    ['app', 10_500],
    ['full', 10_500],
  ] as const)(
    'captures what it has at the %s deadline rather than giving up',
    async (quality, after) => {
      const result = renderSharepicToImage('dreizeilen', { line1: `x${seq++}` }, { quality });
      await vi.advanceTimersByTimeAsync(after);
      await expect(result).resolves.toMatch(/^data:image\/png/);
    }
  );

  it('composes creator props and renders the requested slide with its format', async () => {
    const s0 = { marker: 's0' };
    const s1 = { marker: 's1' };
    compose.fn.mockResolvedValue({
      templateType: 'freeform',
      format: 'post-portrait-tall',
      slides: [s0, s1],
    });
    handle.settled = true;
    const creatorSpec = {
      locale: 'de-DE',
      slides: [
        {
          background: { kind: 'farbe', color: 'tanne' },
          position: 'mitte',
          align: 'links',
          items: [{ type: 'headline', lines: ['Busse statt Stau'] }],
          logo: false,
        },
      ],
    };
    const result = renderSharepicToImage(
      'freeform',
      {
        creatorSpec,
        attributions: [null, null],
        slide: 1,
        photos: [{ id: 'upload:1', url: '/api/share/abcdefghijklmnop/download' }],
      },
      { quality: 'preview' }
    );
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toMatch(/^data:image\/png/);
    const photoSrc = compose.fn.mock.calls[0]![2] as (f: string) => string;
    expect(photoSrc('upload:1')).toBe('/api/share/abcdefghijklmnop/download');
    expect(mounts.props).toHaveLength(1);
    expect(mounts.props[0]).toMatchObject({
      configId: 'freeform',
      formatId: 'post-portrait-tall',
      initialProps: s1,
    });
  });

  it('resolves null for an unparseable creator spec without rendering', async () => {
    const result = await renderSharepicToImage('freeform', {
      creatorSpec: { locale: 'de-DE', slides: [] },
      attributions: [],
    });
    expect(result).toBeNull();
    expect(compose.fn).not.toHaveBeenCalled();
    expect(mounts.props).toHaveLength(0);
    // The app's render page only says "no image"; the cause has to be reported here.
    expect(sentry.captureMessage).toHaveBeenCalledWith('sharepic creator props failed', {
      tags: { sharepicRender: 'creator-props' },
      extra: { issues: [{ path: 'creatorSpec.slides', code: 'too_small' }] },
    });
  });

  const validCreator = (slide: number) => ({
    creatorSpec: {
      locale: 'de-DE',
      slides: [
        {
          background: { kind: 'farbe', color: 'tanne' },
          position: 'mitte',
          align: 'links',
          items: [{ type: 'headline', lines: ['Busse statt Stau'] }],
          logo: false,
        },
      ],
    },
    attributions: [null],
    slide,
  });

  it('reports a slide the composed deck does not have', async () => {
    compose.fn.mockResolvedValue({ templateType: 'freeform', format: 'x', slides: [{}] });
    await expect(renderSharepicToImage('freeform', validCreator(3))).resolves.toBeNull();
    expect(sentry.captureMessage).toHaveBeenCalledWith('sharepic creator slide failed', {
      tags: { sharepicRender: 'creator-slide' },
      extra: { slide: 3, composedSlides: 1, specSlides: 1 },
    });
  });

  it('reports a compose that throws', async () => {
    const boom = new Error('compose broke');
    compose.fn.mockRejectedValue(boom);
    await expect(renderSharepicToImage('freeform', validCreator(0))).resolves.toBeNull();
    expect(sentry.captureException).toHaveBeenCalledWith(boom, {
      tags: { sharepicRender: 'creator-compose' },
      extra: { specSlides: 1 },
    });
  });
});
