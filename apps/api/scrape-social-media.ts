/**
 * Social Media Examples Scraping Runner
 *
 * Scrapes Instagram + Facebook posts via Apify and indexes them into the
 * `social_media_examples` Qdrant collection. Each post is tagged with
 * `country` ('DE'|'AT'), `source_account`, and — for LV accounts —
 * `landesverband` (e.g. 'BE'). The `landesverband` keyword index on the
 * collection must exist for per-LV filter queries to be fast.
 *
 * Flags:
 *   --lv <code>            Scrape one LV (Code aus LV_SOCIAL_ACCOUNTS). Federal
 *                          accounts are excluded from the run.
 *   --all-lvs              Scrape every LV in the roster sequentially (no federal).
 *   --federal              Scrape only the federal accounts (DE + AT Bundes-
 *                          verband). Der AT-Account ist die Korpusquelle des
 *                          österreichischen Rezepts — Österreich hat keine
 *                          Landesverbands-Gliederung im Sinne dieses Rosters.
 *   --max-posts <N>        Max posts per account (default 10).
 *   --since <YYYY-MM-DD>   Only posts newer than this date (default: 2 days ago).
 *   --max-results <N>      Hard cap on fetched posts across all accounts per
 *                          run (default MAX_RESULTS_PER_RUN = 190).
 *   --platform <name>      Restrict to one platform: instagram | facebook.
 *                          Omit to scrape both. Use when a registered FB
 *                          handle is non-public (Apify returns
 *                          "not_available") and you don't want to keep
 *                          paying for empty fetches.
 *
 * One-time backfill (for the "exactly one year ago" feature). Cost: Instagram
 * 2.30 USD, Facebook 4.03 USD per 1000 results (measured 2026-12). The Apify
 * account is capped at 30 USD/month and the daily sync takes up to ~23 USD of
 * it, so a backfill only fits in slices, after checking the month's usage.
 * Point id = hash of the post URL, so this OVERWRITES existing points and gives
 * them their real `published_at`:
 *   ... apps/api/scrape-social-media.ts --all-lvs --since <today minus 13 months> \
 *       --max-posts 300 --max-results <what the month still allows>
 *   (same with --federal for the roster accounts; `--federal` covers
 *   everything outside the LV roster, i.e. Fraktion, Jugend, persons, AT.)
 *
 * Federal accounts (die_gruenen, B90DieGruenen, diegruenen, diegruenen.at)
 * laufen nicht in --lv/--all-lvs mit, sondern nur unter --federal: sie haben
 * keine LV-Zuordnung, und ein LV-Lauf soll sie nicht mitbezahlen.
 *
 * Pattern mirrors scrape-berlin.ts / scrape-hamburg.ts.
 *
 * Run:
 *   node --env-file=.env --env-file=apps/api/.env --import tsx \
 *        apps/api/scrape-social-media.ts --lv BE --max-posts 20
 */

import { LV_SOCIAL_ACCOUNTS } from './config/landesverbaendeSocialAccounts.js';
import { scrapeAndIndexSocialMedia } from './services/scrapers/implementations/SocialMediaExamplesScraper.js';

type Mode = 'single-lv' | 'all-lvs' | 'federal';
type Platform = 'instagram' | 'facebook';

interface CliArgs {
  mode: Mode;
  lv?: string;
  maxPosts?: number;
  since?: string;
  maxResults?: number;
  platform?: Platform;
}

// Aus dem Roster abgeleitet, nicht danebengeschrieben. Die Literalliste war
// eine Zweitkopie von LV_SOCIAL_ACCOUNTS: Sobald der Roster wächst — wie in
// diesem Commit um BY, HE, LSA, SL und SN —, bricht `--lv HE` mit „must be one
// of" ab, obwohl der Handle danebensteht. Ableiten kann nicht driften.
const VALID_LVS: readonly string[] = [...new Set(LV_SOCIAL_ACCOUNTS.map((a) => a.lv))];
const VALID_PLATFORMS: readonly Platform[] = ['instagram', 'facebook'];

