/**
 * One Chromium, one render page, one job at a time.
 *
 * The page (`/render-host` of the web app) is loaded once and kept: its first
 * load fetches the editor chunk and every brand font, later jobs reuse them.
 * It is reloaded after a failure or timeout (a stuck Konva stage is not worth
 * diagnosing in place) and every `recycleEvery` jobs, so memory a long run
 * leaks inside the page does not pile up.
 */
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';

import { renderHtmlDocument, type HtmlRenderInput, type HtmlRenderResult } from './htmlRender.js';
import { JobQueue } from './jobQueue.js';
import {
  type RenderPageResult,
  ASSET_TOKEN_HEADER,
  SERVICE_TOKEN_HEADER,
  isRenderPageResult,
} from './request.js';
import { decideRequest, type RequestPolicy } from './requestPolicy.js';

export interface RendererOptions {
  /** The web app, e.g. `https://gruenerator.eu`; the page is `<webUrl>/render-host`. */
  webUrl: string;
  /** `CANVAS_RENDER_TOKEN`; goes on the page's own API requests (origin check, see the API's `server.ts`). */
  serviceToken: string;
  imageHosts: readonly string[];
  executablePath: string | null;
  jobTimeoutMs: number;
  readyTimeoutMs: number;
  recycleEvery: number;
  /** Jobs in the service at once, running plus waiting; more are refused (`QueueFullError`). */
  maxQueue: number;
}

interface RenderHostWindow {
  __renderHost?: { ready: Promise<void>; render: (job: unknown) => Promise<unknown> };
}

export class Renderer {
  #browser: Browser | null = null;
  #page: Page | null = null;
  #ready = false;
  #jobsOnPage = 0;
  /** The token of the job in flight; the route handler reads it for each request. */
  #assetToken: string | null = null;
  readonly #queue: JobQueue;
  #opening: Promise<void> | null = null;
  /**
   * Assets that failed during the job in flight. The page cannot tell: an image
   * whose load errored counts as settled for the editor, and the capture shows
   * the slide without its photo. The browser can, so the service decides.
   */
  #failedAssets: string[] | null = null;
  readonly #policy: RequestPolicy;

  constructor(private readonly options: RendererOptions) {
    this.#policy = { appOrigin: new URL(options.webUrl).origin, imageHosts: options.imageHosts };
    this.#queue = new JobQueue(options.maxQueue);
  }

  get ready(): boolean {
    return this.#ready;
  }

