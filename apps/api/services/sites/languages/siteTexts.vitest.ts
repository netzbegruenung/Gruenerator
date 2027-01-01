import { publishedSiteSnapshotSchema, type PublishedSiteSnapshot } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { easyTextOf } from './easyText.js';
import { collectSiteTexts, siteTextsHash, translateSnapshot } from './siteTexts.js';

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const snapshot = (about = 'Ich wohne hier.'): PublishedSiteSnapshot =>
  publishedSiteSnapshotSchema.parse({
    version: 3,
    locale: 'de-DE',
    site_title: 'Anna Beispiel',
    tagline: 'Mehr Bäume',
    profile_image: '',
    contact_email: '',
    contact_phone: '',
    social_links: {},
    sections: {
      nav: { labels: { about: 'Wer ich bin' } },
      pages: [
        {
          id: 'start',
          slug: '',
          title: '',
          blocks: [
            { id: 'hero', type: 'hero' },
            { id: 'ab', type: 'about', title: 'Über mich', content: doc(about) },
            { id: 'qu', type: 'quote', text: 'Mehr Bäume', author: 'Anna Beispiel', role: 'Rätin' },
          ],
        },
      ],
    },
    legal: {
      name: 'Anna Beispiel',
      street: 'Weg 1',
      postal_code: '10115',
      city: 'Berlin',
      email: 'anna@example.org',
      phone: '+49 30 123456',
    },
  });

describe('siteTexts', () => {
  it('collects each text once and leaves names and legal details out', () => {
    const sources = collectSiteTexts(snapshot()).map((text) => text.source);
    expect(sources).toContain('Wer ich bin');
    expect(sources).toContain('Ich wohne hier.');
    expect(sources.filter((source) => source === 'Mehr Bäume')).toHaveLength(1);
    expect(sources.join()).not.toMatch(/Anna|Weg 1/);
  });

  it('puts translations in and keeps the German text where one is missing', () => {
    const texts = collectSiteTexts(snapshot());
    const translations = Object.fromEntries(
      texts
        .filter((text) => text.source !== 'Rätin')
        .map((text) => [text.key, { text: `EN ${text.source}` }])
    );
    const out = translateSnapshot(snapshot(), translations);
    expect(out.tagline).toBe('EN Mehr Bäume');
    expect(out.site_title).toBe('Anna Beispiel');
    expect(out.sections.nav?.labels).toEqual({ about: 'EN Wer ich bin' });
    const json = JSON.stringify(out.sections.pages);
    expect(json).toContain('EN Ich wohne hier.');
    expect(json).toContain('"role":"Rätin"');
  });

  it('never shows the translation of a text that has changed since', () => {
    const old = Object.fromEntries(
      collectSiteTexts(snapshot()).map((text) => [text.key, { text: 'OLD' }])
    );
    const json = JSON.stringify(translateSnapshot(snapshot('Ganz neu.'), old).sections.pages);
    expect(json).toContain('Ganz neu.');
    expect(siteTextsHash(snapshot('Ganz neu.'))).not.toBe(siteTextsHash(snapshot()));
  });
});

describe('easyTextOf', () => {
  it('takes the first heading as title and keeps one line per sentence', () => {
    const { title, content } = easyTextOf(
      '# Anna\n\nDas ist Anna.\nAnna wohnt hier.\n\n- Eins\n- Zwei'
    );
    expect(title).toBe('Anna');
    const json = JSON.stringify(content);
    expect(json).toContain('"hardBreak"');
    expect(json.match(/"listItem"/g)).toHaveLength(2);
  });
});
