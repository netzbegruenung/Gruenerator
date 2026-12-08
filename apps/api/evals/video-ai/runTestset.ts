/**
 * Local acceptance run of the crop track against a hand-labelled test set. No DB, no network.
 *
 *   VIDEO_AI_TESTSET_DIR=~/video-ai-testset npx tsx evals/video-ai/runTestset.ts [--out report.md]
 *
 * Per file: proxy -> analyzeClip (scene cuts) -> observeFaces (timed) -> one deriveCrop call per
 * shot (output time = source time) -> comparison with the labelled ranges. Format of testset.json:
 * see README.md. Raw material never leaves the machine; the report holds numbers only.
 *
 * VIDEO_AI_TRACK_CACHE=<dir> caches the face track and scene cuts per file, so constants of
 * cropTrack.ts can be re-scored without re-running the (slow) face analysis.
 */
import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

import { type VideoAiCrop, type VideoAiFormat } from '@gruenerator/contracts';

import { ffmpegPath } from '../../services/subtitler/ffmpegWrapper.js';
import { deriveCrop } from '../../services/videoAi/faces/cropTrack.js';
import { type FaceTrack, observeFaces } from '../../services/videoAi/faces/observeFaces.js';
import { analyzeClip } from '../../services/videoAi/ffmpegAnalysis.js';
import { transcodeProxy } from '../../services/videoAi/proxy.js';

type Mode = 'crop' | 'fit' | 'none';
type Side = 'links' | 'mitte' | 'rechts';
interface LabelledRange {
  from: number;
  to: number;
  mode: Mode;
  side?: Side;
}
interface Project {
  id: string;
  kind: string;
  files: string[];
  format: VideoAiFormat;
  expected: { shots: LabelledRange[] };
}

const SAMPLE_STEP = 0.5;

function probe(path: string): { duration: number; width: number; height: number } {
  const text = spawnSync(ffmpegPath, ['-hide_banner', '-i', path], { encoding: 'utf8' }).stderr;
  const d = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text);
  const s = /Video:.*?, (\d{2,5})x(\d{2,5})/.exec(text);
  if (!d || !s) throw new Error(`cannot probe ${path}`);
  return {
    duration: Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]),
    width: Number(s[1]),
    height: Number(s[2]),
  };
}

/** Crop centre at time t: equal key times are a jump (later key wins), linear in between, hold outside. */
function centreAt(keys: VideoAiCrop['keys'], t: number): number {
  let x = keys[0].x;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k.t <= t) {
      x = k.x;
      const next = keys[i + 1];
      if (next && next.t > k.t && next.t > t) {
        x = k.x + ((next.x - k.x) * (t - k.t)) / (next.t - k.t);
      }
    }
  }
  return x;
}

const sideOf = (x: number): Side => (x < 1 / 3 ? 'links' : x > 2 / 3 ? 'rechts' : 'mitte');

interface Miss {
  file: string;
  range: string;
  kind: 'mode' | 'side';
  expected: string;
  got: string;
}

interface FileResult {
  id: string;
  kind: string;
  seconds: number;
  faceSeconds: number;
  cuts: number;
  modeHits: number;
  modeTotal: number;
  sideHits: number;
  sideTotal: number;
  pans: number;
}

function majority(counts: Map<string, number>): string {
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '-';
}

async function trackFor(
  project: Project,
  file: string,
  work: string,
  cacheDir: string | null
): Promise<{
  track: FaceTrack | null;
  cuts: number[];
  duration: number;
  width: number;
  height: number;
  faceSeconds: number;
}> {
  const cachePath = cacheDir ? join(cacheDir, `${project.id}.json`) : null;
  if (cachePath && existsSync(cachePath)) {
    return JSON.parse(readFileSync(cachePath, 'utf8')) as Awaited<ReturnType<typeof trackFor>>;
  }
  const proxy = join(work, `${project.id}.mp4`);
  try {
    await transcodeProxy(file, proxy);
    const { duration, width, height } = probe(proxy);
    const { sceneCuts } = await analyzeClip(proxy);
    const t0 = performance.now();
    const track = await observeFaces(proxy, { duration, sceneCuts, width, height });
    const faceSeconds = (performance.now() - t0) / 1000;
    const out = { track, cuts: sceneCuts, duration, width, height, faceSeconds };
    if (cachePath) writeFileSync(cachePath, JSON.stringify(out));
    return out;
  } finally {
    rmSync(proxy, { force: true });
  }
}