  async start(): Promise<void> {
    this.#browser = await chromium.launch({
      ...(this.options.executablePath ? { executablePath: this.options.executablePath } : {}),
      args: ['--disable-dev-shm-usage'],
      // Playwright would close the browser on these signals itself, before
      // `main.ts` has drained the jobs in flight. `stop()` closes it instead.
      handleSIGTERM: false,
      handleSIGINT: false,
    });
    // A crashed browser does not come back by reopening a page; the container's
    // restart policy brings up a fresh one. `stop()` clears `#browser` first.
    const browser = this.#browser;
    browser.on('disconnected', () => {
      if (this.#browser !== browser) return;
      console.error('[canvas-render] browser disconnected, exiting');
      process.exit(1);
    });
    await this.#ensurePage();
  }

  async stop(): Promise<void> {
    this.#ready = false;
    const browser = this.#browser;
    this.#browser = null;
    await browser?.close().catch(() => undefined);
  }

  /**
   * Queues a job. Rejects with `QueueFullError` when the queue is full, and with
   * `JobAbortedError` when `signal` fired before the job's turn came.
   */
  render(
    job: Record<string, unknown>,
    assetToken: string,
    signal?: AbortSignal
  ): Promise<RenderPageResult> {
    return this.#queue.run(() => this.#run(job, assetToken), signal);
  }

  /** One model-written HTML document, in a context of its own; same queue as `render`. */
  renderHtml(input: HtmlRenderInput, signal?: AbortSignal): Promise<HtmlRenderResult> {
    return this.#queue.run(() => {
      if (!this.#browser) throw new Error('browser not started');
      return renderHtmlDocument(this.#browser, input, this.options.jobTimeoutMs);
    }, signal);
  }

  /** Waits for the job in flight and those queued; `false` if `timeoutMs` passed first. */
  drain(timeoutMs: number): Promise<boolean> {
    return this.#queue.drain(timeoutMs);
  }

  /** Opens the page unless it is ready; concurrent callers share one opening. */
  #ensurePage(): Promise<void> {
    if (this.#ready) return Promise.resolve();
    this.#opening ??= this.#openPage().finally(() => {
      this.#opening = null;
    });
    return this.#opening;
  }

  async #openPage(): Promise<void> {
    this.#ready = false;
    await this.#page?.close().catch(() => undefined);
    if (!this.#browser) throw new Error('browser not started');
    // A fresh context per page: no cookies, cache or storage carry over; no
    // service worker can answer requests past the route filter below.
    const context = await this.#browser.newContext({
      viewport: { width: 1400, height: 1700 },
      serviceWorkers: 'block',
    });
    let page: Page;
    try {
      page = await this.#preparePage(context);
    } catch (err) {
      // Otherwise every failed start leaves a context behind in the browser.
      await context.close().catch(() => undefined);
      throw err;
    }
    this.#page = page;
    this.#jobsOnPage = 0;
    this.#ready = true;
  }

  async #preparePage(context: BrowserContext): Promise<Page> {
    const page = await context.newPage();
    page.on('close', () => void context.close().catch(() => undefined));
    page.on('pageerror', (err) => console.error('[canvas-render] page error:', err.message));
    page.on('response', (response) => {
      const request = response.request();
      if (response.status() >= 400 && isAsset(request.resourceType())) {
        this.#failedAssets?.push(`${response.status()} ${shortUrl(request.url())}`);
      }
    });
    page.on('requestfailed', (request) => {
      if (isAsset(request.resourceType())) {
        this.#failedAssets?.push(
          `${request.failure()?.errorText ?? 'failed'} ${shortUrl(request.url())}`
        );
      }
    });
    await page.route('**/*', async (route) => {
      const request = route.request();
      const decision = decideRequest(request.url(), this.#policy);
      if (decision.action === 'abort') {
        console.warn(`[canvas-render] blocked ${request.url().slice(0, 200)}: ${decision.reason}`);
        await route.abort('blockedbyclient');
        return;
      }
      if (decision.ownApi) {
        const headers: Record<string, string> = {
          ...request.headers(),
          [SERVICE_TOKEN_HEADER]: this.options.serviceToken,
        };
        if (this.#assetToken) headers[ASSET_TOKEN_HEADER] = this.#assetToken;
        await route.continue({ headers });
        return;
      }
      await route.continue();
    });

    await page.goto(new URL('/render-host', this.options.webUrl).toString(), {
      waitUntil: 'load',
      timeout: this.options.readyTimeoutMs,
    });
    await page.waitForFunction(() => Boolean((window as RenderHostWindow).__renderHost), null, {
      timeout: this.options.readyTimeoutMs,
    });
    // Rejects with the faces that failed: better no renderer than wrong fonts.
    await page.evaluate(() => (window as RenderHostWindow).__renderHost?.ready);
    return page;
  }

  async #run(job: Record<string, unknown>, assetToken: string): Promise<RenderPageResult> {
    await this.#ensurePage();
    const page = this.#page;
    if (!page) throw new Error('render page unavailable');

    this.#assetToken = assetToken;
    this.#failedAssets = [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        page.evaluate(
          (input) => (window as RenderHostWindow).__renderHost?.render(input) ?? null,
          job
        ),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`render timed out after ${this.options.jobTimeoutMs} ms`)),
            this.options.jobTimeoutMs
          );
        }),
      ]);
      if (!isRenderPageResult(result)) throw new Error('render page gave no result');
      this.#jobsOnPage += 1;
      const failed = this.#failedAssets;
      if (!('error' in result) && failed.length > 0) {
        return { error: `assets did not load: ${failed.slice(0, 5).join(', ')}` };
      }
      if ('error' in result || this.#jobsOnPage >= this.options.recycleEvery) {
        this.#ready = false;
      }
      return result;
    } catch (err) {
      this.#ready = false;
      throw err;
    } finally {
      clearTimeout(timer);
      this.#assetToken = null;
      this.#failedAssets = null;
      // Reopen in the background so the next job does not pay for it.
      if (!this.#ready) {
        void this.#ensurePage().catch((err: unknown) =>
          console.error('[canvas-render] reopening the page failed:', (err as Error).message)
        );
      }
    }
  }
}

/** What a picture is made of; a failed script or page request is not the job's business. */
function isAsset(resourceType: string): boolean {
  return resourceType === 'image' || resourceType === 'font' || resourceType === 'fetch';
}

function shortUrl(url: string): string {
  const parsed = URL.canParse(url) ? new URL(url) : null;
  return parsed ? parsed.pathname.slice(0, 120) : url.slice(0, 120);
}
