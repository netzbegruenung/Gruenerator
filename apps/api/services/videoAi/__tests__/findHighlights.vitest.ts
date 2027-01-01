import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type StructuredValidation } from '../../ai/structuredParsing.js';
import { type TranscriptUnit } from '../transcriptUnits.js';

interface Call {
  system: string;
  prompt: string;
  validate: (input: unknown, attempt: number, attempts: number) => StructuredValidation<unknown>;
}

const aiObject = vi.fn();
vi.mock('../../ai/generate.js', () => ({ aiObject }));

const { buildWindows, findHighlights, formatUnitTime, unitLine } =
  await import('../highlights/findHighlights.js');

function makeUnits(n: number, textLength = 100): TranscriptUnit[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `c1.s${i + 1}`,
    clipId: 'c1',
    text: 'x'.repeat(textLength),
    start: i * 10,
    end: i * 10 + 9,
    words: [],
    pauseAfter: null,
  }));
}

const brief = {
  topic: null,
  format: '16:9' as const,
  target: null,
  hints: null,
  locale: 'de-DE' as const,
};

/** Runs the real validate over scripted answers, like aiObject's attempt loop. */
function scripted(...answers: unknown[]) {
  aiObject.mockImplementation(async (call: Call) => {
    let last: StructuredValidation<unknown> = { ok: false, error: 'no answer' };
    for (const [i, answer] of answers.entries()) {
      last = call.validate(answer, i + 1, answers.length);
      if (last.ok) break;
    }
    return last.ok ? { ok: true, data: last.value } : { ok: false, error: last.error };
  });
}

const clip = (fromUnit: string, toUnit: string, score = 0.8) => ({
  fromUnit,
  toUnit,
  titel: 'Radwege in der Stadt',
  grund: 'Vollständiges Argument.',
  score,
});

beforeEach(() => {
  aiObject.mockReset();
});

describe('formatUnitTime', () => {
  it('uses mm:ss below an hour and h:mm:ss from one hour', () => {
    expect(formatUnitTime(75)).toBe('01:15');
    expect(formatUnitTime(3600)).toBe('1:00:00');
    expect(formatUnitTime(3725)).toBe('1:02:05');
  });
});

