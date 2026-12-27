import { expect, it, vi } from 'vitest';

vi.mock('../../utils/adminEmails.js', () => ({
  isAdminByEmail: (email?: string) => email === 'env@example.org',
}));

const { profileMayUseMeetings } = await import('./adminOnlyGate.js');
const { profileMayUseSchedulePolls } = await import('../schedulePolls/adminOnlyGate.js');

it.each([
  ['the flag of the profile', { is_admin: true }, true],
  ['ADMIN_EMAILS, without the flag', { is_admin: false, email: 'env@example.org' }, true],
  ['neither', { is_admin: false, email: 'other@example.org' }, false],
  ['no profile', null, false],
])('lets instance admins in: %s', (_, profile, expected) => {
  expect(profileMayUseMeetings(profile)).toBe(expected);
  expect(profileMayUseSchedulePolls(profile)).toBe(expected);
});
