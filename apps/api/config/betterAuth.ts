import { cimd } from '@better-auth/cimd';
import { fetchClientMetadataResource } from '@better-auth/cimd/node';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { mcp } from '@better-auth/mcp';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { bearer } from 'better-auth/plugins/bearer';
import { genericOAuth } from 'better-auth/plugins/generic-oauth';
import { jwt } from 'better-auth/plugins/jwt';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from '../database/schema/index.js';
import { loadConfig } from '../database/services/PostgresService/config.js';
import { mobileTokenExchange } from '../plugins/mobileTokenExchange.js';
import { webViewHandoff } from '../plugins/webViewHandoff.js';
import { oauthRequestDefaults } from '../services/auth/oauthRequestDefaults.js';
import { checkSignup, SIGNUP_REFUSAL_MESSAGES } from '../services/auth/signupPolicy.js';
import { createLogger } from '../utils/logger.js';
import { captureAuthIssue } from '../utils/observability/captureAuthIssue.js';
import { redisClient } from '../utils/redis/client.js';

import { USER_ADDITIONAL_FIELDS } from './betterAuthUserFields.js';
import { ALLOWED_DOMAINS } from './domains.js';
import { env } from './env.js';
import { syncLocaleFromProvider } from './localeSync.js';
import { mapKeycloakProfileToUser } from './mapKeycloakProfileToUser.js';
import {
  CHAT_COMPLETIONS_SCOPE,
  MCP_CLIENT_REGISTRATION_SCOPES,
  MCP_CONSENT_PAGE,
  MCP_LOGIN_PAGE,
  MCP_OAUTH_SCOPES_SUPPORTED,
  MCP_RESOURCE_URL,
} from './mcpServer.js';
import { CURRENT_PRODUCT } from './product.js';
import { syncSherpaIdFromAccount } from './sherpaIdSync.js';

import type { BetterAuthPlugin } from 'better-auth';
import type { GenericOAuthConfig } from 'better-auth/plugins/generic-oauth';

const KC_BASE = env.KEYCLOAK_BASE_URL;
const KC_REALM = env.KEYCLOAK_REALM;
const KC_CLIENT_ID = env.KEYCLOAK_CLIENT_ID;
const KC_CLIENT_SECRET = env.KEYCLOAK_CLIENT_SECRET ?? '';
const KC_REALM_URL = `${KC_BASE}/realms/${KC_REALM}`;
const DISCOVERY_URL = `${KC_REALM_URL}/.well-known/openid-configuration`;

const log = createLogger('BetterAuth');

/**
 * Das Land wird hier NICHT mehr gesetzt. Es kommt aus `config/localeSync.ts`,
 * das nur die beiden länder-autoritativen IdPs kennt und bei allen anderen
 * nichts schreibt — siehe die Begründung dort. `mapProfileToUser` legte das Land
 * früher bei der Kontoerstellung an und brauchte deshalb einen Fallback; jetzt
 * füllt der `account.create.after`-Hook es unmittelbar danach, sofern der IdP
 * überhaupt eines nennt.
 */
function keycloakProvider(id: string, idp: string, brokered = true): GenericOAuthConfig {
  return {
    providerId: id,
    clientId: KC_CLIENT_ID,
    clientSecret: KC_CLIENT_SECRET,
    discoveryUrl: DISCOVERY_URL,
    // Ab 1.7 holt `genericOAuth` die Discovery beim Start statt bei der ersten
    // Anmeldung, und ein Provider ohne eigene Endpunkte wird übersprungen, wenn
    // sie scheitert — ein beim Boot kurz unerreichbares Keycloak legte die
    // Anmeldung bis zum nächsten Neustart still. Keycloaks Pfade sind fest; die
    // Discovery liefert weiter Issuer und JWKS für die ID-Token-Prüfung.
    authorizationUrl: `${KC_REALM_URL}/protocol/openid-connect/auth`,
    tokenUrl: `${KC_REALM_URL}/protocol/openid-connect/token`,
    userInfoUrl: `${KC_REALM_URL}/protocol/openid-connect/userinfo`,
    endSessionEndpoint: `${KC_REALM_URL}/protocol/openid-connect/logout`,
    // Ohne Discovery gälte der Provider als reines OAuth und läse `profile.id`,
    // das Keycloak nicht schickt. `sub` ist, was 1.6 als `account_id` schrieb.
    accountSubject: ({ profile }) => profile.sub ?? '',
    scopes: ['openid', 'profile', 'email', 'offline_access'],
    ...(brokered && { authorizationUrlParams: { kc_idp_hint: idp } }),
    mapProfileToUser: (profile: Record<string, unknown>) => mapKeycloakProfileToUser(profile, idp),
  };
}

/**
 * The providers behind the ids in `@gruenerator/shared/auth/loginProviders`.
 * Repeated here because the API cannot import that client module. Greendesk has
 * no `kc_idp_hint`: its realm is the identity provider itself, with sign-up and
 * e-mail verification on Keycloak's own page.
 */
