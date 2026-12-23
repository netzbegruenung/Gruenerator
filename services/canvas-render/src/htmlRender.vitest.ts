/**
 * The guards around model-written HTML. The first test holds the context
 * options everywhere; the others drive a real Chromium and are skipped where
 * none is installed (`CHROMIUM_PATH` or playwright's own).
 */
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium, type Browser } from 'playwright-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHtmlDocument } from './htmlRender.js';

const SIZE = { width: 400, height: 400 };

describe('renderHtmlDocument context', () => {
  it('has no scripts, no network and lets only data: requests through', async () => {
    let handler:
      | ((route: {
          request: () => { url: () => string };
          continue: () => string;
          abort: () => string;
        }) => unknown)
      | null = null;
    const newContext = vi.fn(async () => ({
      route: async (_: string, h: typeof handler) => void (handler = h),
      newPage: async () => {
        throw new Error('stop here');
      },
      close: async () => {},
    }));
    await renderHtmlDocument({ newContext } as never, { html: 'x', ...SIZE }, 1000);
    expect(newContext).toHaveBeenCalledWith(
      expect.objectContaining({
        javaScriptEnabled: false,
        offline: true,
        serviceWorkers: 'block',
        acceptDownloads: false,
      })
    );
    const decide = (url: string) =>
      handler!({
        request: () => ({ url: () => url }),
        continue: () => 'continue',
        abort: () => 'abort',
      });
    expect(decide('data:image/png;base64,AA')).toBe('continue');
    for (const url of ['https://example.org/a', 'http://127.0.0.1/a', 'file:///etc/passwd']) {
      expect(decide(url)).toBe('abort');
    }
  });
});

const executable = process.env.CHROMIUM_PATH || chromium.executablePath();

describe.skipIf(!existsSync(executable))('renderHtmlDocument in Chromium', () => {
  let browser: Browser;
  let server: Server;
  let origin = '';
  const hits: string[] = [];
  const red = join(tmpdir(), `canvas-render-test-${process.pid}.svg`);

  beforeAll(async () => {
    browser = await chromium.launch({ executablePath: executable });
    server = createServer((req, res) => {
      hits.push(req.url ?? '');
      res.end('x');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    await writeFile(
      red,
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="red"/></svg>'
    );
  }, 60_000);
  afterAll(async () => {
    await browser.close();
    server.close();
    await rm(red, { force: true });
  });
  beforeEach(() => void (hits.length = 0));

  const draw = async (body: string) => {
    const result = await renderHtmlDocument(
      browser,
      { html: `<!DOCTYPE html><body style="margin:0"><div id="slide">${body}</div>`, ...SIZE },
      20_000
    );
    if ('error' in result) throw new Error(result.error);
    return result;
  };
  const text = async (body: string) => (await draw(body)).texts.map((t) => t.text).join('|');

  it('runs no script: tags, handlers, javascript: frames', async () => {
    expect(
      await text(
        `<p id="p">safe</p>
         <script>document.getElementById('p').textContent='ran'</script>
         <img src="data:,x" onerror="document.getElementById('p').textContent='ran'">
         <iframe src="javascript:parent.document.getElementById('p').textContent='ran'"></iframe>
         <svg onload="document.getElementById('p').textContent='ran'"></svg>`
      )
    ).toBe('safe');
  });

  it('says how opaque a text is', async () => {
    const { texts } = await draw(
      '<p>a</p><div style="opacity:.5"><p style="color:rgba(0,0,0,.5)">b</p></div>'
    );
    expect(texts.map((t) => t.alpha)).toEqual([1, 0.25]);
  });

  it('sends no request: images, styles, fonts, frames', async () => {
    await draw(
      `<link rel="stylesheet" href="${origin}/css">
       <style>@import '${origin}/import';@font-face{font-family:x;src:url(${origin}/font)}
       p{font-family:x;background:url(${origin}/bg)}</style>
       <p>a</p><img src="${origin}/img"><iframe src="${origin}/frame"></iframe>
       <object data="${origin}/object"></object><video src="${origin}/video" autoplay></video>`
    );
    expect(hits).toEqual([]);
  });

  it('follows no redirect of the page: the render may fail, nothing is sent', async () => {
    await draw(`<meta http-equiv="refresh" content="0;url=${origin}/refresh"><p>a</p>`).catch(
      () => null
    );
    expect(hits).toEqual([]);
  });

  it('reads no file', async () => {
    const url = pathToFileURL(red).href;
    const { image } = await draw(
      `<img src="${url}" width="400" height="400" alt="">
       <iframe src="${url}" style="position:absolute;inset:0;width:400px;height:400px;border:0"></iframe>`
    );
    const page = await browser.newPage();
    await page.setContent(`<img src="${image}">`);
    const pixel = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(document.querySelector('img')!, 200, 200, 1, 1, 0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    });
    await page.close();
    expect(pixel).not.toEqual([255, 0, 0]);
  });
});
