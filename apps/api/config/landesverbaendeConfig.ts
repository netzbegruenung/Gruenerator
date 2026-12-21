/**
 * Configuration for Landesverbände (state associations) and Fraktionen scrapers
 *
 * Each source defines:
 * - id: Unique identifier for the source
 * - name: Human-readable name
 * - shortName: Short code (used for filtering)
 * - type: 'landesverband' or 'fraktion'
 * - baseUrl: Root URL of the website
 * - cms: Content management system type for extraction strategy
 * - contentPaths: Array of content paths to scrape
 * - contentSelectors: CSS selectors for extracting content
 * - excludePatterns: URL patterns to skip
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  type CuratedListId,
  type LandesverbandContentType,
  type LandesverbandSourceId,
  type LandesverbandSourceType,
} from '@gruenerator/shared/search';

import { THUERINGEN_WAHLPROGRAMME, THUERINGEN_BESCHLUESSE } from './thueringenSources.js';

export type ContentType = LandesverbandContentType;
export type CMSType = 'wordpress' | 'neos' | 'typo3' | 'custom' | 'drupal';
export type SourceType = LandesverbandSourceType;

export interface ContentPath {
  type: ContentType;
  path: string;
  listSelector: string;
  paginationPattern?: string;
  maxPages?: number;
  isPdfArchive?: boolean;
  processUndatedPdfs?: boolean; // When true, process PDFs without detectable dates instead of skipping them (default: false)
  paginationOffset?: number; // Offset for page number in pagination (default: 0). Use -1 for Drupal 0-indexed pagination.
  paginationLinkSelector?: string; // Optional: CSS selector for pagination links. When set, follows "next" links from HTML instead of constructing URLs (needed for Typo3 cHash).
  paginateWithinAgeLimit?: boolean; // Optional: stop paginating once a listing page holds no item within source.maxAgeYears. Reverse-chronological listings only. Bounds discovery to the age window instead of maxPages (which mis-covers archives deeper/shallower than the window). Reads listing dates via contentSelectors.date; no-op if maxAgeYears is unset or no date parses.
  sitemapUrls?: string[]; // Optional: fetch URLs from sitemaps instead of pagination
  sitemapFilter?: string; // Optional: filter sitemap URLs (e.g., '/presse/')
  staticUrls?: (string | { url: string; title: string; date?: string })[]; // Optional: fixed list of URLs to scrape directly (bypasses pagination and sitemap). A plain string derives its title from the filename (isPdfArchive) or the fetched page (HTML branch); { url, title } overrides that with a given title — isPdfArchive only, the HTML branch reads only `.url`. `date` (ISO YYYY-MM-DD) is optional and isPdfArchive-only: it rides through extractPdfLinks as `context`, so DateExtractor's strong ISO pattern picks it up before ever falling back to the WordPress upload-year folder in the URL (#3579).
  disableOffPathFilter?: boolean; // Optional: when true, skip the post-discovery filter that requires URLs to share the listing-path prefix. Auto-applied when sitemapUrls or wpApi is set, since both yield canonical URLs that rarely match the human-facing listing path (e.g. TYPO3 sitemaps emit /news/ while listings live under /nachrichten/; WP root-permalinks publish at /<slug>/ regardless of the /category/X listing seed).
  wpApi?: {
    categoryId?: number;
    categoryIds?: number[];
    excludeCategoryIds?: number[];
    maxPages?: number;
    boundByAge?: boolean;
  }; // Optional: discover articles via WordPress REST API (/wp-json/wp/v2/posts?categories=…). Bypasses HTML-listing pagination entirely; required for WP sites with root-permalink structure where /category/X/ is a virtual index. Pass `categoryIds` to union several categories in one query (comma-separated = WP OR) instead of one source per category. Pass `excludeCategoryIds` for `categories_exclude` (WP AND NOT) to drop posts that also carry a non-article category (e.g. event notices). Set `boundByAge` to add an `after=<now - maxAgeYears>` filter on full runs, so discovery skips out-of-window posts server-side instead of fetching (and 404-ing on) years of ancient archive entries that the store-stage age filter would drop anyway.
  wolkeShare?: { shareKey: string; recursive?: boolean; excludeNames?: string[] }; // Optional: pull documents from a public Nextcloud "Wolke" share via WebDAV instead of HTML/WP discovery. The share link is a credential and never lives in this public repo: `shareKey` names its entry in <INTERN_CONTENT_DIR>/wolke-shares.json (see utils/wolkeShareSecrets.ts). Files are etag-deduped, so an unchanged file is skipped before download+OCR. `excludeNames` adds extra case-insensitive substrings to `isExcludedWolkeFileName`'s defaults (entwurf/vorlage/anschreiben/formular/intern), matched on the file name only. Reusable by any source; see services/scrapers/utils/wolkeShareHandler.ts.
  ageExempt?: boolean; // Optional, isPdfArchive only: the source's maxAgeYears never ages these PDFs out — neither at ingestion nor in the archive pass (points carry `age_exempt: true`, like Wolke shares). For a hand-listed current programme that must outlive a 5-year window until the next election (#3606). Expiry is manual: replace or remove the staticUrls entry.
  recentSkip?: boolean; // Optional: skip this content path in the incremental hourly `--recent` run so heavy PDF/OCR/Wolke paths only run in the nightly full crawl. etag/freshness dedup still bounds the nightly cost.
}

export interface ContentSelectors {
  title: string[];
  date: string[];
  content: string[];
  categories: string[];
  author: string[];
  // Optional: elements to strip from the whole page before content matching —
  // e.g. a share bar or contact box nested inside the content container that a
  // selector change alone can't remove (#3574).
  removeSelectors?: string[];
}

/**
 * Age limit for a source that does not set `maxAgeYears` — three do not today
 * (hamburg-lv-beschluesse, wahlprogramm-be, wahlprogramm-lsa), and the field
 * stays optional, so new ones will land here too.
 *
 * Exported rather than written as a literal at each use: the store stage
 * (`DocumentProcessor`) and the pre-fetch rejected-URL gate must agree on it.
 * While they did not, the gate cached rejections for exactly those sources and
 * never read them back — inert precisely where no counter would reveal it.
 */
export const DEFAULT_MAX_AGE_YEARS = 10;

export interface LandesverbandSource {
  id: LandesverbandSourceId;
  name: string;
  shortName: string;
  type: SourceType;
  baseUrl: string;
  cms: CMSType;
  contentPaths: ContentPath[];
  contentSelectors: ContentSelectors;
  excludePatterns: string[];
  qdrantCollection?: string; // Optional: custom collection name (default: landesverbaende_documents)
  maxAgeYears?: number; // Optional: max age of content in years (default: DEFAULT_MAX_AGE_YEARS)
  notificationEmail?: string; // Optional: email to notify when new articles are indexed
  dormant?: boolean; // Optional: when true, scrapeAllSources skips this source. Set for sources that no longer publish (e.g. dissolved Fraktionen). Direct scrapeSource(id) calls are unaffected.
}

/**
 * A curated list tags existing scraped documents (matched by URL) with a
 * category id. The same document can appear in multiple lists. Use this when
 * a sub-set of canonical content should be filterable independently of the
 * scraper that produced it (e.g. "Wahlprogramm" inside a generic Beschlüsse
 * sitemap), without re-fetching the same URLs under aliases.
 */
export interface CuratedList {
  id: CuratedListId;
  label: string;
  shortName?: string;
  urls: string[];
  /**
   * When set, documents matched to this list are stored with this content_type
   * instead of the scraping content path's type. Lets a curated subset of a
   * generic sitemap (e.g. the Wahlprogramm inside /beschluesse) surface under
   * the "Typ" filter as its own type — without a separate scraper or alias URLs.
   */
  contentType?: ContentType;
}

export interface LandesverbaendeConfig {
  sources: LandesverbandSource[];
  curatedLists?: CuratedList[];
}

