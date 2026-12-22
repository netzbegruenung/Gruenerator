/**
 * What is wrong with the content sync right now — computed, never stored.
 *
 * The admin panel used to list runs and colour a run red when it had errors.
 * That showed the wrong things: a one-off Qdrant hiccup in ten Landesverbände
 * became ten red rows, a known 404 came back every hour, and a source that
 * silently returned nothing stayed "OK" — gruene-bayern.de renumbered its
 * WordPress categories, the scraper got an empty list instead of an error, and
 * nobody noticed for two months (#6825).
 *
 * This module turns the run history into findings. A finding exists only while
 * the latest run of its source still shows the problem; there is nothing to
 * acknowledge or close.
 *
 * Pure: the caller loads the history (`listContentSyncRunsSince`) and passes
 * the clock, so the rules are testable against fixtures of real runs.
 */
import {
  type AdminContentSyncHealthResponse,
  type ContentSyncFinding,
  type ContentSyncFindingKind,
  type ContentSyncRun,
  type ContentSyncSourceStat,
} from '@gruenerator/contracts';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How far back the findings look. Retention is 90 days; 60 keep the query small. */
export const HEALTH_WINDOW_DAYS = 60;
/** Every target runs at least nightly; a little slack for late dispatches. */
const MISSING_AFTER_MS = 26 * HOUR;
/** A target with no run for this long was removed, not lost. */
const FORGET_TARGET_AFTER_MS = 14 * DAY;
/** Stored-something events needed before a source has a usual rhythm. */
const MIN_STORE_EVENTS = 3;
const STALE_FACTOR = 3;
const STALE_MIN_GAP_MS = 7 * DAY;
const SYSTEMIC_MIN_SOURCES = 3;
const MAX_FINDING_SAMPLES = 3;

const KIND_ORDER: ContentSyncFindingKind[] = [
  'aborted',
  'systemic',
  'errors',
  'empty',
  'stale',
  'missing',
];

interface Observation {
  at: number;
  run: ContentSyncRun;
  stat: ContentSyncSourceStat;
}

function targetKey(run: ContentSyncRun): string {
  return `${run.sourceId}:${run.landesverband ?? ''}`;
}

/** Runs from before per-source counts read as one source: the run itself. */
function statsOf(run: ContentSyncRun): ContentSyncSourceStat[] {
  if (run.sources.length > 0) return run.sources;
  return [
    {
      sourceId: run.sourceId,
      name: run.name,
      stored: run.stored,
      updated: run.updated,
      skipped: run.skipped,
      errors: run.errors,
      deadLinks: run.deadLinks,
      errorSamples: run.errorSamples,
    },
  ];
}

