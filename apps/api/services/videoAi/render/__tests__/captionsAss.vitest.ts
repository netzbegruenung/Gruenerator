import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { videoAiCaptionTemplateSchema, type VideoAiTimeline } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { ffmpegPath } from '../../../subtitler/ffmpegWrapper.js';
import {
  buildCaptionsAss,
  brandFontsPresent,
  captionFontsDir,
  groupCaptionWords,
  KI_CAPTION_STYLES,
  wordsPerCaption,
} from '../captionsAss.js';

const run = promisify(execFile);
type Word = VideoAiTimeline['words'][number];
const OUT = { width: 1080, height: 1920 };

function words(texts: string[], segmentIndex = 0, from = 0): Word[] {
  return texts.map((text, i) => ({
    text,
    outStart: from + i * 0.5,
    outEnd: from + i * 0.5 + 0.4,
    segmentIndex,
  }));
}

const opts = { fontsAvailable: true };
const dialogues = (ass: string) => ass.split('\n').filter((l) => l.startsWith('Dialogue:'));

describe('KI_CAPTION_STYLES', () => {
  it('has a style for every template of the contract', () => {
    expect(Object.keys(KI_CAPTION_STYLES).sort()).toEqual(
      [...videoAiCaptionTemplateSchema.options].sort()
    );
  });

  it.each(Object.entries(KI_CAPTION_STYLES))(
    '%s: colours land in the style block as &HAABBGGRR',
    (_k, spec) => {
      const ass = buildCaptionsAss({ words: words(['Hallo', 'Welt']) }, OUT, spec, opts);
      const style = ass
        .split('\n')
        .find((l) => l.startsWith('Style: Default'))!
        .split(',');
      const bgr = (hex: string) =>
        `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase();
      expect(style[3]).toBe(bgr(spec.primary));
      expect(style[4]).toBe(bgr(spec.highlight));
      expect(style[1]).toBe(spec.fontName);
      // CSS size 1080 / 14 = 77 px; libass sizes by the line height (hhea 1.199 x em).
      expect(style[2]).toBe('92');
      if (spec.bar) {
        expect(style[5]).toBe(bgr(spec.bar));
        expect(style[15]).toBe('3');
      } else {
        expect(style[15]).toBe('1');
      }
    }
  );

  it('converts the editor colours exactly (tanne bar, grashalm highlight)', () => {
    const tanne = buildCaptionsAss(
      { words: words(['a']) },
      OUT,
      KI_CAPTION_STYLES['balken-tanne'],
      opts
    );
    expect(tanne).toContain(',&H00385500,'); // #005538
    const gras = buildCaptionsAss({ words: words(['a']) }, OUT, KI_CAPTION_STYLES.klar, opts);
    expect(gras).toContain('&H0024BD8A'); // #8ABD24
  });
});

describe('grouping', () => {
  it('uses 4 words per caption in portrait, 8 in landscape', () => {
    expect(wordsPerCaption(OUT)).toBe(4);
    expect(wordsPerCaption({ width: 1920, height: 1080 })).toBe(8);
  });

  it('groups by 4 and breaks at sentence ends like the editor', () => {
    const g = groupCaptionWords(words(['a', 'b', 'c', 'd', 'e', 'f.', 'g', 'h']), 4);
    expect(g.map((x) => x.map((w) => w.text))).toEqual([
      ['a', 'b', 'c', 'd'],
      ['e', 'f.'],
      ['g', 'h'],
    ]);
  });

  it('never groups across a segment boundary', () => {
    const w = [...words(['eins', 'zwei'], 0), ...words(['drei', 'vier'], 1, 2)];
    const g = groupCaptionWords(w, 4);
    expect(g.map((x) => x.map((y) => y.text))).toEqual([
      ['eins', 'zwei'],
      ['drei', 'vier'],
    ]);
    const lines = dialogues(buildCaptionsAss({ words: w }, OUT, KI_CAPTION_STYLES.tanne, opts));
    // tanne draws a fill: per spoken word a box event (layer 0) under the text event (layer 1)
    expect(lines).toHaveLength(8);
    expect(lines.filter((l) => l.startsWith('Dialogue: 1,'))).toHaveLength(4);
    expect(lines.some((l) => l.includes('zwei') && l.includes('drei'))).toBe(false);
  });
});

describe('events', () => {
  it('marks only the spoken word per event', () => {
    const lines = dialogues(
      buildCaptionsAss({ words: words(['Ein', 'Satz']) }, OUT, KI_CAPTION_STYLES.klar, opts)
    );
    expect(lines[0]).toContain('{\\1c&H0024BD8A&\\1a&H00&\\fscx100\\fscy100}Ein');
    expect(lines[0]).toContain('\\1a&H26&\\fscx100\\fscy100}Satz');
    expect(lines[1]).toContain('\\1a&H26&\\fscx100\\fscy100}Ein');
    expect(lines[0]).toContain('\\pos(540,1536)');
  });

  it('draws the spoken word on a filled box, one event under the text', () => {
    const ass = buildCaptionsAss(
      { words: words(['Ein', 'Satz']) },
      OUT,
      KI_CAPTION_STYLES.tanne,
      opts
    );
    const all = dialogues(ass);
    const [box, text] = all; // first spoken word: box under, text over
    expect(ass).toContain('Style: Box,');
    expect(box).toMatch(/^Dialogue: 0,.*,Box,/);
    expect(text).toMatch(/^Dialogue: 1,.*,Default,/);
    expect(box).toContain('\\3c&H00385500&'); // #005538, the fill
    expect(box).toMatch(/\\xbord[\d.]+\\ybord[\d.]+/);
    // every word but the spoken one is invisible in the box event
    expect(box).toContain('{\\alpha&HFF&\\fscx100\\fscy100}Satz');
    // fill-less looks have no box events
    const klar = dialogues(
      buildCaptionsAss({ words: words(['Ein']) }, OUT, KI_CAPTION_STYLES.klar, opts)
    );
    expect(klar.every((l) => l.startsWith('Dialogue: 1,'))).toBe(true);
  });

  it('adds the editor word gap and tracking', () => {
    const ass = buildCaptionsAss(
      { words: words(['Ein', 'Satz']) },
      OUT,
      KI_CAPTION_STYLES.klar,
      opts
    );
    expect(dialogues(ass)[0]).toMatch(/Ein\{\\fsp-?[\d.]+\} \{\\fsp1\.9\}/);
  });

  it('escapes braces, backslashes and newlines in words', () => {
    const lines = dialogues(
      buildCaptionsAss(
        { words: words(['a{b}', 'c\\d', 'e\nf']) },
        OUT,
        KI_CAPTION_STYLES.weiss,
        opts
      )
    );
    const text = lines[0];
    expect(text).toContain('a\\{b\\}');
    expect(text).toContain('c\\\\d');
    expect(text).toContain('e f');
    expect(text).not.toContain('\n');
  });

  it('bundles Raleway Bold as the fallback font', () => {
    expect(
      existsSync(
        path.join(
          captionFontsDir(),
          brandFontsPresent() ? 'GrueneTypeNeue-Regular.ttf' : 'Raleway-Bold.ttf'
        )
      )
    ).toBe(true);
  });

  it('falls back to Raleway without the brand fonts', () => {
    const ass = buildCaptionsAss({ words: words(['a']) }, OUT, KI_CAPTION_STYLES.tanne, {
      fontsAvailable: false,
    });
    expect(ass).toContain('Style: Default,Raleway,');
  });
});

describe('libass', () => {
  // CI installs with --ignore-scripts, so ffmpeg-static may be missing there.
  it.skipIf(!existsSync(ffmpegPath))('accepts the file (render a frame with ffmpeg)', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'captions-ass-'));
    try {
      const fontsDir = captionFontsDir();
      const brand = brandFontsPresent();
      const out540 = { width: 540, height: 960 };
      const file = path.join(dir, 'c.ass');
      const ass = buildCaptionsAss(
        { words: words(['Hallo', 'liebe', 'Leute'], 0, 0) },
        out540,
        KI_CAPTION_STYLES.tanne,
        {
          fontsAvailable: brand,
        }
      );
      await writeFile(file, ass);
      const filter = `ass=${file}:fontsdir=${fontsDir}`;
      const { stderr } = await run(ffmpegPath, [
        '-v',
        'warning',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=size=540x960:rate=30:duration=2',
        '-vf',
        filter,
        '-frames:v',
        '1',
        '-ss',
        '0.6',
        path.join(dir, 'f.png'),
      ]);
      expect(ass).toContain(brand ? 'Style: Default,GrueneType Neue,' : 'Style: Default,Raleway,');
      expect(stderr).not.toMatch(/fontselect: failed to find|Using default font|fallback/i);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
