/**
 * The render queue, without a device.
 *
 * Everything interesting about this module is timing and bookkeeping —
 * serialisation, the retry, a reply that arrives after its request timed out,
 * a host that disappears mid-render. None of it needs a WebView, and all of it
 * is the kind of thing that only shows up on a phone at the worst moment.
 */

import { type SharepicSpec } from '@gruenerator/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reportFailure } from './errorReporting';
import {
  __resetSharepicRenderForTests,
  __sharepicRenderState,
  handleRenderHostMessage,
  hostUnavailable,
  pauseRenderDeadlines,
  registerRenderHost,
  composeForMint,
  CreatorRenderError,
  CreatorUnsupportedError,
  renderCreator,
  renderSharepic,
  resumeRenderDeadlines,
  unregisterRenderHost,
} from './sharepicRender';

vi.mock('./errorReporting', () => ({ reportFailure: vi.fn() }));

const PROTOCOL_VERSION = 1;

/** Every message the page posted, in order. */
let posted: { type: string; requestId: string; canvasType: string }[] = [];

function connectHost({
  ready = true,
  capabilities,
}: { ready?: boolean; capabilities?: string[] } = {}): void {
  registerRenderHost((payload: string) => {
    posted.push(JSON.parse(payload) as (typeof posted)[number]);
  });
  if (ready) {
    handleRenderHostMessage({
      type: 'RENDER_HOST_READY',
      protocolVersion: PROTOCOL_VERSION,
      ...(capabilities ? { capabilities } : {}),
    });
  }
}

function reply(requestId: string, image = 'data:image/png;base64,AAAA'): void {
  handleRenderHostMessage({ type: 'RENDER_RESULT', requestId, image });
}

