import {
  articleDocSchema,
  type PublicSitePost,
  type PublishedSiteSnapshot,
  publishedSiteSnapshotSchema,
  type SiteBlock,
  type SiteBlockOf,
  type SiteBlockType,
  type SiteFormat,
  type SupportedLocale,
} from '@gruenerator/contracts';

import { type SiteFormatArticles } from '../model/format.js';
import { sitePaths } from '../model/paths.js';

const IMAGE = '/api/share/abcdef123/preview';

const doc = (...content: unknown[]) => ({ type: 'doc', content });
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const heading = (text: string) => ({
  type: 'heading',
  attrs: { level: 2 },
  content: [{ type: 'text', text }],
});

const legal = {
  name: 'Max Muster',
  street: 'Musterstraße 1',
  postal_code: '10115',
  city: 'Berlin',
  email: 'max@example.org',
  phone: '+49 30 123456',
};

function themeItems(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`,
    imageUrl: IMAGE,
    title: `Thema ${i + 1}`,
    content: doc(paragraph(`Text zu Thema ${i + 1}`)),
  }));
}

/** The snapshot with the first block of `type` patched. */
export function withBlock<T extends SiteBlockType>(
  snapshot: PublishedSiteSnapshot,
  type: T,
  patch: Partial<SiteBlockOf<T>>
): PublishedSiteSnapshot {
  let done = false;
  const blocks = homeBlocks(snapshot).map((block) => {
    if (done || block.type !== type) return block;
    done = true;
    return { ...block, ...patch } as SiteBlock;
  });
  return withBlocks(snapshot, blocks);
}

/** The snapshot without its blocks of `type`, as a published page leaves out a hidden block. */
export function withoutBlock(
  snapshot: PublishedSiteSnapshot,
  type: SiteBlockType
): PublishedSiteSnapshot {
  return withBlocks(
    snapshot,
    homeBlocks(snapshot).filter((block) => block.type !== type)
  );
}

/** The blocks of the home page. */
export function homeBlocks(snapshot: PublishedSiteSnapshot): SiteBlock[] {
  return snapshot.sections.pages[0]?.blocks ?? [];
}

/** The snapshot with the blocks of its home page replaced. */
export function withBlocks(
  snapshot: PublishedSiteSnapshot,
  blocks: SiteBlock[]
): PublishedSiteSnapshot {
  const [home, ...rest] = snapshot.sections.pages;
  return {
    ...snapshot,
    sections: { ...snapshot.sections, pages: [{ ...home!, blocks }, ...rest] },
  };
}

function parse(input: unknown): PublishedSiteSnapshot {
  return publishedSiteSnapshotSchema.parse(input);
}

export function fullSnapshot(
  overrides: Partial<PublishedSiteSnapshot> = {}
): PublishedSiteSnapshot {
  return parse({
    version: 3,
    locale: 'de-DE',
    site_title: 'Max Muster',
    tagline: 'Für ein lebenswertes Berlin',
    profile_image: IMAGE,
    contact_email: 'max@example.org',
    contact_phone: '+49 30 123456',
    social_links: {
      instagram: 'https://instagram.com/max.muster',
      facebook: 'https://facebook.com/max.muster',
      twitter: 'https://x.com/max_muster',
      linkedin: 'https://linkedin.com/in/max-muster',
      mastodon: 'https://gruene.social/@max',
      youtube: 'https://youtube.com/@max',
    },
    sections: {
      pages: [
        {
          id: 'start',
          slug: '',
          title: '',
          blocks: [
            { id: 'hero', type: 'hero' },
            {
              id: 'about',
              type: 'about',
              title: 'Über mich',
              content: doc(heading('Mein Weg'), paragraph('Ich bin seit zehn Jahren aktiv.')),
            },
            {
              id: 'banner',
              type: 'heroImage',
              imageUrl: IMAGE,
              title: 'Zusammen für Berlin',
              subtitle: 'Gemeinsam anpacken',
            },
            { id: 'themes', type: 'themes', items: themeItems(3) },
            {
              id: 'actions',
              type: 'actions',
              items: [
                { id: 'a1', imageUrl: IMAGE, text: 'Kontakt aufnehmen', link: '#kontakt' },
                {
                  id: 'a2',
                  imageUrl: IMAGE,
                  text: 'Mitglied werden',
                  link: 'https://gruene.de/mitmachen',
                },
                { id: 'a3', imageUrl: IMAGE, text: 'Spenden', link: 'https://gruene.de/spenden' },
              ],
            },
            {
              id: 'feed',
              type: 'socialFeed',
              title: 'Instagram',
              instagramUsername: 'max.muster',
            },
            { id: 'contact', type: 'contact', title: 'Kontakt', backgroundImageUrl: IMAGE },
          ],
        },
      ],
    },
    legal,
    variant: 'dunkel',
    ...overrides,
  });
}

export function minimalSnapshot(locale: SupportedLocale = 'de-DE'): PublishedSiteSnapshot {
  return parse({
    version: 3,
    locale,
    site_title: 'Anna Beispiel',
    tagline: '',
    profile_image: '',
    contact_email: '',
    contact_phone: '',
    social_links: {},
    sections: {
      pages: [{ id: 'start', slug: '', title: '', blocks: [{ id: 'hero', type: 'hero' }] }],
    },
    legal: { ...legal, name: 'Anna Beispiel', email: 'anna@example.org' },
  });
}

export function maxSnapshot(): PublishedSiteSnapshot {
  const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`;
  const base = fullSnapshot();
  return parse({
    ...base,
    site_title: 'W'.repeat(120),
    contact_email: email,
    legal: { ...legal, email },
    sections: {
      pages: [
        {
          id: 'start',
          slug: '',
          title: '',
          blocks: homeBlocks(base).map((block) =>
            block.type === 'themes'
              ? { ...block, items: themeItems(6) }
              : block.type === 'actions'
                ? {
                    ...block,
                    items: [1, 2, 3, 4, 5, 6].map((n) => ({
                      id: `a${n}`,
                      imageUrl: IMAGE,
                      text: `Aktion ${n}`,
                      link: 'https://gruene.de/mitmachen',
                    })),
                  }
                : block
          ),
        },
      ],
    },
  });
}

