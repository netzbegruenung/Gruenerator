/**
 * The ffmpeg arguments for one finished KI-Schnitt video: every timeline piece
 * is cut from its source, framed to the output format (crop track, fixed
 * framing or blurred fit), faded at the cut edges and concatenated; PNG
 * overlays and the burned-in captions go on top. Pure: no process, no disk.
 *
 * Framing a moving crop window: ffmpeg's `crop` evaluates `w`/`h` once and
 * keeps `iw`/`ih` of the first frame, so a zoom cannot live in it. A track
 * that changes is therefore drawn as `scale` (size per frame, `eval=frame`)
 * placed by `overlay` (x/y per frame, using the real `overlay_w`/`overlay_h`)
 * on a black canvas of the output size. A constant window is a plain `crop`.
 */
import {
  type VideoAiCrop,
  type VideoAiCropKey,
  type VideoAiFraming,
  type VideoAiTimeline,
} from '@gruenerator/contracts';

/** A PNG placed at pixel x/y of the output, visible between output seconds `from` and `to`. */
export interface RenderOverlayInput {
  path: string;
  x: number;
  y: number;
  from: number;
  to: number;
}

/** A silent B-roll cutaway: `path` from `sourceStart`, cover-scaled over the output seconds `from`..`to`, faded in and out. */
export interface RenderBrollInput {
  path: string;
  sourceStart: number;
  from: number;
  to: number;
}

/** Music under the speech: `volume` is its level before ducking, `seconds` how long it plays (from 0). */
export interface RenderMusicInput {
  path: string;
  volume: number;
  seconds: number;
}

export interface RenderSource {
  path: string;
  width: number;
  height: number;
  /** False: the file has no audio stream; silence of the piece length is used. */
  hasAudio: boolean;
  /**
   * Take the sound from this file (the levelled working copy) instead of `path`,
   * for clips whose picture comes from the original. Same timeline as `path`.
   * `hasAudio` then describes this file.
   */
  audioPath?: string | null;
}

export interface RenderGraphInput {
  timeline: Pick<VideoAiTimeline, 'pieces' | 'edl'>;
  /** Keyed by clip id. */
  sources: ReadonlyMap<string, RenderSource>;
  overlays: readonly RenderOverlayInput[];
  /** Cutaways under the overlays (inputs come after the overlay PNGs). */
  broll?: readonly RenderBrollInput[];
  /** Ducked under the speech by sidechain compression (the last input). */
  music?: RenderMusicInput | null;
  /** Burned in last, on top of the overlays. */
  assPath: string | null;
  /** Folder with the caption fonts (`fontsdir` of the ass filter). */
  fontsDir?: string | null;
  output: { width: number; height: number; fps: 30 };
  outputPath: string;
  /** Write the first frame as a JPEG to `outputPath` instead of the video. */
  still?: boolean;
}

type Piece = Pick<
  VideoAiTimeline['pieces'][number],
  'segmentIndex' | 'clipId' | 'sourceStart' | 'sourceEnd' | 'outStart' | 'crop'
>;

/** Two pieces closer than this in the source (and in the output) continue each other. */
const CONTIGUOUS_EPS = 0.002;
const FADE_IN = 0.008;
const FADE_OUT = 0.012;
const BROLL_FADE = 0.25;
const MUSIC_FADE_IN = 1;
const MUSIC_FADE_OUT = 2;
/**
 * CSS `object-position` share of a fixed framing (the editor's OBJECT_POSITION): the
 * left edge of the cover window sits at (srcW - cropW) * p, not the centre at p.
 */
const FRAMING_POSITION: Record<VideoAiFraming, number> = { links: 0.25, mitte: 0.5, rechts: 0.75 };
/** The editor magnifies a plain zoom `nah` by this factor (its ZOOM_FACTOR). */
export const FIXED_ZOOM_NAH = 1.15;

/**
 * The crop key of a piece without a crop track, the way the editor shows it: `cover`
 * with object-position, then (zoom `nah`) the layer magnified about the canvas centre,
 * so the window shrinks by `FIXED_ZOOM_NAH` around the cover window's centre.
 * `x` is the window centre / source width, `scale` is window height / source height.
 */
