import { describe, expect, it } from 'vitest';

import { checkSignup, type SignupPolicy } from './signupPolicy.js';

const allowlist: SignupPolicy = { mode: 'allowlist', allowed: [' ANNA@verein.org '] };

describe('checkSignup', () => {
  it.each([
    ['anna@verein.org', true, 'ok'],
    [' Anna@Verein.org ', true, 'ok'],
    ['anna@verein.org', false, 'unverified'],
    ['fremd@example.org', true, 'not_invited'],
  ])('%s verified=%s → %s', (email, emailVerified, expected) => {
    expect(checkSignup({ email, emailVerified }, allowlist)).toBe(expected);
  });

  it('never admits an empty address through an empty entry', () => {
    expect(
      checkSignup({ email: '', emailVerified: true }, { mode: 'allowlist', allowed: [''] })
    ).toBe('not_invited');
  });

  it('open mode still needs a verified address', () => {
    const open: SignupPolicy = { mode: 'open', allowed: [] };
    expect(checkSignup({ email: 'x@example.org', emailVerified: false }, open)).toBe('unverified');
    expect(checkSignup({ email: 'x@example.org', emailVerified: true }, open)).toBe('ok');
  });
});
