import {
  emptyArticleDoc,
  type PublicSitePost,
  type PublishedSiteSnapshot,
  richTextDocFromPlainText,
  type SiteBlockOf,
  type SiteBlockType,
  type SiteVariant,
  type SupportedLocale,
} from '@gruenerator/contracts';

// A card shows the block at about a quarter of its width, so 400px is plenty. Inside the 1200px
// preview frame the srcset would pick 800px or more; a fixed size skips it (`sizedSrc`).
const stock = (file: string): string => `/api/image-picker/stock-image/${file}?w=400&fmt=webp`;

export type SampleBlockType = Exclude<SiteBlockType, 'hero'>;

const SAMPLES: { [K in SampleBlockType]: SiteBlockOf<K> } = {
  about: {
    id: 'beispiel',
    type: 'about',
    title: 'Wer ich bin',
    content: richTextDocFromPlainText(
      'Ich bin 34, Fahrradmechaniker und wohne seit zwölf Jahren hier. In meinem Viertel fehlen sichere Schulwege, Bänke im Park und ein Bus nach 22 Uhr.\n\nSeit drei Jahren sitze ich im Ortsbeirat. Dort habe ich gelernt, wie viel gute Ideen bewegen, wenn genug Leute mitziehen.'
    ),
  },
  text: {
    id: 'beispiel',
    type: 'text',
    title: 'Warum ich kandidiere',
    lead: 'Unsere Stadt kann mehr, wenn wir sie gemeinsam gestalten.',
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Seit zwölf Jahren wohne ich im Viertel und kenne die Wege, die Kinder zur Schule gehen.',
            },
          ],
        },
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: 'Was ich mitbringe' }],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Drei Jahre im Ortsbeirat und viel Geduld für gute Kompromisse.',
            },
          ],
        },
      ],
    },
  },
  quote: {
    id: 'beispiel',
    type: 'quote',
    text: 'Wer etwas verändern will, muss mitmachen.',
    author: 'Mira Sommer',
    role: 'Kandidatin für den Gemeinderat',
  },
  callout: {
    id: 'beispiel',
    type: 'callout',
    title: 'Immer auf dem Laufenden',
    text: 'Einmal im Monat, was im Gemeinderat passiert.',
    buttonLabel: 'Zum Newsletter',
    buttonUrl: '#kontakt',
  },
  highlights: {
    id: 'beispiel',
    type: 'highlights',
    title: 'Wofür ich stehe',
    items: [
      {
        id: 'beispiel-1',
        title: 'Sicher mit dem Rad',
        text: 'Durchgehende Radwege zu jeder Schule.',
      },
      {
        id: 'beispiel-2',
        title: 'Bezahlbar wohnen',
        text: 'Mehr Genossenschaften, weniger Leerstand.',
      },
      { id: 'beispiel-3', title: 'Kühle Plätze', text: 'Bäume und Trinkbrunnen in jedem Viertel.' },
    ],
  },
  milestones: {
    id: 'beispiel',
    type: 'milestones',
    title: 'Was ich erreicht habe',
    items: [
      {
        id: 'beispiel-1',
        title: '2021: Tempo 30 vor allen Schulen',
        text: 'Jedes Kind kommt sicherer zur Schule.',
      },
      {
        id: 'beispiel-2',
        title: '2022: Solardach auf dem Rathaus',
        text: 'Strom für 40 Haushalte, jedes Jahr.',
      },
      {
        id: 'beispiel-3',
        title: '2024: Neuer Bus am Abend',
        text: 'Bis Mitternacht im Halbstundentakt.',
      },
    ],
  },
  faq: {
    id: 'beispiel',
    type: 'faq',
    title: 'Fragen und Antworten',
    items: [
      {
        id: 'beispiel-1',
        title: 'Wann ist die Wahl?',
        content: richTextDocFromPlainText(
          'Am 8. März, die Wahllokale haben von 8 bis 18 Uhr offen.'
        ),
      },
      {
        id: 'beispiel-2',
        title: 'Wo finde ich das Wahlprogramm?',
        content: richTextDocFromPlainText('Unter „Themen“ auf dieser Seite, mit allen Punkten.'),
      },
      {
        id: 'beispiel-3',
        title: 'Wie kann ich helfen?',
        content: richTextDocFromPlainText('Komm zum Infostand oder schreib mir eine Nachricht.'),
      },
    ],
  },
  heroImage: {
    id: 'beispiel',
    type: 'heroImage',
    imageUrl: stock('mike-marrah-vKNjdRBqep0-unsplash.jpg'),
    title: 'Gemeinsam für eine nachhaltige Zukunft!',
    subtitle: 'Am Wahltag zählt jede Stimme.',
  },
  themes: {
    id: 'beispiel',
    type: 'themes',
    items: [
      {
        id: 'beispiel-1',
        title: 'Klimaschutz vor Ort',
        imageUrl: stock('diogo-ferrer-Ue8fAd5DXnY-unsplash.jpg'),
        content: richTextDocFromPlainText('Solar auf jedes Dach der Stadt.'),
      },
      {
        id: 'beispiel-2',
        title: 'Bezahlbar wohnen',
        imageUrl: stock('tobias-wilden-4453DIQWtsQ-unsplash.jpg'),
        content: richTextDocFromPlainText('Mehr Genossenschaften, weniger Leerstand.'),
      },
      {
        id: 'beispiel-3',
        title: 'Bus & Bahn',
        imageUrl: stock('gabriele-romano-2CL0bDDWxpE-unsplash.jpg'),
        content: richTextDocFromPlainText('Alle zehn Minuten, auch am Abend.'),
      },
    ],
  },
  actions: {
    id: 'beispiel',
    type: 'actions',
    items: [
      {
        id: 'beispiel-1',
        text: 'Mitmachen',
        link: '#kontakt',
        imageUrl: stock('colin-lloyd-gcfvs__17dw-unsplash.jpg'),
      },
      {
        id: 'beispiel-2',
        text: 'Infostand besuchen',
        link: '#kontakt',
        imageUrl: stock('inigo-de-la-maza-s285sDw5Ikc-unsplash.jpg'),
      },
      {
        id: 'beispiel-3',
        text: 'Ins Gespräch kommen',
        link: '#kontakt',
        imageUrl: stock('zion-c-p07RGfScf3c-unsplash.jpg'),
      },
    ],
  },
  socialFeed: {
    id: 'beispiel',
    type: 'socialFeed',
    title: 'Instagram',
    instagramUsername: 'die_gruenen',
  },
  contact: { id: 'beispiel', type: 'contact', title: 'Kontakt', backgroundImageUrl: '' },
  posts: { id: 'beispiel', type: 'posts', title: 'Neueste Artikel', count: 3 },
  chat: {
    id: 'beispiel',
    type: 'chat',
    title: 'Frag mich',
    text: 'Stell deine Frage. Der Chatbot antwortet aus meinen Unterlagen, mit Quellen.',
    buttonLabel: 'Frage stellen',
  },
};