async function main(): Promise<void> {
  const dir = process.env.VIDEO_AI_TESTSET_DIR;
  if (!dir) throw new Error('set VIDEO_AI_TESTSET_DIR');
  const only = process.env.VIDEO_AI_ONLY?.split(',') ?? null;
  const cacheDir = process.env.VIDEO_AI_TRACK_CACHE ?? null;
  if (cacheDir) mkdirSync(cacheDir, { recursive: true });
  const work = process.env.VIDEO_AI_WORK_DIR ?? '/private/tmp/video-ai-testset-work';
  mkdirSync(work, { recursive: true });
  const set = JSON.parse(readFileSync(join(dir, 'testset.json'), 'utf8')) as {
    projects: Project[];
  };

  const results: FileResult[] = [];
  const misses: Miss[] = [];
  for (const project of set.projects) {
    if (only && !only.includes(project.id)) continue;
    const file = resolve(dir, project.files[0]);
    const a = await trackFor(project, file, work, cacheDir);
    const source = { width: a.width, height: a.height };
    const bounds = [0, ...a.cuts.filter((c) => c > 0 && c < a.duration), a.duration];
    const shots = bounds.slice(0, -1).map((start, i) => {
      const end = bounds[i + 1];
      const crop = deriveCrop({
        track: a.track,
        source,
        format: project.format,
        piece: { sourceStart: start, sourceEnd: end, outStart: start },
        sceneCuts: a.cuts,
        zoom: null,
      });
      return { start, end, crop };
    });

    let pans = 0;
    for (const shot of shots) {
      const keys = shot.crop?.mode === 'crop' ? shot.crop.keys : [];
      for (let i = 1; i < keys.length; i++) {
        if (keys[i].t > keys[i - 1].t && keys[i].x !== keys[i - 1].x) pans++;
      }
    }

    const r: FileResult = {
      id: project.id,
      kind: project.kind,
      seconds: a.duration,
      faceSeconds: a.faceSeconds,
      cuts: a.cuts.length,
      modeHits: 0,
      modeTotal: 0,
      sideHits: 0,
      sideTotal: 0,
      pans,
    };
    for (const range of project.expected.shots) {
      const modes = new Map<string, number>();
      const sides = new Map<string, number>();
      let n = 0;
      for (let t = range.from; t <= range.to && t < a.duration; t += SAMPLE_STEP) {
        const shot = shots.find((s) => t >= s.start && t < s.end) ?? shots[shots.length - 1];
        const mode: Mode = shot.crop === null ? 'none' : shot.crop.mode;
        modes.set(mode, (modes.get(mode) ?? 0) + 1);
        if (shot.crop?.mode === 'crop') {
          const s = sideOf(centreAt(shot.crop.keys, t));
          sides.set(s, (sides.get(s) ?? 0) + 1);
        }
        n++;
      }
      if (n === 0) continue;
      const label = `${range.from}-${range.to} s`;
      r.modeTotal++;
      if ((modes.get(range.mode) ?? 0) > n / 2) r.modeHits++;
      else {
        const parts = [...modes.entries()].map(([m, c]) => `${m} ${c}/${n}`).join(', ');
        misses.push({
          file: project.id,
          range: label,
          kind: 'mode',
          expected: range.mode,
          got: parts,
        });
      }
      if (range.mode === 'crop' && range.side) {
        r.sideTotal++;
        if ((sides.get(range.side) ?? 0) > n / 2) r.sideHits++;
        else {
          misses.push({
            file: project.id,
            range: label,
            kind: 'side',
            expected: range.side,
            got: sides.size === 0 ? 'no crop' : majority(sides),
          });
        }
      }
    }
    results.push(r);
    console.log(
      `${project.id}: ${a.duration.toFixed(0)} s, ${a.cuts.length} cuts, faces ${a.faceSeconds.toFixed(1)} s, ` +
        `mode ${r.modeHits}/${r.modeTotal}, side ${r.sideHits}/${r.sideTotal}, pans ${pans}`
    );
  }

  const sum = (f: (r: FileResult) => number): number => results.reduce((n, r) => n + f(r), 0);
  const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(1)} %` : '-');
  const rt = (r: FileResult): string => (r.faceSeconds / r.seconds).toFixed(2);
  const lines = [
    '| Projekt | Art | Länge | Schnitte | Echtzeitfaktor | Modus | Seite | Schwenks/min |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...results.map(
      (r) =>
        `| ${r.id} | ${r.kind} | ${r.seconds.toFixed(0)} s | ${r.cuts} | ${rt(r)} | ${r.modeHits}/${r.modeTotal} | ${r.sideHits}/${r.sideTotal} | ${(r.pans / (r.seconds / 60)).toFixed(1)} |`
    ),
    `| **Summe** | | ${sum((r) => r.seconds).toFixed(0)} s | ${sum((r) => r.cuts)} | ${(sum((r) => r.faceSeconds) / sum((r) => r.seconds)).toFixed(2)} | ${pct(
      sum((r) => r.modeHits),
      sum((r) => r.modeTotal)
    )} | ${pct(
      sum((r) => r.sideHits),
      sum((r) => r.sideTotal)
    )} | ${(sum((r) => r.pans) / (sum((r) => r.seconds) / 60)).toFixed(1)} |`,
    '',
    'Fehltreffer:',
    ...misses.map(
      (m) => `- ${m.file} ${m.range} (${m.kind}): erwartet ${m.expected}, gemessen ${m.got}`
    ),
  ];
  const text = lines.join('\n');
  console.log(`\n${text}`);
  const out = process.argv.indexOf('--out');
  if (out > 0) writeFileSync(process.argv[out + 1], text);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
