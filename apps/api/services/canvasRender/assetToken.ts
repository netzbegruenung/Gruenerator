/**
 * Asset-Token für den Sharepic-Renderer (`services/canvas-render`).
 *
 * Der Dienst zeichnet ein Sharepic in einem Chromium auf der öffentlichen Seite
 * `/render-host`. Deren Bilder (Stock-Fotos, Uploads, Vorlagen, Sticker) liegen
 * hinter `requireAuth`; eine Sitzung hat der Browser nicht. Deshalb stellt die
 * API je Auftrag dieses Token für die Person aus, für die gerendert wird, und
 * der Dienst hängt es an die Bildanfragen der Seite. `tryResolveUser` nimmt es
 * nur für GET auf `RENDER_ASSET_PATHS` an — mehr als Bilder lesen kann man mit
 * ihm nicht, und nur, was die Person selbst lesen dürfte.
 *
 * Kurzlebig (2 min): ein Auftrag dauert Sekunden. Signiert mit einem
 * Geheimnis, das NUR in der API liegt (`getSecret`), nicht mit dem Dienst-Token
 * `CANVAS_RENDER_TOKEN`, das auch im Container liegt — wer den Container
 * übernimmt, soll sich keine Tokens für andere Personen ausstellen können.
 * Muster: `services/browserAgent/runToken.ts`.
 */

import { createHmac, timingSafeEqual } from 'crypto';

import { env } from '../../config/env.js';

export const RENDER_ASSET_TOKEN_TTL_MS = 2 * 60 * 1000;
const SKEW_MS = 30 * 1000;

/**
 * Was die Render-Seite mit dem Token laden darf: die Bild- und Schriftquellen
 * eines Sharepics. Neue Bildquelle im Editor = hier eintragen, sonst rendert
 * der Dienst den Auftrag nicht (strikt: ein fehlendes Bild ist ein Fehler).
 */
export const RENDER_ASSET_PATHS = [
  '/api/image-picker/stock-image/',
  '/api/sharepic-vorlagen/assets/',
  '/api/share/',
  '/api/media/',
  '/api/studio-assets/',
  '/api/thumbs/',
  '/api/fonts/',
] as const;

export function isRenderAssetRequest(method: string, path: string): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;
  // `..` hat in einem Bildpfad nichts zu suchen; Express normalisiert nicht für uns.
  if (path.includes('..')) return false;
  return RENDER_ASSET_PATHS.some((prefix) => path.startsWith(prefix));
}

/** Feste Kennung der Ableitung; ändern macht alle offenen Tokens ungültig (2 min, egal). */
const DERIVATION_LABEL = 'gruenerator:canvas-render-asset-token';

/**
 * Eigenes `CANVAS_RENDER_ASSET_SECRET`, sonst aus `SESSION_SECRET` abgeleitet
 * (HMAC mit fester Kennung) — wie Medien- und Bildproxy-Signatur. So braucht
 * eine Instanz kein zweites Geheimnis, und es bleibt trotzdem nur in der API:
 * der Dienst kennt weder `SESSION_SECRET` noch die Ableitung. Ohne beides, oder
 * wenn das Dienst-Token gleich einem davon ist, bleibt das Token aus.
 */
function getSecret(): string | null {
  const serviceToken = env.CANVAS_RENDER_TOKEN;
  const own = env.CANVAS_RENDER_ASSET_SECRET?.trim();
  if (own) return own === serviceToken ? null : own;
  const session = env.SESSION_SECRET;
  if (!session || session === serviceToken) return null;
  return createHmac('sha256', session).update(DERIVATION_LABEL).digest('base64url');
}

function sign(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** `<base64url(JSON)>.<sig>`; null ohne konfiguriertes Geheimnis. */
export function signRenderAssetToken(userId: string, now = Date.now()): string | null {
  const secret = getSecret();
  if (!secret) return null;
  const payload = Buffer.from(
    JSON.stringify({ userId, expiresAt: now + RENDER_ASSET_TOKEN_TTL_MS })
  ).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

/** Die Person eines gültigen, nicht abgelaufenen Tokens, sonst null. */
export function verifyRenderAssetToken(token: string, now = Date.now()): string | null {
  const secret = getSecret();
  if (!secret) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) return null;
  const payload = token.slice(0, dot);
  const a = Buffer.from(sign(secret, payload));
  const b = Buffer.from(token.slice(dot + 1));
  // Signatur VOR dem Parsen: ungeprüfte Bytes gehen nicht durch JSON.parse.
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const { userId, expiresAt } = parsed as Record<string, unknown>;
  if (typeof userId !== 'string' || userId.length === 0) return null;
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= now) return null;
  if (expiresAt - now > RENDER_ASSET_TOKEN_TTL_MS + SKEW_MS) return null;
  return userId;
}

/**
 * Kommt eine Asset-Leseanfrage vom Render-Dienst? Dann überspringt sie die
 * CORS-Prüfung (`server.ts`): die Render-Seite läuft im Compose-Netz unter
 * `http://nginx`, und schon ihre Schriften laden beim Start, bevor es einen
 * Auftrag und damit ein Asset-Token gibt. Das Dienst-Token trägt keine Person —
 * wer welches Bild sehen darf, entscheidet weiter allein das Asset-Token.
 */
export function isRenderServiceAssetRequest(
  method: string,
  originalUrl: string,
  header: string | string[] | undefined
): boolean {
  const expected = env.CANVAS_RENDER_TOKEN;
  if (!expected || typeof header !== 'string') return false;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return isRenderAssetRequest(method, originalUrl.split('?')[0] ?? originalUrl);
}
