/**
 * Who may create an account on a product without a party login.
 *
 * Keycloak owns registration and e-mail verification; this is the second door:
 * during the test phase only listed addresses get an account. The codes are the
 * stable contract with the web error page (`/login?error=<code>`).
 */
export type SignupRefusal = 'unverified' | 'not_invited';

export const SIGNUP_REFUSAL_MESSAGES: Record<SignupRefusal, string> = {
  unverified: 'The e-mail address is not verified',
  not_invited: 'The e-mail address is not on the allowlist',
};

export interface SignupPolicy {
  mode: 'allowlist' | 'open';
  allowed: readonly string[];
}

const normalize = (email: string): string => email.trim().toLowerCase();

export function checkSignup(
  user: { email: string; emailVerified: boolean },
  policy: SignupPolicy
): 'ok' | SignupRefusal {
  if (!user.emailVerified) return 'unverified';
  if (policy.mode === 'open') return 'ok';
  const email = normalize(user.email);
  // An empty entry (trailing comma) must not admit a profile without an address.
  return email !== '' && policy.allowed.some((entry) => normalize(entry) === email)
    ? 'ok'
    : 'not_invited';
}