function parseArgs(): CliArgs {
  const args = process.argv.slice(2);
  let mode: Mode | null = null;
  let lv: string | undefined;
  let maxPosts: number | undefined;
  let since: string | undefined;
  let maxResults: number | undefined;
  let platform: Platform | undefined;

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case '--lv':
        mode = 'single-lv';
        lv = args[++i];
        break;
      case '--all-lvs':
        mode = 'all-lvs';
        break;
      case '--federal':
        mode = 'federal';
        break;
      case '--max-posts': {
        const n = parseInt(args[++i] ?? '', 10);
        if (Number.isFinite(n) && n > 0) maxPosts = n;
        break;
      }
      case '--since': {
        const value = args[++i] ?? '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) {
          console.error('--since must be a date like YYYY-MM-DD');
          process.exit(1);
        }
        since = value;
        break;
      }
      case '--max-results': {
        const n = parseInt(args[++i] ?? '', 10);
        if (Number.isFinite(n) && n > 0) maxResults = n;
        break;
      }
      case '--platform':
        platform = args[++i] as Platform;
        break;
      default:
        break;
    }
  }

  if (mode === null) {
    console.error('Missing mode flag. Use --lv <code>, --all-lvs or --federal.');
    process.exit(1);
  }
  if (mode === 'single-lv' && !VALID_LVS.includes(lv ?? '')) {
    console.error(`--lv must be one of: ${VALID_LVS.join(', ')}`);
    process.exit(1);
  }
  if (platform !== undefined && !VALID_PLATFORMS.includes(platform)) {
    console.error(`--platform must be one of: ${VALID_PLATFORMS.join(', ')}`);
    process.exit(1);
  }

  return {
    mode,
    ...(lv && { lv }),
    ...(maxPosts != null && { maxPosts }),
    ...(since !== undefined && { since }),
    ...(maxResults != null && { maxResults }),
    ...(platform != null && { platform }),
  };
}

async function runOne(
  label: string,
  lvCode?: string,
  maxPosts?: number,
  platform?: Platform,
  federalOnly?: boolean,
  since?: string,
  maxResults?: number
) {
  console.log(`\n--- [START] ${label} ---`);
  const start = Date.now();
  const result = await scrapeAndIndexSocialMedia({
    ...(lvCode != null && { landesverband: lvCode }),
    ...(federalOnly === true && { federalOnly: true }),
    ...(maxPosts != null && { maxPostsPerAccount: maxPosts }),
    ...(since !== undefined && { since }),
    ...(maxResults != null && { maxResultsPerRun: maxResults }),
    ...(platform != null && { platforms: [platform] }),
  });
  const sec = Math.round((Date.now() - start) / 1000);
  console.log(
    `[DONE] ${label}: stored=${result.stored} fetchErrors=${result.fetchErrors} errors=${result.errors} (${sec}s)`
  );
  return result;
}

async function main() {
  const args = parseArgs();
  console.log('=== Social Media Scraping Runner ===');
  console.log(`Mode: ${args.mode}${args.lv ? ` (lv=${args.lv})` : ''}`);
  if (args.maxPosts != null) console.log(`Max posts per account: ${args.maxPosts}`);
  if (args.since !== undefined) console.log(`Since: ${args.since}`);
  if (args.maxResults != null) console.log(`Max results per run: ${args.maxResults}`);
  if (args.platform != null) console.log(`Platform: ${args.platform}`);

  if (args.mode === 'single-lv') {
    await runOne(
      `LV ${args.lv}`,
      args.lv,
      args.maxPosts,
      args.platform,
      false,
      args.since,
      args.maxResults
    );
  } else if (args.mode === 'federal') {
    await runOne(
      'Roster (Bund, Fraktion, Jugend, Personen, AT)',
      undefined,
      args.maxPosts,
      args.platform,
      true,
      args.since,
      args.maxResults
    );
  } else {
    for (const lv of VALID_LVS) {
      await runOne(
        `LV ${lv}`,
        lv,
        args.maxPosts,
        args.platform,
        false,
        args.since,
        args.maxResults
      );
    }
  }

  console.log('\n=== COMPLETE ===');
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
