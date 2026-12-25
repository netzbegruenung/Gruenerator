/**
 * Domain Utilities - Uses centralized config
 * @see config/domains.js for domain configuration
 */
import {
  PRIMARY_DOMAIN,
  PRIMARY_URL,
  BRAND,
  URLS,
  ALLOWED_DOMAINS,
  DEV_DOMAINS,
} from '../config/domains.js';

export function getCorsOrigins(includeDevOrigins = false): string[] {
  const origins = ALLOWED_DOMAINS.map((domain) => `https://${domain}`);

  // Tauri desktop app webview origins (custom scheme, fixed for bundled builds
  // — NOT the dev server). The desktop webview fetches the API cross-origin, so
  // without these CORS blocks every request (the origin can't be derived from a
  // domain). macOS/Linux use `tauri://localhost`, Windows uses
  // `http://tauri.localhost`. Mobile is a native HTTP client (no Origin) and
  // needs no entry here.
  origins.push('tauri://localhost', 'http://tauri.localhost');

  // Grünerator für Chrome. Eine Erweiterung hat als Origin ihre Extension-ID,
  // die aus dem `key` im Manifest folgt — sie steht deshalb ausgeschrieben
  // hier, wie die Tauri-Schemata darüber. Ohne diesen Eintrag scheitert nicht
  // erst der API-Aufruf, sondern schon die dynamische Client-Registrierung der
  // Anmeldung (`/api/auth/v2/oauth2/register`): der strikte Validator wirft, und
  // der Fehlerpfad antwortet mit der Keycloak-Anmeldeseite — also HTML, wo der
  // Client JSON erwartet.
  //
  // ACHTUNG: der Web Store vergibt beim ersten Hochladen einen eigenen
  // Schlüssel und damit eine andere ID. Die gehört zusätzlich hierher, sonst
  // kommt die ausgelieferte Fassung nicht am CORS-Gitter vorbei.
  origins.push('chrome-extension://mcogkdgdjackfcpgmncihbobpoijlcio');

  if (includeDevOrigins) {
    origins.push(
      'http://localhost:3000',
      'https://localhost:3000',
      'http://localhost:3001',
      'http://localhost:3002',
      'http://localhost:3003',
      'http://localhost:3210',
      'http://127.0.0.1:3000',
      'http://127.0.0.1:3001',
      'http://127.0.0.1:3002',
      'http://127.0.0.1:3003',
      'http://127.0.0.1:3210',
      'http://localhost:3005',
      'http://127.0.0.1:3005',
      // Office add-in taskpane dev server. Office requires HTTPS even locally,
      // so there is no http:// counterpart.
      'https://localhost:3141',
      'https://127.0.0.1:3141'
    );
  }

  return origins;
}

export { PRIMARY_DOMAIN, PRIMARY_URL, BRAND, URLS, ALLOWED_DOMAINS, DEV_DOMAINS };
