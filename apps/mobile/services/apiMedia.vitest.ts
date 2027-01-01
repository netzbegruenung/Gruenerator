import { describe, expect, it } from 'vitest';

import { apiMediaSource } from './apiMedia';

describe('apiMediaSource', () => {
  const base = 'https://gruenerator.eu/api';

  it('joins an /api path to the API origin and sends the token', () => {
    expect(apiMediaSource('/api/parteitage/media/x', 'tok', base)).toEqual({
      uri: 'https://gruenerator.eu/api/parteitage/media/x',
      headers: { Authorization: 'Bearer tok' },
    });
  });

  it('sends no headers without a token', () => {
    expect(apiMediaSource('/api/parteitage/media/x', null, base)).toEqual({
      uri: 'https://gruenerator.eu/api/parteitage/media/x',
    });
  });

  it('leaves absolute urls alone and never sends the token to another host', () => {
    expect(apiMediaSource('https://cdn.example/x.jpg', 'tok', base)).toEqual({
      uri: 'https://cdn.example/x.jpg',
    });
  });
});
