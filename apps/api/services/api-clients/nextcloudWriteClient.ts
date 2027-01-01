/**
 * Schreibender WebDAV-Zugriff auf eine öffentliche Nextcloud-Freigabe.
 *
 * Getrennt vom Lese-Client (`nextcloudApiClient.ts`), damit der verbfrei
 * bleibt und sein Wächter gilt. Dieser Client kennt genau drei Verben:
 * MKCOL (Ordner anlegen), PUT (neue Datei) und MOVE (umbenennen bzw.
 * verschieben). Es gibt kein DELETE und kein PROPPATCH, und nichts
 * überschreibt: PUT trägt `If-None-Match: *`, MOVE `Overwrite: F`. Ein
 * belegter Name kommt als `exists` zurück, der Aufrufer sucht einen freien.
 *
 * Gebaut wird er nur über `NextcloudShareWriter` (services/files), der vorher
 * prüft, dass die Person an dieser Verbindung das Schreiben eingeschaltet hat.
 *
 * Gemessen 21.12.2026 an wolke.netzbegruenung.de (Link mit „Bearbeiten
 * erlauben"): MKCOL neu 201, vorhanden 405, ohne Elternordner 409; PUT neu
 * 201, vorhanden mit `If-None-Match: *` 412 (Inhalt unverändert); MOVE 201,
 * auf belegtes Ziel mit `Overwrite: F` 412.
 */
import { parseCloudShareLink } from '@gruenerator/shared/utils';
import axios, { type AxiosInstance, type AxiosRequestConfig, type AxiosResponse } from 'axios';

import { assertNoPathEscape } from '../../utils/validation/cloudPaths.js';
import {
  guardedLookup,
  validateUrlForFetch,
  validateUrlSync,
} from '../../utils/validation/urlSecurity.js';

import { NextcloudHttpError, davErrorMessage, type ShareAccess } from './nextcloudApiClient.js';

export type WriteOutcome = 'done' | 'exists';

function encodePath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export class NextcloudWriteClient {
  private readonly webdavUrl: string;
  private readonly origin: string;
  private readonly http: AxiosInstance;

  private constructor({ shareLink, password }: ShareAccess) {
    const parsed = parseCloudShareLink(shareLink);
    if (!parsed) throw new Error('Invalid Nextcloud share link format');
    const check = validateUrlSync(parsed.baseUrl, { allowedProtocols: ['https:'] });
    if (!check.isValid) throw new Error(`Invalid Nextcloud share URL: ${check.error}`);

    this.origin = parsed.baseUrl;
    this.webdavUrl = `${parsed.baseUrl}/public.php/webdav`;
    this.http = axios.create({
      timeout: 60000,
      // Dieselben Schranken wie der Lese-Client: kein Redirect, und die
      // Adresse wird beim Verbinden erneut gegen interne Ziele geprüft.
      maxRedirects: 0,
      lookup: guardedLookup as NonNullable<AxiosRequestConfig['lookup']>,
      // 405 und 412 sind hier Antworten, keine Fehler — der Aufrufer entscheidet.
      validateStatus: () => true,
      headers: { 'User-Agent': 'Gruenerator/1.0', 'X-Requested-With': 'XMLHttpRequest' },
      auth: { username: parsed.shareToken, password: password ?? '' },
    });
  }

  /** Wie beim Lese-Client: zusätzlich die DNS-Prüfung vor dem ersten Aufruf. */
  static async create(access: ShareAccess): Promise<NextcloudWriteClient> {
    const client = new NextcloudWriteClient(access);
    const check = await validateUrlForFetch(client.origin, { allowedProtocols: ['https:'] });
    if (!check.isValid) throw new Error(`Nextcloud URL failed SSRF validation: ${check.error}`);
    return client;
  }

  private urlOf(path: string): string {
    assertNoPathEscape(path);
    const encoded = encodePath(path);
    if (!encoded) throw new NextcloudHttpError('Die Wurzel der Freigabe ist kein Ziel.', 400);
    const url = `${this.webdavUrl}/${encoded}`;
    if (new URL(url).origin !== new URL(this.origin).origin) {
      throw new Error('WebDAV URL origin mismatch');
    }
    return url;
  }

  private outcome(response: AxiosResponse, existsStatus: number): WriteOutcome {
    if (response.status === 201 || response.status === 204) return 'done';
    if (response.status === existsStatus) return 'exists';
    throw new NextcloudHttpError(
      `WebDAV write failed with status ${response.status}`,
      response.status,
      response.statusText,
      davErrorMessage(response.data)
    );
  }

  /** Ordner anlegen. `exists` heißt: es gibt ihn schon. 409: Elternordner fehlt. */
  async createFolder(path: string): Promise<WriteOutcome> {
    const response = await this.http.request({ method: 'MKCOL', url: this.urlOf(path) });
    return this.outcome(response, 405);
  }

  /** Neue Datei ablegen. `exists` heißt: der Name ist belegt, nichts wurde geschrieben. */
  async putNew(path: string, body: Buffer, mimeType: string | null): Promise<WriteOutcome> {
    const response = await this.http.request({
      method: 'PUT',
      url: this.urlOf(path),
      data: body,
      headers: {
        'If-None-Match': '*',
        'Content-Type': mimeType || 'application/octet-stream',
      },
      maxBodyLength: Infinity,
    });
    return this.outcome(response, 412);
  }

  /** Umbenennen oder verschieben. `exists` heißt: das Ziel ist belegt, nichts ist passiert. */
  async move(from: string, to: string): Promise<WriteOutcome> {
    const response = await this.http.request({
      method: 'MOVE',
      url: this.urlOf(from),
      headers: { Destination: this.urlOf(to), Overwrite: 'F' },
    });
    return this.outcome(response, 412);
  }
}