describe('buildWindows', () => {
  it('keeps short transcripts in one window', () => {
    expect(buildWindows(makeUnits(5))).toHaveLength(1);
  });

  it('respects the character limit, overlaps by ~15 % and loses no unit', () => {
    const units = makeUnits(400);
    const windows = buildWindows(units);
    expect(windows.length).toBeGreaterThan(1);

    const covered = new Set<number>();
    windows.forEach((w, i) => {
      expect(w.text.length).toBeLessThanOrEqual(12_000);
      for (let k = w.from; k < w.to; k++) covered.add(k);
      if (i > 0) {
        const prev = windows[i - 1];
        expect(w.from).toBeGreaterThan(prev.from);
        expect(w.from).toBeLessThan(prev.to);
        const overlapChars = units
          .slice(w.from, prev.to)
          .reduce((n, u) => n + unitLine(u).length + 1, 0);
        expect(overlapChars).toBeGreaterThanOrEqual(prev.text.length * 0.15);
      }
    });
    expect(covered.size).toBe(units.length);
  });

  it('gives a single oversized line its own window and still terminates', () => {
    const units = makeUnits(3, 13_000);
    const windows = buildWindows(units);
    expect(windows.map((w) => [w.from, w.to])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
  });
});

describe('findHighlights', () => {
  const units = makeUnits(10);

  it('collapses the same range from overlapping windows to the higher score', async () => {
    const big = makeUnits(400);
    aiObject
      .mockImplementationOnce(async (c: Call) => {
        const v = c.validate(
          { clips: [clip('c1.s100', 'c1.s105', 0.4), clip('c1.s1', 'c1.s3')] },
          1,
          2
        );
        return { ok: true, data: (v as { value: unknown }).value };
      })
      .mockImplementation(async (c: Call) => {
        const v = c.validate({ clips: [clip('c1.s100', 'c1.s105', 0.9)] }, 1, 2);
        return { ok: true, data: (v as { value: unknown }).value };
      });

    const result = await findHighlights({ units: big, brief, locale: 'de-DE' });
    const shared = result.filter((c) => c.fromUnit === 'c1.s100');
    expect(shared).toHaveLength(1);
    expect(shared[0].score).toBe(0.9);
    expect(result.some((c) => c.fromUnit === 'c1.s1')).toBe(true);
  });

  it('sends unknown ids back once, then returns the repaired answer', async () => {
    const seen: StructuredValidation<unknown>[] = [];
    aiObject.mockImplementation(async (call: Call) => {
      seen.push(call.validate({ clips: [clip('c9.s1', 'c1.s3')] }, 1, 2));
      const second = call.validate({ clips: [clip('c1.s2', 'c1.s3')] }, 2, 2);
      return second.ok ? { ok: true, data: second.value } : { ok: false, error: second.error };
    });

    const result = await findHighlights({ units, brief, locale: 'de-DE' });
    expect(seen[0]).toEqual({ ok: false, error: expect.stringContaining('c9.s1') });
    expect(result).toEqual([expect.objectContaining({ fromUnit: 'c1.s2', toUnit: 'c1.s3' })]);
  });

  it('drops a fromUnit after toUnit after the repair, keeping the other items', async () => {
    const bad = clip('c1.s5', 'c1.s2');
    scripted({ clips: [bad, clip('c1.s1', 'c1.s2')] }, { clips: [bad, clip('c1.s1', 'c1.s2')] });
    const result = await findHighlights({ units, brief, locale: 'de-DE' });
    expect(result.map((c) => `${c.fromUnit}>${c.toUnit}`)).toEqual(['c1.s1>c1.s2']);
  });

  it('drops titles over 80 characters', async () => {
    const long = { ...clip('c1.s1', 'c1.s2'), titel: 'x'.repeat(81) };
    scripted({ clips: [long] }, { clips: [long] });
    expect(await findHighlights({ units, brief, locale: 'de-DE' })).toEqual([]);
  });

  it('keeps the ratings and leaves broken ones empty without a repair turn', async () => {
    const bewertung = { einstieg: 'stark', aussage: 'mittel', verstaendlich: 'schwach' };
    const seen: StructuredValidation<unknown>[] = [];
    aiObject.mockImplementation(async (call: Call) => {
      const first = call.validate(
        {
          clips: [
            { ...clip('c1.s1', 'c1.s2'), bewertung },
            { ...clip('c1.s3', 'c1.s4'), bewertung: { einstieg: 'super' } },
            clip('c1.s5', 'c1.s6'),
          ],
        },
        1,
        2
      );
      seen.push(first);
      return first.ok ? { ok: true, data: first.value } : { ok: false, error: first.error };
    });
    const result = await findHighlights({ units, brief, locale: 'de-DE' });
    expect(seen[0]?.ok).toBe(true);
    expect(result.map((c) => c.bewertung)).toEqual([bewertung, null, null]);
  });

  it('sends a clickbait title back for repair and keeps the sober one', async () => {
    const seen: StructuredValidation<unknown>[] = [];
    aiObject.mockImplementation(async (call: Call) => {
      seen.push(
        call.validate(
          { clips: [{ ...clip('c1.s1', 'c1.s2'), titel: 'Schock: Radweg gestrichen' }] },
          1,
          2
        )
      );
      const second = call.validate({ clips: [clip('c1.s1', 'c1.s2')] }, 2, 2);
      return second.ok ? { ok: true, data: second.value } : { ok: false, error: second.error };
    });
    const result = await findHighlights({ units, brief, locale: 'de-DE' });
    expect(seen[0]).toEqual({ ok: false, error: expect.stringContaining('reißerisch') });
    expect(result.map((c) => c.titel)).toEqual(['Radwege in der Stadt']);
  });

  it('caps each provider at 60 s so the last one in the chain still gets time', async () => {
    scripted({ clips: [] });
    await findHighlights({ units, brief, locale: 'de-DE' });
    expect(aiObject.mock.calls[0][0]).toMatchObject({ timeoutMs: 180_000, maxAttemptMs: 60_000 });
  });

  it('puts the duration profile of the whole recording into the prompt', async () => {
    const at = (end: number): TranscriptUnit[] => [{ ...makeUnits(1)[0], start: 0, end }];
    const cases: [number, string][] = [
      [300, 'mindestens 10 Sekunden, Ziel 30 bis 90 Sekunden, höchstens 150 Sekunden'],
      [750, 'mindestens 45 Sekunden, Ziel 60 bis 180 Sekunden, höchstens 240 Sekunden'],
      [3 * 3600, 'mindestens 90 Sekunden, Ziel 120 bis 240 Sekunden, höchstens 240 Sekunden'],
    ];
    for (const [end, expected] of cases) {
      aiObject.mockReset();
      scripted({ clips: [] });
      await findHighlights({ units: at(end), brief, locale: 'de-DE' });
      expect((aiObject.mock.calls[0][0] as Call).prompt).toContain(`Clip-Länge: ${expected}`);
    }
  });

  it('puts the Austria block into the system prompt only for de-AT', async () => {
    scripted({ clips: [] });
    await findHighlights({ units, brief, locale: 'de-AT' });
    expect((aiObject.mock.calls[0][0] as Call).system).toContain('## LÄNDERKONTEXT: ÖSTERREICH');

    aiObject.mockReset();
    scripted({ clips: [] });
    await findHighlights({ units, brief, locale: 'de-DE' });
    expect((aiObject.mock.calls[0][0] as Call).system).not.toContain('LÄNDERKONTEXT');
  });

  it('continues after one failed window and throws when all fail', async () => {
    const big = makeUnits(400);
    aiObject
      .mockResolvedValueOnce({ ok: false, error: 'boom' })
      .mockImplementation(async (c: Call) => {
        const v = c.validate({ clips: [clip('c1.s200', 'c1.s201')] }, 1, 2);
        return { ok: true, data: (v as { value: unknown }).value };
      });
    const result = await findHighlights({ units: big, brief, locale: 'de-DE' });
    expect(result.length).toBeGreaterThan(0);

    aiObject.mockReset();
    aiObject.mockResolvedValue({ ok: false, error: 'boom' });
    await expect(findHighlights({ units, brief, locale: 'de-DE' })).rejects.toThrow('boom');
  });
});
