import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function mayUse(product: string, isAdmin: boolean) {
  vi.stubEnv('PRODUCT', product);
  vi.stubEnv('INSTANCE_ID', product === 'greendesk' ? 'greendesk' : '');
  vi.stubEnv('PRIMARY_DOMAIN', 'desk.example');
  vi.resetModules();
  const { profileMayUseSchedulePolls } = await import('./adminOnlyGate.js');
  return profileMayUseSchedulePolls({ is_admin: isAdmin });
}

it('keeps managing polls to instance admins on the Grünerator', async () => {
  expect(await mayUse('gruenerator', false)).toBe(false);
  expect(await mayUse('gruenerator', true)).toBe(true);
});

it('opens it to everybody where the product lists the path', async () => {
  expect(await mayUse('greendesk', false)).toBe(true);
});
