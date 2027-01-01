/**
 * HTTP client for CheerioCrawler that keeps the crawl inside the SSRF guard.
 *
 * Crawlee 4 sends plain HTTP crawls through an `IHttpClient` (impit by
 * default, which resolves names in Rust where `guardedLookup` cannot reach).
 * Only the first URL is validated before the crawl, so this client:
 *
 * - connects through `guardedDispatcher`, so every connect re-checks the
 *   resolved addresses (DNS rebinding never reaches a socket), and
 * - never follows a redirect: the 3xx comes back to the request handler, which
 *   fails the crawl and hands the URL to the fetch fallback (safeFetch), which
 *   validates every hop.
 */
import { BaseHttpClient, ResponseWithUrl, type CustomFetchOptions } from '@crawlee/http-client';
import { fetch as undiciFetch, type RequestInit as UndiciRequestInit } from 'undici';

import { guardedDispatcher } from '../../../../../utils/validation/urlSecurity.js';

type SendRequestOptions = Parameters<BaseHttpClient['sendRequest']>[1];

export class GuardedHttpClient extends BaseHttpClient {
  override sendRequest(request: Request, options?: SendRequestOptions): Promise<Response> {
    return super.sendRequest(new Request(request, { redirect: 'manual' }), options);
  }

  protected async fetch(
    request: Request,
    init?: RequestInit & CustomFetchOptions
  ): Promise<Response> {
    // Boundary casts: undici's package types are not the DOM lib's, and global
    // fetch cannot take a dispatcher from this undici version (see safeFetch).
    const response = await undiciFetch(request.url, {
      method: request.method,
      headers: Object.fromEntries(request.headers),
      body: request.body,
      duplex: 'half',
      signal: init?.signal ?? request.signal,
      redirect: 'manual',
      dispatcher: guardedDispatcher,
    } as UndiciRequestInit);
    return new ResponseWithUrl(response.body as ReadableStream | null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers as unknown as HeadersInit,
      url: response.url,
    });
  }
}