export const LANDESVERBAENDE_CONFIG: LandesverbaendeConfig = {
  sources: [
    // ═══════════════════════════════════════════════════════════════════
    // SACHSEN-ANHALT
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'sachsen-anhalt-lv',
      name: 'Grüne Sachsen-Anhalt',
      shortName: 'LSA',
      type: 'landesverband',
      baseUrl: 'https://www.gruene-lsa.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          // Site relaunched in Dec 2025 and changed permalinks from
          // /category/pressemitteilung/<slug>/ to /<slug>/. Pre-relaunch URLs
          // matched the off-path filter; post-relaunch URLs don't, which is why
          // Qdrant froze at 2025-12-03. Use WP REST API (cat 9) to bypass
          // HTML-listing discovery entirely.
          type: 'presse',
          path: '/category/pressemitteilung/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 9 },
        },
        {
          type: 'beschluss',
          path: '/category/beschluesse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 11 },
        },
        {
          // Standalone campaign pages (root permalinks, not under /category/).
          // staticUrls bypass discovery; disableOffPathFilter keeps the root URLs.
          // programm2026 is re-typed to 'wahlprogramm' by the curated list below.
          type: 'blog',
          path: '/',
          listSelector: 'article a[href], h2 a, h3 a',
          staticUrls: [
            'https://www.gruene-lsa.de/suse/',
            'https://www.gruene-lsa.de/kampagne/',
            'https://www.gruene-lsa.de/programm2026/',
          ],
          disableOffPathFilter: true,
        },
        {
          // Wahlprogramm PDF given directly. staticUrls on an isPdfArchive path
          // skips fetching a listing page entirely and OCRs these PDFs directly
          // (the year 2026 is parsed from the filename for the date); path and
          // listSelector below are unused in this case (#3579).
          type: 'wahlprogramm',
          path: '/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          staticUrls: [
            'https://www.gruene-lsa.de/wp-content/uploads/2026/05/Programm-zur-Landtagswahl-2026.pdf',
          ],
          disableOffPathFilter: true,
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },
    {
      id: 'sachsen-anhalt-fraktion',
      name: 'Grüne Fraktion Sachsen-Anhalt',
      shortName: 'LSA-F',
      type: 'fraktion',
      // Domain relaunched on gruene-fraktion-sachsen-anhalt.de (Neos, package
      // DieGruenen.LSAWebsite). Articles live at /pressemitteilungen/<slug>;
      // pagination is /pressemitteilungen~p2 (no .html), ~77 pages; dates DD.MM.YY.
      baseUrl: 'https://gruene-fraktion-sachsen-anhalt.de',
      cms: 'neos',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/pressemitteilungen',
          listSelector: 'a[href*="/pressemitteilungen/"]',
          paginationPattern: '~p{page}',
          maxPages: 77,
        },
      ],
      contentSelectors: {
        title: ['h1', 'h2.headline', '.page-title', 'meta[property="og:title"]'],
        date: ['.mb-tiny', 'time', '.date', '.publication-date'],
        // `.columns__cell--size-70` holds the lead + body; `.neos-contentcollection`
        // (nested inside it) does NOT — the lead is a bare text node before it, so
        // targeting the collection directly would lose it. Strip the photo credit,
        // date label and back-link that otherwise leak into the body (#3574).
        content: ['.columns__cell--size-70', 'article', '.content-main', '.text-content', 'main'],
        removeSelectors: ['.image__copyright', '.mb-tiny', '.back-to-parent-link__wrapper'],
        categories: ['a[href*="/themen/"]', '.tags a'],
        author: ['.author', '.written-by'],
      },
      excludePatterns: [
        '/_Resources/',
        '/assets/',
        '/pressemitteilungen/pressefotos',
        '#',
        'javascript:',
        '.pdf',
        '.jpg',
        '.png',
      ],
    },

    // ═══════════════════════════════════════════════════════════════════
    // SACHSEN
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'sachsen-lv',
      name: 'Grüne Sachsen',
      shortName: 'SN',
      type: 'landesverband',
      baseUrl: 'https://gruene-sachsen.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          // Articles publish at /YYYY/MM/<slug>/ — the /service/presse/ listing is
          // a virtual index, so the off-path filter would drop everything. Discover
          // via the WP REST API instead (cat 13 = "Pressemitteilung", 312 posts).
          type: 'presse',
          path: '/service/presse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 13 },
        },
        {
          // Beschlüsse are HTML posts under the same /YYYY/MM/ permalinks
          // (cat 21 = "Beschlüsse", 288 posts; listing lives at /positionen/beschluesse/).
          type: 'beschluss',
          path: '/positionen/beschluesse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 21 },
        },
        {
          // Landtagswahlprogramm 2024 PDF given directly. staticUrls + isPdfArchive
          // OCRs the PDF (the year 2024 is parsed from the path for the date).
          type: 'wahlprogramm',
          path: '/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          staticUrls: [
            'https://gruene-sachsen.de/wp-content/uploads/2024/08/Sachsen_gemeinsam_bewegen_Landtagswahlprogramm_BUeNDNIS_90_DIE_GRUeNEN_2024.pdf',
          ],
          disableOffPathFilter: true,
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },

    // ═══════════════════════════════════════════════════════════════════
    // MECKLENBURG-VORPOMMERN
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'mecklenburg-vorpommern-lv',
      name: 'Grüne Mecklenburg-Vorpommern',
      shortName: 'MV',
      type: 'landesverband',
      baseUrl: 'https://gruene-mv.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          // Articles publish at /<slug>/ (root permalinks); /presse/ is a virtual
          // category index. Off-path filter strips every article. Use WP REST API
          // category 12 = "Pressemitteilungen" (259 posts) instead.
          type: 'presse',
          path: '/presse/',
          listSelector: 'article a[href], h3 a, .elementor-post__title a',
          wpApi: { categoryId: 12 },
        },
        {
          type: 'beschluss',
          path: '/parteitags-beschluesse/',
          listSelector: 'a[href*="/download/"], a[href$=".pdf"], article a[href]',
          isPdfArchive: true,
          maxPages: 1,
        },
      ],
      contentSelectors: {
        title: [
          'h1',
          'h1.elementor-heading-title',
          '.elementor-widget-heading h1',
          'meta[property="og:title"]',
        ],
        date: [
          '.elementor-post-date',
          'time[datetime]',
          '.post-date',
          'meta[property="article:published_time"]',
        ],
        // `.elementor-widget-container` matches every widget on the page (date,
        // title, taxonomy, …), not just the body — target the post-content widget
        // directly and keep the broad selector only as a fallback (#3574).
        content: [
          '.elementor-widget-theme-post-content',
          '.elementor-widget-container',
          '.entry-content',
          'article',
          'main',
        ],
        categories: ['.elementor-post-taxonomy a', 'a[rel="category tag"]', '.post-categories a'],
        author: ['.author-name', '.elementor-author-name'],
      },
      excludePatterns: [
        '/tag/',
        '/author/',
        '/wp-content/uploads/',
        '/wp-admin/',
        '#',
        'javascript:',
      ],
    },
    {
      id: 'mecklenburg-vorpommern-fraktion',
      name: 'Grüne Fraktion Mecklenburg-Vorpommern',
      shortName: 'MV-F',
      type: 'fraktion',
      baseUrl: 'https://gruene-fraktion-mv.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          // Same root-permalink pattern as mv-lv. WP cat 13 = "Pressemitteilung"
          // (1038 posts — Fraktion publishes ~4× more than the state party).
          type: 'presse',
          path: '/presse/',
          listSelector: 'article a[href], h2 a, h3 a, .wp-block-heading a',
          wpApi: { categoryId: 13 },
        },
        {
          // WP cat 4 = "Antrag" (135 posts).
          type: 'antrag',
          path: '/category/antrag/',
          listSelector: 'article a[href], h2 a, h3 a',
          wpApi: { categoryId: 4 },
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: [
          'time[datetime]',
          '.entry-date',
          '.post-date',
          'meta[property="article:published_time"]',
        ],
        content: ['.entry-content', '.wp-block-paragraph', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.post-categories a', 'a[href*="/category/"]'],
        author: ['.author-name', '.byline'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },

    // ═══════════════════════════════════════════════════════════════════
    // HAMBURG
    // ═══════════════════════════════════════════════════════════════════
    // Hamburg ist bis auf Weiteres ausgeblendet (Notebook `enabled: false`,
    // Sammlung `mcpExposed: false`, #3831). Die Quellen bleiben als Vorlage
    // stehen; zum Wiedereinschalten entkommentieren und HH in `ALL_LVS`
    // (`.github/workflows/content-sync.yml`) eintragen.
    // {
    //   id: 'hamburg-lv-beschluesse',
    //   name: 'Grüne Hamburg Beschlüsse',
    //   shortName: 'HH',
    //   type: 'landesverband',
    //   baseUrl: 'https://beschluss.gruene-hamburg.de',
    //   cms: 'wordpress',
    //   contentPaths: [
    //     {
    //       // WP REST API, category 31 = Beschluss (279 posts). The API returns the
    //       // same /YYYY/MM/DD/<slug>/ permalinks the homepage listing did, so the
    //       // switch keeps source_urls — and thus the Qdrant dedup keys — stable
    //       // (no re-index churn) while replacing the fragile ?paged HTML pagination.
    //       type: 'beschluss',
    //       path: '/',
    //       listSelector: 'article a[href], h2 a, h3 a, .entry-title a',
    //       wpApi: { categoryId: 31 },
    //     },
    //   ],
    //   contentSelectors: {
    //     title: ['h1.entry-title', 'h1', '.post-title', 'meta[property="og:title"]'],
    //     date: ['time[datetime]', '.entry-date', '.post-date'],
    //     content: ['.entry-content', '.post-content', 'article .content'],
    //     categories: ['a[rel="category tag"]', '.cat-links a'],
    //     author: ['.author-name', '.byline'],
    //   },
    //   excludePatterns: ['/tag/', '/author/', '/wp-content/', '#', 'javascript:', '.pdf'],
    // },
    // {
    //   id: 'hamburg-lv-presse',
    //   name: 'Grüne Hamburg Presse',
    //   shortName: 'HH',
    //   type: 'landesverband',
    //   baseUrl: 'https://www.gruene-hamburg.de',
    //   cms: 'wordpress',
    //   maxAgeYears: 5,
    //   contentPaths: [
    //     {
    //       type: 'presse',
    //       path: '/presse/',
    //       listSelector: 'article a[href], h2 a, h3 a, .entry-title a',
    //       sitemapUrls: [
    //         'https://www.gruene-hamburg.de/wp-sitemap-posts-post-1.xml',
    //         'https://www.gruene-hamburg.de/wp-sitemap-posts-post-2.xml',
    //       ],
    //       sitemapFilter: '/presse/',
    //     },
    //   ],
    //   contentSelectors: {
    //     title: ['h1', '.entry-title', '.post-title', 'meta[property="og:title"]'],
    //     date: ['time[datetime]', '.entry-date', '.published'],
    //     content: ['.entry-content', '.post-content', 'article'],
    //     categories: ['.category', 'a[rel="category tag"]'],
    //     author: ['.author', '.byline'],
    //   },
    //   excludePatterns: ['/tag/', '/author/', '/wp-content/', '#', 'javascript:'],
    // },

    // ═══════════════════════════════════════════════════════════════════
    // BAYERN
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'bayern-lv-beschluesse',
      name: 'Grüne Bayern Beschlüsse',
      shortName: 'BY',
      type: 'landesverband',
      baseUrl: 'https://gruene-bayern.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          // gruene-bayern.de runs WordPress with German /kategorie/ listings, but post
          // permalinks live elsewhere (since the relaunch in late October 2026:
          // /blog/<yyyy>/<mm>/<dd>/<slug>/ on the bare domain; before: /<slug>/ on www).
          // The /kategorie/beschluesse/ listing is a virtual index, so its article
          // links don't share the listing path — the off-path filter would drop every
          // result. Discover via the WP REST API instead, which yields canonical URLs
          // and auto-disables the off-path filter. The relaunch renumbered the
          // categories (Beschlüsse 5 → 3, Presse 29 → 19): an unknown id returns an
          // empty list, not an error, so a stale id silently stops the source.
          type: 'beschluss',
          path: '/kategorie/beschluesse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 3, boundByAge: true },
        },
        {
          // Regierungsprogramm PDF, previously only in the hand-run scrape-bayern.ts
          // (source_id 'bayern-lv', not part of this config — #3579). staticUrls +
          // isPdfArchive skips fetching a listing page; { url, title } gives it a
          // readable title instead of the filename-derived "Regierungsprogramm final 22 06 2023".
          // ageExempt: the 5-year window would drop it 2028-06-22, before the
          // autumn 2028 Landtagswahl, while it is still the current programme (#3606).
          type: 'wahlprogramm',
          path: '/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          ageExempt: true,
          staticUrls: [
            {
              url: 'https://gruene-bayern.de/wp-content/uploads/sites/1/2023/06/Regierungsprogramm_final_22_06_2023.pdf',
              title: 'Regierungsprogramm der Grünen Bayern 2023',
            },
          ],
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },
    {
      id: 'bayern-lv-presse',
      name: 'Grüne Bayern Presse',
      shortName: 'BY',
      type: 'landesverband',
      baseUrl: 'https://gruene-bayern.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          // WP REST API, category 19 = Presse (focused press releases, not the
          // broader Aktuelles category 2 which mixes blog + member news). Was 29
          // before the relaunch, see bayern-lv-beschluesse.
          type: 'presse',
          path: '/kategorie/presse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 19, boundByAge: true },
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },
    {
      id: 'bayern-fraktion-presse',
      name: 'Grüne Fraktion Bayern Presse',
      shortName: 'BY-F',
      type: 'fraktion',
      baseUrl: 'https://www.gruene-fraktion-bayern.de',
      cms: 'typo3',
      maxAgeYears: 5,
      contentPaths: [
        {
          // TYPO3 (tx_wwt3list). Press-release teasers link to canonical article URLs
          // under /themen/<topic>/<slug>/ (NOT /presse/pressemitteilungen/, which only
          // hosts the listing + its pagination). Target the teaser title links directly;
          // disableOffPathFilter is required because the article path (/themen/) differs
          // from the listing path (/presse/pressemitteilungen/). Pagination traversal
          // follows the rendered "vor" (next) link, whose cHash can't be reconstructed.
          type: 'presse',
          path: '/presse/pressemitteilungen/',
          listSelector: '.press-teaser__title a',
          disableOffPathFilter: true,
          paginationLinkSelector: '.page-navigation__next a',
          // 230 pages walked back ~6.4 years (to April 2020), past the 5-year
          // maxAgeYears window — undated legacy pages in that overshoot bypass the
          // age filter entirely and get stored (#3580). Verified live (page=160
          // ≈ late June/early July 2021, page=150 ≈ October 2021): 160 pages
          // reaches just past the 5-year-back cutoff. Articles past the cutoff
          // are still dropped at processing.
          maxPages: 160,
        },
      ],
      contentSelectors: {
        // Detail pages use `.document-title` / `.document-content__main`. The printed
        // date is a bare <p> with no class, as the first direct child of the large
        // content column — matched structurally below. It can differ by a day or two
        // from the lede, which often names a nearby event date and would otherwise
        // win via ContentExtractor's TYPO3 German-long-form-date fallback scan of the
        // whole <main> (#3565). Legacy pages print no date at all and still rely on
        // that fallback.
        title: ['h1.document-title', 'h1', 'meta[property="og:title"]'],
        date: [
          'time[datetime]',
          'meta[property="article:published_time"]',
          '.document-content__main > .l-container > .l-column > p',
        ],
        content: ['.document-content__main', '.news-text-wrap', 'article', 'main'],
        // `.document-content__main` also contains a share bar and a contact box
        // (spokesperson name, phone, social URLs) — strip them rather than
        // switching selectors: the legacy `/presse/pressemitteilungen/` template
        // has no `.document-content__content` to target instead (#3574).
        removeSelectors: ['.document-content__sharing', 'aside.document-content__complementary'],
        categories: ['.news-category a', '.categories a'],
        author: ['.author', '.byline'],
      },
      excludePatterns: [
        '/fileadmin/',
        '/typo3/',
        'tx_wwt3list',
        '#',
        'javascript:',
        '.pdf',
        '.jpg',
        '.png',
      ],
    },

    // ═══════════════════════════════════════════════════════════════════
    // BERLIN
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'berlin-lv-presse',
      name: 'Grüne Berlin Presse',
      shortName: 'BE',
      type: 'landesverband',
      baseUrl: 'https://gruene.berlin',
      cms: 'typo3',
      maxAgeYears: 5,
      contentPaths: [
        {
          // Scrape the dedicated /pressemitteilungen listing instead of /nachrichten
          // or the news sub-sitemap. The news sub-sitemap aggregates ALL Berlin LV
          // posts (press releases + AG-Sitzung announcements + LAG meetings + events),
          // and articles indexed from there polluted Berlin Presse with non-press
          // content. /pressemitteilungen is TYPO3's category-filtered listing route
          // and only contains real press releases.
          //
          // Pagination on /pressemitteilungen actually works (unlike /nachrichten,
          // where tx_xblog_pi1[pointer] is silently ignored) — pages 1, 2, 3 ... 57
          // each return distinct article IDs, and the next-page links carry
          // per-page cHash signatures. Use paginationLinkSelector so the extractor
          // follows next-links from HTML rather than constructing URLs (which
          // wouldn't carry the required cHash). paginationPattern stays as fallback
          // for the rare case the link-following can't find a "next" anchor.
          type: 'presse',
          path: '/pressemitteilungen',
          listSelector: 'h2 a[href], h3 a[href]',
          paginationLinkSelector: '.pagination a',
          paginationPattern: '?tx_xblog_pi1[pointer]={page}',
          paginationOffset: -1,
          maxPages: 60,
        },
      ],
      contentSelectors: {
        // Die Einzelseiten haben kein <h1>; der Titel steht als <h2> im Kopf der
        // Einzelansicht. og:title taugt nicht als Titel: EXT:seo_dynamic_tag hängt
        // dort den Anrisstext an („Titel: Heute haben die…", #3560). Die Kacheln
        // der Seitenleiste tragen ebenfalls <h2>, darum der Pfad über .xBlog.single.
        title: ['.xBlog.single .xBlogItem header h2', 'h1', 'meta[property="og:title"]'],
        // .xBlog.single .ce-bodytext p.inlineleft ist das gedruckte Datum ("DD.MM.YY –")
        // am Anfang jedes Beitrags — vor der Meta-Angabe, die nur den TYPO3-
        // Datensatzstand trägt und beliebig weit vom gedruckten Datum abweicht
        // (#3565). time[datetime]/.tx_xblog_pi1 .date existieren auf gruene.berlin
        // nicht, bleiben aber als Rückfall stehen.
        date: [
          'time[datetime]',
          '.tx_xblog_pi1 .date',
          '.xBlog.single .ce-bodytext p.inlineleft',
          'meta[property="article:published_time"]',
        ],
        // gruene.berlin (TYPO3 xBlog) renders the page body in .ce-bodytext inside
        // the single-view .xBlog.single — NOT .tx_xblog_pi1 (empty in the rendered
        // DOM) or .bodytext (wrong class). Targeting the body element avoids the
        // $('body') fallback that swallowed header/nav/footer + the related-items
        // sidebar. Verified across Beschlüsse, Wahlprogramm chapters and Presse —
        // all share this template.
        content: [
          '.xBlog.single .ce-bodytext',
          '.ce-bodytext',
          '.xBlog.single',
          'article',
          'main .content',
        ],
        categories: ['.tx_xblog_pi1 .tags a', '.categories a'],
        author: ['.author', '.byline'],
      },
      excludePatterns: [
        '/fileadmin/',
        '/typo3/',
        'tx_xblog_pi1[catKey]',
        '#',
        'javascript:',
        '.pdf',
        '.jpg',
        '.png',
      ],
    },
    {
      id: 'berlin-lv-beschluesse',
      name: 'Grüne Berlin Beschlüsse',
      shortName: 'BE',
      type: 'landesverband',
      baseUrl: 'https://gruene.berlin',
      cms: 'typo3',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'beschluss',
          path: '/beschluesse',
          listSelector: 'h2 a[href], h3 a[href]',
          // TYPO3 silently ignores tx_xblog_pi1[pointer]: every page returns the
          // same first ~10 entries, so pagination plateaus and beschluesse stagnate
          // between LDKs. Discover via the typed sub-sitemap instead — sitemapindex
          // recursion follows /sitemap.xml into ?sitemap=beschluesse&cHash=… (273
          // entries, all canonical /beschluesse/<slug>_<id>).
          sitemapUrls: ['https://gruene.berlin/sitemap.xml'],
          sitemapFilter: '/beschluesse/',
        },
      ],
      contentSelectors: {
        // Titel: siehe berlin-lv-presse (#3560).
        title: ['.xBlog.single .xBlogItem header h2', 'h1', 'meta[property="og:title"]'],
        // Datum: siehe berlin-lv-presse (#3565).
        date: [
          'time[datetime]',
          '.tx_xblog_pi1 .date',
          '.xBlog.single .ce-bodytext p.inlineleft',
          'meta[property="article:published_time"]',
        ],
        // gruene.berlin (TYPO3 xBlog) renders the page body in .ce-bodytext inside
        // the single-view .xBlog.single — NOT .tx_xblog_pi1 (empty in the rendered
        // DOM) or .bodytext (wrong class). Targeting the body element avoids the
        // $('body') fallback that swallowed header/nav/footer + the related-items
        // sidebar. Verified across Beschlüsse, Wahlprogramm chapters and Presse —
        // all share this template.
        content: [
          '.xBlog.single .ce-bodytext',
          '.ce-bodytext',
          '.xBlog.single',
          'article',
          'main .content',
        ],
        categories: ['.tx_xblog_pi1 .tags a', '.categories a'],
        author: ['.author', '.byline'],
      },
      excludePatterns: [
        '/fileadmin/',
        '/typo3/',
        'tx_xblog_pi1[catKey]',
        '#',
        'javascript:',
        '.pdf',
        '.jpg',
        '.png',
      ],
    },
    {
      // Wahlprüfsteine: die Antworten des LV auf Verbände-Fragebögen liegen
      // nicht auf gruene.berlin, sondern in einem öffentlichen Wolke-Share
      // (WPS-Gruene-Berlin-<datum>-<verband>-Antwort.pdf, plus die Unterordner
      // „Wahlprüfsteine aus 2021/2023" — recursive ist der Default).
      // Eigene Quelle statt Pfad unter berlin-lv-beschluesse: `source_name`
      // kommt aus der Quelle, und alle 271 Antworten standen dort als
      // „Grüne Berlin Beschlüsse" (#5537). Eigener content_type, damit sie im
      // „Typ"-Filter als eigene Kategorie stehen.
      //
      // Wolke-Dateien werden seit #3564 aus dem Dateinamen datiert (der
      // WebDAV-mtime bleibt ungenutzt); ein Name ohne erkennbares Tagesdatum
      // bleibt null statt geraten. Bewusst ohne `maxAgeYears`: der Share ist
      // ein kuratierter Ordner, also kein Archivlauf (der braucht eine Grenze)
      // und beim Einlesen `ignoreMaxAge`. Punkte von vor #3564 heilt das
      // Etag-Gatter nicht — dafür `scripts/repair-lv-payload.ts --wolke`.
      // `path`/`listSelector`/`contentSelectors` sind bei wolkeShare
      // ungenutzte Pflichtfelder.
      id: 'berlin-lv-wahlpruefsteine',
      name: 'Grüne Berlin Wahlprüfsteine',
      shortName: 'BE',
      type: 'landesverband',
      baseUrl: 'https://gruene.berlin',
      cms: 'typo3',
      contentPaths: [
        {
          type: 'wahlpruefstein',
          path: '/wolke/berlin-wahlpruefsteine/',
          listSelector: '',
          wolkeShare: { shareKey: 'berlin-wahlpruefsteine' },
          recentSkip: true,
        },
      ],
      contentSelectors: { title: [], date: [], content: [], categories: [], author: [] },
      excludePatterns: [],
    },
    {
      id: 'berlin-fraktion-presse',
      name: 'Grüne Fraktion Berlin Presse',
      shortName: 'BE-F',
      type: 'fraktion',
      baseUrl: 'https://gruene-fraktion.berlin',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/pressemitteilungen/',
          listSelector: 'article a[href*="/pressemitteilungen/"]',
          paginationPattern: '/page/{page}/',
          maxPages: 120,
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: [
          'time[datetime]',
          '.entry-date',
          '.post-date',
          'meta[property="article:published_time"]',
        ],
        content: ['.entry-content', '.wp-block-paragraph', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.post-categories a', 'a[href*="/category/"]'],
        author: ['.author-name', '.byline'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },
    {
      id: 'berlin-fraktion-beschluesse',
      name: 'Grüne Fraktion Berlin Beschlüsse',
      shortName: 'BE-F',
      type: 'fraktion',
      baseUrl: 'https://gruene-fraktion.berlin',
      cms: 'wordpress',
      // Beschluss-/Positionspapiere bleiben aktuelle Positionen der Fraktion,
      // nicht Tagesnachrichten — 10 Jahre statt 5 halten die 2017er-Papiere,
      // sobald sie nach #3564 korrekt aus dem Dateinamen datiert werden (sonst
      // würden ~30 von 56 gespeicherten Papieren beim nächsten Lauf `too_old`).
      maxAgeYears: 10,
      contentPaths: [
        {
          type: 'beschluss',
          path: '/beschluesse/',
          listSelector: 'ul.dlm-downloads a[href*="/download/"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          maxPages: 1,
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: [
          'time[datetime]',
          '.entry-date',
          '.post-date',
          'meta[property="article:published_time"]',
        ],
        content: ['.entry-content', '.wp-block-paragraph', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.post-categories a', 'a[href*="/category/"]'],
        author: ['.author-name', '.byline'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },

    // ═══════════════════════════════════════════════════════════════════
    // THÜRINGEN
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'thueringen-lv',
      name: 'Grüne Thüringen',
      shortName: 'TH',
      type: 'landesverband',
      baseUrl: 'https://gruene-thueringen.de',
      cms: 'wordpress',
      maxAgeYears: 12,
      contentPaths: [
        {
          // Articles at /<slug>/ (root permalinks); /category/service/pressemitteilungen/
          // is a virtual category index. Off-path filter strips everything. WP cat 243
          // = "Pressemitteilungen" (471 posts).
          type: 'presse',
          path: '/category/service/pressemitteilungen/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 243 },
        },
        {
          // Wahlprogramm PDFs previously only lived in the hand-run scrape-thueringen.ts
          // (source_id 'thueringen-lv-wahlprogramme', not part of this config — #3579).
          // staticUrls + isPdfArchive skips fetching a listing page; titles AND dates come
          // from THUERINGEN_WAHLPROGRAMME rather than the filename/upload-path — several of
          // these PDFs were re-uploaded under a later /uploads/YYYY/MM/ folder, and without
          // an explicit date DateExtractor would date them by that reupload year instead of
          // their real one. maxAgeYears above (12y) already covers a Landtagswahlprogramm
          // through its ~5y legislative period. recentSkip: 98 PDFs total across both paths
          // below — too heavy for the hourly --recent run, nightly-only like every other
          // multi-PDF isPdfArchive path in this file.
          type: 'wahlprogramm',
          path: '/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          recentSkip: true,
          staticUrls: THUERINGEN_WAHLPROGRAMME.map((pdf) => ({
            url: pdf.url,
            title: pdf.title,
            date: pdf.date,
          })),
        },
        {
          // Same fix, for the LDK-Beschluss PDFs (previously scrape-thueringen.ts, #3579).
          type: 'beschluss',
          path: '/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          recentSkip: true,
          staticUrls: THUERINGEN_BESCHLUESSE.map((pdf) => ({
            url: pdf.url,
            title: pdf.title,
            date: pdf.date,
          })),
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-content/', '/wp-admin/', '#', 'javascript:'],
    },
    {
      id: 'thueringen-fraktion',
      name: 'Grüne Fraktion Thüringen',
      shortName: 'TH-F',
      type: 'fraktion',
      baseUrl: 'https://www.gruene-thl.de',
      cms: 'drupal',
      maxAgeYears: 12,
      // Fraktion dissolved after the 2024-09-01 Landtag election (Greens fell below 5%
      // and lost all seats). Site is being kept as an archive — last article 2024-09-17.
      // Skip in scheduled scrapeAllSources runs to stop wasting cycles re-indexing dormant chunks.
      dormant: true,
      contentPaths: [
        {
          type: 'presse',
          path: '/presse',
          listSelector: 'h3 a, .views-row a, .node-title a, article a[href]',
          paginationPattern: '?page={page}',
          paginationOffset: -1,
          maxPages: 497,
        },
        {
          type: 'blog',
          path: '/in-aktion',
          listSelector: 'h3 a, .views-row a, .node-title a, article a[href]',
          paginationPattern: '?page={page}',
          paginationOffset: -1,
          maxPages: 55,
        },
        {
          type: 'antrag',
          path: '/parlament',
          listSelector: 'h3 a, .views-row a, .node-title a, article a[href]',
          paginationPattern: '?page={page}',
          paginationOffset: -1,
          maxPages: 50,
        },
        {
          type: 'blog',
          path: '/bilanz',
          listSelector: 'h3 a, .views-row a, .node-title a, article a[href]',
          paginationPattern: '?page={page}',
          paginationOffset: -1,
          maxPages: 20,
        },
      ],
      contentSelectors: {
        title: ['h1', '.page-title', 'h1.title', 'meta[property="og:title"]'],
        date: ['time[datetime]', 'time', '.date', '.field--name-created'],
        content: ['article', '.node__content', '.field--name-body', 'main .content'],
        categories: ['.field--name-field-tags a', '.tags a'],
        author: ['.author', '.field--name-uid'],
      },
      excludePatterns: ['/sites/default/files/', '/modules/', '/themes/', '#', 'javascript:'],
    },

    // ═══════════════════════════════════════════════════════════════════
    // BRANDENBURG
    // ═══════════════════════════════════════════════════════════════════
    {
      id: 'brandenburg-lv',
      name: 'Grüne Brandenburg',
      shortName: 'BB',
      type: 'landesverband',
      baseUrl: 'https://gruene-brandenburg.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/',
          listSelector: 'article a[href], h2 a, h3 a, .wp-block-heading a',
          sitemapUrls: ['https://gruene-brandenburg.de/wp-sitemap-posts-post-1.xml'],
        },
        {
          type: 'beschluss',
          path: '/beschluesse/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          maxPages: 1,
        },
        {
          type: 'wahlprogramm',
          path: '/wahlprogramme/',
          listSelector: 'a[href*="LTW2024"]',
          isPdfArchive: true,
          maxPages: 1,
        },
      ],
      contentSelectors: {
        title: ['h1', 'h1.wp-block-heading', '.entry-title', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-admin/', '#', 'javascript:'],
    },
    {
      id: 'brandenburg-archive-presse',
      name: 'Grüne Brandenburg Archiv Presse',
      shortName: 'BB',
      type: 'landesverband',
      baseUrl: 'https://archiv.gruene-brandenburg.de',
      cms: 'typo3',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/startseite',
          listSelector: 'a[href*="/single-news/"]',
          paginationPattern: '/seite-{page}',
          paginationOffset: -1,
          // Frozen archive (ends Mai 2025), ~5 articles/page; page ~60 reaches
          // Mitte 2021, so 70 covers the full 5-year window (maxAgeYears).
          maxPages: 70,
        },
      ],
      contentSelectors: {
        // h1 is the site logo link; the headline is the h2 inside the
        // single-news container's <header>.
        title: ['.news.single header h2', 'meta[property="og:title"]', 'h1'],
        // .ce-bodytext p.inlineleft (the printed "DD.MM.YY –") wins over the meta
        // record time, which can differ by days to weeks (#3565). A handful of
        // articles render a <p class="teaser"> before the date paragraph, but the
        // class selector still lands on the actual date, not the teaser. No bare
        // 'time' selector: the sidebar event calendar renders upcoming dates as
        // <time> tags with no datetime attribute, which previously stamped every
        // article with a future event date.
        date: [
          '.ce-bodytext p.inlineleft',
          'meta[property="article:published_time"]',
          'time[datetime]',
        ],
        content: ['.ce-bodytext', '.news-text', '.bodytext'],
        categories: ['.news-category', '.tags a', 'a[href*="/themen/"]'],
        author: ['.author', '.byline'],
      },
      excludePatterns: ['/fileadmin/', '/typo3/', '#', 'javascript:', '.pdf', '.jpg', '.png'],
    },
    {
      id: 'brandenburg-archive-beschluesse',
      name: 'Grüne Brandenburg Archiv Beschlüsse',
      shortName: 'BB',
      type: 'landesverband',
      baseUrl: 'https://archiv.gruene-brandenburg.de',
      cms: 'typo3',
      maxAgeYears: 5,
      // /beschluesse is only an index of per-year listing pages; the PDFs live
      // on those year pages. Only years inside the 5-year window are listed —
      // older year pages would be OCR'd and then dropped by the age filter.
      // PDF URLs embed the year (/beschluesse/2022/2022-03/...), so
      // DateExtractor dates them without processUndatedPdfs.
      contentPaths: [
        {
          type: 'beschluss',
          path: '/partei/parteitage/beschluesse/2021',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          maxPages: 1,
        },
        {
          type: 'beschluss',
          path: '/partei/parteitage/beschluesse/2022',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          maxPages: 1,
        },
        // '/partei/parteitage/beschluesse/2022-1' removed (#3580): despite the
        // slug, it serves the 2023 LDK page — a duplicate of brandenburg-lv's
        // WordPress uploads for the same 16 Beschluss PDFs (correct 2023-04-29
        // date there vs. this archive's invented 2023-06-15).
      ],
      contentSelectors: {
        title: ['.news.single header h2', 'meta[property="og:title"]', 'h1'],
        date: ['meta[property="article:published_time"]', 'time[datetime]'],
        content: ['.ce-bodytext', '.news-text', '.bodytext'],
        categories: ['.news-category', '.tags a'],
        author: ['.author', '.byline'],
      },
      excludePatterns: ['/fileadmin/', '/typo3/', '#', 'javascript:', '.jpg', '.png'],
    },

    // ═══════════════════════════════════════════════════════════════════
    // HESSEN
    // ═══════════════════════════════════════════════════════════════════
    {
      // gruene-hessen.de is one WordPress (Multisite) install, theme `hessengruen`.
      // Partei content lives under /partei/* and the Fraktion under /landtag/*.
      // Both Partei listings (presse, beschluss) publish articles under the same
      // path prefix as their listing, so the off-path filter is left on. Beschlüsse
      // are HTML pages (not PDFs). Pagination is WordPress /page/{n}/.
      id: 'hessen-lv',
      name: 'Grüne Hessen',
      shortName: 'HE',
      type: 'landesverband',
      baseUrl: 'https://www.gruene-hessen.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/partei/presse/',
          listSelector: 'h2 a[href], h3 a[href], article a[href]',
          paginationPattern: 'page/{page}/',
          // Archive runs back to ~2015 (10y); the .zeit date-stop bounds discovery
          // to the 5y window (~page 13), so maxPages is just a safety ceiling.
          maxPages: 40,
          paginateWithinAgeLimit: true,
        },
        {
          type: 'beschluss',
          path: '/partei/beschluss/',
          listSelector: 'h2 a[href], h3 a[href], article a[href]',
          paginationPattern: 'page/{page}/',
          maxPages: 30,
          paginateWithinAgeLimit: true,
        },
      ],
      // hessengruen theme markup: title is <h1 class="eintrag-titel">, body is
      // <div class="daten">, date is <div class="zeit"> (numeric dd.mm.yyyy, no
      // <time>). The first bare <h1> is the screenreader skip-link ("Hauptnavigation"),
      // so eintrag-titel must come first.
      contentSelectors: {
        title: ['h1.eintrag-titel', 'meta[property="og:title"]', 'h1'],
        date: ['.zeit', '.meta', 'time[datetime]', 'meta[property="article:published_time"]'],
        // `.daten` also matches every "Pressemitteilungen zum Thema" related-post
        // card on the page — scope both the primary selector and the fallback to
        // the article's own (non-related) `.inhalt` block (#3574). The related
        // block itself carries `.keindruck` alongside `.einspaltig`, so the
        // fallback needs the same exclusion, not just the primary selector.
        content: [
          '.inhalt:not(.keindruck) > .daten',
          '.inhalt.einspaltig:not(.keindruck)',
          'main article',
          'article',
        ],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: [
        '/tag/',
        '/author/',
        '/feed/',
        '/wp-content/',
        '/wp-admin/',
        '#',
        'javascript:',
      ],
    },
    {
      // Fraktion (Landtag). Press-release teasers on the /landtag/presse/ listing
      // link to articles under /landtag/pressemitteilungen/<slug> — a different path
      // prefix than the listing, so disableOffPathFilter is required and the
      // listSelector targets the article path directly (avoids the /landtag/presse/
      // year-archive and feed links). Pagination is WordPress /page/{n}/.
      id: 'hessen-fraktion',
      name: 'Grüne Fraktion Hessen',
      shortName: 'HE-F',
      type: 'fraktion',
      baseUrl: 'https://www.gruene-hessen.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/landtag/presse/',
          listSelector: 'a[href*="/landtag/pressemitteilungen/"]',
          disableOffPathFilter: true,
          paginationPattern: 'page/{page}/',
          // ~500 PRs/year, so the 5y window is ~page 250. Ceiling raised from 120
          // (which under-covered, stopping at ~2.5y) so the .zeit date-stop is the
          // real bound and the full window is discovered.
          maxPages: 300,
          paginateWithinAgeLimit: true,
        },
      ],
      // Same hessengruen theme markup as the Partei site (eintrag-titel / daten / zeit).
      contentSelectors: {
        title: ['h1.eintrag-titel', 'meta[property="og:title"]', 'h1'],
        date: ['.zeit', '.meta', 'time[datetime]', 'meta[property="article:published_time"]'],
        // `.daten` also matches every "Pressemitteilungen zum Thema" related-post
        // card on the page — scope both the primary selector and the fallback to
        // the article's own (non-related) `.inhalt` block (#3574). The related
        // block itself carries `.keindruck` alongside `.einspaltig`, so the
        // fallback needs the same exclusion, not just the primary selector.
        content: [
          '.inhalt:not(.keindruck) > .daten',
          '.inhalt.einspaltig:not(.keindruck)',
          'main article',
          'article',
        ],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: [
        '/tag/',
        '/author/',
        '/feed/',
        '/wp-content/',
        '/wp-admin/',
        '#',
        'javascript:',
      ],
    },

    // ═══════════════════════════════════════════════════════════════════
    // SAARLAND
    // ═══════════════════════════════════════════════════════════════════
    {
      // gruene-saar.de is a WordPress (multisite, /sites/2/) install with a fully
      // working REST API. Articles publish at root permalinks (/<slug>/), so the
      // /category/X/ listings are virtual indexes — discover via the WP REST API
      // (auto-disables the off-path filter). Press releases live under category 7
      // (pressemitteilungen); the remaining topic categories are unioned into one
      // "artikel" path via wpApi.categoryIds so a post's own categories still land
      // as searchable metadata without one source per category.
      id: 'saarland-lv',
      name: 'Grüne Saarland',
      shortName: 'SL',
      type: 'landesverband',
      baseUrl: 'https://gruene-saar.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/category/pressemitteilungen/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          // gruene-saar.de has imported archive posts back to 2001 whose WP `link`
          // is a broken title-based permalink that 404s; boundByAge skips everything
          // older than the 5y window server-side.
          wpApi: { categoryId: 7, boundByAge: true },
        },
        {
          // Topic categories the user listed (bildung, demokratie-recht, energie,
          // europa, finanzen, geschlechtergerechtigkeit, gesundheit, kultur,
          // landwirtschaft, soziales, tierschutz, umwelt, verkehr, wirtschaft,
          // wissenschaft), plus Allgemein/Klimaschutzkonzept-Check/Positionspapiere
          // and the whole Sommerreihe series (bare category + 2023/2024/2025)
          // (id-verified live via /wp-json/wp/v2/categories, see #3580: the
          // whitelist missed ~48 political posts filed only under these) unioned
          // in one query. Overlap with pressemitteilungen is deduped by
          // source_url in Qdrant. excludeCategoryIds drops Termine (122) meeting
          // notices — presse (cat 7) does NOT get this exclusion, 8 real press
          // releases also carry Termine.
          type: 'blog',
          path: '/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: {
            categoryIds: [
              109, 108, 117, 118, 115, 113, 112, 119, 111, 116, 106, 114, 105, 107, 110, 1, 154,
              155, 140, 152, 164, 142,
            ],
            excludeCategoryIds: [122],
            boundByAge: true,
          },
        },
        {
          // Satzung, Positionspapiere, Wahlprogramme (PDFs). Dates rarely parse
          // from these filenames, so processUndatedPdfs keeps them.
          type: 'beschluss',
          path: '/dokumente-2/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          maxPages: 1,
          recentSkip: true,
        },
        {
          // Parteitags-Beschlüsse. PDF filenames/paths carry the LPT date
          // (/wp-content/uploads/sites/2/YYYY/MM/…), so DateExtractor dates them.
          type: 'beschluss',
          path: '/beschluesse/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          maxPages: 1,
          recentSkip: true,
        },
        {
          type: 'beschluss',
          path: '/lpt-230507-beschluesse/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          maxPages: 1,
          recentSkip: true,
        },
        {
          type: 'beschluss',
          path: '/beschluesse-2404134_kptpr/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          maxPages: 1,
          recentSkip: true,
        },
        {
          type: 'beschluss',
          path: '/beschluesse-lpt-08-11-2025/',
          listSelector: 'a[href$=".pdf"]',
          isPdfArchive: true,
          processUndatedPdfs: true,
          maxPages: 1,
          recentSkip: true,
        },
        {
          // Standalone diversity page (~350 words of policy prose). staticUrls
          // bypass discovery; disableOffPathFilter keeps the root URL.
          type: 'blog',
          path: '/',
          listSelector: 'article a[href], h2 a, h3 a',
          staticUrls: ['https://gruene-saar.de/vielfalt/'],
          disableOffPathFilter: true,
        },
        {
          // Kandidat*innen für die Landtagswahl: Landesliste + Wahlkreislisten
          // (Saarbrücken, Neunkirchen, Saarlouis). Both are inline HTML tables of
          // name + Listenplatz inside .entry-content — no PDFs, no <time>, so the
          // age filter is a no-op (published_at stays null) and the pages are
          // re-fetched on the normal 3-day recheck as further Wahlkreise nominate.
          // No recentSkip: two cheap HTML fetches, and list changes should land
          // in the hourly run rather than waiting for the nightly crawl.
          type: 'blog',
          path: '/',
          listSelector: 'article a[href], h2 a, h3 a',
          staticUrls: [
            'https://gruene-saar.de/landesliste/',
            'https://gruene-saar.de/wahlkreislisten/',
          ],
          disableOffPathFilter: true,
        },
        {
          // Landtagswahlprogramm 2027 (LTW 18.04.2027), online seit 16.11.2026 als
          // Landingpage + Präambel + neun Kapitel-Seiten an Root-Permalinks. Keine
          // Archivseite verlinkt sie, deshalb staticUrls. Das Gesamt-PDF
          // (/uploads/sites/2/2026/11/Unser-Wahlprogramm-Landtagswahl-2027.pdf)
          // bleibt bewusst draußen: es ist derselbe Text und würde jede Passage
          // doppelt einspeisen.
          type: 'wahlprogramm',
          path: '/',
          listSelector: 'article a[href], h2 a, h3 a',
          staticUrls: [
            'https://gruene-saar.de/unser-wahlprogramm/',
            'https://gruene-saar.de/unser-wahlprogramm-praeambel/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-1/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-2/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-3/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-4/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-5/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-6/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-7/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-8/',
            'https://gruene-saar.de/unser-wahlprogramm-kapitel-9/',
          ],
          disableOffPathFilter: true,
        },
        // Die zwei Wolke-Freigaben (Wahlprüfsteine-Arbeitsordner, Protokolle) sind
        // bewusst nicht mehr konfiguriert: beide enthielten personenbezogene und
        // interne Dateien. Die öffentlichen Antworten bleiben als gespeicherte
        // Punkte erhalten; neu eingelesen wird erst nach Freigabe des LV.
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-admin/', '#', 'javascript:'],
    },

    // ═══════════════════════════════════════════════════════════════════
    // NORDRHEIN-WESTFALEN
    // ═══════════════════════════════════════════════════════════════════
    {
      // gruene-nrw.de: WordPress (Sunflower) with an open REST API. Posts publish
      // at /YYYY/MM/<slug>/, so /kategorie/X/ is a virtual index — discover via
      // wpApi (auto-disables the off-path filter). Category ids verified live via
      // /wp-json/wp/v2/categories on 10.11.2026: 29 = presse (110 posts in the
      // 5y window), 5 = beschluesse (77, full text inline, no PDFs).
      // Re-checked 12.11.2026: 1 = aktuelles (Landesregierungs-Erfolge,
      // Positionen), 431 = faq („Fragen und Antworten zu …"), 558 = soundingboard
      // (event reports). Posts often carry several of these, so each path
      // excludes the categories the paths before it already cover — one post,
      // one content_type.
      id: 'nordrhein-westfalen-lv',
      name: 'Grüne NRW',
      shortName: 'NRW',
      type: 'landesverband',
      baseUrl: 'https://gruene-nrw.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/kategorie/presse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 29, boundByAge: true },
        },
        {
          type: 'beschluss',
          path: '/kategorie/beschluesse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 5, excludeCategoryIds: [29], boundByAge: true },
        },
        {
          type: 'faq',
          path: '/kategorie/faq/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 431, excludeCategoryIds: [5, 29], boundByAge: true },
        },
        {
          type: 'veranstaltung',
          path: '/kategorie/soundingboard/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 558, excludeCategoryIds: [5, 29, 431], boundByAge: true },
        },
        {
          type: 'blog',
          path: '/kategorie/aktuelles/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 1, excludeCategoryIds: [5, 29, 431, 558], boundByAge: true },
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1.wp-block-heading', 'h1', 'meta[property="og:title"]'],
        date: ['time[datetime]', '.entry-date', 'meta[property="article:published_time"]'],
        content: ['.entry-content', '.wp-block-post-content', 'article .content', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-admin/', '#', 'javascript:'],
    },
    {
      // gruene-fraktion-nrw.de: same Sunflower/WordPress setup, permalinks
      // /YYYY/MM/DD/<slug>/. 135 = pressemitteilung (595 in the 5y window),
      // 137 = publikationen (the /publikationen/ page lists exactly this
      // category; 5 in the window). 144 = fachnewsletter is a child of 137, but
      // WP's `categories=` filter does not include children, so it needs its own
      // path (209 posts in the window, checked 12.11.2026). Newer newsletters
      // carry 137 as well — the publikationen path excludes 144 so each post
      // lands under one content_type. 138 = GRÜN.KOMMT always carries 135 and is
      // covered by presse. The remaining posts carry only topic categories
      // (Anträge, Kleine Anfragen) and are deliberately not scraped yet.
      // The article page appends related posts with
      // `.entry-content.has-small-font-size` excerpts — excluded from the content
      // selector, otherwise every article would carry its neighbours' teasers.
      id: 'nordrhein-westfalen-fraktion',
      name: 'Grüne Landtagsfraktion NRW',
      shortName: 'NRW-F',
      type: 'fraktion',
      baseUrl: 'https://gruene-fraktion-nrw.de',
      cms: 'wordpress',
      maxAgeYears: 5,
      contentPaths: [
        {
          type: 'presse',
          path: '/presse/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 135, boundByAge: true },
        },
        {
          type: 'blog',
          path: '/publikationen/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 137, excludeCategoryIds: [135, 144], boundByAge: true },
        },
        {
          type: 'newsletter',
          path: '/category/publikationen/fachnewsletter/',
          listSelector: 'article a[href], .entry-title a, h2 a, h3 a',
          wpApi: { categoryId: 144, excludeCategoryIds: [135], boundByAge: true },
        },
      ],
      contentSelectors: {
        title: ['h1.entry-title', 'h1', 'meta[property="og:title"]'],
        date: [
          'time.entry-date.published[datetime]',
          'meta[property="article:published_time"]',
          'time[datetime]',
        ],
        content: ['.entry-content:not(.has-small-font-size)', 'main article'],
        categories: ['a[rel="category tag"]', '.category-links a', '.post-categories a'],
        author: ['.author-name', '.byline', '.entry-author'],
      },
      excludePatterns: ['/tag/', '/author/', '/wp-admin/', '#', 'javascript:'],
    },
  ],
  curatedLists: [
    {
      id: 'wahlprogramm-be',
      label: 'Wahlprogramm',
      shortName: 'BE',
      // Store these /beschluesse chapters as content_type 'wahlprogramm' so they
      // surface under the "Typ" filter as Wahlprogramme, not "Beschluss".
      contentType: 'wahlprogramm',
      urls: [
        'https://gruene.berlin/beschluesse/unser-wahlprogramm_3762',
        'https://gruene.berlin/beschluesse/unser-wahlprogramm-1_3763',
        'https://gruene.berlin/beschluesse/unser-wahlprogramm-kapitel-2_3764',
        'https://gruene.berlin/beschluesse/unser-wahlprogramm-kapitel-3_3765',
        'https://gruene.berlin/beschluesse/unser-wahlprogramm-kapitel-4_3766',
        'https://gruene.berlin/beschluesse/unser-wahlprogramm-kapitel-5_3767',
        'https://gruene.berlin/beschluesse/unser-wahlprogramm-kapitel-6_3768',
      ],
    },
    {
      id: 'wahlprogramm-lsa',
      label: 'Wahlprogramm',
      shortName: 'LSA',
      // The /programm2026/ landing page and its PDF surface as 'wahlprogramm'
      // under the "Typ" filter (overriding the 'blog'/static scrape type).
      contentType: 'wahlprogramm',
      urls: [
        'https://www.gruene-lsa.de/programm2026/',
        'https://www.gruene-lsa.de/wp-content/uploads/2026/05/Programm-zur-Landtagswahl-2026.pdf',
      ],
    },
    {
      id: 'wahlprogramm-bb',
      label: 'Wahlprogramm',
      shortName: 'BB',
      // The five chapter PDFs of the Landtagswahlprogramm 2024 are linked from
      // the Beschlüsse listing and would otherwise be stored as 'beschluss' (#3808).
      contentType: 'wahlprogramm',
      urls: [
        'https://wordpress02.gcms.verdigado.net/gruene-brandenburg/wp-content/uploads/sites/291/2025/07/WP1_Jetzt_den_Planeten_schuetzen_Klima_und_Mobilitaet.pdf',
        'https://wordpress02.gcms.verdigado.net/gruene-brandenburg/wp-content/uploads/sites/291/2025/07/WP-2_Jetzt_fuereinander_einstehen_Gesundheit_und_Soziales_.pdf',
        'https://wordpress02.gcms.verdigado.net/gruene-brandenburg/wp-content/uploads/sites/291/2025/07/WP-3_Jetzt_Demokratie_verteidigen_Selbstbestimmung_und_Gerechtigkeit.pdf',
        'https://wordpress02.gcms.verdigado.net/gruene-brandenburg/wp-content/uploads/sites/291/2025/07/WP-4_Jetzt_Zukunft_gestalten_Bildung_und_Wissenschaft.pdf',
        'https://wordpress02.gcms.verdigado.net/gruene-brandenburg/wp-content/uploads/sites/291/2025/07/WP-5_Jetzt_klimaneutral_werden_Wirtschaft_erneuern.pdf',
      ],
    },
    {
      id: 'wahlprogramm-sl',
      label: 'Wahlprogramm',
      shortName: 'SL',
      // Landtagswahlprogramm 2022, found by the /dokumente-2/ PDF archive whose
      // path type is 'beschluss' (#3808), plus the Landtagswahlprogramm 2027 pages.
      contentType: 'wahlprogramm',
      urls: [
        'https://gruene-saar.de/wp-content/uploads/sites/2/2022/02/22-02-17-wahlprogramm-ltw-2022.pdf',
        'https://gruene-saar.de/unser-wahlprogramm/',
        'https://gruene-saar.de/unser-wahlprogramm-praeambel/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-1/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-2/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-3/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-4/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-5/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-6/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-7/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-8/',
        'https://gruene-saar.de/unser-wahlprogramm-kapitel-9/',
      ],
    },
  ],
};