export function fixedFramingKey(
  framing: VideoAiFraming | null,
  zoom: 'normal' | 'nah' | null,
  src: { width: number; height: number },
  out: { width: number; height: number }
): { x: number; scale: number } {
  const outAspect = out.width / out.height;
  const coverW = Math.min(src.width, src.height * outAspect);
  const coverH = coverW / outAspect;
  const left = (src.width - coverW) * FRAMING_POSITION[framing ?? 'mitte'];
  return {
    x: (left + coverW / 2) / src.width,
    scale: coverH / src.height / (zoom === 'nah' ? FIXED_ZOOM_NAH : 1),
  };
}

/**
 * The picture is BT.709 like every phone clip. ffmpeg turns RGB into YUV with the BT.601
 * numbers unless told otherwise: the brand green came out as #004936. The caption file
 * brings colours that already allow for it (captionsAss.ts).
 */
const TO_BT709 = 'scale=out_color_matrix=bt709:out_range=tv';
/** JPEG is always BT.601, full range; by way of RGB, as YUV to YUV keeps the matrix. */
const TO_JPEG =
  'scale=in_color_matrix=bt709,format=gbrp,scale=out_color_matrix=bt601:out_range=pc,format=yuvj420p';

const num = (v: number): string => String(Number(v.toFixed(5)));
/** Commas separate filters in a graph; inside an expression they (and the escape character) must be escaped. */
const esc = (expr: string): string => expr.replace(/[\\,]/g, '\\$&');

/** Piecewise linear value over time `t` (piece-local); equal times are a hard jump, the ends hold. */
function interpolate(points: readonly { t: number; v: number }[]): string {
  const last = points[points.length - 1];
  let expr = num(last.v);
  for (let i = points.length - 2; i >= 0; i--) {
    const a = points[i];
    const b = points[i + 1];
    if (b.t <= a.t) continue;
    const ramp =
      a.v === b.v ? num(a.v) : `${num(a.v)}+(${num(b.v - a.v)})*(t-${num(a.t)})/${num(b.t - a.t)}`;
    expr = `if(lt(t,${num(b.t)}),${ramp},${expr})`;
  }
  // Before the first key the first key holds.
  return points[0].t > 0 ? `if(lt(t,${num(points[0].t)}),${num(points[0].v)},${expr})` : expr;
}

/**
 * The moving crop window of a piece as per-frame ffmpeg expressions (commas escaped,
 * `t` = piece-local seconds): `w`/`h` size the scaled whole frame so the window is
 * exactly the output height tall, `x`/`y` place that frame on the output-sized canvas
 * (overlay offsets, clamped so the window stays inside the source).
 */
export function cropExpression(
  keys: readonly VideoAiCropKey[],
  piece: Pick<Piece, 'outStart'>,
  src: { width: number; height: number },
  out: { width: number; height: number }
): { w: string; h: string; x: string; y: string } {
  // Widest window the source allows at the output aspect, as crop height / source height.
  const maxScale = (src.width * out.height) / (src.height * out.width);
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  const at = (k: VideoAiCropKey) => k.t - piece.outStart;
  const scale = interpolate(sorted.map((k) => ({ t: at(k), v: Math.min(k.scale ?? 1, maxScale) })));
  const cx = interpolate(sorted.map((k) => ({ t: at(k), v: k.x })));
  const cy = interpolate(sorted.map((k) => ({ t: at(k), v: k.y ?? 0.5 })));
  return {
    w: esc(`ceil(${src.width}*${out.height}/(${src.height}*(${scale}))/2)*2`),
    h: esc(`ceil(${out.height}/(${scale})/2)*2`),
    x: esc(`max(${out.width}-overlay_w,min(0,${out.width}/2-(${cx})*overlay_w))`),
    y: esc(`max(${out.height}-overlay_h,min(0,${out.height}/2-(${cy})*overlay_h))`),
  };
}

/**
 * A path as a filter option value, escaped for both levels: first the option
 * level (`\`, `'`, `:` would end or quote the value), then the filtergraph
 * level (`\`, `'`, `[`, `]`, `,`, `;`).
 */
