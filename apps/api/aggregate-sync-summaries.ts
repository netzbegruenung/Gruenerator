/**
 * Aggregate Content Sync Summaries
 *
 * Merges per-source sync-summary JSON files (from parallel GitHub Actions matrix jobs)
 * into a single summary for the job summary. It sends no mail: what goes wrong
 * reaches the admins as a finding from the API (`contentSyncFindingMail.ts`).
 *
 * Usage: npx tsx apps/api/aggregate-sync-summaries.ts --dir <path>
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { env } from './config/env.js';
import { mergeExtractionStats } from './services/scrapers/extractionRecorder.js';
import { type SyncSummary } from './types/syncTypes.js';

function parseArgs(): { dir: string } {
  const args = process.argv.slice(2);
  let dir = '';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir') dir = args[++i];
  }
  if (!dir) {
    console.error('Usage: npx tsx aggregate-sync-summaries.ts --dir <path>');
    process.exit(1);
  }
  return { dir };
}

async function main() {
  const { dir } = parseArgs();

  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  if (files.length === 0) {
    console.error(`No JSON files found in ${dir}`);
    process.exit(1);
  }

  console.log(`Aggregating ${files.length} summary files from ${dir}`);

  const partials: SyncSummary[] = files.map((f) => {
    const content = readFileSync(path.join(dir, f), 'utf-8');
    return JSON.parse(content) as SyncSummary;
  });

  const allSources = partials.flatMap((p) => p.sources);
  const succeeded = allSources.filter((s) => s.status === 'success');
  const failed = allSources.filter((s) => s.status === 'failed');

  const merged: SyncSummary = {
    timestamp: partials.reduce(
      (earliest, p) => (p.timestamp < earliest ? p.timestamp : earliest),
      partials[0].timestamp
    ),
    dryRun: partials[0].dryRun,
    force: partials[0].force,
    sources: allSources,
    totals: {
      sources: allSources.length,
      succeeded: succeeded.length,
      failed: failed.length,
      stored: allSources.reduce((sum, s) => sum + s.stored, 0),
      updated: allSources.reduce((sum, s) => sum + s.updated, 0),
      skipped: allSources.reduce((sum, s) => sum + s.skipped, 0),
      fetchErrors: allSources.reduce((sum, s) => sum + (s.fetchErrors ?? 0), 0),
      errors: allSources.reduce((sum, s) => sum + s.errors, 0),
    },
    extraction: mergeExtractionStats(partials.map((p) => p.extraction)),
    totalDuration: Math.max(...partials.map((p) => p.totalDuration)),
  };

  const summaryPath = env.SYNC_SUMMARY_PATH ?? path.join(process.cwd(), 'sync-summary.json');
  writeFileSync(summaryPath, JSON.stringify(merged, null, 2));
  console.log(`Merged summary written to ${summaryPath}`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