beforeEach(() => {
  vi.useFakeTimers();
  posted = [];
  __resetSharepicRenderForTests();
  vi.mocked(reportFailure).mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  __resetSharepicRenderForTests();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('renderSharepic', () => {
  it('holds work until the page says it is ready', async () => {
    const pending = renderSharepic('a:v0', 'zitat', { headline: 'A' });
    connectHost({ ready: false });
    expect(posted).toHaveLength(0);

    handleRenderHostMessage({ type: 'RENDER_HOST_READY', protocolVersion: PROTOCOL_VERSION });
    expect(posted).toHaveLength(1);

    reply(posted[0]!.requestId);
    await expect(pending).resolves.toBe('data:image/png;base64,AAAA');
  });

  it('renders one at a time', async () => {
    connectHost();
    const first = renderSharepic('a:v0', 'zitat', {});
    const second = renderSharepic('b:v0', 'info', {});

    // A second Konva stage in the same page is how a phone-class WebView runs
    // out of memory, so the queue must not fan out.
    expect(posted).toHaveLength(1);
    expect(__sharepicRenderState().queued).toBe(1);

    reply(posted[0]!.requestId, 'first');
    await expect(first).resolves.toBe('first');
    expect(posted).toHaveLength(2);

    reply(posted[1]!.requestId, 'second');
    await expect(second).resolves.toBe('second');
  });

  it('shares one render between callers asking for the same picture', async () => {
    connectHost();
    const a = renderSharepic('same:v0', 'zitat', {});
    const b = renderSharepic('same:v0', 'zitat', {});

    expect(posted).toHaveLength(1);
    reply(posted[0]!.requestId, 'once');

    await expect(a).resolves.toBe('once');
    await expect(b).resolves.toBe('once');
  });

  it('retries once after a failure, then gives up', async () => {
    connectHost();
    const pending = renderSharepic('a:v0', 'zitat', {});

    handleRenderHostMessage({
      type: 'RENDER_ERROR',
      requestId: posted[0]!.requestId,
      reason: 'capture returned no image',
    });
    expect(posted).toHaveLength(2);

    handleRenderHostMessage({
      type: 'RENDER_ERROR',
      requestId: posted[1]!.requestId,
      reason: 'again',
    });
    // Two attempts is the budget: the failure this retry exists for is a cold
    // start, and a third try would only make the spinner longer.
    expect(posted).toHaveLength(2);
    await expect(pending).resolves.toBeNull();
    // Only the final failure is reported, with the page's last reason.
    expect(reportFailure).toHaveBeenCalledOnce();
    expect(reportFailure).toHaveBeenCalledWith('sharepic render gave up', {
      reason: 'again',
      request: 'RENDER_REQUEST',
    });
  });

  it('reports a card that keeps failing only once', async () => {
    connectHost();
    const failTwice = async (key: string): Promise<void> => {
      const pending = renderSharepic(key, 'zitat', {});
      handleRenderHostMessage({
        type: 'RENDER_ERROR',
        requestId: posted.at(-1)!.requestId,
        reason: 'capture returned no image',
      });
      handleRenderHostMessage({
        type: 'RENDER_ERROR',
        requestId: posted.at(-1)!.requestId,
        reason: 'capture returned no image',
      });
      await expect(pending).resolves.toBeNull();
    };

    // A remounting card asks for the same picture again.
    await failTwice('a:v0');
    await failTwice('a:v0');
    expect(posted).toHaveLength(4);
    expect(reportFailure).toHaveBeenCalledOnce();

    // Another card is its own report.
    await failTwice('b:v0');
    expect(reportFailure).toHaveBeenCalledTimes(2);
  });

  it('treats a stalled render as a failure', async () => {
    connectHost();
    const pending = renderSharepic('a:v0', 'zitat', {});

    // A cold first render can run past 20 s; drawing gets 30 before the retry.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(posted).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(posted).toHaveLength(2);

    reply(posted[1]!.requestId, 'late but fine');
    await expect(pending).resolves.toBe('late but fine');
  });

  it('ignores a reply to a request it already gave up on', async () => {
    connectHost();
    const pending = renderSharepic('a:v0', 'zitat', {});
    const firstId = posted[0]!.requestId;

    await vi.advanceTimersByTimeAsync(30_000);
    // The page finally answers the FIRST request while the retry is in flight.
    // Settling the job on it would hand back an image keyed to a request whose
    // props may already be stale.
    reply(firstId, 'stale');
    expect(__sharepicRenderState().inFlight).toBe('a:v0');

    reply(posted[1]!.requestId, 'fresh');
    await expect(pending).resolves.toBe('fresh');
  });

  it('puts an interrupted render back when the host goes away', async () => {
    connectHost();
    const pending = renderSharepic('a:v0', 'zitat', {});
    expect(posted).toHaveLength(1);

    unregisterRenderHost();
    expect(__sharepicRenderState()).toMatchObject({ queued: 1, inFlight: null, hostReady: false });

    posted = [];
    connectHost();
    expect(posted).toHaveLength(1);
    reply(posted[0]!.requestId, 'after reconnect');
    await expect(pending).resolves.toBe('after reconnect');
  });

  it('posts nothing into a restarted page until it announces itself again', async () => {
    connectHost();
    const pending = renderSharepic('a:v0', 'zitat', {});
    expect(posted).toHaveLength(1);

    unregisterRenderHost();
    posted = [];
    connectHost({ ready: false });
    expect(posted).toHaveLength(0);
    expect(__sharepicRenderState()).toMatchObject({ queued: 1, inFlight: null, hostReady: false });

    handleRenderHostMessage({ type: 'RENDER_HOST_READY', protocolVersion: PROTOCOL_VERSION });
    expect(posted).toHaveLength(1);
    reply(posted[0]!.requestId, 'after restart');
    await expect(pending).resolves.toBe('after restart');
  });

  it('fails everything waiting when no renderer is reachable', async () => {
    const pending = renderSharepic('a:v0', 'zitat', {});
    // A spinner that never resolves is worse than an honest "keine Vorschau".
    hostUnavailable('handoff failed');
    await expect(pending).resolves.toBeNull();
    expect(__sharepicRenderState().demanded).toBe(false);
    expect(reportFailure).toHaveBeenCalledWith('sharepic render host unavailable', {
      reason: 'handoff failed',
    });
  });

  it('reports a lost host only when it cost someone a picture', () => {
    hostUnavailable('webview error');
    hostUnavailable('webview error');
    expect(reportFailure).not.toHaveBeenCalled();
  });

  it('gives up when the host never comes up at all', async () => {
    const pending = renderSharepic('a:v0', 'zitat', {});
    await vi.advanceTimersByTimeAsync(45_000);
    await expect(pending).resolves.toBeNull();
  });

  it('declines to work against a page speaking another protocol version', async () => {
    // The WebView points at the deployed web app, so an old binary meeting a
    // newer page is a real state, not a hypothetical.
    const pending = renderSharepic('a:v0', 'zitat', {});
    connectHost({ ready: false });
    handleRenderHostMessage({ type: 'RENDER_HOST_READY', protocolVersion: PROTOCOL_VERSION + 1 });

    expect(posted).toHaveLength(0);
    await expect(pending).resolves.toBeNull();
  });

  it('reports a lost session so the host can re-mint its handoff', () => {
    connectHost();
    void renderSharepic('a:v0', 'zitat', {});
    expect(handleRenderHostMessage({ type: 'SESSION_LOST' })).toBe('session-lost');
    expect(__sharepicRenderState().queued).toBe(1);
  });

  it('ignores anything it cannot parse', () => {
    connectHost();
    expect(handleRenderHostMessage('garbage')).toBe('ignored');
    expect(handleRenderHostMessage({ type: 'NAVIGATE', url: 'https://evil.com' })).toBe('ignored');
  });
});

describe('host demand', () => {
  it('asks for a host only while there is work, and lets go afterwards', async () => {
    expect(__sharepicRenderState().demanded).toBe(false);

    connectHost();
    const pending = renderSharepic('a:v0', 'zitat', {});
    expect(__sharepicRenderState().demanded).toBe(true);

    reply(posted[0]!.requestId);
    await pending;

    // Still mounted right after: users scroll back to the sharepic they just
    // made, and re-booting the page costs seconds.
    expect(__sharepicRenderState().demanded).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(__sharepicRenderState().demanded).toBe(false);
  });

  it('forgets the page when it lets the host go', async () => {
    connectHost();
    const first = renderSharepic('a:v0', 'zitat', {});
    reply(posted[0]!.requestId);
    await first;

    await vi.advanceTimersByTimeAsync(60_000);
    // Dropping demand unmounts the WebView. Believing otherwise would post the
    // next render into a dead ref, where it waits out the full timeout instead
    // of being drawn by the page that is booting right then.
    expect(__sharepicRenderState().hostReady).toBe(false);

    posted = [];
    const second = renderSharepic('b:v0', 'info', {});
    expect(posted).toHaveLength(0);

    connectHost();
    expect(posted).toHaveLength(1);
    reply(posted[0]!.requestId, 'drawn by the new page');
    await expect(second).resolves.toBe('drawn by the new page');
  });
});

describe('while the app is in the background', () => {
  it('does not count background time against a booting host', async () => {
    const pending = renderSharepic('a:v0', 'zitat', {});
    pauseRenderDeadlines();
    await vi.advanceTimersByTimeAsync(400_000);
    expect(reportFailure).not.toHaveBeenCalled();
    expect(__sharepicRenderState().queued).toBe(1);

    // The page never came up, and its handoff has expired: boot a new one.
    expect(resumeRenderDeadlines()).toBe('reboot');
    connectHost();
    reply(posted[0]!.requestId, 'after return');
    await expect(pending).resolves.toBe('after return');
  });

  it('starts no deadline for work queued in the background', async () => {
    pauseRenderDeadlines();
    const pending = renderSharepic('a:v0', 'zitat', {});
    await vi.advanceTimersByTimeAsync(400_000);
    expect(reportFailure).not.toHaveBeenCalled();

    // Back in front the host gets its full boot time, and only that.
    expect(resumeRenderDeadlines()).toBe('reboot');
    await vi.advanceTimersByTimeAsync(44_999);
    expect(__sharepicRenderState().queued).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toBeNull();
  });

  it('gives a running render its full time again instead of a retry', async () => {
    connectHost();
    const pending = renderSharepic('a:v0', 'zitat', {});
    pauseRenderDeadlines();
    await vi.advanceTimersByTimeAsync(400_000);

    expect(resumeRenderDeadlines()).toBe('keep');
    await vi.advanceTimersByTimeAsync(29_999);
    expect(posted).toHaveLength(1);
    reply(posted[0]!.requestId, 'same page');
    await expect(pending).resolves.toBe('same page');
  });

  it('leaves an idle host alone', () => {
    pauseRenderDeadlines();
    expect(resumeRenderDeadlines()).toBe('keep');
  });
});

describe('composeForMint', () => {
  const creatorProps = { creatorSpec: { a: 1 }, attributions: [] };

  it('posts a compose request and resolves with the composed payload', async () => {
    connectHost();
    const pending = composeForMint('sharepic-creator', creatorProps);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.type).toBe('COMPOSE_REQUEST');

    handleRenderHostMessage({
      type: 'COMPOSE_RESULT',
      requestId: posted[0]!.requestId,
      canvasType: 'freeform',
      initialProps: { pages: [] },
      format: 'square',
    });
    await expect(pending).resolves.toEqual({
      canvasType: 'freeform',
      initialProps: { pages: [] },
      format: 'square',
    });
  });

  it('resolves with the title the page derived', async () => {
    connectHost();
    const pending = composeForMint('sharepic-creator', creatorProps);
    handleRenderHostMessage({
      type: 'COMPOSE_RESULT',
      requestId: posted[0]!.requestId,
      canvasType: 'freeform',
      initialProps: { pages: [] },
      format: 'post-portrait-tall',
      title: 'Busse statt Stau',
    });
    await expect(pending).resolves.toEqual({
      canvasType: 'freeform',
      initialProps: { pages: [] },
      format: 'post-portrait-tall',
      title: 'Busse statt Stau',
    });
  });

  it('resolves null when the page reports an error', async () => {
    connectHost();
    const pending = composeForMint('sharepic-creator', creatorProps);
    const fail = (): void => {
      handleRenderHostMessage({
        type: 'RENDER_ERROR',
        requestId: posted[posted.length - 1]!.requestId,
        reason: 'boom',
      });
    };
    fail();
    fail(); // the retry
    await expect(pending).resolves.toBeNull();
  });

  it('returns legacy props unchanged without touching the host', async () => {
    connectHost();
    const props = { headline: 'A' };
    await expect(composeForMint('zitat', props)).resolves.toEqual({
      canvasType: 'zitat',
      initialProps: props,
    });
    expect(posted).toHaveLength(0);
  });
});

describe('renderCreator', () => {
  const spec: SharepicSpec = {
    locale: 'de-DE',
    slides: [
      {
        background: { kind: 'farbe', color: 'tanne' },
        position: 'oben',
        align: 'links',
        items: [{ type: 'headline', lines: ['Mehr Radwege'] }],
        logo: false,
      },
    ],
  };
  const input = {
    base: spec,
    attributions: [null],
    patch: null,
    choice: { farbe: 'mint' },
    sheet: true,
  };
  const result = {
    base: spec,
    spec,
    tweaks: [],
    images: ['data:image/png;base64,AAAA'],
    sheet: null,
  };

  it('posts a creator request and resolves with the rendered turn', async () => {
    connectHost({ capabilities: ['creator'] });
    const pending = renderCreator(input);
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({
      type: 'CREATOR_RENDER_REQUEST',
      choice: { farbe: 'mint' },
      sheet: true,
      patch: null,
    });

    handleRenderHostMessage({
      type: 'CREATOR_RENDER_RESULT',
      requestId: posted[0]!.requestId,
      ...result,
    });
    await expect(pending).resolves.toEqual(result);
  });

  it('refuses at once when the page does not announce the creator', async () => {
    // An old deployed page: it would never answer, so waiting out two
    // timeouts would only make the spinner longer.
    connectHost();
    await expect(renderCreator(input)).rejects.toBeInstanceOf(CreatorUnsupportedError);
    expect(posted).toHaveLength(0);
  });

  it('decides on the capability only once the page is ready', async () => {
    const pending = renderCreator(input);
    connectHost({ ready: false });
    expect(posted).toHaveLength(0);
    handleRenderHostMessage({ type: 'RENDER_HOST_READY', protocolVersion: PROTOCOL_VERSION });
    await expect(pending).rejects.toBeInstanceOf(CreatorUnsupportedError);
  });

  it('does not hold up plain renders queued behind a refused creator turn', async () => {
    const creator = renderCreator(input);
    const plain = renderSharepic('a:v0', 'zitat', {});
    connectHost();
    await expect(creator).rejects.toBeInstanceOf(CreatorUnsupportedError);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.type).toBe('RENDER_REQUEST');
    reply(posted[0]!.requestId, 'drawn');
    await expect(plain).resolves.toBe('drawn');
  });

  it('rejects when the page reports an error twice', async () => {
    connectHost({ capabilities: ['creator'] });
    const pending = renderCreator(input);
    const failure = expect(pending).rejects.toBeInstanceOf(CreatorRenderError);
    for (let i = 0; i < 2; i++) {
      handleRenderHostMessage({
        type: 'RENDER_ERROR',
        requestId: posted[posted.length - 1]!.requestId,
        reason: 'boom',
      });
    }
    await failure;
  });

  it('gives a creator turn a minute before retrying it', async () => {
    connectHost({ capabilities: ['creator'] });
    const pending = renderCreator(input);
    const failure = expect(pending).rejects.toBeInstanceOf(CreatorRenderError);

    // Several slides take longer than one picture — 20 s is not a stall here.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(posted).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(posted).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    await failure;
  });

  it('rejects when no renderer is reachable', async () => {
    const pending = renderCreator(input);
    hostUnavailable('handoff failed');
    await expect(pending).rejects.toBeInstanceOf(CreatorRenderError);
  });
});
