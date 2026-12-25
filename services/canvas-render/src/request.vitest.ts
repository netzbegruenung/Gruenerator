import {
  CANVAS_RENDER_ASSET_HEADER,
  CANVAS_RENDER_SERVICE_HEADER,
  canvasRenderHtmlRequestSchema,
  canvasRenderRequestSchema,
  type CanvasRenderRequest,
} from '@gruenerator/contracts';
import { Readable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import {
  ASSET_TOKEN_HEADER,
  BodyTooLargeError,
  SERVICE_TOKEN_HEADER,
  isRenderPageResult,
  parseHtmlRenderRequest,
  parseRenderRequest,
  readJsonBody,
} from './request.js';

const request: CanvasRenderRequest = {
  job: { kind: 'pages', pages: [{ id: 'p1', configId: 'freeform', state: {} }], formatId: null },
  assetToken: 'payload.signature',
};

describe('render request envelope', () => {
  it('accepts what the contract accepts', () => {
    expect(canvasRenderRequestSchema.safeParse(request).success).toBe(true);
    expect(parseRenderRequest(request)).toEqual(request);
  });

  it('refuses a request without token or job', () => {
    expect(parseRenderRequest({ job: request.job })).toBeNull();
    expect(parseRenderRequest({ assetToken: 'x' })).toBeNull();
    expect(parseRenderRequest({ job: [], assetToken: 'x' })).toBeNull();
  });

  it('uses the header name the API reads', () => {
    expect(ASSET_TOKEN_HEADER).toBe(CANVAS_RENDER_ASSET_HEADER);
    expect(SERVICE_TOKEN_HEADER).toBe(CANVAS_RENDER_SERVICE_HEADER);
  });

  it('recognises both page answers', () => {
    expect(isRenderPageResult({ images: ['data:image/png;base64,AA'] })).toBe(true);
    expect(isRenderPageResult({ error: 'slide 1 did not render' })).toBe(true);
    expect(isRenderPageResult({ images: [1] })).toBe(false);
  });
});

describe('readJsonBody', () => {
  const body = (...parts: string[]) => Readable.from(parts.map((p) => Buffer.from(p)));

  it('parses a body within the limit', async () => {
    await expect(readJsonBody(body('{"a":', '1}'), undefined, 100)).resolves.toEqual({ a: 1 });
  });

  it('refuses a declared length over the limit before reading', async () => {
    let read = false;
    const stream = (async function* () {
      read = true;
      yield Buffer.from('{}');
    })();
    await expect(readJsonBody(stream, '101', 100)).rejects.toBeInstanceOf(BodyTooLargeError);
    expect(read).toBe(false);
  });

  it('refuses a body that grows past the limit while streaming', async () => {
    await expect(
      readJsonBody(body('x'.repeat(60), 'x'.repeat(60)), undefined, 100)
    ).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it('lets malformed JSON through as a SyntaxError', async () => {
    await expect(readJsonBody(body('{nope'), undefined, 100)).rejects.toBeInstanceOf(SyntaxError);
  });
});

describe('html render request', () => {
  const html = { html: '<p>x</p>', width: 1080, height: 1350 };

  it('accepts what the contract accepts and refuses the rest', () => {
    for (const value of [
      html,
      { ...html, width: 100 },
      { ...html, height: 9000 },
      { ...html, width: 1080.5 },
      { ...html, html: '' },
      { width: 1080, height: 1350 },
    ]) {
      expect(parseHtmlRenderRequest(value) !== null).toBe(
        canvasRenderHtmlRequestSchema.safeParse(value).success
      );
    }
    expect(parseHtmlRenderRequest(html)).toEqual(html);
  });
});
