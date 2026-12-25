/**
 * Reads an Instagram data export ("Deine Informationen exportieren", format
 * JSON) in the browser and keeps only what the social friend needs: the
 * person's own posts, reels and stories (caption, date, number of media) and
 * the files of past insights. Direct messages, contacts, logins, ads and the
 * media files themselves are never read and never leave the device.
 *
 * The layout moves between export versions (`content/posts_1.json` in older
 * exports, `your_instagram_activity/media/posts_1.json` in newer ones), so
 * files are found by name, never by path. Shapes, as several independent
 * importers read them:
 * - `posts_<n>.json`: a list of posts, each with `media[]` of
 *   `{uri, creation_timestamp, title}`. A carousel carries caption and date on
 *   the post, a single image only on its media item.
 * - `stories.json` (`{ig_stories: [...]}`) and `reels.json`
 *   (`{ig_reels_media: [...]}`): the first list among the object's values;
 *   an entry is either a media item or a post with `media[]`.
 * - Meta writes every string as its UTF-8 bytes read as latin-1 (`für` arrives
 *   as `fÃ¼r`); `fixMetaText` reads each one back.
 */
import {
  SOCIAL_IMPORT_BATCH,
  type SocialImportInsight,
  type SocialImportKind,
  type SocialImportPost,
} from '@gruenerator/contracts';
import { Unzip, UnzipInflate } from 'fflate';

const CONTENT_FILE = /^(posts|stories|reels)(?:_\d+)?\.json$/;
const KIND_BY_STEM: Record<string, SocialImportKind> = {
  posts: 'post',
  stories: 'story',
  reels: 'reel',
};
const INSIGHTS_DIR = 'past_instagram_insights/';
/** 2010-10-06, the day Instagram opened: an earlier timestamp is no date. */
const EARLIEST = 1_286_323_200;
const MAX_CAPTION = 10_000;
const MAX_INSIGHT_ENTRIES = 200;

const basename = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

/** A file of the export the importer reads; everything else is skipped unread. */
export function isWantedExportFile(path: string): boolean {
  if (path.includes('/messages/') || path.startsWith('messages/')) return false;
  const name = basename(path);
  if (CONTENT_FILE.test(name)) return true;
  return path.includes(INSIGHTS_DIR) && name.endsWith('.json');
}

/** Meta's latin-1-read UTF-8 back to text; a string that is not such bytes stays as it is. */
export function fixMetaText(value: string): string {
  const bytes = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code > 0xff) return value;
    bytes[i] = code;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return value;
  }
}

type Json = unknown;

const isRecord = (v: Json): v is Record<string, Json> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const text = (v: Json): string | null =>
  typeof v === 'string' && v.trim() !== '' ? fixMetaText(v).trim() : null;

const seconds = (v: Json): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= EARLIEST ? v : null;

/** A file's entries: the list it is, or the first list among its object's values. */
function entriesOf(data: Json): Json[] {
  if (Array.isArray(data)) return data;
  if (isRecord(data)) {
    for (const value of Object.values(data)) if (Array.isArray(value)) return value;
  }
  return [];
}

function postsOf(data: Json, kind: SocialImportKind): SocialImportPost[] {
  const out: SocialImportPost[] = [];
  for (const entry of entriesOf(data)) {
    if (!isRecord(entry)) continue;
    const items = (Array.isArray(entry.media) ? entry.media : [entry]).filter(
      (i): i is Record<string, Json> => isRecord(i) && text(i.uri) !== null
    );
    if (items.length === 0) continue;
    const at =
      seconds(entry.creation_timestamp) ??
      items.map((i) => seconds(i.creation_timestamp)).find((s) => s !== null) ??
      null;
    if (at === null) continue;
    const caption =
      text(entry.title) ?? items.map((i) => text(i.title)).find((t) => t !== null) ?? '';
    out.push({
      key: `${kind}:${basename(text(items[0].uri)!)}`,
      kind,
      caption: caption.slice(0, MAX_CAPTION),
      mediaCount: Math.min(items.length, 100),
      publishedAt: new Date(at * 1000).toISOString(),
    });
  }
  return out;
}

/**
 * The label/value pairs of an insights file, in the account's language. Meta
 * writes them as `string_map_data: {label: {value | timestamp}}` or as
 * `label_values: [{label, value}]`; nested lists are walked.
 */
