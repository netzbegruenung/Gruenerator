import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve as resolvePath } from 'node:path';

import {
  brandFontFileSchema,
  type SiteLanguage,
  siteLanguageSchema,
  type SupportedLocale,
} from '@gruenerator/contracts';
import {
  siteFontFaceCss,
  siteFontFiles,
  type RenderSitePageInput,
} from '@gruenerator/sites-design/server';

import { brandFontPath } from '../../../services/fonts/brandFonts.js';
import { createLogger } from '../../../utils/logger.js';

import { cspHash } from './siteSecurity.js';

const log = createLogger('siteAssets');

export type SiteFontFile = Parameters<RenderSitePageInput['fontUrl']>[0];

export function siteFontUrl(file: SiteFontFile): string {
  return `/_site/fonts/${file}`;
}

export interface SiteAsset {
  name: 'site' | 'consent' | 'chat' | 'share';
  version: string;
  href: string;
  body: Buffer;
  contentType: string;
}

export interface SiteAssetPaths {
  css: string;
  consent: string;
  chat: string;
  share: string;
  bundledFontsDir: string;
  /** `vite build` output of the Chatbot app (`apps/gruen-o-mat`, `pnpm build:bot`). */
  botAppDir: string;
}

/** The Chatbot app: entry script and stylesheet, and every file its chunks load. */
export interface BotAppAssets {
  scriptSrc: string;
  styleHref: string;
  /** Path of a file of the build by its served name, or null for anything else. */
  filePath(file: string): string | null;
}

export const BOT_APP_PREFIX = '/_site/bot/';
const BOT_APP_ENTRY = 'src/bot/main.tsx';

/** Vite names every file by its content hash, so a served file never changes. */
function loadBotApp(dir: string): BotAppAssets {
  const manifest = JSON.parse(readFileSync(join(dir, '.vite', 'manifest.json'), 'utf8')) as Record<
    string,
    { file?: unknown; css?: unknown }
  >;
  const entry = manifest[BOT_APP_ENTRY];
  const css = Array.isArray(entry?.css) ? (entry.css as unknown[]) : [];
  if (typeof entry?.file !== 'string' || typeof css[0] !== 'string') {
    throw new Error(`bot app manifest in ${dir} has no ${BOT_APP_ENTRY} with a stylesheet`);
  }
  const files = new Set(readdirSync(dir).filter((name) => !name.startsWith('.')));
  return {
    scriptSrc: `${BOT_APP_PREFIX}${entry.file}`,
    styleHref: `${BOT_APP_PREFIX}${css[0]}`,
    filePath: (file) => (files.has(file) ? join(dir, file) : null),
  };
}

export interface SiteAssets {
  stylesheet: SiteAsset;
  consent: SiteAsset;
  chat: SiteAsset;
  share: SiteAsset;
  /** Null without a build (`pnpm --filter @gruenerator/gruen-o-mat build:bot`): chat pages 503. */
  botApp: BotAppAssets | null;
  fontPath(file: string): string | null;
  /**
   * The inline font rules of a page: one set per country and page language, each also with Raleway
   * for the home page of a form (`formatUsesRaleway`).
   */
  styleHash(locale: SupportedLocale, language?: SiteLanguage | null, raleway?: boolean): string;
}

function loadAsset(name: SiteAsset['name'], path: string): SiteAsset {
  const body = readFileSync(path);
  const version = createHash('sha256').update(body).digest('hex').slice(0, 12);
  const css = name === 'site';
  return {
    name,
    version,
    href: `/_site/${name}.${version}.${css ? 'css' : 'js'}`,
    body,
    contentType: css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8',
  };
}

export function createSiteAssets(paths: SiteAssetPaths): SiteAssets {
  const stylesheet = loadAsset('site', paths.css);
  const consent = loadAsset('consent', paths.consent);
  const chat = loadAsset('chat', paths.chat);
  const share = loadAsset('share', paths.share);
  let botApp: BotAppAssets | null = null;
  try {
    botApp = loadBotApp(paths.botAppDir);
  } catch (error) {
    // Every other page of the sites host still works; only the chat itself is missing.
    log.error(
      '[sites] chatbot app missing, chat pages answer 503 — run pnpm --filter @gruenerator/gruen-o-mat build:bot:',
      error
    );
  }
  const locales: SupportedLocale[] = ['de-DE', 'de-AT'];
  const languages = [null, ...siteLanguageSchema.options];
  const allowed = new Set<string>();
  const hashes = new Map<string, string>();
  for (const locale of locales) {
    for (const language of languages) {
      for (const raleway of [false, true]) {
        for (const file of siteFontFiles(locale, language, raleway)) allowed.add(file);
        hashes.set(
          `${locale} ${language ?? 'de'} ${raleway}`,
          cspHash(siteFontFaceCss(locale, siteFontUrl, language, raleway))
        );
      }
    }
  }

  return {
    stylesheet,
    consent,
    chat,
    share,
    botApp,
    fontPath(file) {
      if (!allowed.has(file)) return null;
      const brand = brandFontFileSchema.safeParse(file);
      const resolved = brand.success
        ? brandFontPath(brand.data)
        : join(paths.bundledFontsDir, file);
      return existsSync(resolved) ? resolved : null;
    },
    styleHash: (locale, language = null, raleway = false) =>
      hashes.get(`${locale} ${language ?? 'de'} ${raleway}`)!,
  };
}

export function defaultSiteAssetPaths(): SiteAssetPaths {
  const resolve = createRequire(import.meta.url).resolve;
  return {
    css: resolve('@gruenerator/sites-design/site.css'),
    consent: resolve('@gruenerator/sites-design/consent.js'),
    chat: resolve('@gruenerator/sites-design/chat.js'),
    share: resolve('@gruenerator/sites-design/share.js'),
    bundledFontsDir: dirname(resolve('@gruenerator/sites-design/fonts/PTSans-Regular.woff2')),
    // The API runs in apps/api (dev and image); the image copies the build to the same place.
    botAppDir: resolvePath(process.cwd(), '../gruen-o-mat/dist/bot'),
  };
}
