import {
  type BrandFontFile,
  type SiteLanguage,
  type SupportedLocale,
} from '@gruenerator/contracts';

export const SITE_BUNDLED_FONT_FILES = [
  'PTSans-Regular.woff2',
  'PTSans-Bold.woff2',
  'PTSans-Italic.woff2',
  'NotoSansArabic-Regular.woff2',
  'NotoSansArabic-Bold.woff2',
  'Raleway-Bold.woff2',
] as const;

export type SiteFontFile = BrandFontFile | (typeof SITE_BUNDLED_FONT_FILES)[number];

interface Face {
  family: 'GrSite Display' | 'GrSite Text' | 'GrSite Heading';
  weight: 400 | 700;
  style: 'normal' | 'italic';
  woff2: SiteFontFile;
  woff: SiteFontFile | null;
  /** Only these characters come from the file; the rest from the face of the same name. */
  unicodeRange?: string;
}

const FACES: Record<SupportedLocale, readonly Face[]> = {
  'de-DE': [
    {
      family: 'GrSite Display',
      weight: 400,
      style: 'normal',
      woff2: 'GrueneTypeNeue-Regular.woff2',
      woff: 'GrueneTypeNeue-Regular.woff',
    },
    {
      family: 'GrSite Text',
      weight: 400,
      style: 'normal',
      woff2: 'PTSans-Regular.woff2',
      woff: null,
    },
    { family: 'GrSite Text', weight: 700, style: 'normal', woff2: 'PTSans-Bold.woff2', woff: null },
    {
      family: 'GrSite Text',
      weight: 400,
      style: 'italic',
      woff2: 'PTSans-Italic.woff2',
      woff: null,
    },
  ],
  'de-AT': [
    {
      family: 'GrSite Display',
      weight: 400,
      style: 'normal',
      woff2: 'GothamNarrow-Ultra.woff2',
      woff: 'GothamNarrow-Ultra.woff',
    },
    {
      family: 'GrSite Text',
      weight: 400,
      style: 'normal',
      woff2: 'GothamNarrow-Book.woff2',
      woff: 'GothamNarrow-Book.woff',
    },
    {
      family: 'GrSite Text',
      weight: 700,
      style: 'normal',
      woff2: 'GothamNarrow-Bold.woff2',
      woff: 'GothamNarrow-Bold.woff',
    },
  ],
};

const PT_SANS = FACES['de-DE'].filter((face) => face.family === 'GrSite Text');
const PT_SANS_ONLY: readonly Face[] = [
  {
    family: 'GrSite Display',
    weight: 400,
    style: 'normal',
    woff2: 'PTSans-Bold.woff2',
    woff: null,
  },
  ...PT_SANS,
];

const ARABIC_RANGE = 'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC';
const ARABIC: readonly Face[] = [
  ['GrSite Display', 400, 'NotoSansArabic-Bold.woff2'],
  ['GrSite Text', 400, 'NotoSansArabic-Regular.woff2'],
  ['GrSite Text', 700, 'NotoSansArabic-Bold.woff2'],
].map(
  ([family, weight, woff2]) =>
    ({ family, weight, style: 'normal', woff2, woff: null, unicodeRange: ARABIC_RANGE }) as Face
);

/** The headings of the German link pages and business cards (`formatUsesRaleway`). */
const RALEWAY: Face = {
  family: 'GrSite Heading',
  weight: 700,
  style: 'normal',
  woff2: 'Raleway-Bold.woff2',
  woff: null,
};

/** The brand faces have no Cyrillic, and Gotham Narrow no Romanian `ț`: PT Sans sets those pages. */
function facesOf(
  locale: SupportedLocale,
  language: SiteLanguage | null,
  raleway = false
): readonly Face[] {
  if (raleway) return [...facesOf(locale, language), RALEWAY];
  if (language === 'ar') return [...FACES[locale], ...ARABIC];
  if (language === 'uk' || language === 'ru') return PT_SANS_ONLY;
  if (language === 'ro' && locale === 'de-AT') return PT_SANS_ONLY;
  return FACES[locale];
}

export function siteFontFiles(
  locale: SupportedLocale,
  language: SiteLanguage | null = null,
  raleway = false
): readonly SiteFontFile[] {
  return facesOf(locale, language, raleway).flatMap((face) =>
    face.woff ? [face.woff2, face.woff] : [face.woff2]
  );
}

export function siteFontPreloads(
  locale: SupportedLocale,
  language: SiteLanguage | null = null,
  raleway = false
): readonly SiteFontFile[] {
  // Last first: on an Arabic page the text is in the added face, not in the Latin one.
  const faces = [...facesOf(locale, language, raleway)].reverse();
  const display = faces.find((f) => f.family === (raleway ? 'GrSite Heading' : 'GrSite Display'));
  const text = faces.find(
    (f) => f.family === 'GrSite Text' && f.weight === 400 && f.style === 'normal'
  );
  return [display, text].flatMap((f) => (f ? [f.woff2] : []));
}

function safeUrl(url: string): string {
  // eslint-disable-next-line no-control-regex
  if (/["'\\()\u0000-\u001f]/.test(url)) throw new Error('unsafe font url');
  return url;
}

export function siteFontFaceCss(
  locale: SupportedLocale,
  fontUrl: (file: SiteFontFile) => string,
  language: SiteLanguage | null = null,
  raleway = false
): string {
  return facesOf(locale, language, raleway)
    .map((face) => {
      const sources = [`url("${safeUrl(fontUrl(face.woff2))}") format("woff2")`];
      if (face.woff) sources.push(`url("${safeUrl(fontUrl(face.woff))}") format("woff")`);
      return `@font-face{font-family:"${face.family}";src:${sources.join(',')};font-weight:${face.weight};font-style:${face.style};font-display:swap${face.unicodeRange ? `;unicode-range:${face.unicodeRange}` : ''}}`;
    })
    .join('\n');
}
