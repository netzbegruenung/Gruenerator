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

export interface ApiTokenState {
  /** `false` until the stored token has been read; then `token` is final. */
  loaded: boolean;
  token: string | null;
}

/** The stored bearer token, read once. `loaded` tells "still reading" from "none". */
export function useApiTokenState(): ApiTokenState {
  const [state, setState] = useState<ApiTokenState>({ loaded: false, token: null });
  useEffect(() => {
    let alive = true;
    void secureStorage.getToken().then((token) => {
      if (alive) setState({ loaded: true, token });
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

/** The stored bearer token; `null` while loading or signed out. */
export function useApiToken(): string | null {
  return useApiTokenState().token;
}