export const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  presse: 'Pressemitteilung',
  beschluss: 'Beschluss/Resolution',
  antrag: 'Antrag/Motion',
  aenderungsantrag: 'Änderungsantrag',
  blog: 'Blog/News',
  wahlprogramm: 'Wahlprogramm',
  wahlpruefstein: 'Wahlprüfstein',
  instagram: 'Instagram-Post',
  newsletter: 'Newsletter',
  faq: 'Fragen und Antworten',
  veranstaltung: 'Veranstaltungsbericht',
};

export const CMS_TYPES: Record<CMSType, CMSType> = {
  wordpress: 'wordpress',
  neos: 'neos',
  typo3: 'typo3',
  custom: 'custom',
  drupal: 'drupal',
};

export function getSourceById(id: string): LandesverbandSource | undefined {
  return LANDESVERBAENDE_CONFIG.sources.find((s) => s.id === id);
}

export function getSourcesByType(type: SourceType): LandesverbandSource[] {
  return LANDESVERBAENDE_CONFIG.sources.filter((s) => s.type === type);
}

export function getSourcesByLandesverband(shortName: string): LandesverbandSource[] {
  return LANDESVERBAENDE_CONFIG.sources.filter(
    (s) => s.shortName === shortName || s.shortName.startsWith(shortName)
  );
}

