import { useEffect, useState } from 'react';

import { apiOrigin } from '../components/chat/searchImagesView';

import { devBypassHeaders } from './devAuth';
import { secureStorage } from './storage';

export interface ApiMediaSource {
  uri: string;
  headers?: Record<string, string>;
}

/**
 * A media source for `expo-image` / `expo-video` from a root-relative API path
 * (`/api/parteitage/media/…`). Media routes sit behind the session, which on
 * the phone is the bearer token; it only ever goes to the API's own origin.
 */
export function apiMediaSource(path: string, token: string | null, base?: string): ApiMediaSource {
  const origin = apiOrigin(base);
  const uri = path.startsWith('/') ? `${origin}${path}` : path;
  if (!uri.startsWith(`${origin}/`)) return { uri };
  const headers = { ...devBypassHeaders(), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  return Object.keys(headers).length > 0 ? { uri, headers } : { uri };
}

/** The stored bearer token, read once; `null` while loading or signed out. */
export function useApiToken(): string | null {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void secureStorage.getToken().then((t) => {
      if (alive) setToken(t);
    });
    return () => {
      alive = false;
    };
  }, []);
  return token;
}
