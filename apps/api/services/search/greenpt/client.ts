/**
 * The one way into GreenPT's HTTP API for search, scrape and rerank.
 *
 * Each endpoint keeps its own circuit breaker: a throttled search window says
 * nothing about the scraper. They do share one account budget (600 requests per
 * 15 minutes across all endpoints), which is why every breaker counts 429.
 */

import { env } from '../../../config/env.js';
import { postJson, ProviderHttpError, type PostJsonOptions } from '../providerHttp.js';

const GREENPT_API_BASE = 'https://api.greenpt.ai/v1';

export function greenptConfigured(): boolean {
  return Boolean(env.GREENPT_API_KEY);
}

export function greenptPost<T>(
  path: string,
  opts: Omit<PostJsonOptions<T>, 'provider' | 'url' | 'apiKey'>
): Promise<T> {
  const apiKey = env.GREENPT_API_KEY;
  if (!apiKey) {
    return Promise.reject(
      new ProviderHttpError('GreenPT', 'GREENPT_API_KEY is not configured', null, false)
    );
  }
  return postJson<T>({ ...opts, provider: 'GreenPT', url: `${GREENPT_API_BASE}${path}`, apiKey });
}
