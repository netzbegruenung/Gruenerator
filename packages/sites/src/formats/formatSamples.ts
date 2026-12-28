import {
  buildSitePreviewSnapshot,
  newFormatSite,
  STOCK_IMAGE_URL_PREFIX,
  type PublicSitePost,
  type PublishedSiteSnapshot,
  type SiteFormat,
  type SiteVariant,
  type SupportedLocale,
} from '@gruenerator/contracts';
import { formatVariantLabels } from '@gruenerator/sites-design';

const stock = (file: string) => `${STOCK_IMAGE_URL_PREFIX}${file}`;

/** A flower, not a stranger's face: nobody is shown as a candidate who is none. */
const PORTRAIT = stock('mike-marrah-XNCv-DcTLx4-unsplash.jpg');
const INTRO =
  'Umweltwissenschaftler, Radfahrer und Nachbar aus Döpfingen. Ich setze mich für sichere Schulwege, mehr Grün und bezahlbare Wohnungen ein.';
const CLAIM = 'Ich will, dass alle Kinder sicher mit dem Rad zur Schule kommen.';
const ADDRESS = 'Marktplatz 4, Musterstadt';

const LINKS = [
  ['Im Wahlkampf mithelfen', 'https://example.org/mithelfen'],
  ['Triff mich vor Ort', 'https://example.org/termine'],
  ['Mitglied werden', 'https://example.org/mitglied'],
  ['Spenden', 'https://example.org/spenden'],
].map(([title = '', link = '']) => ({ title, link }));
const THEMES = ['Klimaschutz vor Ort', 'Sozialer Zusammenhalt', 'Nachhaltige Mobilität'].map(
  (title) => ({ title, text: 'Was ich dafür anpacke.' })
);

function sample(
  format: SiteFormat,
  locale: SupportedLocale,
  look: { theme?: SiteVariant; photo?: string } = {}
): PublishedSiteSnapshot {
  let id = 0;
  const { theme, sections } = newFormatSite(
    format,
    { links: LINKS, themes: THEMES },
    () => `beispiel-${(id += 1)}`
  );
  return buildSitePreviewSnapshot(
    {
      site_title: 'Jonas Berger',
      tagline: 'Kandidat für den Wahlkreis 42, Musterstadt/Döpfingen',
      profile_image: look.photo ?? '',
      theme: look.theme ?? theme,
      contact_email: 'jonas@example.org',
      contact_phone: locale === 'de-AT' ? '+43 1 2345678' : '0171 3920014',
      social_links: {
        instagram: 'https://www.instagram.com/jonas.berger',
        mastodon: 'https://gruene.social/@jonas.berger',
        youtube: 'https://www.youtube.com/@jonas.berger',
      },
      sections,
      legal: null,
    },
    locale
  );
}

const DAY = 24 * 60 * 60 * 1000;

function samplePosts(): PublicSitePost[] {
  return [
    ['Warum wir sichere Schulwege brauchen', 'egor-myznik-vHs9Llcs3jY-unsplash.jpg'],
    ['Drei Ideen für mehr Grün in der Stadt', 'the-blowup-OUoAr8EPO98-unsplash.jpg'],
    ['Bezahlbar wohnen: Was jetzt zählt', 'tobias-wilden-4453DIQWtsQ-unsplash.jpg'],
  ].map(([title = '', image = ''], i) => {
    const date = new Date(Date.now() - i * 7 * DAY).toISOString();
    return {
      slug: `beispiel-${i + 1}`,
      title,
      excerpt: '',
      body: { type: 'doc', content: [] },
      coverImage: stock(image),
      coverImageFocus: null,
      authorName: 'Jonas Berger',
      metaDescription: '',
      publishedAt: date,
      updatedAt: date,
      categories: [],
      tags: [],
    };
  });
}

export interface FormatPreview {
  label: string;
  snapshot: PublishedSiteSnapshot;
  posts?: readonly PublicSitePost[];
  /** Shows the card's other side. */
  turned?: true;
  desktop?: true;
}

export interface FormatDesign {
  format: SiteFormat;
  name: string;
  description: string;
  /** Names the button: two designs are called „Plakat“. */
  useLabel: string;
  previews: readonly FormatPreview[];
}

