/**
 * Dev auth bypass, second identity per browser tab.
 *
 * Set `sessionStorage['gr.devBypassUser']` to an id from the API's
 * `DEV_BYPASS_EXTRA_USERS` (e.g. Lena Hoffmann, `00000000-0000-4000-a000-0000000000b2`)
 * and reload: this tab then talks as that user while other tabs stay the default
 * dev user. Only active with `VITE_E2E_AUTH_BYPASS=true` on localhost; the API
 * ignores the header unless the bypass token is valid too.
 */
export const DEV_BYPASS_USER_STORAGE_KEY = 'gr.devBypassUser';

export function getDevBypassUserId(): string | null {
  if (import.meta.env.VITE_E2E_AUTH_BYPASS !== 'true') return null;
  if (typeof window === 'undefined') return null;
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) return null;
  try {
    return window.sessionStorage.getItem(DEV_BYPASS_USER_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

/**
 * Admin flag for the bypass user. The a11y lane needs it for the admin-only
 * tools (`/wrapped`, see `adminToolsGate`); every other run keeps a normal user.
 * Set `sessionStorage['gr.devBypassAdmin'] = 'true'` before the app boots, or start the dev
 * server with `VITE_DEV_BYPASS_ADMIN=true` to make every tab an admin.
 * Same guards as {@link getDevBypassUserId}.
 */
export const DEV_BYPASS_ADMIN_STORAGE_KEY = 'gr.devBypassAdmin';

export function getDevBypassAdmin(): boolean {
  if (import.meta.env.VITE_E2E_AUTH_BYPASS !== 'true') return false;
  if (typeof window === 'undefined') return false;
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) return false;
  // A demo server can make every tab an admin (e.g. for Sites) without touching each tab.
  if (import.meta.env.VITE_DEV_BYPASS_ADMIN === 'true') return true;
  try {
    return window.sessionStorage.getItem(DEV_BYPASS_ADMIN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}