function discovered(stat: ContentSyncSourceStat): number {
  return stat.stored + stat.updated + stat.skipped + stat.errors + stat.deadLinks;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Trailing run of `items` matching `pred`, oldest first. */
function trailingStreak<T>(items: T[], pred: (item: T) => boolean): T[] {
  let start = items.length;
  while (start > 0 && pred(items[start - 1]!)) start--;
  return items.slice(start);
}

/**
 * The kind of an error message: URLs and numbers out, so the same failure on
 * different pages groups together ("<URL>: HTTP 404").
 */
export function errorClass(message: string): string {
  return message
    .replace(/https?:\/\/\S+?(?=[:\s]|$)/g, '<URL>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160);
}

function distinctSamples(messages: string[]): string[] {
  const seen = new Map<string, string>();
  for (const message of messages) {
    const cls = errorClass(message);
    if (!seen.has(cls)) seen.set(cls, message);
  }
  return [...seen.values()].slice(0, MAX_FINDING_SAMPLES);
}

function finding(
  partial: Pick<ContentSyncFinding, 'key' | 'kind' | 'title' | 'since'> &
    Partial<ContentSyncFinding>
): ContentSyncFinding {
  return {
    landesverband: null,
    occurrences: 1,
    samples: [],
    affected: [],
    expected: null,
    recent: null,
    runUrl: null,
    run: null,
    ...partial,
  };
}

interface SourceErrorFinding {
  finding: ContentSyncFinding;
  cls: string;
  startedAt: number;
}

export function computeContentSyncHealth(
  runs: ContentSyncRun[],
  now: Date
): AdminContentSyncHealthResponse {
  const nowMs = now.getTime();
  const findings: ContentSyncFinding[] = [];
  const sourceErrors: SourceErrorFinding[] = [];
  const unhealthy = new Set<string>();
  let healthySources = 0;

  const byTarget = new Map<string, ContentSyncRun[]>();
  for (const run of [...runs].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
    const key = targetKey(run);
    byTarget.set(key, [...(byTarget.get(key) ?? []), run]);
  }

  for (const [target, targetRuns] of byTarget) {
    const latest = targetRuns[targetRuns.length - 1]!;
    const latestAt = Date.parse(latest.startedAt);
    if (nowMs - latestAt > FORGET_TARGET_AFTER_MS) continue;

    const successes = targetRuns.filter((r) => r.status === 'success');
    const latestSuccess = successes[successes.length - 1];
    const title = latestSuccess?.name ?? latest.name;
    const runRef = { sourceId: latest.sourceId, landesverband: latest.landesverband };
    const base = { landesverband: latest.landesverband, run: runRef };
    let targetHealthy = true;

    if (nowMs - latestAt > MISSING_AFTER_MS) {
      targetHealthy = false;
      findings.push(
        finding({
          ...base,
          key: `missing:${target}`,
          kind: 'missing',
          title,
          since: latest.startedAt,
          occurrences: 0,
        })
      );
    }

    if (latest.status === 'failed') {
      targetHealthy = false;
      const streak = trailingStreak(targetRuns, (r) => r.status === 'failed');
      findings.push(
        finding({
          ...base,
          key: `aborted:${target}`,
          kind: 'aborted',
          title,
          since: streak[0]!.startedAt,
          occurrences: streak.length,
          samples: distinctSamples(streak.map((r) => r.failureMessage ?? 'Abgebrochen')),
          runUrl: latest.runUrl,
        })
      );
    }

    if (!latestSuccess) continue;
    const runIsFresh = nowMs - latestAt <= MISSING_AFTER_MS;

    // Only sources the latest successful run still covers: a source removed
    // from the config, or the single legacy entry of a pre-#per-source row,
    // must not keep an old finding alive.
    for (const current of statsOf(latestSuccess)) {
      const sourceKey = `${target}/${current.sourceId}`;
      const obs: Observation[] = [];
      for (const run of successes) {
        const stat = statsOf(run).find((s) => s.sourceId === current.sourceId);
        if (stat) obs.push({ at: Date.parse(run.startedAt), run, stat });
      }
      const sourceBase = { ...base, title: current.name };
      let sourceHealthy = targetHealthy;

      // Errors in the latest run, counted back while they last.
      const errorStreak = trailingStreak(obs, (o) => o.stat.errors > 0);
      if (errorStreak.length > 0) {
        sourceHealthy = false;
        const first = errorStreak[0]!;
        const last = errorStreak[errorStreak.length - 1]!;
        const samples = distinctSamples(errorStreak.flatMap((o) => o.stat.errorSamples).reverse());
        sourceErrors.push({
          cls: errorClass(first.stat.errorSamples[0] ?? 'Fehler ohne Meldung'),
          startedAt: first.at,
          finding: finding({
            ...sourceBase,
            key: `errors:${sourceKey}`,
            kind: 'errors',
            since: first.run.startedAt,
            occurrences: errorStreak.length,
            samples,
            recent: last.run.recent,
            runUrl: last.run.runUrl,
          }),
        });
      }

      // Found nothing at all. Only full runs: they walk the whole listing, so
      // nothing found is never normal. An hourly run asks for the last two days
      // and is legitimately empty whenever a Landesverband is quiet (NRW and
      // Thüringen: 17 of 17 hourly runs on 21.12.2026, both sites unchanged).
      const fullObs = obs.filter((o) => !o.run.recent);
      const lastFull = fullObs[fullObs.length - 1];
      if (lastFull && discovered(lastFull.stat) === 0) {
        const streak = trailingStreak(fullObs, (o) => discovered(o.stat) === 0);
        const before = fullObs
          .slice(0, fullObs.length - streak.length)
          .map((o) => discovered(o.stat));
        sourceHealthy = false;
        findings.push(
          finding({
            ...sourceBase,
            key: `empty:${sourceKey}`,
            kind: 'empty',
            since: streak[0]!.run.startedAt,
            occurrences: streak.length,
            expected: before.length > 0 ? Math.round(median(before)) : null,
            runUrl: lastFull.run.runUrl,
          })
        );
      }

      // Usually stores something new, but not for much longer than usual.
      const storedAt = obs.filter((o) => o.stat.stored > 0).map((o) => o.at);
      if (storedAt.length >= MIN_STORE_EVENTS) {
        const gaps = storedAt.slice(1).map((at, i) => at - storedAt[i]!);
        const usualGap = median(gaps);
        const lastStored = storedAt[storedAt.length - 1]!;
        if (nowMs - lastStored > Math.max(STALE_FACTOR * usualGap, STALE_MIN_GAP_MS)) {
          sourceHealthy = false;
          findings.push(
            finding({
              ...sourceBase,
              key: `stale:${sourceKey}`,
              kind: 'stale',
              since: new Date(lastStored).toISOString(),
              occurrences: obs.filter((o) => o.at > lastStored).length,
              expected: Math.round((usualGap / DAY) * 10) / 10,
            })
          );
        }
      }

      if (!sourceHealthy) unhealthy.add(sourceKey);
      else if (runIsFresh) healthySources++;
    }
  }

  // One cause hitting many sources at once is one finding, not ten.
  const byClassHour = new Map<string, SourceErrorFinding[]>();
  for (const entry of sourceErrors) {
    const bucket = `${entry.cls}@${Math.floor(entry.startedAt / HOUR)}`;
    byClassHour.set(bucket, [...(byClassHour.get(bucket) ?? []), entry]);
  }
  for (const group of byClassHour.values()) {
    if (group.length < SYSTEMIC_MIN_SOURCES) {
      findings.push(...group.map((g) => g.finding));
      continue;
    }
    const sorted = [...group].sort((a, b) => a.startedAt - b.startedAt);
    findings.push(
      finding({
        key: `systemic:${group[0]!.cls}`,
        kind: 'systemic',
        title: group[0]!.cls,
        since: sorted[0]!.finding.since,
        occurrences: Math.max(...group.map((g) => g.finding.occurrences)),
        samples: distinctSamples(group.flatMap((g) => g.finding.samples)),
        affected: group.map((g) =>
          g.finding.landesverband
            ? `${g.finding.title} (${g.finding.landesverband})`
            : g.finding.title
        ),
        runUrl: sorted[sorted.length - 1]!.finding.runUrl,
      })
    );
  }

  findings.sort(
    (a, b) =>
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.since.localeCompare(b.since)
  );

  const sorted = [...runs].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return {
    generatedAt: now.toISOString(),
    findings,
    healthySources,
    lastRunAt: sorted[sorted.length - 1]?.startedAt ?? null,
    comparableSince: sorted.find((r) => r.sources.length > 0)?.startedAt ?? null,
  };
}