export interface FormatGroup {
  id: 'links' | 'karten';
  title: string;
  /** The filter's tab. */
  tab: string;
  designs: readonly FormatDesign[];
}

/** The six designs with sample pages, real snapshots the page's own components draw. */
export function formatGroups(locale: SupportedLocale): readonly FormatGroup[] {
  const posts = samplePosts();

  const linkDesign = (design: 'klar' | 'plakat', order: readonly SiteVariant[], photo: string) => {
    const format = { kind: 'links', design } as const;
    const labels = formatVariantLabels(format, locale);
    const first = order[0]!;
    const live = sample(format, locale, { theme: first, photo });
    return {
      format,
      previews: [
        { label: 'Live, mit Blog', snapshot: live, posts },
        ...order.map((theme) => ({
          label: `Feste Links, ${labels?.[theme] ?? theme}`,
          snapshot: sample(format, locale, { theme, photo }),
        })),
        { label: 'Desktop', snapshot: live, posts, desktop: true as const },
      ],
    };
  };

  const kacheln = { kind: 'links', design: 'kacheln' } as const;
  const profile = sample(kacheln, locale, { photo: PORTRAIT });

  const cardDesign = (design: 'karte' | 'bild' | 'plakat', intro: string) => {
    const format = { kind: 'card', design } as const;
    return {
      format,
      plain: sample({ ...format, address: ADDRESS }, locale),
      withText: sample({ ...format, address: ADDRESS, intro }, locale),
      photo: sample({ ...format, address: ADDRESS }, locale, { photo: PORTRAIT }),
    };
  };
  const karte = cardDesign('karte', INTRO);
  const bild = cardDesign('bild', INTRO);
  const plakat = cardDesign('plakat', CLAIM);

  return [
    {
      id: 'links',
      title: 'Linktrees',
      tab: 'Linktrees',
      designs: [
        {
          ...linkDesign('klar', ['hell', 'leuchtend', 'dunkel'], PORTRAIT),
          name: 'Klar',
          description: 'Für Personen, Orts- und Kreisverbände',
          useLabel: 'Klar verwenden',
        },
        {
          ...linkDesign('plakat', ['leuchtend', 'hell', 'dunkel'], ''),
          name: 'Plakat',
          description: 'Laut und ohne Foto',
          useLabel: 'Plakat-Linktree verwenden',
        },
        {
          format: kacheln,
          name: 'Kacheln',
          description: 'Nur für Profile: ein Porträt und alle Kanäle',
          useLabel: 'Kacheln verwenden',
          previews: [
            { label: 'Profil', snapshot: profile },
            { label: 'Desktop', snapshot: profile, desktop: true },
          ],
        },
      ],
    },
    {
      id: 'karten',
      title: 'Grüne Visitenkarten',
      tab: 'Visitenkarten',
      designs: [
        {
          format: karte.format,
          name: 'Karte',
          description: 'Dreht sich zum QR-Code, braucht kein Foto',
          useLabel: 'Karte verwenden',
          previews: [
            { label: 'Ohne Text', snapshot: karte.plain },
            { label: 'Mit Kurztext', snapshot: karte.withText },
            { label: 'Rückseite', snapshot: karte.plain, turned: true },
            { label: 'Desktop', snapshot: karte.withText, desktop: true },
          ],
        },
        {
          format: bild.format,
          name: 'Bild',
          description: 'Mit eigenem Foto oder Landschaft',
          useLabel: 'Bild verwenden',
          previews: [
            { label: 'Ohne Text', snapshot: bild.plain },
            { label: 'Mit Kurztext', snapshot: bild.withText },
            { label: 'Eigenes Foto', snapshot: bild.photo },
            { label: 'QR-Code', snapshot: bild.plain, turned: true },
            { label: 'Desktop', snapshot: bild.withText, desktop: true },
          ],
        },
        {
          format: plakat.format,
          name: 'Plakat',
          description: 'Großer Name, ein starker Satz',
          useLabel: 'Plakat-Visitenkarte verwenden',
          previews: [
            { label: 'Ohne Text', snapshot: plakat.plain },
            { label: 'Mit Kurztext', snapshot: plakat.withText },
            { label: 'Desktop', snapshot: plakat.withText, desktop: true },
          ],
        },
      ],
    },
  ];
}