function insightEntries(data: Json): SocialImportInsight['entries'] {
  const out: SocialImportInsight['entries'] = [];
  const push = (label: string, value: string) => {
    if (out.length < MAX_INSIGHT_ENTRIES) {
      out.push({
        label: fixMetaText(label).slice(0, 200),
        value: fixMetaText(value).slice(0, 500),
      });
    }
  };
  const walk = (node: Json) => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!isRecord(node)) return;
    if (isRecord(node.string_map_data)) {
      for (const [label, cell] of Object.entries(node.string_map_data)) {
        if (!isRecord(cell)) continue;
        if (typeof cell.value === 'string' && cell.value.trim() !== '') push(label, cell.value);
        else if (seconds(cell.timestamp) !== null) {
          push(label, new Date((cell.timestamp as number) * 1000).toISOString().slice(0, 10));
        }
      }
    }
    if (Array.isArray(node.label_values)) {
      for (const lv of node.label_values) {
        if (isRecord(lv) && typeof lv.label === 'string' && typeof lv.value === 'string') {
          push(lv.label, lv.value);
        }
      }
    }
    for (const [key, value] of Object.entries(node)) {
      if (key !== 'string_map_data' && key !== 'label_values' && typeof value === 'object') {
        walk(value);
      }
    }
  };
  walk(data);
  return out;
}

export interface InstagramExport {
  posts: SocialImportPost[];
  insights: SocialImportInsight[];
}

export class InstagramExportError extends Error {
  constructor(
    readonly reason: 'html' | 'empty' | 'unreadable',
    message: string
  ) {
    super(message);
  }
}

/** Parses the wanted files of an export (path → JSON text). */
export function parseInstagramExport(files: Map<string, string>): InstagramExport {
  const byKey = new Map<string, SocialImportPost>();
  const insights: SocialImportInsight[] = [];
  for (const [path, raw] of files) {
    let data: Json;
    try {
      data = JSON.parse(raw);
    } catch {
      continue;
    }
    const name = basename(path);
    const stem = CONTENT_FILE.exec(name)?.[1];
    if (stem) {
      for (const post of postsOf(data, KIND_BY_STEM[stem])) byKey.set(post.key, post);
    } else if (path.includes(INSIGHTS_DIR)) {
      const entries = insightEntries(data);
      if (entries.length > 0) insights.push({ file: name.replace(/\.json$/, ''), entries });
    }
  }
  const posts = [...byKey.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  return { posts, insights };
}

/**
 * Streams the ZIP and keeps only the wanted JSON files, so a multi-gigabyte
 * export with media is never held in memory whole. Throws `InstagramExportError`
 * for an HTML export or one without posts.
 */
export async function readInstagramExport(file: Blob): Promise<InstagramExport> {
  const files = new Map<string, string>();
  const pending: Promise<void>[] = [];
  let sawHtml = false;
  const unzip = new Unzip((entry) => {
    if (/(?:^|\/)(?:posts|stories|reels)(?:_\d+)?\.html$/.test(entry.name)) sawHtml = true;
    if (!isWantedExportFile(entry.name)) return;
    pending.push(
      new Promise<void>((resolve, reject) => {
        const chunks: Uint8Array[] = [];
        entry.ondata = (error, chunk, final) => {
          if (error) {
            reject(error);
            return;
          }
          chunks.push(chunk);
          if (final) {
            const size = chunks.reduce((n, c) => n + c.length, 0);
            const all = new Uint8Array(size);
            let offset = 0;
            for (const c of chunks) {
              all.set(c, offset);
              offset += c.length;
            }
            files.set(entry.name, new TextDecoder().decode(all));
            resolve();
          }
        };
        entry.start();
      })
    );
  });
  unzip.register(UnzipInflate);

  try {
    const reader = file.stream().getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        unzip.push(new Uint8Array(0), true);
        break;
      }
      unzip.push(value);
    }
    await Promise.all(pending);
  } catch {
    throw new InstagramExportError(
      'unreadable',
      'Die Datei ließ sich nicht lesen. Ist es die ZIP-Datei aus dem Instagram-Export?'
    );
  }

  const parsed = parseInstagramExport(files);
  if (parsed.posts.length === 0) {
    if (sawHtml) {
      throw new InstagramExportError(
        'html',
        'Das ist ein HTML-Export. Bitte exportiere noch einmal und wähle als Format JSON.'
      );
    }
    throw new InstagramExportError(
      'empty',
      'In der Datei stehen keine eigenen Posts. Ist es der Export des richtigen Kontos, mit dem Zeitraum „Gesamter Zeitraum“?'
    );
  }
  return parsed;
}

/** The posts in request-sized batches; the insights travel with the first one. */
export function importBatches(
  data: InstagramExport
): { posts: SocialImportPost[]; insights?: SocialImportInsight[] }[] {
  const batches: { posts: SocialImportPost[]; insights?: SocialImportInsight[] }[] = [];
  for (let i = 0; i < data.posts.length; i += SOCIAL_IMPORT_BATCH) {
    batches.push({ posts: data.posts.slice(i, i + SOCIAL_IMPORT_BATCH) });
  }
  if (batches.length === 0) batches.push({ posts: [] });
  batches[0].insights = data.insights;
  return batches;
}
