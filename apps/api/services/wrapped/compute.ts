/**
 * The Wrapped run behind `POST /api/auth/admin/wrapped/run` (admin page `/admin/wrapped`):
 *
 *   - `dry`      computes every story and reports coverage, writes nothing;
 *   - `compute`  writes the stories as drafts (admins see them with ?preview=1);
 *   - `publish`  releases the stored drafts without recomputing.
 *
 * Österreich has no Landesverband notebook with dated material, so its story
 * comes from gruene.at plus the motions of the Grüner Klub im Nationalrat
 * (`klubDocs.ts`) and skips everything that compares against the others.
 */
import {
  WRAPPED_EDITION,
  landesverbandIdSchema,
  wrappedOmitSectionSchema,
  type LandesverbandId,
  type TopicCategory,
  type WrappedComputeBody,
  type WrappedComputeResponse,
  type WrappedLv,
} from '@gruenerator/contracts';

import { ANTRAGSGRUEN_SOURCE_IDS } from '../../config/antragsgruenInstances.js';
import {
  getSystemCollectionConfig,
  isRemoteCollection,
} from '../../config/systemCollectionsConfig.js';
import { getQdrantInstance } from '../../database/services/QdrantService/index.js';
import { createLogger } from '../../utils/logger.js';
import {
  headFilter,
  loadLvBaseline,
  scrollHeadDocs,
  type HeadDoc,
  type PublishedWindow,
} from '../notebook/notebookOverviewService.js';

import { loadKlubDocs } from './klubDocs.js';
import { findLvMatches } from './lvMatch.js';
import { buildLvWrapped, omitSection } from './lvWrapped.js';
import { computePlatformWrapped } from './platformWrapped.js';
import { pickTermQuiz } from './quiz.js';
import { PLATFORM_REF, publishSnapshots, writeSnapshot } from './snapshotStore.js';

const log = createLogger('wrappedCompute');

const LV_COLLECTION = 'landesverbaende_documents';

type CoverageRow = WrappedComputeResponse['rows'][number];

/** The system collection a Landesverband's story is read from. */
export function lvCollectionId(lvId: LandesverbandId): string {
  return lvId === 'oesterreich' ? 'gruene-at-system' : `${lvId}-system`;
}

/** "+01:00" for a Berlin calendar day (DST never switches at midnight). */
function berlinOffset(day: string): string {
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin',
    timeZoneName: 'longOffset',
  })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((part) => part.type === 'timeZoneName')?.value;
  const offset = name?.replace('GMT', '') ?? '';
  return offset === '' ? '+00:00' : offset;
}

export function editionWindow(): PublishedWindow {
  return {
    from: `${WRAPPED_EDITION.from}T00:00:00${berlinOffset(WRAPPED_EDITION.from)}`,
    to: `${WRAPPED_EDITION.to}T00:00:00${berlinOffset(WRAPPED_EDITION.to)}`,
  };
}

/** `berlin:persons` → Map(berlin → [persons]); invalid entries were rejected by the contract. */
function parseOmit(entries: readonly string[] = []): Map<string, string[]> {
  const omit = new Map<string, string[]>();
  for (const entry of entries) {
    const [lv = '', section = ''] = entry.split(':');
    omit.set(lv, [...(omit.get(lv) ?? []), section]);
  }
  return omit;
}

function quizCount(quizzes: Record<string, unknown>): number {
  return Object.values(quizzes).filter((q) => q !== null).length;
}

async function computeLvStories(
  lvIds: readonly LandesverbandId[],
  computedAt: Date
): Promise<
  Array<{
    lvId: LandesverbandId;
    status: CoverageRow['status'];
    payload: WrappedLv | null;
    documents: number;
    dated: number;
    /** Topic shares and word counts for the match; only LVs measured against the all-LV baseline. */
    profile: { shares: Map<TopicCategory, number>; words: Map<string, number> } | null;
  }>