export function getAllSourceIds(): string[] {
  return LANDESVERBAENDE_CONFIG.sources.map((s) => s.id);
}

/**
 * Extract the trailing TYPO3-style id (e.g. `_3763`) from a URL pathname,
 * keyed by hostname so /beschluesse/foo_3763 and /news/foo_3763 collide
 * but /beschluesse/foo_3763 on different domains do not.
 *
 * Exported so search-result assembly can collapse alias duplicates by node id.
 */
export function trailingSlugKey(url: string): string | null {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/_(\d+)$/);
    return m ? `${u.hostname}#_${m[1]}` : null;
  } catch {
    return null;
  }
}

/**
 * Return the curated-list ids whose `urls` include the given URL. Matches
 * either by exact URL or by trailing TYPO3 slug id within the same hostname,
 * so curated lists keep working when a CMS aliases the same entry under
 * multiple paths (e.g. /beschluesse/x_NNN vs /news/x_NNN).
 */
export function getCuratedListsForUrl(url: string): string[] {
  const lists = LANDESVERBAENDE_CONFIG.curatedLists;
  if (!lists?.length) return [];

  const targetSlug = trailingSlugKey(url);
  const matched: string[] = [];

  for (const list of lists) {
    if (list.urls.includes(url)) {
      matched.push(list.id);
      continue;
    }
    if (targetSlug && list.urls.some((u) => trailingSlugKey(u) === targetSlug)) {
      matched.push(list.id);
    }
  }

  return matched;
}