const LOGIN_PROVIDERS_BY_ID: Record<string, GenericOAuthConfig> = {
  'gruenes-netz': keycloakProvider('keycloak-gruenes-netz', 'gruenes-netz'),
  'gruene-oesterreich': keycloakProvider('keycloak-gruene-at', 'gruene-at-login'),
  gruenerator: keycloakProvider('keycloak-gruenerator', 'gruenerator-user'),
  greendesk: keycloakProvider('keycloak-greendesk', 'greendesk', false),
};

/** `null` = the three party logins, never another product's provider. */
const PARTY_LOGIN_IDS = ['gruenes-netz', 'gruene-oesterreich', 'gruenerator'];

const loginConfigs: GenericOAuthConfig[] = (
  CURRENT_PRODUCT.loginProviderIds ?? PARTY_LOGIN_IDS
).map((id) => {
  const config = LOGIN_PROVIDERS_BY_ID[id];
  if (!config) throw new Error(`Unknown login provider "${id}"`);
  return config;
});

/**
 * Session-cookie scope for this deployment, derived from its own base URL:
 * `https://beta.gruenerator.eu` → `.beta.gruenerator.eu`. The leading dot keeps
 * subdomains (`doku.`) inside the same session, which is why prod —
 * whose base URL is the bare `gruenerator.eu` — behaves exactly as it did when
 * the domain was hardcoded. Falls back to that literal when the URL is unset or
 * unparseable, because a missing cookie domain would make Better Auth issue a
 * host-only cookie and log every subdomain user out.
 */
const PARENT_COOKIE_DOMAIN = '.gruenerator.eu';

function deriveCookieDomain(baseUrl: string | null): string {
  if (baseUrl == null || baseUrl === '') return PARENT_COOKIE_DOMAIN;
  try {
    return `.${new URL(baseUrl).hostname}`;
  } catch {
    log.warn('[BetterAuth] BETTER_AUTH_URL=%s is not a URL — cookie domain falls back', baseUrl);
    return PARENT_COOKIE_DOMAIN;
  }
}

const rawCookieDomain =
  env.NODE_ENV === 'production'
    ? (env.COOKIE_DOMAIN ?? deriveCookieDomain(env.BETTER_AUTH_URL ?? null))
    : null;

// For the cookie's Domain attribute a leading dot is meaningless (RFC 6265
// ignores it), so an explicit COOKIE_DOMAIN was free to omit it. The prefix
// derivation below is string-exact — `beta.gruenerator.eu` must not yield
// `ba-eta` — so normalize to the dotted form once.
const cookieDomain =
  rawCookieDomain == null || rawCookieDomain.startsWith('.')
    ? rawCookieDomain
    : `.${rawCookieDomain}`;

/**
 * Narrowing the cookie DOMAIN per instance is not enough — the cookie NAME must
 * differ too. A browser that holds both prod's `.gruenerator.eu` cookie and
 * beta's `.beta.gruenerator.eu` cookie sends BOTH to beta under the same name;
 * RFC 6265 leaves the order of same-named cookies effectively unspecified, so
 * which token Better Auth reads flips between requests. Observed 19.08.2026 on
 * beta: a fresh, live session 401ed on the first store lookup after the 300s
 * cookie-cache window (`session_not_found` on token A, ten seconds later on
 * token B — one of them prod's), tearing a healthy user down. An instance on
 * the parent domain keeps the plain `ba` prefix; every narrower instance gets
 * one derived from its subdomain (`.beta.gruenerator.eu` → `ba-beta`), so the
 * parent-domain cookie can never shadow it. Changing the prefix logs that
 * instance's users out once.
 */
export const SESSION_COOKIE_PREFIX =
  cookieDomain == null || cookieDomain === PARENT_COOKIE_DOMAIN
    ? 'ba'
    : `ba-${cookieDomain.slice(1).split('.')[0]}`;

const pgConfig = loadConfig();
const pool = new pg.Pool(pgConfig);
// Siehe PostgresService: ohne Listener beendet der Fehler einer ruhenden Verbindung den Worker.
pool.on('error', (error) => {
  log.error('Idle client error: %s', error.message);
});
const db = drizzle(pool, { schema });

