import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { User } from '@gruenerator/shared';

/**
 * Emulator markers in Android's build fingerprint, measured on the two devices
 * this has to tell apart:
 *
 *   Emulator  google/sdk_gphone64_arm64/emu64a:15/…/userdebug/dev-keys
 *   Galaxy    samsung/e1sxeea/e1s:16/…/user/release-keys
 *
 * Matched on the PRODUCT markers rather than the signing keys: a rooted phone
 * can carry test-keys, but it never calls itself `sdk_gphone`.
 */
const ANDROID_EMULATOR = /generic|sdk_gphone|emulator|goldfish|ranchu|vbox|emu\d/i;

/**
 * Whether this is a throwaway sandbox rather than somebody's phone.
 *
 * Positive confirmation only, and two independent signals at that: an emulator
 * product marker AND a build that is not signed with release keys. Anything we
 * cannot identify as an emulator counts as real hardware, so the failure mode is
 * "a simulator asks you to log in" and never "a real phone silently runs as a
 * fake user".
 *
 * iOS: React Native exposes no simulator marker, so this asks `expo-device`'s
 * native module, which reports `isDevice: false` only in the simulator. It is
 * read optionally, never imported: binaries built before `expo-device` existed
 * (≤ 1.7.6) would crash on an import pulled in by an OTA update, while the
 * optional lookup gives null there — and null counts as real hardware.
 */
export function isEmulator(): boolean {
  if (Platform.OS === 'ios') {
    return requireOptionalNativeModule<{ isDevice?: boolean }>('ExpoDevice')?.isDevice === false;
  }
  if (Platform.OS !== 'android') return false;
  const constants = Platform.constants as
    { Fingerprint?: string; Model?: string; Brand?: string } | undefined;
  const fingerprint = constants?.Fingerprint ?? '';
  const identity = `${fingerprint} ${constants?.Model ?? ''} ${constants?.Brand ?? ''}`;
  return ANDROID_EMULATOR.test(identity) && !/release-keys/i.test(fingerprint);
}

/**
 * DEV-ONLY login bypass for emulator/simulator testing (Tier 1: UI shell).
 *
 * When `EXPO_PUBLIC_DEV_AUTH_BYPASS=true` is set in `apps/mobile/.env` (gitignored),
 * the app seeds {@link DEV_BYPASS_USER} into the auth store so it renders past the
 * gate in `app/_layout.tsx` without going through Keycloak, and API auth-clearing on
 * 401 is suppressed so data-fetch failures don't bounce back to login. No backend is
 * required — data sections simply render empty, and the user arrives already
 * consented so `AiConsentGate` does not stop it. Mirrors the web E2E bypass
 * (`apps/web/src/hooks/useAuth.ts`) and shares the backend's synthetic-user UUID.
 *
 * Three gates, each of which alone is enough to keep it off:
 *
 * 1. `__DEV__` — `false` in every release/production bundle regardless of env, so
 *    the bypass can never activate in a shipped app. `EXPO_PUBLIC_*` is inlined at
 *    build time, and without this a stray `.env` on the build machine would bake
 *    the flag into a release bundle.
 * 2. the env flag — opt-in per checkout, never committed.
 * 3. {@link isEmulator} — the header of this file always claimed "emulator", but
 *    until this gate existed nothing enforced it: a dev client installed on a real
 *    phone is just as `__DEV__` as one on an emulator, and ran as the fake user.
 *
 * The Node test lane pins gate 1 by defining `__DEV__: false` (see vitest.config.ts);
 * `devAuth.vitest.ts` pins the other two.
 */
export const DEV_AUTH_BYPASS =
  __DEV__ && process.env.EXPO_PUBLIC_DEV_AUTH_BYPASS === 'true' && isEmulator();

export const DEV_BYPASS_USER: User = {
  id: '00000000-0000-4000-a000-000000000001',
  email: 'dev@gruenerator.de',
  display_name: 'Development User',
  avatar_robot_id: '1',
  locale: 'de-DE',
  // Fixed timestamp, as on the API and web bypass users: the synthetic user has no
  // profile row, so granting consent through the backend can only fail and the
  // modal AiConsentGate would block every bypass session. There is no real
  // consent record here to falsify — the gates above keep this user off real
  // hardware and out of release bundles.
  ai_consent_at: '2026-01-01T00:00:00.000Z',
};

/**
 * The header a local API with `ALLOW_DEV_AUTH_BYPASS=true` accepts in place of a
 * session (`apps/api/middleware/authMiddleware.ts`). The bypass user has no
 * token, so without it every request that reaches a backend is a 401 and the
 * bypass stays a UI shell. Empty unless the bypass is on AND
 * `EXPO_PUBLIC_DEV_AUTH_BYPASS_TOKEN` is set, so it adds nothing to production
 * requests. Production rejects the header anyway.
 */
export function devBypassHeaders(): Record<string, string> {
  const raw: unknown = process.env.EXPO_PUBLIC_DEV_AUTH_BYPASS_TOKEN;
  const token = typeof raw === 'string' ? raw : '';
  return DEV_AUTH_BYPASS && token ? { 'x-dev-auth-bypass': token } : {};
}
