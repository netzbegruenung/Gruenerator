/**
 * „Bereit zum Veröffentlichen?“: what an article needs before it goes online, and what would
 * make it better. The needs are the server's own (`sitePostPublishProblems`), so the check never
 * promises a publish the server refuses; the rest only advises.
 */
import {
  articleImages,
  type SitePostFields,
  sitePostPublishProblems,
} from '@gruenerator/contracts';

/** Where „Ergänzen“ leads: a setting of the article, the title, the cover, a picture's alt text. */
export type CheckTarget = 'title' | 'body' | 'slug' | 'excerpt' | 'cover' | 'terms' | 'alt';

export interface CheckItem {
  target: CheckTarget;
  /** What is missing. */
  missing: string;
  /** What is there, once it is. */
  done: string;
  ok: boolean;
}

export interface PublishCheck {
  /** Without these the article cannot go online. */
  required: CheckItem[];
  /** Helpful, not needed. */
  advised: CheckItem[];
}

export function publishCheck(fields: SitePostFields): PublishCheck {
  const problems = sitePostPublishProblems(fields);
  const problem = (field: string) => problems.find((issue) => issue.field === field);
  const required: CheckItem[] = (['title', 'body', 'slug'] as const).map((target) => ({
    target,
    missing: problem(target)?.message ?? '',
    done: { title: 'Titel', body: 'Text', slug: 'Adresse' }[target],
    ok: !problem(target),
  }));
  const images = articleImages(fields.body);
  const advised: CheckItem[] = [
    {
      target: 'alt',
      missing: 'Alt-Text für jedes Bild',
      done: images.length ? 'Alle Bilder haben Alt-Text' : 'Keine Bilder ohne Alt-Text',
      ok: images.every((image) => image.alt.trim() !== ''),
    },
    {
      target: 'excerpt',
      missing: 'Kurzfassung',
      done: 'Kurzfassung',
      ok: fields.excerpt.trim() !== '',
    },
    { target: 'cover', missing: 'Titelbild', done: 'Titelbild', ok: fields.coverImage !== '' },
    {
      target: 'terms',
      missing: 'Kategorie',
      done: 'Kategorie',
      ok: fields.categories.length > 0,
    },
  ];
  return { required, advised };
}

/** Words and reading time of the text, as the outline shows them. */
export function textStats(text: string): { words: number; minutes: number } {
  const words = text.split(/\s+/).filter(Boolean).length;
  return { words, minutes: Math.max(1, Math.round(words / 200)) };
}
