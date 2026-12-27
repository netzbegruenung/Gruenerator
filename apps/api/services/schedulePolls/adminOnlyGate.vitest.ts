import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../../utils/adminEmails.js', () => ({
  isAdminByEmail: (email?: string) => email === 'env@example.org',
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function gateOf(product: string) {
  vi.stubEnv('PRODUCT', product);
  vi.stubEnv('INSTANCE_ID', product === 'greendesk' ? 'greendesk' : '');
  vi.stubEnv('PRIMARY_DOMAIN', 'desk.example');
  vi.resetModules();
  return (await import('./adminOnlyGate.js')).profileMayUseSchedulePolls;
}

it.each([
  ['the flag of the profile', { is_admin: true }, true],
  ['ADMIN_EMAILS, without the flag', { is_admin: false, email: 'env@example.org' }, true],
  ['neither', { is_admin: false, email: 'other@example.org' }, false],
  ['no profile', null, false],
])('lets instance admins in on the Grünerator: %s', async (_, profile, expected) => {
  expect((await gateOf('gruenerator'))(profile)).toBe(expected);
});

it('opens it to everybody where the product lists the path', async () => {
  expect((await gateOf('greendesk'))({ is_admin: false })).toBe(true);
});
