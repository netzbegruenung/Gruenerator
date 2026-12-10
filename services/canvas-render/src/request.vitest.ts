import {
  CANVAS_RENDER_ASSET_HEADER,
  canvasRenderRequestSchema,
  type CanvasRenderRequest,
} from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { ASSET_TOKEN_HEADER, isRenderPageResult, parseRenderRequest } from './request.js';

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
  });

  it('recognises both page answers', () => {
    expect(isRenderPageResult({ images: ['data:image/png;base64,AA'] })).toBe(true);
    expect(isRenderPageResult({ error: 'slide 1 did not render' })).toBe(true);
    expect(isRenderPageResult({ images: [1] })).toBe(false);
  });
});
