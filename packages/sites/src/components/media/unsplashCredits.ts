/**
 * Credits of the Unsplash photos the editor shows, as the server recorded them when the photo was
 * picked. The picker hands a fresh credit in directly; a draft opened later asks once per URL.
 */
import { type UnsplashCredit, type UnsplashCredits } from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { useEffect } from 'react';
import { create } from 'zustand';

const useCreditsStore = create<{ credits: UnsplashCredits }>(() => ({ credits: {} }));
// URLs already asked for (or being asked for); a failed request lets them be asked again.
const asked = new Set<string>();

export function rememberUnsplashCredit(url: string, credit: UnsplashCredit): void {
  asked.add(url);
  useCreditsStore.setState((state) => ({ credits: { ...state.credits, [url]: credit } }));
}

/** All credits known so far; asks the server for those of `urls` it has not asked about yet. */
export function useUnsplashCredits(urls: Iterable<string>): UnsplashCredits {
  const key = [...new Set(urls)].sort().join('\n');
  const credits = useCreditsStore((state) => state.credits);
  useEffect(() => {
    const missing = key === '' ? [] : key.split('\n').filter((url) => !asked.has(url));
    if (missing.length === 0) return;
    for (const url of missing) asked.add(url);
    const forget = () => missing.forEach((url) => asked.delete(url));
    getContractsClient()
      .unsplash.getCredits({ body: { urls: missing } })
      .then((res) => {
        if (res.status !== 200) return forget();
        useCreditsStore.setState((state) => ({
          credits: { ...state.credits, ...res.body.credits },
        }));
      }, forget);
  }, [key]);
  return credits;
}