/**
 * The page a block picker card shows: one example block of `type` in the site's variant and
 * locale, with example contact details, so the card shows the block filled in rather than its
 * empty placeholders. Nothing of the user's own page goes in, so typing never re-renders it.
 */
export function sampleBlockSnapshot(
  type: SampleBlockType,
  locale: SupportedLocale,
  variant: SiteVariant
): PublishedSiteSnapshot {
  return {
    version: 3,
    locale,
    variant,
    site_title: 'Beispiel',
    tagline: '',
    profile_image: '',
    contact_email: 'hallo@example.org',
    contact_phone: locale === 'de-AT' ? '+43 316 123456' : '+49 431 123456',
    social_links: {
      instagram: 'https://instagram.com/die_gruenen',
      mastodon: 'https://gruene.social/@gruene',
    },
    sections: { pages: [{ id: 'start', slug: '', title: '', blocks: [SAMPLES[type]] }] },
    legal: { name: '', street: '', postal_code: '', city: '', email: '' },
  };
}

const samplePost = (slug: string, title: string, image: string, day: string): PublicSitePost => ({
  slug,
  title,
  excerpt: 'Was wir vor Ort angestoßen haben und wie es weitergeht.',
  body: emptyArticleDoc(),
  coverImage: stock(image),
  coverImageFocus: null,
  authorName: '',
  metaDescription: '',
  publishedAt: `2026-${day}T09:00:00.000Z`,
  updatedAt: `2026-${day}T09:00:00.000Z`,
  categories: [{ slug: 'vor-ort', name: 'Vor Ort' }],
  tags: [],
});

/** Example articles for the card of „Neueste Artikel“ in the block picker. */
export const SAMPLE_POSTS: readonly PublicSitePost[] = [
  samplePost('radweg', 'Der neue Radweg kommt', 'diogo-ferrer-Ue8fAd5DXnY-unsplash.jpg', '11-28'),
  samplePost('schulhof', 'Ein grüner Schulhof', 'tobias-wilden-4453DIQWtsQ-unsplash.jpg', '11-14'),
  samplePost(
    'buergersprechstunde',
    'Sprechstunde im Rathaus',
    'gabriele-romano-2CL0bDDWxpE-unsplash.jpg',
    '10-30'
  ),
];
