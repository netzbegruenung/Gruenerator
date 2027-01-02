/**
 * What a shared link shows in a messenger, per kind of share page. Every
 * resolver answers for a visitor WITHOUT a session — the person receiving the
 * link — and reuses the check the share page's own API applies. null means
 * "nothing to show": unknown, private, expired or blocked items keep the
 * generic card and never reveal that they exist.
 */
import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';
import { type Request } from 'express';

import { getPostgresInstance } from '../../database/services/PostgresService/PostgresService.js';
import { canRead } from '../../routes/explainables/explainableAccess.js';
import { moderationAccess, shareLinkExpired } from '../../routes/share/shareFileRouter.js';
import { getExplainableByShareToken } from '../explainables/explainableRepository.js';
import { PollError } from '../schedulePolls/pollError.js';
import { openPoll } from '../schedulePolls/pollService.js';
import { getSharedMediaService } from '../share/shareServices.js';
import { getSubtitlerShareService } from '../subtitler/shareService.js';
import { loadSharedTemplate } from '../templates/sharedTemplateLoader.js';

import { loadDocPreview } from './docPreview.js';

export interface ResolvedPreview {
  title: string;
  description: string;
  /** Path on this instance, or an absolute URL; anyone may fetch it. */
  image: string | null;
}

type Resolver = (key: string, req: Request) => Promise<ResolvedPreview | null>;

const explainable: Resolver = async (token) => {
  const row = await getExplainableByShareToken(token);
  if (!row || canRead(row, null) !== 'viewer') return null;
  const drawn = row.content.sections.findIndex((s) => s.image?.status === 'done');
  return {
    title: row.title,
    description: row.content.summary,
    image:
      drawn >= 0 ? `/api/explainables/shared/${encodeURIComponent(token)}/images/${drawn}` : null,
  };
};

const MEDIA_FALLBACK_TITLE: Record<string, string> = {
  image: 'Geteiltes Bild',
  video: 'Geteiltes Video',
  audio: 'Geteilte Audiodatei',
  transfer: 'Geteilte Dateien',
};

const media: Resolver = async (token, req) => {
  const service = await getSharedMediaService();
  const share = await service.getShareByToken(token);
  if (!share || shareLinkExpired(share, req)) return null;
  if ((await moderationAccess(share, req)) !== 'open') return null;
  // A transfer behind a password shows nothing: a preview is fetched and cached
  // by the messenger's servers, which never see the password.
  if (share.password_hash) return null;
  const base = `/api/share/${encodeURIComponent(token)}`;
  // Shares made by the app carry their file name as title; that is no headline.
  const title = share.title && !/\.[a-z0-9]{2,5}$/i.test(share.title) ? share.title : null;
  return {
    title: title || MEDIA_FALLBACK_TITLE[share.media_type] || 'Geteiltes Medium',
    description: 'Geteilt über den Grünerator',
    image:
      share.media_type === 'image'
        ? `${base}/preview?w=1200`
        : share.thumbnail_path
          ? `${base}/thumbnail`
          : null,
  };
};

const video: Resolver = async (token) => {
  const service = getSubtitlerShareService();
  await service.ensureInitialized();
  const share = await service.getShareByToken(token);
  if (!share || share.expired) return null;
  return {
    title: share.title || 'Geteiltes Video',
    description: 'Geteilt über den Grünerator',
    image: share.thumbnail_path
      ? `/api/subtitler/share/${encodeURIComponent(token)}/thumbnail`
      : null,
  };
};

const board: Resolver = async (id) => {
  // Same visibility as GET /api/boards/public/:id, which tells a visitor the
  // title of a login-only board too.
  const rows = await getPostgresInstance().query<{ title: string }>(
    `SELECT cd.title
       FROM collaborative_documents cd
      WHERE cd.id = $1 AND cd.document_subtype = 'boards' AND cd.is_deleted = false
        AND (cd.share_mode != 'private' OR cd.is_public = true)`,
    [id]
  );
  if (rows.length === 0) return null;
  return { title: rows[0].title || 'Board', description: 'Board im Grünerator', image: null };
};

/**
 * Vorlagen store their image as `/api/share/<token>/download`, which asks for
 * a session. The same share serves it to anyone under `/preview`.
 */
function publicTemplateImage(url: string | null): string | null {
  if (!url) return null;
  const share = /^\/api\/share\/([A-Za-z0-9_-]+)\/download$/.exec(url);
  return share ? `/api/share/${share[1]}/preview?w=1200` : url;
}

const template: Resolver = async (id) => {
  const found = await loadSharedTemplate(id, null);
  if (found.kind !== 'ok') return null;
  return {
    title: found.data.title,
    description: found.data.description || 'Vorlage im Grünerator',
    image: publicTemplateImage(found.data.preview_image_url),
  };
};

const doc: Resolver = async (id) => {
  const found = await loadDocPreview(id);
  return found ? { ...found, image: null } : null;
};

/** Only a poll that guests may open shows its title. */
const schedulePoll: Resolver = async (token) => {
  try {
    const poll = await openPoll(token, { userId: null, guestSecret: null });
    return {
      title: poll.title,
      description: `${SCHEDULE_POLL_COPY.name}: Wann passt es dir?`,
      image: null,
    };
  } catch (error) {
    if (error instanceof PollError) return null;
    throw error;
  }
};

const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const TOKEN = '[A-Za-z0-9_-]{1,128}';

/** The share pages of apps/web/src/config/routes.ts that carry their own preview. */
const SHARE_PAGES: ReadonlyArray<{ pattern: RegExp; resolve: Resolver }> = [
  { pattern: new RegExp(`^/e/(${TOKEN})$`), resolve: explainable },
  { pattern: new RegExp(`^/share/(${TOKEN})$`), resolve: media },
  { pattern: new RegExp(`^/subtitler/share/(${TOKEN})$`), resolve: video },
  { pattern: new RegExp(`^/boards/public/(${UUID})$`), resolve: board },
  { pattern: new RegExp(`^/vorlagen/v/(${UUID})$`), resolve: template },
  { pattern: new RegExp(`^/(?:office|docs)/(${UUID})$`), resolve: doc },
  { pattern: /^\/termine\/([a-f0-9]{32})$/, resolve: schedulePoll },
];

export type SharePageMatch = (req: Request) => Promise<ResolvedPreview | null>;

/** The preview lookup for a share-page path, or null when the path is not one. */
export function matchSharePage(pagePath: string): SharePageMatch | null {
  for (const page of SHARE_PAGES) {
    const match = page.pattern.exec(pagePath);
    if (match) return (req) => page.resolve(match[1], req);
  }
  return null;
}
