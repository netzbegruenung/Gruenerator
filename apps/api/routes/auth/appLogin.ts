/**
 * App Login Routes — OAuth entry point for mobile & desktop apps
 *
 * Replaces the old Passport.js-based GET /auth/login + GET /auth/callback
 * with Better Auth equivalents. The flow:
 *
 * 1. GET /auth/login?source=<source>&redirectTo=gruenerator://auth/callback
 *    (optional: &code_challenge=<S256 challenge>, carried into the login code)
 *    → maps source to Better Auth providerId
 *    → stores redirectTo in Redis
 *    → calls Better Auth to get Keycloak authorization URL
 *    → 302 redirects the system browser to Keycloak
 *
 * 2. After Keycloak auth, Better Auth's callback processes the OAuth code,
 *    then redirects to GET /auth/app-callback?state=<nonce>
 *
 * 3. GET /auth/app-callback
 *    → reads session (set by Better Auth during callback)
 *    → retrieves redirectTo from Redis
 *    → generates a short-lived login code JWT
 *    → 302 redirects to gruenerator://auth/callback?code=<jwt>
 *
 * 4. The app's deep-link handler receives the code and exchanges it
 *    via POST /auth/v2/token-exchange-code (the `mobileTokenExchange`
 *    Better Auth plugin) for an opaque Better Auth session token.
 */

import { randomBytes } from 'crypto';

import { fromNodeHeaders } from 'better-auth/node';
import express, { type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { SignJWT } from 'jose';

import { auth } from '../../config/betterAuth.js';
import { env } from '../../config/env.js';
import {
  APP_LOGIN_CODE_REDIS_PREFIX,
  APP_LOGIN_CODE_TTL_SECONDS,
} from '../../plugins/mobileTokenExchange.js';
import { getAuthTokenSecret } from '../../utils/authTokenSecret.js';
import { forwardBetterAuthCookies } from '../../utils/betterAuthBridge.js';
import { createLogger } from '../../utils/logger.js';
import { captureAuthIssue } from '../../utils/observability/captureAuthIssue.js';
import { parseJSON } from '../../utils/parseJSON.js';
import redisClient from '../../utils/redis/client.js';

import type { AuthRequest } from './types.js';

// App login state stored in Redis with a longer TTL than bridge codes
// (users need time to authenticate with Keycloak)
const APP_LOGIN_PREFIX = 'app-login:state:';
const APP_LOGIN_TTL_SECONDS = 300; // 5 minutes

interface AppLoginState {
  redirectTo: string;
  /** PKCE (S256) challenge; absent for clients that send none. */
  codeChallenge?: string;
}

const CODE_CHALLENGE = /^[A-Za-z0-9_-]{43}$/;

async function storeAppLoginState(nonce: string, state: AppLoginState): Promise<void> {
  await redisClient.setEx(
    `${APP_LOGIN_PREFIX}${nonce}`,
    APP_LOGIN_TTL_SECONDS,
    JSON.stringify(state)
  );
}

async function consumeAppLoginState(nonce: string): Promise<AppLoginState | null> {
  const key = `${APP_LOGIN_PREFIX}${nonce}`;
  const raw = await redisClient.getDel(key);
  if (!raw) return null;
  return parseJSON<AppLoginState>(raw);
}

const log = createLogger('appLogin');
const router = express.Router();

const loginLimiter = env.DISABLE_RATE_LIMITS
  ? (_req: AuthRequest, _res: Response, next: () => void) => next()
  : rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 30,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many login attempts, please try again later.' },
    });

const SOURCE_TO_PROVIDER: Record<string, string> = {
  'gruenerator-login': 'keycloak-gruenerator',
  'gruenes-netz-login': 'keycloak-gruenes-netz',
  'gruene-oesterreich-login': 'keycloak-gruene-at',
};

function isAllowedAppRedirect(url: string): boolean {
  const lower = url.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) return false;
  return lower.startsWith('gruenerator://') || lower.startsWith('gruenerator-docs://');
}