function filterPath(p: string): string {
  const option = p.replace(/[\\':]/g, (c) => `\\${c}`);
  return option.replace(/[\\'[\],;]/g, (c) => `\\${c}`);
}

/** Whole frame over a darkened, blurred copy of itself that fills the output. */
function fitChains(
  p: string,
  inLabel: string,
  out: { width: number; height: number },
  outLabel: string
): string[] {
  const { width: w, height: h } = out;
  return [
    `${inLabel}split[${p}a][${p}b]`,
    `[${p}a]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=20,eq=brightness=-0.3[${p}bg]`,
    `[${p}b]scale=${w}:${h}:force_original_aspect_ratio=decrease[${p}fg]`,
    `[${p}bg][${p}fg]overlay=(W-w)/2:(H-h)/2[${outLabel}]`,
  ];
}

/** The crop of one piece as filter chains from input label `inLabel` to a `[outLabel]`. */
function frameChains(
  i: number,
  inLabel: string,
  piece: Piece,
  framing: { framing: VideoAiFraming | null; zoom: 'normal' | 'nah' | null },
  src: RenderSource,
  out: { width: number; height: number },
  duration: number,
  outLabel: string
): string[] {
  const outAspect = out.width / out.height;
  const srcAspect = src.width / src.height;
  const track = piece.crop;
  let keys: VideoAiCropKey[] | null = null;
  if (track?.mode === 'fit') keys = null;
  else if (track && track.keys.length > 0) keys = track.keys;
  else if (!(srcAspect < 1 && outAspect > 1)) {
    // No track: the fixed framing; only a portrait source on a landscape frame has no crop to offer.
    keys = [{ t: piece.outStart, ...fixedFramingKey(framing.framing, framing.zoom, src, out) }];
  }

  if (keys === null) return fitChains(`f${i}`, inLabel, out, outLabel);

  const first = keys[0];
  const constant = keys.every(
    (k) =>
      k.x === first.x && (k.y ?? 0.5) === (first.y ?? 0.5) && (k.scale ?? 1) === (first.scale ?? 1)
  );
  if (constant) {
    // Even integers keep the encoder and the scaler happy; the window stays inside the source.
    const even = (v: number) => Math.floor(v / 2) * 2;
    const h = even(Math.min((first.scale ?? 1) * src.height, src.width / outAspect));
    const w = even(h * outAspect);
    const x = even(Math.min(Math.max(first.x * src.width - w / 2, 0), src.width - w));
    const y = even(Math.min(Math.max((first.y ?? 0.5) * src.height - h / 2, 0), src.height - h));
    return [`${inLabel}crop=${w}:${h}:${x}:${y},scale=${out.width}:${out.height}[${outLabel}]`];
  }
  const e = cropExpression(keys, piece, src, out);
  return [
    `color=c=black:s=${out.width}x${out.height}:r=30:d=${num(duration)}[z${i}bg]`,
    `${inLabel}scale=w='${e.w}':h='${e.h}':eval=frame[z${i}]`,
    `[z${i}bg][z${i}]overlay=x='${e.x}':y='${e.y}':eval=frame:shortest=1[${outLabel}]`,
  ];
}

type Segments = Pick<VideoAiTimeline, 'edl'>['edl']['segments'];

/** The keys of `b` appended to `a`'s, with a hard jump at `b.outStart` (where the editor switches pieces). */
function joinCrop(a: VideoAiCrop | undefined, b: VideoAiCrop | undefined, at: number) {
  if (a === undefined && b === undefined) return { ok: true as const, crop: undefined };
  if (a?.mode === 'fit' && b?.mode === 'fit') return { ok: true as const, crop: a };
  if (a?.mode !== 'crop' || b?.mode !== 'crop' || a.keys.length === 0 || b.keys.length === 0) {
    return { ok: false as const };
  }
  const last = a.keys[a.keys.length - 1];
  const crop: VideoAiCrop = {
    ...a,
    keys: [...a.keys, { ...last, t: at }, { ...b.keys[0], t: at }, ...b.keys],
  };
  return { ok: true as const, crop };
}

/**
 * Pieces that continue each other in the same source become one piece: no seam,
 * no fade and no second seek where the cut keeps two neighbouring sentences
 * together. Every piece used to be its own input, so a sentence boundary
 * sounded and looked like a cut (a talk-show draft had 12 seams for 4 real cuts).
 * Merged with compatible crop tracks; without a track, only with the same framing and zoom.
 */
export function mergeContiguousPieces(pieces: readonly Piece[], segments: Segments): Piece[] {
  const out: Piece[] = [];
  for (const piece of pieces) {
    const prev = out[out.length - 1];
    if (prev && prev.clipId === piece.clipId) {
      const prevOutEnd = prev.outStart + (prev.sourceEnd - prev.sourceStart);
      const sa = segments[prev.segmentIndex];
      const sb = segments[piece.segmentIndex];
      const joined = joinCrop(prev.crop, piece.crop, piece.outStart);
      // With a track (or fit) the picture comes from the track and the labels are
      // not drawn (frameChains); comparing them kept invisible seams.
      const labelsMatch =
        joined.ok && joined.crop !== undefined
          ? true
          : (sa?.framing ?? null) === (sb?.framing ?? null) &&
            (sa?.zoom ?? null) === (sb?.zoom ?? null);
      if (
        Math.abs(piece.sourceStart - prev.sourceEnd) <= CONTIGUOUS_EPS &&
        Math.abs(piece.outStart - prevOutEnd) <= CONTIGUOUS_EPS &&
        labelsMatch &&
        joined.ok
      ) {
        out[out.length - 1] = { ...prev, sourceEnd: piece.sourceEnd, crop: joined.crop };
        continue;
      }
    }
    out.push(piece);
  }
  return out;
}

export function buildRenderGraph(input: RenderGraphInput): string[] {
  const { timeline, sources, overlays, assPath, output, outputPath } = input;
  const pieces = mergeContiguousPieces(timeline.pieces, timeline.edl.segments);
  const args: string[] = [];
  const extraArgs: string[] = [];
  const chains: string[] = [];
  const concatInputs: string[] = [];
  // Separate sound inputs come last (after music), so no other input index shifts.
  const audioInputs: { piece: number; path: string; length: number }[] = [];
  const audioBase = () =>
    pieces.length + overlays.length + (input.broll ?? []).length + (input.music ? 1 : 0);

  pieces.forEach((piece, i) => {
    const src = sources.get(piece.clipId);
    if (!src) throw new Error(`no source for clip ${piece.clipId}`);
    // Picture and sound of a piece get the same length, a whole number of frames
    // counted on the output clock. The sound used to keep the exact length while
    // the picture was rounded to frames, so it ran a little longer per seam and
    // drifted behind the picture (130 ms after 12 seams, 08.12.2026).
    const frames = Math.max(
      1,
      Math.round((piece.outStart + piece.sourceEnd - piece.sourceStart) * output.fps) -
        Math.round(piece.outStart * output.fps)
    );
    const duration = frames / output.fps;
    // One frame of slack, so the decoder always delivers enough to trim from.
    const inputLength = duration + 1 / output.fps;
    const segment = timeline.edl.segments[piece.segmentIndex];
    // Seeking before -i is frame-accurate when re-encoding and keeps long sources cheap.
    args.push('-ss', num(piece.sourceStart), '-t', num(inputLength), '-i', src.path);

    chains.push(
      `[${i}:v]fps=${output.fps},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=2,` +
        `trim=end_frame=${frames},setpts=PTS-STARTPTS[s${i}]`
    );
    chains.push(
      ...frameChains(
        i,
        `[s${i}]`,
        piece,
        { framing: segment?.framing ?? null, zoom: segment?.zoom ?? null },
        src,
        output,
        duration,
        `c${i}`
      )
    );
    chains.push(`[c${i}]setsar=1,format=yuv420p[v${i}]`);
    let audioIndex = i;
    if (src.audioPath && src.hasAudio) {
      audioIndex = audioBase() + audioInputs.length;
      audioInputs.push({ piece: i, path: src.audioPath, length: inputLength });
    }
    chains.push(
      src.hasAudio
        ? `[${audioIndex}:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,` +
            `apad,atrim=end=${num(duration)},` +
            `afade=t=in:d=${FADE_IN},afade=t=out:st=${num(Math.max(0, duration - FADE_OUT))}:d=${FADE_OUT}[a${i}]`
        : `anullsrc=r=48000:cl=stereo:d=${num(duration)}[a${i}]`
    );
    concatInputs.push(`[v${i}][a${i}]`);
  });

  chains.push(`${concatInputs.join('')}concat=n=${pieces.length}:v=1:a=1[vcat][aout]`);

  const broll = input.broll ?? [];
  const brollBase = pieces.length + overlays.length;
  let current = 'vcat';

  // Cutaways first (they sit under the titles); inputs come after the overlay PNGs.
  broll.forEach((b, j) => {
    const index = brollBase + j;
    const d = Math.max(0.1, b.to - b.from);
    const fade = Math.min(BROLL_FADE, d / 2);
    extraArgs.push('-ss', num(b.sourceStart), '-t', num(d), '-i', b.path);
    chains.push(
      `[${index}:v]fps=${output.fps},setpts=PTS-STARTPTS+${num(b.from)}/TB,` +
        `scale=${output.width}:${output.height}:force_original_aspect_ratio=increase,` +
        `crop=${output.width}:${output.height},setsar=1,format=yuva420p,` +
        `fade=t=in:st=${num(b.from)}:d=${num(fade)}:alpha=1,` +
        `fade=t=out:st=${num(b.to - fade)}:d=${num(fade)}:alpha=1[b${j}]`
    );
    chains.push(`[${current}][b${j}]overlay=0:0:eof_action=pass[vb${j}]`);
    current = `vb${j}`;
  });

  // `enable` is judged by the frame ffmpeg has read ahead, so on the last frame it
  // can lie past the end of the video: an overlay that runs to the end gets no upper bound.
  const end = Math.max(...pieces.map((p) => p.outStart + p.sourceEnd - p.sourceStart));

  overlays.forEach((o, k) => {
    const index = pieces.length + k;
    args.push('-loop', '1', '-framerate', String(output.fps), '-i', o.path);
    chains.push(`[${index}:v]format=rgba,${TO_BT709},format=yuva420p[o${k}]`);
    const enable =
      o.to >= end - 1 / output.fps
        ? `gte(t,${num(o.from)})`
        : `between(t,${num(o.from)},${num(o.to)})`;
    chains.push(
      `[${current}][o${k}]overlay=${num(o.x)}:${num(o.y)}:` +
        `enable=${esc(enable)}:shortest=1[vo${k}]`
    );
    current = `vo${k}`;
  });

  if (assPath !== null) {
    const fonts = input.fontsDir ? `:fontsdir=${filterPath(input.fontsDir)}` : '';
    const jpeg = input.still ? `,${TO_JPEG}` : '';
    chains.push(`[${current}]ass=${filterPath(assPath)}${fonts}${jpeg}[vout]`);
  } else {
    chains.push(`[${current}]${input.still ? TO_JPEG : 'null'}[vout]`);
  }

  let audioOut = 'aout';
  const music = input.music ?? null;
  if (music) {
    // The speech stays as it is; the music is ducked by it (sidechain) and mixed underneath.
    const index = brollBase + broll.length;
    const fadeOut = Math.min(MUSIC_FADE_OUT, music.seconds / 2);
    extraArgs.push('-t', num(music.seconds), '-i', music.path);
    chains.push(
      `[${index}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${num(music.volume)},` +
        `afade=t=in:d=${MUSIC_FADE_IN},afade=t=out:st=${num(Math.max(0, music.seconds - fadeOut))}:d=${num(fadeOut)}[mus]`
    );
    chains.push(`[aout]asplit[sp1][sp2]`);
    chains.push(`[mus][sp1]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[duck]`);
    chains.push(`[sp2][duck]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[amix]`);
    audioOut = 'amix';
  }

  for (const a of audioInputs) {
    const piece = pieces[a.piece];
    extraArgs.push('-ss', num(piece.sourceStart), '-t', num(a.length), '-i', a.path);
  }

  // A still has no sound, but ffmpeg wants every filter output consumed.
  if (input.still) chains.push(`[${audioOut}]anullsink`);
  args.push(...extraArgs, '-filter_complex', chains.join(';'), '-map', '[vout]');
  if (input.still) {
    args.push('-frames:v', '1', '-q:v', '2', '-y', outputPath);
    return args;
  }
  args.push(
    '-map',
    `[${audioOut}]`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(output.fps),
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-movflags',
    '+faststart',
    '-y',
    outputPath
  );
  return args;
}
