/**
 * Local measurement of the KI-Schnitt highlights mode on one long recording. No DB.
 *
 *   VIDEO_AI_HL_FILE=<long.mp4> VIDEO_AI_HL_WORK=<dir> VIDEO_AI_HL_SEAMS=150,300,450,600 \
 *   NODE_OPTIONS=--conditions=development \
 *   npx tsx --env-file=<path to apps/api/.env> evals/video-ai/runHighlights.ts [--out result.json]
 *
 * Runs the real pieces in worker order: proxy -> speech audio -> GreenPT transcription -> units ->
 * findHighlights (real model through the AI facade) -> checkHighlights, plus fallbackHighlights for
 * comparison. Model calls and token usage are counted at the fetch boundary, because the facade
 * books usage into a private buffer. VIDEO_AI_HL_SEAMS marks where the concatenated source clips
 * join (seconds), so each suggestion can be judged against the seams. The result is JSON, the
 * report is written by hand from it; the raw material stays on the machine.
 */
import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';

import { type VideoAiHighlight } from '@gruenerator/contracts';

interface ModelCall {
  url: string;
  status: number;
  ms: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedTokens: number | null;
  model: string | null;
}

const calls: ModelCall[] = [];
let highlightCalls = 0;

function usageOf(text: string): {
  input: number | null;
  output: number | null;
  cached: number | null;
  model: string | null;
} {
  const out = {
    input: null as number | null,
    output: null as number | null,
    cached: null as number | null,
    model: null as string | null,
  };
  const take = (o: unknown): void => {
    if (typeof o !== 'object' || o === null) return;
    const rec = o as Record<string, unknown>;
    if (typeof rec.model === 'string') out.model = rec.model;
    const u = rec.usage as Record<string, unknown> | null | undefined;
    if (u && typeof u === 'object') {
      if (typeof u.prompt_tokens === 'number') out.input = u.prompt_tokens;
      if (typeof u.completion_tokens === 'number') out.output = u.completion_tokens;
      const d = u.prompt_tokens_details as Record<string, unknown> | undefined;
      if (d && typeof d.cached_tokens === 'number') out.cached = d.cached_tokens;
    }
  };
  try {
    take(JSON.parse(text));
    return out;
  } catch {
    for (const line of text.split('\n')) {
      if (!line.startsWith('data:')) continue;
      try {
        take(JSON.parse(line.slice(5).trim()));
      } catch {
        // [DONE] and partial lines
      }
    }
  }
  return out;
}

function installFetchProbe(): void {
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const isModel = /chat\/completions/.test(url);
    const t0 = performance.now();
    const res = await real(input, init);
    if (!isModel) return res;
    const entry: ModelCall = {
      url: url.replace(/\?.*$/, ''),
      status: res.status,
      ms: 0,
      inputTokens: null,
      outputTokens: null,
      cachedTokens: null,
      model: null,
    };
    calls.push(entry);
    void res
      .clone()
      .text()
      .then((text) => {
        entry.ms = Math.round(performance.now() - t0);
        const u = usageOf(text);
        entry.inputTokens = u.input;
        entry.outputTokens = u.output;
        entry.cachedTokens = u.cached;
        entry.model = u.model;
      })
      .catch(() => undefined);
    return res;
  }) as typeof fetch;
}