/**
 * Return the content_type override for a URL if it belongs to a curated list
 * that declares one (e.g. wahlprogramm-be → 'wahlprogramm'). Matches by exact
 * URL or trailing TYPO3 slug id, same as getCuratedListsForUrl. Returns null
 * when no matched list overrides the type, so the caller keeps the scraper's.
 */
export function getCuratedContentTypeForUrl(url: string): ContentType | null {
  const lists = LANDESVERBAENDE_CONFIG.curatedLists;
  if (!lists?.length) return null;

  const targetSlug = trailingSlugKey(url);
  for (const list of lists) {
    if (!list.contentType) continue;
    if (list.urls.includes(url)) return list.contentType;
    if (targetSlug && list.urls.some((u) => trailingSlugKey(u) === targetSlug)) {
      return list.contentType;
    }
  }
  return null;
}

/**
 * Per-LV email recipients for --landesverband / per-LV API runs. Falls back to
 * an empty map (caller falls back to CONTENT_SYNC_EMAIL) if the file is missing.
 */
export function loadLandesverbandContacts(): Record<string, string> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const contactsPath = path.join(here, 'landesverbaendeContacts.json');
  try {
    const raw = readFileSync(contactsPath, 'utf-8');
    return JSON.parse(raw) as Record<string, string>;
  } catch (err) {
    console.warn(
      `Could not load ${contactsPath} (${err instanceof Error ? err.message : err}); falling back to CONTENT_SYNC_EMAIL`
    );
    return {};
  }
}

export default LANDESVERBAENDE_CONFIG;
