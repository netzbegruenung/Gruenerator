import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import {
  fixMetaText,
  importBatches,
  InstagramExportError,
  isWantedExportFile,
  parseInstagramExport,
  readInstagramExport,
} from './instagramExport';

// Meta escapes each UTF-8 byte on its own: „für" arrives as fÃ¼r, ⛵ as â\u009bµ.
const CAROUSEL = String.raw`[
  {
    "media": [
      { "uri": "media/posts/202605/4000000000000001.jpg", "creation_timestamp": 1778927400, "title": "" },
      { "uri": "media/posts/202605/4000000000000002.jpg", "creation_timestamp": 1778927400, "title": "" }
    ],
    "title": "GrÃ¼ne Ideen fÃ¼r Alfter â\u009bµ",
    "creation_timestamp": 1778927400
  },
  {
    "media": [
      { "uri": "media/posts/202604/4000000000000003.jpg", "creation_timestamp": 1776000000, "title": "Infostand am Markt" }
    ]
  },
  { "media": [ { "uri": "media/posts/200901/x.jpg", "creation_timestamp": 1200000000, "title": "vor Instagram" } ] }
]`;

const REELS = String.raw`{ "ig_reels_media": [ { "media": [ { "uri": "media/reels/202603/5000000000000001.mp4", "creation_timestamp": 1773000000, "title": "Reel zur Verkehrswende" } ] } ] }`;

const STORIES = String.raw`{ "ig_stories": [ { "uri": "media/stories/202605/6000000000000001.mp4", "creation_timestamp": 1778931000, "title": "" } ] }`;

const INSIGHTS = String.raw`{ "organic_insights_reach": [ { "string_map_data": {
  "Erreichte Konten": { "value": "1.234" },
  "Zeitraum": { "value": "Mar 1 - May 29" },
  "Stand": { "timestamp": 1778927400 }
} } ] }`;

describe('fixMetaText', () => {
  it('reads Meta latin-1 bytes back as UTF-8', () => {
    expect(fixMetaText('fÃ¼r')).toBe('für');
    expect(fixMetaText('â\u009bµ')).toBe('⛵');
  });

  it('leaves text that is already right alone', () => {
    expect(fixMetaText('für')).toBe('für');
    expect(fixMetaText('Wahl 🌻')).toBe('Wahl 🌻');
    expect(fixMetaText('plain')).toBe('plain');
  });
});

describe('isWantedExportFile', () => {
  it('finds content files in old and new layouts and the insights', () => {
    expect(isWantedExportFile('content/posts_1.json')).toBe(true);
    expect(isWantedExportFile('your_instagram_activity/media/posts_2.json')).toBe(true);
    expect(isWantedExportFile('your_instagram_activity/content/reels.json')).toBe(true);
    expect(isWantedExportFile('content/stories.json')).toBe(true);
    expect(
      isWantedExportFile('logged_information/past_instagram_insights/profiles_reached.json')
    ).toBe(true);
  });

  it('never reads messages, media or anything else', () => {
    expect(isWantedExportFile('your_instagram_activity/messages/inbox/anna_1/message_1.json')).toBe(
      false
    );
    expect(isWantedExportFile('media/posts/202605/4000000000000001.jpg')).toBe(false);
    expect(isWantedExportFile('your_instagram_activity/likes/liked_posts.json')).toBe(false);
    expect(isWantedExportFile('personal_information/personal_information.json')).toBe(false);
  });
});