> {
  const qdrant = getQdrantInstance();
  await qdrant.init();
  if (!qdrant.isContentAvailable()) throw new Error('Qdrant client unavailable');

  const window = editionWindow();
  // Party-conference motions arrive in bulk on one day and fill the words
  // with motion boilerplate ("Antragskommission", "Zeile"); the year of a
  // Landesverband is its website, press and parliament work.
  const skip = ANTRAGSGRUEN_SOURCE_IDS;
  const lvClient = qdrant.readClient(LV_COLLECTION);
  const [allLvDocs, baseline] = await Promise.all([
    scrollHeadDocs(lvClient, LV_COLLECTION, headFilter(null, window, skip)),
    loadLvBaseline(lvClient, window, skip),
  ]);

  const results = [];
  for (const lvId of lvIds) {
    const config = getSystemCollectionConfig(lvCollectionId(lvId));
    if (!config || isRemoteCollection(config)) {
      results.push({
        lvId,
        status: 'unavailable' as const,
        payload: null,
        documents: 0,
        dated: 0,
        profile: null,
      });
      continue;
    }
    const isLv = config.qdrantCollection === LV_COLLECTION;
    const docs: HeadDoc[] = await scrollHeadDocs(
      qdrant.readClient(config.qdrantCollection),
      config.qdrantCollection,
      headFilter(config.id, window, skip)
    );
    if (lvId === 'oesterreich') {
      // Without the Klub the story would be a handful of gruene.at pages: no story then.
      try {
        docs.push(...(await loadKlubDocs(window)));
      } catch (error: unknown) {
        log.warn(`[wrapped] oesterreich: Nationalrat unavailable: ${String(error)}`);
        results.push({
          lvId,
          status: 'unavailable' as const,
          payload: null,
          documents: docs.length,
          dated: 0,
          profile: null,
        });
        continue;
      }
    }
    const built = buildLvWrapped({
      lvId,
      // The collection is named after its website ("Grüne Österreich (gruene.at)");
      // the story is about the party and its Klub.
      name: lvId === 'oesterreich' ? 'Grüne Österreich' : config.name,
      docs,
      allLvDocs: isLv ? allLvDocs : null,
      baseline: isLv ? baseline : null,
      computedAt,
    });
    results.push({
      lvId,
      status: built.payload ? ('ok' as const) : ('too_few' as const),
      payload: built.payload,
      documents: built.documents,
      dated: built.dated,
      profile:
        isLv && built.topicShares && built.wordCounts
          ? { shares: built.topicShares, words: built.wordCounts }
          : null,
    });
  }

  // The term quiz needs every story's typical words: its wrong answers are
  // words that are typical of a different Landesverband.
  for (const result of results) {
    const payload = result.payload;
    if (!payload) continue;
    const foreign = results
      .filter((other) => other.lvId !== result.lvId)
      .flatMap((other) => other.payload?.terms.slice(0, 3).map((t) => t.word) ?? []);
    payload.quizzes.term = pickTermQuiz(
      payload.terms[0]?.word ?? null,
      new Set(payload.terms.map((t) => t.word)),
      foreign,
      `${WRAPPED_EDITION.id}:${result.lvId}:term`
    );
  }

  // The match compares every story with every other, Österreich excluded
  // (no all-LV baseline to lean away from).
  const profiles = results.flatMap((r) =>
    r.payload && r.profile
      ? [{ lvId: r.lvId, name: r.payload.name, documents: r.documents, ...r.profile }]
      : []
  );
  const matches = findLvMatches(profiles, baseline, WRAPPED_EDITION.id);
  for (const result of results) {
    const found = matches.get(result.lvId);
    if (!result.payload || !found) continue;
    result.payload.match = found.match;
    result.payload.quizzes.match = found.quiz;
  }
  return results;
}

export async function runWrappedCompute(body: WrappedComputeBody): Promise<WrappedComputeResponse> {
  const edition = WRAPPED_EDITION.id;

  if (body.action === 'publish') {
    const wanted = body.lv ? [body.lv] : null;
    const published = new Set(await publishSnapshots(edition, wanted));
    const refs = wanted ?? [...published];
    return {
      action: body.action,
      edition,
      rows: refs.map((ref) => ({
        ref,
        status: published.has(ref) ? ('published' as const) : ('missing' as const),
        documents: 0,
        dated: 0,
        topics: 0,
        quizzes: 0,
      })),
    };
  }

  const computedAt = new Date();
  const write = body.action === 'compute';
  const omit = parseOmit(body.omit);
  const rows: CoverageRow[] = [];

  if (!body.lv) {
    const platform = await computePlatformWrapped(computedAt);
    if (write) await writeSnapshot(edition, PLATFORM_REF, platform);
    rows.push({
      ref: PLATFORM_REF,
      status: write ? 'written' : 'ok',
      documents: platform.works.reduce((sum, w) => sum + w.count, 0),
      dated: 0,
      topics: platform.usage?.byFeature.length ?? 0,
      quizzes: quizCount(platform.quizzes),
    });
  }

  // The term quiz draws on all stories, so a single-LV run still reads them all.
  const stories = await computeLvStories(landesverbandIdSchema.options, computedAt);
  for (const story of stories) {
    if (body.lv && story.lvId !== body.lv) continue;
    let payload = story.payload;
    for (const section of omit.get(story.lvId) ?? []) {
      const parsed = wrappedOmitSectionSchema.safeParse(section);
      if (payload && parsed.success) payload = omitSection(payload, parsed.data);
    }
    if (write && payload) await writeSnapshot(edition, story.lvId, payload);
    rows.push({
      ref: story.lvId,
      status: write && payload ? 'written' : story.status,
      documents: story.documents,
      dated: story.dated,
      topics: payload?.topics.length ?? 0,
      quizzes: payload ? quizCount(payload.quizzes) : 0,
    });
  }

  log.info(
    `[wrapped] ${body.action}: ${rows.map((r) => `${r.ref}=${r.status}(${r.dated})`).join(' ')}`
  );
  return { action: body.action, edition, rows };
}