/** The text blocks (Plan 1), each filled: hero, then one block of every new type, then contact. */
export function textBlocksSnapshot(
  overrides: Partial<PublishedSiteSnapshot> = {}
): PublishedSiteSnapshot {
  const base = fullSnapshot();
  return parse({
    ...base,
    sections: {
      pages: [
        {
          id: 'start',
          slug: '',
          title: '',
          blocks: [
            { id: 'hero', type: 'hero' },
            {
              id: 'tx',
              type: 'text',
              title: 'Warum ich kandidiere',
              lead: 'Unsere Stadt kann mehr, wenn wir sie gemeinsam gestalten.',
              content: doc(heading('Abschnitt'), paragraph('Seit zwölf Jahren wohne ich hier.')),
            },
            {
              id: 'qu',
              type: 'quote',
              text: 'Wer etwas verändern will, muss mitmachen.',
              author: 'Mira Sommer',
              role: 'Kandidatin für den Gemeinderat',
            },
            {
              id: 'ca',
              type: 'callout',
              title: 'Immer auf dem Laufenden',
              text: 'Einmal im Monat, was im Gemeinderat passiert.',
              buttonLabel: 'Zum Newsletter',
              buttonUrl: '#kontakt',
            },
            {
              id: 'hl',
              type: 'highlights',
              title: 'Wofür ich stehe',
              items: [
                {
                  id: 'h1',
                  title: 'Sicher mit dem Rad',
                  text: 'Durchgehende Radwege zu jeder Schule.',
                },
                {
                  id: 'h2',
                  title: 'Bezahlbar wohnen',
                  text: 'Mehr Genossenschaften, weniger Leerstand.',
                },
                {
                  id: 'h3',
                  title: 'Kühle Plätze',
                  text: 'Bäume und Trinkbrunnen in jedem Viertel.',
                },
              ],
            },
            {
              id: 'ms',
              type: 'milestones',
              title: 'Was ich erreicht habe',
              items: [
                {
                  id: 'm1',
                  title: '2021: Tempo 30 vor allen Schulen',
                  text: 'Jedes Kind kommt sicherer zur Schule.',
                },
                {
                  id: 'm2',
                  title: '2022: Solardach auf dem Rathaus',
                  text: 'Strom für 40 Haushalte, jedes Jahr.',
                },
                {
                  id: 'm3',
                  title: '2024: Neuer Bus am Abend',
                  text: 'Bis Mitternacht im Halbstundentakt.',
                },
              ],
            },
            {
              id: 'fq',
              type: 'faq',
              title: 'Fragen und Antworten',
              items: [
                { id: 'f1', title: 'Wann ist die Wahl?', content: doc(paragraph('Am 8. März.')) },
                {
                  id: 'f2',
                  title: 'Wo finde ich das Wahlprogramm?',
                  content: doc(paragraph('Unter „Themen“ auf dieser Seite.')),
                },
                {
                  id: 'f3',
                  title: 'Wie kann ich helfen?',
                  content: doc(paragraph('Komm zum Infostand am Samstag.')),
                },
              ],
            },
            { id: 'contact', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
          ],
        },
      ],
    },
    ...overrides,
  });
}

/** One empty block of every new type, as `defaultSiteBlock` creates it. */
export function emptyTextBlocks(): SiteBlock[] {
  return [
    { id: 'tx', type: 'text', title: '', lead: '', content: doc() },
    { id: 'qu', type: 'quote', text: '', author: '', role: '' },
    { id: 'ca', type: 'callout', title: '', text: '', buttonLabel: '', buttonUrl: '' },
    { id: 'hl', type: 'highlights', title: 'Wofür ich stehe', items: [] },
    { id: 'ms', type: 'milestones', title: 'Was ich erreicht habe', items: [] },
    { id: 'fq', type: 'faq', title: 'Fragen und Antworten', items: [] },
  ] as SiteBlock[];
}

/**
 * A site with further pages: the home page of `fullSnapshot` plus "Themen" (a text block and an
 * actions card linking back to the home page), "Mitmachen" (callout linking to "Themen", and a
 * feed) and a hidden "Entwurf".
 */
export function pagesSnapshot(
  overrides: Partial<PublishedSiteSnapshot> = {}
): PublishedSiteSnapshot {
  const base = fullSnapshot();
  const [home] = base.sections.pages;
  return parse({
    ...base,
    sections: {
      ...base.sections,
      pages: [
        {
          ...home,
          blocks: [
            ...homeBlocks(base).map((block) =>
              block.type === 'actions'
                ? {
                    ...block,
                    items: block.items.map((item, i) =>
                      i === 0 ? { ...item, link: 'page:themen' } : item
                    ),
                  }
                : block
            ),
          ],
        },
        {
          id: 'themen',
          slug: 'themen',
          title: 'Meine Themen',
          blocks: [
            {
              id: 'tx2',
              type: 'text',
              title: 'Verkehr',
              lead: 'Sicher unterwegs.',
              content: doc(paragraph('Mehr Radwege.')),
            },
            {
              id: 'ca2',
              type: 'callout',
              title: 'Mach mit',
              text: 'Wir freuen uns.',
              buttonLabel: 'Zur Mitmach-Seite',
              buttonUrl: 'page:mitmachen',
            },
          ],
        },
        {
          id: 'mitmachen',
          slug: 'mitmachen',
          title: 'Mitmachen',
          blocks: [
            {
              id: 'feed2',
              type: 'socialFeed',
              title: 'Instagram',
              instagramUsername: 'max.muster',
            },
          ],
        },
        {
          id: 'entwurf',
          slug: 'entwurf',
          title: 'Entwurf',
          hidden: true,
          blocks: [{ id: 'tx3', type: 'text', title: 'Geheim', lead: '', content: doc() }],
        },
      ],
    },
    ...overrides,
  });
}

/** A published article with a quote, an image and terms. */
export function blogPost(slug: string, patch: Partial<PublicSitePost> = {}): PublicSitePost {
  return {
    slug,
    title: `Artikel ${slug}`,
    excerpt: 'Was wir vor Ort angestoßen haben.',
    body: articleDocSchema.parse(
      doc(
        paragraph('Ein erster Absatz.'),
        heading('Worum es geht'),
        { type: 'blockquote', content: [paragraph('Ein Zitat aus der Sitzung.')] },
        { type: 'image', attrs: { src: IMAGE, alt: 'Ein Radweg' } },
        paragraph('Noch ein Absatz.')
      )
    ),
    coverImage: IMAGE,
    coverImageFocus: null,
    authorName: 'Anna Muster',
    metaDescription: '',
    publishedAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-02T09:00:00.000Z',
    categories: [{ slug: 'verkehr', name: 'Verkehr' }],
    tags: [
      { slug: 'radweg', name: 'Radweg' },
      { slug: 'schule', name: 'Schule' },
    ],
    ...patch,
  };
}

/** Eleven articles, newest first: one more than an overview page holds. */
export function blogPosts(count = 11): PublicSitePost[] {
  return Array.from({ length: count }, (_, i) =>
    blogPost(`artikel-${i + 1}`, {
      publishedAt: new Date(Date.UTC(2026, 11, 12 - i, 9)).toISOString(),
      ...(i % 2 ? { coverImage: '' } : {}),
    })
  );
}

/** A link page or business card with everything filled that its designs can draw. */
export function formatSnapshot(
  format: SiteFormat,
  patch: Partial<PublishedSiteSnapshot> = {}
): PublishedSiteSnapshot {
  const action = (id: string, text: string, link: string) => ({ id, imageUrl: '', text, link });
  return parse({
    ...fullSnapshot(),
    site_title: 'Jonas Berger',
    tagline: 'Kandidat für den Wahlkreis 42, Musterstadt/Döpfingen',
    variant: format.kind === 'links' && format.design === 'plakat' ? 'leuchtend' : 'hell',
    sections: {
      format,
      pages: [
        {
          id: 'start',
          slug: '',
          title: '',
          blocks: [
            { id: 'hero', type: 'hero' },
            ...(format.kind === 'links'
              ? [
                  {
                    id: 'actions',
                    type: 'actions',
                    items: [
                      action('l1', 'Im Wahlkampf mithelfen', 'https://gruene.de/mitmachen'),
                      action('l2', 'Triff mich vor Ort', 'https://gruene.de/termine'),
                      action('l3', 'Mitglied werden', 'https://gruene.de/mitglied-werden'),
                      action('l4', 'Spenden', 'https://gruene.de/spenden'),
                    ],
                  },
                  { id: 'themes', type: 'themes', items: themeItems(3) },
                ]
              : []),
          ],
        },
      ],
    },
    ...patch,
  });
}

export interface FormatCase {
  name: string;
  snapshot: PublishedSiteSnapshot;
  /** Show three articles (`formatArticles`). */
  articles?: true;
}

const LONG_NAME = 'Alexandra-Henriette von der Mühlenbeck-Schwarzenberger';
const LONG_TEXT =
  'Ich setze mich für sichere Radwege, bezahlbares Wohnen und lebendige Plätze ein. '.repeat(2);

/**
 * Every design of the forms in the states it has to survive, for the axe run and the rendered
 * fixtures: a new design gets its cases here and nowhere else.
 */
export function formatCases(locale: SupportedLocale): FormatCase[] {
  const bare = {
    tagline: '',
    profile_image: '',
    contact_email: '',
    contact_phone: '',
    social_links: {},
  };
  const links = (['klar', 'plakat', 'kacheln'] as const).flatMap((design) => {
    const base = formatSnapshot({ kind: 'links', design }, { locale });
    const states: FormatCase[] =
      design === 'kacheln'
        ? [{ name: 'voll', snapshot: base }]
        : (['hell', 'leuchtend', 'dunkel'] as const).flatMap((variant): FormatCase[] => [
            { name: variant, snapshot: { ...base, variant } },
            { name: `${variant}-live`, snapshot: { ...base, variant }, articles: true },
          ]);
    return [
      ...states,
      { name: 'lang', snapshot: { ...base, site_title: LONG_NAME } },
      {
        name: 'nur-name',
        snapshot: { ...withoutBlock(withoutBlock(base, 'actions'), 'themes'), ...bare },
      },
    ].map((state) => ({ ...state, name: `links-${design}-${state.name}` }));
  });
  const cards = (['karte', 'bild', 'plakat'] as const).flatMap((design) => {
    const format = { kind: 'card', design, address: 'Musterweg 12, 12345 Musterstadt' } as const;
    const intro = LONG_TEXT.slice(0, design === 'plakat' ? 80 : 160);
    const states: FormatCase[] = [
      { name: 'ohne-kurztext', snapshot: formatSnapshot(format, { locale }) },
      {
        name: 'mit-kurztext',
        snapshot: formatSnapshot(
          { ...format, intro: 'Für sichere Radwege und bezahlbares Wohnen.' },
          { locale }
        ),
      },
      {
        name: 'lang',
        snapshot: formatSnapshot({ ...format, intro }, { locale, site_title: LONG_NAME }),
      },
      { name: 'ohne-foto', snapshot: formatSnapshot(format, { locale, profile_image: '' }) },
      { name: 'nur-name', snapshot: formatSnapshot({ kind: 'card', design }, { locale, ...bare }) },
    ];
    return states.map((state) => ({ ...state, name: `card-${design}-${state.name}` }));
  });
  return [...links, ...cards];
}

/** Three articles as a link page gets them from its own blog. */
export function formatArticles(): SiteFormatArticles {
  const { blogPaths } = sitePaths('anna');
  return { posts: blogPosts(3), indexHref: blogPaths.index, postHref: blogPaths.post };
}
