import { describe, expect, it } from 'vitest';

import { getProduct } from '../products/index.js';

import { intentForProduct } from './index.js';

describe('intentForProduct', () => {
  const greendesk = getProduct('greendesk');

  it('keeps what the product serves', () => {
    expect(intentForProduct('web', greendesk)).toBe('web');
    expect(intentForProduct('summary', greendesk)).toBe('summary');
  });

  it('routes a search to the web and everything else to the loop', () => {
    expect(intentForProduct('search', greendesk)).toBe('web');
    expect(intentForProduct('sharepic', greendesk)).toBe('agentic');
  });

  it('changes nothing for the Grünerator', () => {
    expect(intentForProduct('sharepic', getProduct('gruenerator'))).toBe('sharepic');
  });
});