/**
 * Der MCP-Autorisierungsserver, vor `betterAuth()` gebaut, weil sein Typ eine
 * Zurechtrückung braucht.
 *
 * **Wurzel.** `better-call` führt `zod` als OPTIONALEN Peer. Bei
 * `@better-auth/mcp` ist `better-call` selbst ein Peer und wird daher aus dem
 * Kontext von `apps/api` aufgelöst — wo unser bewusster `zod: ^3.24.1`-Pin
 * gilt. `better-auth` und `@better-auth/core` führen dasselbe Paket als echte
 * Abhängigkeit mit eigenem zod 4. Im Lockfile stehen deshalb
 * `better-call@1.4.0(zod@4.5.4)` und `better-call@1.4.0(zod@3.25.76)`
 * nebeneinander, und TypeScript hält deren `EndpointOptions` für verschieden.
 *
 * **Warum es nicht bei einer Meldung bleibt.** Solange der Fehler steht, fällt
 * `betterAuth()` auf seinen Basistyp zurück: `BetterAuthUser` verliert
 * sämtliche `additionalFields` (`is_admin`, `locale`, `first_name`, …) UND
 * `auth.api.getSession()` liefert `any` — quer durch `authMiddleware`,
 * `appLogin`, `resolveUpgradeAuth`, `userProfileContractRouter`,
 * `OffboardingService`. `tsc` schweigt dazu (`skipLibCheck`), erst ESLints
 * `no-unsafe-*` macht es sichtbar. Ein `@ts-expect-error` hilft nicht: es
 * unterdrückt die Meldung und lässt den Schaden stehen.
 *
 * **Deshalb die Behauptung, und zwar aufs ganze Plugin.** Gemessen gegen die
 * Auflösung, die die CI tatsächlich installiert: eine engere Behauptung nur auf
 * `endpoints` reicht dort NICHT, das `any` bleibt. Preis ist, dass die
 * Endpunkte dieses Plugins in `auth.api` nur generisch typisiert sind — die
 * eine Stelle, die einen davon braucht, steht in `server.ts` und sagt es dort.
 *
 * **Auflösbar** nur, indem `apps/api` auf zod 4 geht. `pnpm.overrides`
 * (`better-call>zod`, `@better-auth/mcp>zod`) erreichen optionale Peers nicht,
 * `packageExtensions` ändern den Lockfile an der Stelle nicht, und
 * `better-call` direkt in `apps/api` zu deklarieren kippt es ins Gegenteil
 * (37 von 38 Verweisen auf zod 3) — alles drei gemessen.
 */
const rawMcpPlugin = mcp({
  loginPage: MCP_LOGIN_PAGE,
  consentPage: MCP_CONSENT_PAGE,
  resource: MCP_RESOURCE_URL,
  // Alles, was ausgestellt werden darf — nicht nur die MCP-Rechte. Fehlt
  // `chat:completions` hier, weist der Server die Anfrage des Excel-Add-ins als
  // unbekannten Scope ab.
  scopes: [...MCP_OAUTH_SCOPES_SUPPORTED],
  // Was ein frisch registrierter Client bekommt. Bewusst enger als `scopes` —
  // siehe die Begründung an der Konstante.
  clientRegistrationDefaultScopes: [...MCP_CLIENT_REGISTRATION_SCOPES],
  // Ohne diese Zeile weist `/oauth2/register` die Registrierung des
  // Excel-Add-ins mit `invalid_scope` ab. 1.7 speichert sie in JEDEM
  // dynamischen Client mit — die Vorgabe ohne `scope` setzt deshalb
  // `oauthRequestDefaults` unten (#3668).
  clientRegistrationAllowedScopes: [CHAT_COMPLETIONS_SCOPE],
  accessTokenExpiresIn: 3600,
  refreshTokenExpiresIn: 60 * 60 * 24 * 30,
  // 1.7 schaltet die dynamische Registrierung nicht mehr mit `mcp()` mit ein;
  // ohne diese zwei Flaggen antwortet `/oauth2/register` mit 403 und kein
  // MCP-Konnektor kommt mehr durch die Erstverbindung.
  allowDynamicClientRegistration: true,
  allowUnauthenticatedClientRegistration: true,
  // Der Standard ist `true` und verlangt für jede angefragte Ressource eine
  // Zeile in `ba_oauth_client_resources`. Die aus 1.6 übernommenen Clients
  // haben keine — die Verknüpfung entsteht erst bei einer Registrierung unter
  // 1.7 —, sie liefen sonst am Token-Endpunkt auf `invalid_target`. Es gibt
  // genau eine Ressource, also kostet das Abschalten hier keine Trennschärfe.
  enforcePerClientResources: false,
  // PKCE: kein Schalter nötig — 1.7 verlangt es, solange ein Client es nicht
  // ausdrücklich abwählt (`requirePKCE ?? true`, auch für übernommene Clients).
});

const mcpPlugin = rawMcpPlugin as unknown as BetterAuthPlugin;

// One-shot config snapshot at module load — answers "what URL did the
// container actually pick up?" without requiring a request to fire.
log.info(
  '[BetterAuth Config] baseURL=%s, basePath=/api/auth/v2, NODE_ENV=%s, allowedDomains=%d',
  env.BETTER_AUTH_URL ?? 'NOT_SET (Better Auth will infer from request host)',
  env.NODE_ENV,
  ALLOWED_DOMAINS.length
);

