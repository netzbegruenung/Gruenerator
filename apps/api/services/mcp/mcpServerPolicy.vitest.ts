import { getProduct, type ProductId } from '@gruenerator/shared/products';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function policyFor(id: ProductId) {
  vi.resetModules();
  vi.doMock('../../config/product.js', () => ({ CURRENT_PRODUCT: getProduct(id) }));
  return import('./mcpServerPolicy.js');
}

afterEach(() => vi.doUnmock('../../config/product.js'));

// IP literals: decided without a resolver.
const HTTP = 'http://93.184.216.34/mcp';
const HTTPS = 'https://93.184.216.34/mcp';
const METADATA = 'https://169.254.169.254/latest';

describe('rules for servers people add themselves', () => {
  it('takes https only and caps the count where anyone can sign up', async () => {
    const policy = await policyFor('greendesk');
    expect((await policy.validateMcpServerUrl(HTTP)).isValid).toBe(false);
    expect((await policy.validateMcpServerUrl(HTTPS)).isValid).toBe(true);
    expect((await policy.validateMcpServerUrl(METADATA)).isValid).toBe(false);
    expect(policy.MAX_MCP_SERVERS).toBe(10);
  });

  it('leaves the Grünerator as it was', async () => {
    const policy = await policyFor('gruenerator');
    expect((await policy.validateMcpServerUrl(HTTP)).isValid).toBe(true);
    expect((await policy.validateMcpServerUrl(METADATA)).isValid).toBe(false);
    expect(policy.MAX_MCP_SERVERS).toBeNull();
  });
});
