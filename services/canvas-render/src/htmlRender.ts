/**
 * Draws one self-contained HTML document to PNG (`POST /render-html`). The
 * markup was written by a model, so it gets a browser context of its own with
 * JavaScript disabled, no network, no token and no storage — nothing it shares
 * with the render page, whose requests carry a person's read rights.
 * `page.evaluate` still works with scripts disabled; that is how text boxes are
 * measured.
 */
import { type Browser, type Page } from 'playwright-core';

export interface HtmlRenderInput {
  html: string;
  width: number;
  height: number;
}

/** Mirrors `canvasRenderTextSchema`; held equal by `request.vitest.ts`. */
export interface RenderedText {
  text: string;
  color: [number, number, number];
  alpha: number;
  size: number;
  block: number;
  boxes: { x: number; y: number; w: number; h: number }[];
}

export type HtmlRenderResult =
  { image: string; bare: string; texts: RenderedText[] } | { error: string };

/** Hides the letters and keeps everything else, so what lies behind them can be measured. */
const BARE_CSS = '#slide,#slide *{color:transparent!important;text-shadow:none!important}';

/** Runs in the page: every visible text node under `#slide`, in document order. */
function readTexts(): RenderedText[] {
  const root = document.getElementById('slide');
  if (!root) return [];
  const out: RenderedText[] = [];
  const blocks: Element[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const el = node.parentElement;
    if (!el || !node.textContent?.trim() || el.closest('style')) continue;
    // `opacity` and `visibility` hide text that still has boxes.
    let opacity = 1;
    for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
      opacity *= Number(getComputedStyle(e).opacity);
    }
    const style = getComputedStyle(el);
    const rgba = style.color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
    if (opacity < 0.2 || style.visibility !== 'visible' || (rgba[3] ?? 1) < 0.2) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const boxes = [...range.getClientRects()]
      .filter((r) => r.width >= 2 && r.height >= 2)
      .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
    if (!boxes.length) continue;
    const block = el.closest('div,p,h1,h2,h3,h4,li,blockquote,section,td,th') ?? el;
    if (!blocks.includes(block)) blocks.push(block);
    out.push({
      text: node.textContent,
      color: [rgba[0] ?? 0, rgba[1] ?? 0, rgba[2] ?? 0],
      alpha: opacity * (rgba[3] ?? 1),
      size: parseFloat(style.fontSize),
      block: blocks.indexOf(block),
      boxes,
    });
  }
  return out;
}

async function draw(page: Page, input: HtmlRenderInput): Promise<HtmlRenderResult> {
  await page.setContent(input.html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready.then(() => null));
  const clip = { x: 0, y: 0, width: input.width, height: input.height };
  const shot = async () =>
    `data:image/png;base64,${(await page.screenshot({ clip, animations: 'disabled' })).toString('base64')}`;
  const image = await shot();
  const texts = await page.evaluate(readTexts);
  // Not `addStyleTag`: it waits for an event that never fires with scripts disabled.
  await page.evaluate((css) => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
  }, BARE_CSS);
  return { image, bare: await shot(), texts };
}

export async function renderHtmlDocument(
  browser: Browser,
  input: HtmlRenderInput,
  timeoutMs: number
): Promise<HtmlRenderResult> {
  const context = await browser.newContext({
    viewport: { width: input.width, height: input.height },
    javaScriptEnabled: false,
    offline: true,
    serviceWorkers: 'block',
    acceptDownloads: false,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await context.route('**/*', (route) =>
      route.request().url().startsWith('data:') ? route.continue() : route.abort('blockedbyclient')
    );
    const page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);
    return await Promise.race([
      draw(page, input),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`render timed out after ${timeoutMs} ms`)),
          timeoutMs
        );
      }),
    ]);
  } catch (err) {
    return { error: (err as Error).message.slice(0, 300) };
  } finally {
    clearTimeout(timer);
    await context.close().catch(() => undefined);
  }
}
