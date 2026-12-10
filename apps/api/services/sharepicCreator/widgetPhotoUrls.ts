/**
 * Absolute photo URLs for the MCP sharepic widget.
 *
 * The widget renders in a host's sandbox (claude.ai, ChatGPT) and carries no
 * Grünerator session, so the session-gated paths the studio uses
 * (`/api/image-picker/stock-image/…`, `/api/sharepic-vorlagen/assets/…`,
 * `/api/share/<token>/download`) answer it with 401. Each photo a draft names is
 * handed over as a signed `/api/thumbs` URL instead — the server checked the
 * person when it drafted — and a live Unsplash photo by its own public URL.
 */

import {
  SHAREPIC_SCENE_REF,
  SHAREPIC_VORLAGE_REF,
  type SharepicSpec,
} from '@gruenerator/contracts';

import { APP_BASE_URL } from '../../config/mcpServer.js';
import { buildThumbnailUrl } from '../media/thumbnailUrl.js';

import { liveStockPhoto, stockPhotoFile } from './catalog.js';

/** The canvas renders at 1080 wide; 1200 is the nearest tier the endpoint serves. */
const WIDGET_PHOTO_WIDTH = 1200;
const PHOTO_FILE = /^[\w.-]+\.(?:jpe?g|png|webp)$/i;

/** Every string in the spec that names a photo: scenes, Vorlage photos, stock files. */
export function photoRefs(spec: SharepicSpec): string[] {
  const refs = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === 'string') {
      if (
        SHAREPIC_SCENE_REF.test(value) ||
        SHAREPIC_VORLAGE_REF.test(value) ||
        PHOTO_FILE.test(value)
      )
        refs.add(value);
    } else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(spec);
  return [...refs];
}

const absolute = (url: string | null): string | null =>
  url ? (url.startsWith('/') ? `${APP_BASE_URL}${url}` : url) : null;

async function widgetPhotoUrl(ref: string): Promise<string | null> {
  const token = SHAREPIC_SCENE_REF.exec(ref)?.[1];
  if (token)
    return absolute(
      buildThumbnailUrl({ kind: 'media', id: token, v: '1' }, { w: WIDGET_PHOTO_WIDTH })
    );
  if (SHAREPIC_VORLAGE_REF.test(ref) || stockPhotoFile(ref)) {
    const id = Buffer.from(ref, 'utf8').toString('base64url');
    return absolute(
      buildThumbnailUrl({ kind: 'sharepic-photo', id, v: '1' }, { w: WIDGET_PHOTO_WIDTH })
    );
  }
  const live = await liveStockPhoto(ref);
  if (!live) return null;
  const url = new URL(live.url);
  url.searchParams.set('w', String(WIDGET_PHOTO_WIDTH));
  return url.href;
}

/** Ref → absolute URL for every photo the spec names; refs that resolve nowhere are left out. */
export async function widgetPhotoUrls(spec: SharepicSpec): Promise<Record<string, string>> {
  const entries = await Promise.all(
    photoRefs(spec).map(async (ref) => [ref, await widgetPhotoUrl(ref)] as const)
  );
  return Object.fromEntries(entries.filter((e): e is readonly [string, string] => e[1] !== null));
}