function appendQueryParam(url: string, key: string, value: string): string {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

// ============================================================================
// GET /auth/login — entry point for mobile/desktop OAuth
// ============================================================================

router.get('/login', loginLimiter, async (req: AuthRequest, res: Response): Promise<void> => {
  const source = (req.query.source as string) || 'gruenerator-login';
  const redirectTo = req.query.redirectTo as string | undefined;

  const providerId = SOURCE_TO_PROVIDER[source];
  if (!providerId) {
    log.warn('[AppLogin] Unknown source:', source);
    res.status(400).json({ error: 'Unknown login source' });
    return;
  }

  if (redirectTo && !isAllowedAppRedirect(redirectTo)) {
    log.warn('[AppLogin] Disallowed redirectTo:', redirectTo);
    res.status(400).json({ error: 'Invalid redirect URL' });
    return;
  }

  const codeChallenge = req.query.code_challenge;
  if (
    codeChallenge !== undefined &&
    (typeof codeChallenge !== 'string' || !CODE_CHALLENGE.test(codeChallenge))
  ) {
    res.status(400).json({ error: 'Invalid code challenge' });
    return;
  }

  try {
    const stateNonce = randomBytes(16).toString('base64url');

    if (redirectTo) {
      await storeAppLoginState(stateNonce, {
        redirectTo,
        ...(codeChallenge !== undefined && { codeChallenge }),
      });
    }

    const callbackURL = redirectTo ? `/api/auth/app-callback?state=${stateNonce}` : '/start';

    log.info(
      '[AppLogin] Initiating OAuth: source=%s, providerId=%s, callbackURL=%s, redirectTo=%s',
      source,
      providerId,
      callbackURL,
      redirectTo ?? 'none'
    );

    // asResponse + forwardBetterAuthCookies is mandatory. Without it, Better
    // Auth's Set-Cookie headers (OAuth state, PKCE verifier) never reach the
    // browser; the Keycloak callback then comes back cookie-less, Better
    // Auth rejects the state as a replay, and the browser gets 302'd to
    // `/?error=please_restart_the_process` — which renders as the marketing
    // homepage and hangs `WebBrowser.openAuthSessionAsync()` forever.
    // 1.7 macht aus jedem genericOAuth-Provider einen echten Social-Provider:
    // `signInWithOAuth2` und `/sign-in/oauth2` sind ersatzlos weg, der Weg
    // heisst jetzt `signInSocial` mit `provider` statt `providerId`. Die
    // Provider-Kennungen bleiben unveraendert, also aendert sich an
    // `SOURCE_TO_PROVIDER` und an den Zeilen in `ba_accounts` nichts.
    const response = await auth.api.signInSocial({
      body: { provider: providerId, callbackURL },
      headers: fromNodeHeaders(req.headers),
      asResponse: true,
    });
    forwardBetterAuthCookies(res, response);
    const { url } = (await response.json()) as { url?: string };

    if (!url) {
      const noUrlErr = new Error(
        `signInSocial returned no URL (provider=${providerId}, callbackURL=${callbackURL})`
      );
      noUrlErr.name = 'OAuthInitNoURL';
      log.error('[AppLogin] %s', noUrlErr.message);
      captureAuthIssue({
        stage: 'oauth-init',
        cause: noUrlErr,
        req,
        extras: { source, providerId, callbackURL },
      });
      res.status(500).json({ error: 'Failed to initiate OAuth flow' });
      return;
    }

    log.info(
      '[AppLogin] OAuth provider URL: %s (source=%s, providerId=%s)',
      url,
      source,
      providerId
    );
    res.redirect(url);
  } catch (error) {
    log.error('[AppLogin] Error initiating OAuth:', error);
    captureAuthIssue({
      stage: 'oauth-init',
      cause: error,
      req,
      extras: { source, providerId },
    });
    res.status(500).json({ error: 'Failed to initiate login' });
  }
});

// ============================================================================
// GET /auth/app-callback — receives redirect after Better Auth OAuth callback
// ============================================================================

router.get('/app-callback', async (req: AuthRequest, res: Response): Promise<void> => {
  const stateNonce = req.query.state as string | undefined;

  if (!stateNonce) {
    log.warn('[AppCallback] Missing state parameter');
    res.status(400).json({ error: 'Missing state parameter' });
    return;
  }

  try {
    const loginState = await consumeAppLoginState(stateNonce);
    if (!loginState) {
      log.warn('[AppCallback] Invalid or expired state nonce');
      res.status(400).json({ error: 'Invalid or expired state' });
      return;
    }

    const { redirectTo, codeChallenge } = loginState;

    const session = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    if (!session?.user) {
      log.error('[AppCallback] No session found after OAuth callback');
      const noSessionErr = new Error('No session after OAuth callback');
      noSessionErr.name = 'AppCallbackNoSession';
      captureAuthIssue({
        stage: 'oauth-no-session',
        cause: noSessionErr,
        req,
        extras: { redirectTo },
      });
      const errorRedirect = appendQueryParam(redirectTo, 'error', 'no_session');
      res.redirect(errorRedirect);
      return;
    }

    const { randomUUID } = await import('crypto');
    const jti = randomUUID();

    const code = await new SignJWT({
      token_use: 'app_login_code',
      sub: session.user.id,
      jti,
      ...(codeChallenge !== undefined && { code_challenge: codeChallenge }),
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${APP_LOGIN_CODE_TTL_SECONDS}s`)
      .setIssuer('gruenerator-auth')
      .setAudience('gruenerator-app-login-code')
      .sign(getAuthTokenSecret());

    // Makes the code single-use: `/token-exchange-code` consumes this entry.
    await redisClient.setEx(
      `${APP_LOGIN_CODE_REDIS_PREFIX}${jti}`,
      APP_LOGIN_CODE_TTL_SECONDS,
      session.user.id
    );

    log.info('[AppCallback] Login code generated, redirecting to app', {
      userId: session.user.id,
    });

    const redirectWithCode = appendQueryParam(redirectTo, 'code', code);
    res.redirect(redirectWithCode);
  } catch (error) {
    log.error('[AppCallback] Error processing callback:', error);
    captureAuthIssue({
      stage: 'oauth-callback',
      cause: error,
      req,
      extras: { stateNonce },
    });
    res.status(500).json({ error: 'Failed to process callback' });
  }
});

export default router;
