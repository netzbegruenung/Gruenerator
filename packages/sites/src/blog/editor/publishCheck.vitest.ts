import { type SitePostFields } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { publishCheck } from './publishCheck';

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

function fields(patch: Partial<SitePostFields> = {}): SitePostFields {
  return {
    title: 'Mehr Bäume',
    slug: 'mehr-baeume',
    excerpt: '',
    body: { type: 'doc', content: [paragraph('Es kommen 200 neue Bäume.')] },
    coverImage: '',
    coverImageFocus: null,
    authorName: '',
    metaDescription: '',
    categories: [],
    tags: [],
    ...patch,
  } as SitePostFields;
}

const byTarget = (items: { target: string; ok: boolean }[]) =>
  Object.fromEntries(items.map((item) => [item.target, item.ok]));

describe('publishCheck', () => {
  it('needs title, text and address, and says what is missing', () => {
    const check = publishCheck(fields({ title: ' ', body: { type: 'doc', content: [] } }));
    expect(byTarget(check.required)).toEqual({ title: false, body: false, slug: true });
    expect(check.required.find((item) => item.target === 'title')?.missing).toBe('Der Titel fehlt');
  });

  it('advises only what the sidebar shows: excerpt, cover, a category, alt texts', () => {
    const check = publishCheck(fields());
    expect(check.advised.map((item) => item.target)).toEqual(['alt', 'excerpt', 'cover', 'terms']);
  });

  it('a category is enough, tags are optional', () => {
    const check = publishCheck(fields({ categories: ['Umwelt'] }));
    expect(byTarget(check.advised)['terms']).toBe(true);
  });

  it('flags a picture without alt text', () => {
    const body = {
      type: 'doc',
      content: [
        paragraph('Text'),
        { type: 'image', attrs: { src: '/api/share/abcdef12/preview', alt: '' } },
      ],
    } as SitePostFields['body'];
    expect(byTarget(publishCheck(fields({ body })).advised)['alt']).toBe(false);
  });
});