const SENTENCE_END = /[.?!…]["“”»«']?\s*$/;
const QUESTION_END = /\?["“”»«']?\s*$/;

async function main(): Promise<void> {
  const file = process.env.VIDEO_AI_HL_FILE;
  if (!file) throw new Error('set VIDEO_AI_HL_FILE');
  const work = process.env.VIDEO_AI_HL_WORK ?? '/private/tmp/video-ai-highlights-work';
  mkdirSync(work, { recursive: true });
  const seams = (process.env.VIDEO_AI_HL_SEAMS ?? '').split(',').filter(Boolean).map(Number);
  const locale: 'de-DE' | 'de-AT' = process.env.VIDEO_AI_HL_LOCALE === 'de-AT' ? 'de-AT' : 'de-DE';

  installFetchProbe();
  const { ffmpegPath } = await import('../../services/subtitler/ffmpegWrapper.js');
  const { speechAudio, transcodeProxy } = await import('../../services/videoAi/proxy.js');
  const { GREENPT_STT_MODEL, listenWithGreenpt } =
    await import('../../services/transcription/greenptListen.js');
  const { clipUnits } = await import('../../services/videoAi/projectTypes.js');
  const { findUnitBreaks } = await import('../../services/videoAi/transcriptUnits.js');
  const { buildWindows, findHighlights } =
    await import('../../services/videoAi/highlights/findHighlights.js');
  const {
    checkHighlights,
    dropTrailingQuestion,
    fitDuration,
    isChairAnnouncement,
    profileFor,
    snapToSentences,
  } = await import('../../services/videoAi/highlights/checkHighlights.js');
  const { fallbackHighlights } =
    await import('../../services/videoAi/highlights/fallbackHighlights.js');

  const timings: Record<string, number> = {};
  const timed = async <T>(name: string, f: () => Promise<T> | T): Promise<T> => {
    const t0 = performance.now();
    try {
      return await f();
    } finally {
      timings[name] = Math.round(performance.now() - t0) / 1000;
      console.log(`[${name}] ${timings[name].toFixed(1)} s`);
    }
  };

  const probe = spawnSync(ffmpegPath, ['-hide_banner', '-i', file], { encoding: 'utf8' }).stderr;
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(probe);
  const duration = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0;

  // 1. proxy (as the worker does) and 2. transcription of its audio
  const proxy = join(work, 'proxy.mp4');
  await timed('proxy', () => transcodeProxy(file, proxy));
  const wordsCache = join(work, 'words.json');
  let words: { word: string; start: number; end: number }[];
  if (existsSync(wordsCache) && process.env.VIDEO_AI_HL_FRESH !== '1') {
    words = JSON.parse(readFileSync(wordsCache, 'utf8')) as typeof words;
    timings.transcription = 0;
    console.log('[transcription] cached words.json');
  } else {
    const audio = await timed('audio', () => speechAudio(proxy));
    const result = await timed('transcription', () =>
      listenWithGreenpt(audio, 'clip.mp3', { keyterms: [] })
    );
    words = result.words.map(({ word, start, end }) => ({ word, start, end }));
    writeFileSync(wordsCache, JSON.stringify(words));
  }
  rmSync(proxy, { force: true });

  // 3. units as the project analysis stores them
  const unitBreaks = findUnitBreaks(words);
  const units = clipUnits({ clipId: 'c1', words, unitBreaks });
  const total = units.reduce((m, u) => Math.max(m, u.end), 0);
  const profile = profileFor(total);
  const windows = buildWindows(units);
  console.log(`${words.length} words, ${units.length} units, ${windows.length} windows`);

  // 4. model proposals
  const byId0 = (id: string): number => units.findIndex((u) => u.id === id);
  const brief = { topic: null, format: '9:16' as const, target: null, hints: null, locale };
  let candidates: Awaited<ReturnType<typeof findHighlights>> = [];
  let modelError: string | null = null;
  await timed('findHighlights', async () => {
    try {
      candidates = await findHighlights({ units, brief, locale });
    } catch (error) {
      modelError = (error as Error).message;
      console.error('findHighlights failed:', modelError);
    }
  });
  await new Promise((r) => setTimeout(r, 1500)); // let the usage taps finish reading
  highlightCalls = calls.length;
  const repeats: { candidates: number; kept: number; seconds: number; calls: number }[] = [];
  for (let i = 0; i < Number(process.env.VIDEO_AI_HL_REPEAT ?? 0); i++) {
    const t0 = performance.now();
    const before = calls.length;
    const again = await findHighlights({ units, brief, locale }).catch(() => []);
    repeats.push({
      candidates: again.length,
      kept: checkHighlights(again, units, { source: 'ki' }).length,
      seconds: Math.round(performance.now() - t0) / 1000,
      calls: calls.length - before,
    });
  }
  await new Promise((r) => setTimeout(r, 1500));

  // 4b. optional comparison: Stage A of a normal KI-Schnitt on the same units (VIDEO_AI_HL_CUT=1)
  let cutStage: Record<string, unknown> | null = null;
  if (process.env.VIDEO_AI_HL_CUT === '1') {
    const { decideCut } = await import('../../services/videoAi/decideCut.js');
    const { findTakeGroups } = await import('../../services/videoAi/takeGroups.js');
    const before = calls.length;
    const t0 = performance.now();
    let error: string | null = null;
    try {
      await decideCut({
        brief,
        clips: [{ id: 'c1', role: 'footage', duration, quality: [] }],
        units: new Map(units.map((u) => [u.id, u])),
        takes: findTakeGroups(units),
        assets: [],
      });
    } catch (e) {
      error = (e as Error).message;
    }
    await new Promise((r) => setTimeout(r, 1500));
    const mine = calls.slice(before);
    cutStage = {
      error,
      seconds: Math.round(performance.now() - t0) / 1000,
      calls: mine.length,
      inputTokens: mine.reduce((n, c) => n + (c.inputTokens ?? 0), 0),
      outputTokens: mine.reduce((n, c) => n + (c.outputTokens ?? 0), 0),
    };
  }

  // 5. checks and fallback; per candidate, the stage that dropped it
  const stages = candidates.map((c) => {
    const snapped = snapToSentences(c, units, profile.minClipSeconds);
    const trimmed = snapped ? dropTrailingQuestion(snapped, units) : null;
    const fitted = trimmed ? fitDuration(trimmed, units, profile) : null;
    const span = (x: { start: number; end: number } | null) =>
      x ? `${x.start.toFixed(0)}-${x.end.toFixed(0)}` : null;
    return {
      from: c.fromUnit,
      to: c.toUnit,
      score: c.score,
      titel: c.titel,
      raw: span({ start: units[byId0(c.fromUnit)].start, end: units[byId0(c.toUnit)].end }),
      snapped: span(snapped),
      trimmed: span(trimmed),
      fitted: span(fitted),
      droppedAt: !snapped ? 'snap' : !trimmed ? 'question' : !fitted ? 'duration' : null,
    };
  });
  const ki = checkHighlights(candidates, units, { source: 'ki' });
  const fb = fallbackHighlights(units);

  const byId = new Map(units.map((u, i) => [u.id, i]));
  const describe = (h: VideoAiHighlight) => {
    const a = byId.get(h.fromUnit) ?? 0;
    const b = byId.get(h.toUnit) ?? 0;
    const first = units[a];
    const last = units[b];
    const before = a > 0 ? units[a - 1] : null;
    const after = b < units.length - 1 ? units[b + 1] : null;
    const crossed = seams.filter((s) => s > h.start + 0.5 && s < h.end - 0.5);
    const nearSeam = seams.some((s) => Math.abs(s - h.start) < 3 || Math.abs(s - h.end) < 3);
    const index = [0, ...seams, Infinity].findIndex(
      (s, i, arr) => h.start >= s && h.start < arr[i + 1]
    );
    return {
      id: h.id,
      start: h.start,
      end: h.end,
      seconds: Math.round((h.end - h.start) * 10) / 10,
      score: h.score,
      source: h.source,
      titel: h.titel,
      grund: h.grund,
      fromUnit: h.fromUnit,
      toUnit: h.toUnit,
      sourceClip: index + 1,
      crossesSeam: crossed.length > 0,
      crossedSeams: crossed,
      nearSeam,
      startsAfterChairCall: before ? isChairAnnouncement(before.text) : a === 0,
      startsAtSentenceStart: before
        ? SENTENCE_END.test(before.text) || (before.pauseAfter ?? 0) >= 1.5
        : true,
      endsAtSentenceEnd: SENTENCE_END.test(last.text),
      endsOnQuestion: QUESTION_END.test(last.text),
      endsBeforeChairCall: after ? isChairAnnouncement(after.text) : b === units.length - 1,
      firstText: first.text.slice(0, 160),
      lastText: last.text.slice(-160),
      containsChairCall: units.slice(a, b + 1).some((u) => isChairAnnouncement(u.text)),
    };
  };

  const settled = calls.filter((c) => c.ms > 0);
  const sum2 = (from: number, to: number, f: (c: ModelCall) => number | null) =>
    calls.slice(from, to).reduce((n, c) => n + (f(c) ?? 0), 0);
  const result = {
    file,
    duration,
    seams,
    words: words.length,
    units: units.length,
    unitSeconds: total,
    profile,
    windows: windows.map((w) => ({ from: w.from, to: w.to, chars: w.text.length })),
    timings,
    modelError,
    candidates: candidates.length,
    modelCalls: highlightCalls,
    modelCallsWithUsage: calls.slice(0, highlightCalls).filter((c) => c.inputTokens !== null)
      .length,
    callMs: settled.slice(0, highlightCalls).map((c) => c.ms),
    models: [...new Set(calls.map((c) => c.model))],
    statuses: calls.slice(0, highlightCalls).map((c) => c.status),
    inputTokens: sum2(0, highlightCalls, (c) => c.inputTokens),
    outputTokens: sum2(0, highlightCalls, (c) => c.outputTokens),
    cachedTokens: sum2(0, highlightCalls, (c) => c.cachedTokens),
    stages,
    cutStage,
    repeats,
    ki: ki.map(describe),
    fallback: fb.map(describe),
    transcriptionModel: GREENPT_STT_MODEL,
  };
  const out = process.argv.indexOf('--out');
  const json = JSON.stringify(result, null, 2);
  if (out > 0) writeFileSync(process.argv[out + 1], json);
  console.log(json);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