describe('parseInstagramExport', () => {
  const files = new Map([
    ['your_instagram_activity/media/posts_1.json', CAROUSEL],
    ['your_instagram_activity/media/reels.json', REELS],
    ['your_instagram_activity/media/stories.json', STORIES],
    ['logged_information/past_instagram_insights/profiles_reached.json', INSIGHTS],
  ]);

  it('reads posts, reels and stories with caption, date and media count, newest first', () => {
    const { posts } = parseInstagramExport(files);
    expect(posts).toEqual([
      {
        key: 'story:6000000000000001.mp4',
        kind: 'story',
        caption: '',
        mediaCount: 1,
        publishedAt: new Date(1778931000 * 1000).toISOString(),
      },
      {
        key: 'post:4000000000000001.jpg',
        kind: 'post',
        caption: 'Grüne Ideen für Alfter ⛵',
        mediaCount: 2,
        publishedAt: new Date(1778927400 * 1000).toISOString(),
      },
      {
        key: 'post:4000000000000003.jpg',
        kind: 'post',
        caption: 'Infostand am Markt',
        mediaCount: 1,
        publishedAt: new Date(1776000000 * 1000).toISOString(),
      },
      {
        key: 'reel:5000000000000001.mp4',
        kind: 'reel',
        caption: 'Reel zur Verkehrswende',
        mediaCount: 1,
        publishedAt: new Date(1773000000 * 1000).toISOString(),
      },
    ]);
  });

  it('keeps one post when the same file sits in both layouts', () => {
    const both = new Map([...files, ['content/posts_1.json', CAROUSEL]]);
    expect(parseInstagramExport(both).posts.filter((p) => p.kind === 'post')).toHaveLength(2);
  });

  it('keeps insights as label/value pairs in the account language', () => {
    expect(parseInstagramExport(files).insights).toEqual([
      {
        file: 'profiles_reached',
        entries: [
          { label: 'Erreichte Konten', value: '1.234' },
          { label: 'Zeitraum', value: 'Mar 1 - May 29' },
          { label: 'Stand', value: new Date(1778927400 * 1000).toISOString().slice(0, 10) },
        ],
      },
    ]);
  });

  it('skips files that are not JSON', () => {
    expect(parseInstagramExport(new Map([['content/posts_1.json', '<html>']])).posts).toEqual([]);
  });
});

function zipBlob(entries: Record<string, string>): Blob {
  const zipped = zipSync(
    Object.fromEntries(Object.entries(entries).map(([name, body]) => [name, strToU8(body)]))
  );
  return new Blob([zipped]);
}

describe('readInstagramExport', () => {
  it('streams the zip and reads only the wanted files', async () => {
    const result = await readInstagramExport(
      zipBlob({
        'your_instagram_activity/media/posts_1.json': CAROUSEL,
        'your_instagram_activity/messages/inbox/anna_1/message_1.json': '{"messages":[]}',
        'media/posts/202605/4000000000000001.jpg': 'not an image',
      })
    );
    expect(result.posts.map((p) => p.key)).toEqual([
      'post:4000000000000001.jpg',
      'post:4000000000000003.jpg',
    ]);
  });

  it('asks for JSON when the export is HTML', async () => {
    const error = await readInstagramExport(
      zipBlob({ 'your_instagram_activity/media/posts_1.html': '<html></html>' })
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InstagramExportError);
    expect((error as InstagramExportError).reason).toBe('html');
  });

  it('says when there are no posts', async () => {
    const error = await readInstagramExport(zipBlob({ 'readme.txt': 'x' })).catch(
      (e: unknown) => e
    );
    expect((error as InstagramExportError).reason).toBe('empty');
  });

  it('rejects a file that is no zip', async () => {
    const error = await readInstagramExport(new Blob(['nope'])).catch((e: unknown) => e);
    expect((error as InstagramExportError).reason).not.toBe('html');
    expect(error).toBeInstanceOf(InstagramExportError);
  });
});

describe('importBatches', () => {
  it('splits posts into request batches and sends insights once', () => {
    const post = {
      key: 'post:a',
      kind: 'post' as const,
      caption: '',
      mediaCount: 1,
      publishedAt: new Date(0).toISOString(),
    };
    const batches = importBatches({
      posts: Array.from({ length: 1001 }, (_, i) => ({ ...post, key: `post:${i}` })),
      insights: [{ file: 'f', entries: [] }],
    });
    expect(batches.map((b) => b.posts.length)).toEqual([500, 500, 1]);
    expect(batches[0].insights).toHaveLength(1);
    expect(batches[1].insights).toBeUndefined();
  });
});