export const auth = betterAuth({
  // `debugLogs: true` makes the Drizzle adapter print every query in three
  // separate multi-line entries (input, DB result, parsed result), each
  // dumping the full row including JWT bodies. That's ~170 lines per query
  // and ~1200 lines per signin flow. Useful for active debugging of Better
  // Auth's internal query path, useless in production. Gated to LOG_LEVEL.
  // The databaseHooks below still emit structured one-line events for
  // session/account/user create+update, which covers normal observability.
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema,
    debugLogs: env.LOG_LEVEL === 'debug',
  }),
  ...(env.BETTER_AUTH_URL != null && { baseURL: env.BETTER_AUTH_URL }),
  basePath: '/api/auth/v2',
  // Kein Client nutzt Better Auths eigene Profil-Route; Profiländerungen laufen
  // über `userProfileContract`. Abgeschaltet, damit Kernfelder wie `name` und
  // `image` nicht an dessen Feldliste vorbei schreibbar sind.
  disabledPaths: ['/update-user'],

  // Pipe Better Auth's internal logs to stdout. Level is gated to LOG_LEVEL
  // so production gets only warn+error (sign-in failures, anomalies) while
  // active debugging with LOG_LEVEL=debug gets the full firehose. Routes to
  // `console.*` directly because Winston's variadic overloads don't accept
  // dynamic spreads cleanly. The `unknown[]` cast narrows Better Auth's
  // `any[]` callback signature to satisfy no-unsafe-argument.
  //
  // Known-benign error downgrade: "Failed to parse state" fires whenever
  // an OAuth callback URL is replayed after the one-shot verification row
  // was already consumed or its 10-minute TTL expired. Common triggers are
  // link-preview bots prefetching the callback (Slack, iMessage), browser
  // back button after a successful login, and tabs left open across the
  // TTL window. Better Auth's own fallback already redirects the user to
  // `?error=please_restart_the_process`, so the user experience is fine —
  // the only damage was the full `StateError` object landing in the prod
  // error log and looking like a real incident. We downgrade to warn with
  // a one-line summary so a genuine attack pattern (spike in rate) is
  // still visible while routine replay noise stops paging anyone.
  logger: {
    level: env.LOG_LEVEL === 'debug' ? 'debug' : 'warn',
    log: (level, message, ...rawArgs) => {
      const args: unknown[] = rawArgs;
      if (level === 'error' && message === 'Failed to parse state') {
        const err = args[0] as { code?: string; message?: string } | undefined;
        console.warn(
          `[BA:warn] oauth state replay code=${err?.code ?? 'unknown'} (benign: expired or already-consumed callback)`
        );
        return;
      }
      // Known Better Auth secondary-storage corruption: a partial/corrupt
      // `ba:<token>` Redis value makes deleteSession early-return WITHOUT
      // deleting the DB row or firing hooks — leaving a revoked session's row
      // alive (a silent half-logged-in source). Not benign; alert on it.
      if (
        level === 'error' &&
        typeof message === 'string' &&
        /not found in secondary storage/i.test(message)
      ) {
        captureAuthIssue({ stage: 'better-auth', cause: new Error(message), extras: { args } });
      }
      const sink =
        level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
      sink(`[BA:${level}]`, message, ...args);
    },
  },

  user: {
    modelName: 'profiles',
    fields: {
      name: 'display_name',
      image: 'avatar_url',
      emailVerified: 'email_verified',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    additionalFields: USER_ADDITIONAL_FIELDS,
  },

  session: {
    modelName: 'ba_sessions',
    fields: {
      expiresAt: 'expires_at',
      ipAddress: 'ip_address',
      userAgent: 'user_agent',
      userId: 'user_id',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    expiresIn: 30 * 24 * 60 * 60,
    updateAge: 24 * 60 * 60,
    storeSessionInDatabase: true,
    cookieCache: {
      enabled: true,
      // 300s = Better Auth's default. This is the IDLE-TOLERANCE window: while
      // the signed `ba.session_data` snapshot is valid, getSession answers from
      // it without a store lookup, so an idle user isn't logged out for up to
      // 5 min. A previous change to 60s cut that to ~1 min and logged idle users
      // out far too aggressively. The prolonged "half logged in" state is
      // prevented by the unified 401 teardown (getSession stays authoritative
      // on real 401s via disableCookieCache) — NOT by shrinking this window, so
      // 300s is the right value. Do NOT disable: that puts Redis/PG on every
      // request's hot path.
      maxAge: 300,
    },
    additionalFields: {
      push_token: { type: 'string', required: false },
      device_name: { type: 'string', required: false },
      device_type: { type: 'string', required: false, defaultValue: 'web' },
    },
  },

  account: {
    modelName: 'ba_accounts',
    fields: {
      userId: 'user_id',
      accountId: 'account_id',
      providerId: 'provider_id',
      accessToken: 'access_token',
      refreshToken: 'refresh_token',
      accessTokenExpiresAt: 'access_token_expires_at',
      refreshTokenExpiresAt: 'refresh_token_expires_at',
      idToken: 'id_token',
      password: 'password',
      scope: 'scope',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    // Trust the product's Keycloak providers for account linking. Without this,
    // Better Auth's link-account.mjs:18-26 refuses to link an OAuth account
    // to an existing user unless the provider is trusted OR the OAuth profile
    // returns email_verified: true. Some Keycloak realms don't always return
    // a verified email claim, which causes `account_not_linked` errors on
    // sign-in. All three IdPs route through trusted Keycloak realms, so
    // trusting them is safe.
    // `requireLocalEmailVerified` defaults to `true` since better-auth 1.6.11.
    // It's a SECOND, separate gate from `trustedProviders`: even a trusted
    // provider is refused with `account_not_linked` when the *existing local*
    // user has `email_verified = false` (link-account.mjs: `requireLocalEmailVerified
    // && !dbUser.user.emailVerified`). Many of our profiles were created via OAuth
    // before the email_verified claim was reliably stored, so they sit at false —
    // and the upgrade to 1.6.11 silently started rejecting their first login via a
    // second IdP (e.g. an existing Grünerator-login account signing in via Grünes
    // Netz). We disable it because the threat it defends against (ghost-account
    // hijacking via local email/password signup) does not exist here: there is no
    // `emailAndPassword` provider, all auth flows through the three Keycloak realms
    // we operate, and `trustedProviders` is restricted to exactly those realms.
    accountLinking: {
      enabled: true,
      // Open sign-up: only a verified address may join an existing account, or
      // anyone could take one over by registering its address.
      requireLocalEmailVerified: !CURRENT_PRODUCT.partyMembership,
      trustedProviders: CURRENT_PRODUCT.partyMembership
        ? loginConfigs.map((c) => c.providerId)
        : [],
    },
  },

  verification: {
    modelName: 'ba_verification',
    // Load-bearing for the MCP OAuth flow, not a preference. With
    // `secondaryStorage` set and this flag off, verification values live ONLY
    // in Redis — and `updateVerificationByIdentifier` re-keys the OAuth code
    // under its OLD Redis key while returning before it ever reaches the DB
    // (better-auth 1.6.25, db/internal-adapter.mjs). The consent step is the
    // one caller that changes the identifier, so the code handed to the client
    // never exists as a key and the token endpoint answers `invalid_grant`.
    storeInDatabase: true,
    fields: {
      expiresAt: 'expires_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },

  // Redis failures must not bubble into Better Auth's session resolution:
  // `get` returning null falls back to the Postgres session row
  // (storeSessionInDatabase: true), and a lost `set` only skips the cache.
  // `delete` is the exception — swallowing it would leave a revoked session
  // readable from Redis until its TTL expires, so it logs and rethrows.
  secondaryStorage: {
    get: async (key) => {
      try {
        const value = await redisClient.get(`ba:${key}`);
        return value ?? null;
      } catch (err) {
        log.warn('secondaryStorage.get failed for ba:%s — falling back to DB: %s', key, err);
        return null;
      }
    },
    // Neu und verpflichtend seit 1.7. Für Einmalwerte (Verifikations-Codes)
    // gedacht; `GETDEL` erledigt das in einem Schritt, ohne das Fenster
    // zwischen Lesen und Löschen, in dem ein zweiter Prozess denselben Wert
    // noch einmal bekäme. Fehlerbehandlung wie bei `get`: mit
    // `verification.storeInDatabase: true` ist Postgres der Rückfall.
    getAndDelete: async (key) => {
      try {
        const value = await redisClient.getDel(`ba:${key}`);
        return value ?? null;
      } catch (err) {
        log.warn(
          'secondaryStorage.getAndDelete failed for ba:%s — falling back to DB: %s',
          key,
          err
        );
        return null;
      }
    },
    // Neu und verpflichtend seit 1.7: die Ratenbegrenzung (`storage:
    // 'secondary-storage'` weiter unten) zählt darüber. `INCR` + `EXPIRE` in
    // einem Lua-Skript, weil beides zusammen atomar sein muss: als zwei
    // Aufrufe kann der Prozess dazwischen sterben und der Zähler bliebe ohne
    // Ablauf stehen — dieser Eimer wäre dann dauerhaft dicht. Das `if` sorgt
    // dafür, dass nur die Anlage die Frist setzt, spätere Zählschritte sie
    // also nicht verlängern.
    increment: async (key, ttl) => {
      try {
        const count = await redisClient.eval(
          "local c = redis.call('INCR', KEYS[1]) if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return c",
          { keys: [`ba:${key}`], arguments: [String(ttl)] }
        );
        return typeof count === 'number' ? count : Number(count);
      } catch (err) {
        // Bewusst durchlassen statt die Anfrage zu killen: ein totes Redis
        // legte sonst jeden ratenbegrenzten Endpunkt lahm. 0 heisst „unter
        // jedem Limit"; der Schutz fällt für die Dauer der Störung weg, was
        // die Fehlerzeile sichtbar macht.
        log.error('secondaryStorage.increment failed for ba:%s — rate limit open: %s', key, err);
        return 0;
      }
    },
    set: async (key, value, ttl) => {
      try {
        if (ttl) {
          await redisClient.set(`ba:${key}`, value, { EX: ttl });
        } else {
          await redisClient.set(`ba:${key}`, value);
        }
      } catch (err) {
        log.warn('secondaryStorage.set failed for ba:%s — cache write skipped: %s', key, err);
      }
    },
    delete: async (key) => {
      try {
        await redisClient.del(`ba:${key}`);
      } catch (err) {
        log.error('secondaryStorage.delete failed for ba:%s — session revocation at risk', key);
        throw err;
      }
    },
  },

  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    storage: 'secondary-storage',
    customRules: {
      '/sign-in/*': { window: 60, max: 10 },
      '/sign-up/*': { window: 60, max: 5 },
      '/forget-password': { window: 60, max: 3 },
    },
  },

  trustedOrigins: [
    'gruenerator://',
    // Tauri desktop app webview origins — Better Auth rejects untrusted origins
    // (CSRF protection). macOS/Linux: tauri://localhost, Windows: http://tauri.localhost.
    'tauri://localhost',
    'http://tauri.localhost',
    ...ALLOWED_DOMAINS.map((d) => `https://${d}`),
    ...(env.NODE_ENV === 'development'
      ? ['exp://', 'http://localhost:3000', 'http://localhost:5050']
      : []),
  ],

  advanced: {
    trustedProxyHeaders: true,
    ipAddress: {
      ipAddressHeaders: ['x-forwarded-for', 'x-real-ip'],
    },
    cookiePrefix: SESSION_COOKIE_PREFIX,
    database: {
      generateId: false,
    },
    // The cookie domain must be narrower than the set of instances that share
    // it, or they overwrite each other's session cookie. beta and prod both run
    // with NODE_ENV=production and therefore both wrote `ba.session_token` on a
    // hardcoded `.gruenerator.eu` while using SEPARATE databases: whichever host
    // wrote last won the cookie, and the other could no longer resolve the token
    // (observed as a 401 `session_not_found` with `db=absent` on a session row
    // that was alive and unexpired).
    //
    // The default is derived from BETTER_AUTH_URL because that is already set
    // per deployment and is the origin Better Auth treats as canonical anyway —
    // so a new instance cannot forget to narrow its cookie. NOT derived from
    // the instances registry (`@gruenerator/shared/instances`): server-side that
    // resolves through INSTANCE_ID alone, which only the bgst pillar sets, so
    // prod AND beta would both land on the `production` fallback and share the
    // parent domain again. That fallback is deliberately soft for the notebook
    // gate it was built for; for cookie scope the same softness points the wrong
    // way. COOKIE_DOMAIN stays as the explicit override.
    //
    // The domain alone does not isolate instances — see SESSION_COOKIE_PREFIX
    // above for why the cookie name is derived from the same value.
    crossSubDomainCookies: {
      enabled: true,
      ...(cookieDomain != null ? { domain: cookieDomain } : {}),
    },
  },

  // Database hooks emit one line per meaningful auth event. The previous
  // shape had `before` hooks that just announced the upcoming write — they
  // carried no diagnostic value beyond the matching `after` hook (if the
  // write fails, you'd see the error from Better Auth, not our log), so
  // they were dropped. Six lines of noise per signin removed.
  databaseHooks: {
    user: {
      create: {
        // Parteien-Logins entscheiden schon am IdP, wer hineindarf. Ohne sie
        // prüft die API selbst, bevor das Profil entsteht. Der `code` landet als
        // `?error=` auf der Fehlerseite.
        ...(!CURRENT_PRODUCT.partyMembership && {
          before: async (user: { email: string; emailVerified: boolean }) => {
            const verdict = checkSignup(user, {
              mode: env.SIGNUP_MODE,
              allowed: env.SIGNUP_ALLOWED_EMAILS.split(','),
            });
            if (verdict === 'ok') return;
            throw new APIError('FORBIDDEN', {
              code: verdict,
              message: SIGNUP_REFUSAL_MESSAGES[verdict],
            });
          },
        }),
        after: async (user) => {
          log.info(`[Auth] user-created id=${user.id}`);
          if (!CURRENT_PRODUCT.partyMembership) return;
          const { addUserToSystemGroup } = await import('../services/groups/systemGroup.js');
          await addUserToSystemGroup(user.id);
        },
      },
      update: {
        after: async (user) => {
          log.info(`[Auth] user-updated id=${user.id}`);
        },
      },
    },
    session: {
      create: {
        after: async (session) => {
          log.info(
            `[Session] created id=${session.id} user=${session.userId} token=${session.token?.slice(0, 8) ?? 'NONE'} expires=${session.expiresAt instanceof Date ? session.expiresAt.toISOString() : String(session.expiresAt)}`
          );
          // A new session is a login — the only writer of `profiles.last_login`
          // (admin overview, `getProfileStats().active_users`). Rolling refresh
          // goes through `update`, not here. The row always exists, also on a
          // first login: the user model IS `profiles`, and `ba_sessions.user_id`
          // is a NOT NULL FK to it. Best effort: never fail the login.
          try {
            await db
              .update(schema.profiles)
              .set({ last_login: new Date() })
              .where(eq(schema.profiles.id, session.userId));
          } catch (err) {
            log.warn(
              `[Session] last_login write failed user=${session.userId}: ${(err as Error).message}`
            );
          }
          // Deliver one-off product announcements (e.g. new Pride avatars) on
          // login — once per user, idempotent, best-effort.
          const { deliverLoginAnnouncements } =
            await import('../services/notifications/loginAnnouncements.js');
          await deliverLoginAnnouncements(session.userId);
          // Alles Weitere braucht Parteimitgliedschaft bzw. Parteiquellen.
          if (!CURRENT_PRODUCT.partyMembership) return;
          // Bestätigte LV-Adresse → LGS-Rolle ergänzen und ins LV-Projekt
          // (services/groups/landesverbandProjects.ts). Nicht abgewartet, wirft nie.
          const { syncLandesverbandAccess } =
            await import('../services/groups/landesverbandProjects.js');
          void syncLandesverbandAccess(session.userId);
          // Tagesbriefing: start building today's briefing while the OAuth
          // redirect is still on its way back — not awaited, it never blocks or
          // fails the login (`ensureDailyBriefing` does not throw).
          const { ensureDailyBriefing } =
            await import('../services/briefing/ensureDailyBriefing.js');
          void ensureDailyBriefing(session.userId);
          // Startvorschläge: vorrechnen, damit /start sie gleich nach dem Login
          // zeigt — gleiche Sperre und Frische-Regel wie der Lese-Endpoint.
          const { warmStartSuggestions } = await import('../services/startSuggestions/service.js');
          void warmStartSuggestions(session.userId);
        },
      },
      // Rolling refresh (updateAge: 24h) touches the session at most once per
      // user per day — so this line is low-volume and makes rotation visible.
      // A user rotating more than once a day is anomalous (rotation-loop bug).
      update: {
        after: async (session) => {
          log.info(
            `[Session] rotated id=${session.id} user=${session.userId} token=${session.token?.slice(0, 8) ?? 'NONE'} expires=${session.expiresAt instanceof Date ? session.expiresAt.toISOString() : String(session.expiresAt)}`
          );
        },
      },
      // First-time visibility into revocation AND expiry-purge-on-read. `reason`
      // is inferred from expiry: a row whose expiresAt is already past was
      // purged when getSession read it; otherwise it's an explicit sign-out.
      delete: {
        after: async (session) => {
          const expiresAt =
            session.expiresAt instanceof Date ? session.expiresAt : new Date(session.expiresAt);
          const expired = expiresAt.getTime() < Date.now();
          log.info(
            `[Session] deleted id=${session.id} user=${session.userId} token=${session.token?.slice(0, 8) ?? 'NONE'} expired=${expired} reason=${expired ? 'expired-on-read' : 'revoked'}`
          );
        },
      },
    },
    account: {
      create: {
        after: async (account) => {
          log.info(
            `[Auth] account-linked id=${account.id} provider=${account.providerId} user=${account.userId}`
          );
          await syncLocaleFromProvider(db, account.userId, account.providerId);
          if (!CURRENT_PRODUCT.partyMembership) return;
          await syncSherpaIdFromAccount(
            db,
            account.userId,
            account.providerId,
            account.idToken ?? null
          );
        },
      },
      update: {
        after: async (account) => {
          log.info(
            `[Auth] account-updated id=${account.id} provider=${account.providerId} user=${account.userId}`
          );
          await syncLocaleFromProvider(db, account.userId, account.providerId);
          if (!CURRENT_PRODUCT.partyMembership) return;
          await syncSherpaIdFromAccount(
            db,
            account.userId,
            account.providerId,
            account.idToken ?? null
          );
        },
      },
    },
  },

  // Surface SILENT OAuth-callback failures. handleOAuthUserInfo ends a failed
  // sign-in with `throw ctx.redirect(errorURL?error=<code>)` — `account_not_linked`,
  // `email_is_missing`, `email_doesn't_match`, plus any error Keycloak passes
  // through. A thrown redirect is NOT an error, so `onAPIError` below never fires,
  // and Better Auth's own "account isn't linked" warning is `isDevelopment()`-gated
  // — so in production these failures leave no trace at all (this is exactly what
  // made the 1.6.11 `requireLocalEmailVerified` regression invisible). The caught
  // redirect sets `responseHeaders` (carrying `location`) before `runAfterHooks`
  // runs, so this after-hook can read the error code off the redirect target and
  // log + cluster it in GlitchTip (`auth.stage=oauth-callback`, fingerprint per
  // code). Benign replay/expiry codes are skipped to keep bot noise out.
  hooks: {
    before: oauthRequestDefaults(MCP_CLIENT_REGISTRATION_SCOPES, MCP_RESOURCE_URL),
    after: createAuthMiddleware(async (ctx) => {
      // 1.7 macht aus jedem genericOAuth-Provider einen echten
      // Social-Provider: der Rückweg heißt jetzt `/callback/:id`, nicht
      // mehr `/oauth2/callback/:id` — dieser Pfad gehört ab 1.7 dem
      // OAuth-Provider-Plugin. Bliebe das Präfix stehen, feuerte dieser
      // Haken nie wieder und die stillen Callback-Fehler wären erneut
      // unsichtbar, ohne dass irgendetwas rot würde.
      if (!ctx.path.startsWith('/callback/')) return;
      const location = ctx.context.responseHeaders?.get('location');
      if (location == null) return;
      let code: string | null = null;
      try {
        code = new URL(location, env.BETTER_AUTH_URL ?? 'http://localhost').searchParams.get(
          'error'
        );
      } catch {
        code = null;
      }
      // A refused sign-up is the gate working, not a failed callback.
      if (code === 'not_invited' || code === 'unverified') return;
      if (code == null || code === 'please_restart_the_process' || code === 'state_mismatch') {
        return;
      }
      const providerId = ctx.path.split('/').pop() ?? 'unknown';
      log.warn(`[Auth] oauth-callback provider=${providerId} redirected with error=${code}`);
      const synthetic = new Error(`oauth-callback redirected with error=${code}`);
      synthetic.name = code;
      captureAuthIssue({ stage: 'oauth-callback', cause: synthetic, extras: { providerId, code } });
    }),
  },

  // Forward Better Auth's caught endpoint errors (sign-in, sign-up, callback,
  // token-exchange, etc.) to GlitchTip. Without this, errors that Better Auth
  // handles internally (responding 400/401 to the client) never reach the
  // Express error middleware and never reach Sentry. The "Failed to parse
  // state" warn-downgrade in the `logger:` block above still suppresses
  // benign OAuth replays; `isBenignAuthError` inside `captureAuthIssue`
  // catches any that slip through, and the sentinel on already-captured
  // errors prevents double-capture from plugin endpoints that have already
  // called `captureAuthIssue` before re-throwing.
  onAPIError: {
    // Without a party login, a refused sign-up has to reach a page of the web
    // app, not Better Auth's built-in one.
    ...(!CURRENT_PRODUCT.partyMembership && { errorURL: '/login' }),
    onError: (error, ctx) => {
      const path = (ctx as { path?: unknown } | undefined)?.path;
      const pathStr = typeof path === 'string' ? path : 'unknown';
      const stage = pathStr.includes('token-exchange')
        ? 'token-exchange'
        : pathStr.includes('callback')
          ? 'oauth-callback'
          : 'better-auth';
      captureAuthIssue({ stage, cause: error, extras: { path: pathStr } });
    },
  },

  plugins: [
    // Pflicht ab 1.7, nicht Kür: der Autorisierungsserver signiert Access- und
    // ID-Token damit und veröffentlicht die Schlüssel unter
    // `/api/auth/v2/jwks`. Das ersetzt das alte Modell „opakes Token +
    // Datenbank-Nachschlag" — Ressourcenserver prüfen jetzt gegen JWKS, was
    // auch der Grund ist, warum `getMcpSession` ersatzlos entfallen ist.
    jwt(),
    genericOAuth({ config: loginConfigs }),
    bearer(),
    mobileTokenExchange(),
    // Hands the mobile Bearer session to an embedded WebView as a real cookie.
    // Must sit after `bearer()` — it resolves the caller via that plugin.
    webViewHandoff(),
    // OAuth 2.1 AS (DCR + PKCE) for the authenticated MCP endpoint. Keycloak
    // stays the only IdP: /oauth2/authorize rides the existing session, the
    // after-hook resumes the flow post-login. Die Zustimmungsseite steuert ab
    // 1.7 das Plugin selbst — der Shim in `server.ts` ist deshalb entfallen.
    mcpPlugin,
    // Client ID Metadata Documents: MCP 2026-07-28 verlangt sie normativ.
    // Der Node-Transport bringt die geforderte Härtung mit (DNS einmal
    // auflösen, Adresse an die Verbindung pinnen, Weiterleitungen nicht
    // folgen) — genau das, was sich nicht durch Umwickeln von `fetch`
    // nachbauen lässt.
    cimd({
      fetchClientMetadataResource,
      metadataProfile: 'mcp-2026-07-28',
    }),
  ],
});

// Seit 1.7 schreibt die Initialisierung in die Datenbank (`mcp()` legt seine
// Ressource an), und das Promise dahinter wartet niemand ab: ohne Datenbank
// wurde daraus eine unbehandelte Ablehnung — in jeder Testdatei, die dieses
// Modul auch nur transitiv lädt, und im Betrieb ohne Hinweis im Log. Anfragen
// scheitern weiterhin laut, weil jede `$context` selbst abwartet.
auth.$context.catch((err: unknown) => {
  log.error('[BetterAuth] initialization failed: %s', err);
});

export type BetterAuthType = typeof auth;
export type BetterAuthSession = typeof auth.$Infer.Session;

// Better Auth's `$Infer.Session.user` already includes every column declared
// in `additionalFields` above — `avatar_robot_id`, `is_admin`, `first_name`,
// all feature flags etc. are typed as `T | null | undefined` (null because
// Better Auth stores unset optional columns as SQL NULL). We expose this
// type directly; `authMiddleware.toBetterAuthUser()` coerces null → undefined
// and Zod's `.default(...)` on the schema fills the final values.
export type BetterAuthUser = typeof auth.$Infer.Session.user;
