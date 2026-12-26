import { type VideoAiEdl } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type StructuredValidation } from '../../ai/structuredParsing.js';
import { planContext, validationContext, type ProjectBasics } from '../projectContext.js';
import { type StoredVideoAiAnalysis, type StoredVideoAiVersion } from '../projectTypes.js';
import { compileTimeline } from '../projectTimeline.js';
import { ensureScenes } from '../scenes.js';
import { buildTimeline } from '../timeline.js';

import { RADWEG_DURATION, radwegWords } from './fixtures.js';

const aiObject = vi.fn();
vi.mock('../../ai/generate.js', () => ({ aiObject }));
const { buildRevisePrompt, reviseEdl } = await import('../reviseEdl.js');
const { REVISED_REASON } = await import('../history.js');

interface Call {
  lane: string;
  prompt: string;
  validate: (input: unknown, attempt: number, attempts: number) => StructuredValidation<unknown>;
}

const basics: ProjectBasics = {
  locale: 'de-DE',
  brief: {
    title: 'Radweg',
    topic: 'Radweg Sauerlacher Straße',
    format: '9:16',
    style: 'talking-head-ruhig',
    target: { minSeconds: 30, maxSeconds: 45 },
    person: { name: 'Annika Wolfsteiner', role: 'Stadträtin' },
  },
  inputs: [{ id: 'c1', mediaId: 'm-1', role: 'footage', title: 'Take 1' }],
};
const analysis: StoredVideoAiAnalysis = {
  clips: [
    {
      clipId: 'c1',
      role: 'footage',
      proxyMediaId: 'p',
      proxyShareToken: 'tok-c1',
      duration: RADWEG_DURATION,
      width: 1080,
      height: 1920,
      words: radwegWords(),
      detectors: {
        sceneCuts: [],
        quality: [],
      },
      cells: [],
    },
  ],
  assets: [],
};
const ctx = planContext(basics, analysis);
const current: StoredVideoAiVersion = {
  version: 1,
  edl: {
    version: 1,
    format: '9:16',
    segments: ['c1.s8', 'c1.s5', 'c1.s6', 'c1.s7', 'c1.s11'].map((unitId) => ({ unitId })),
    captions: { enabled: true, template: 'tanne' },
    overlays: [{ kind: 'bauchbinde', atUnit: 'c1.s5', durationSeconds: 4 }],
    music: null,
  },
  summary: 'Erster Schnitt',
  omitted: { 'c1.s9': 'Abgebrochener Satz' },
  rationale: null,
  createdAt: '2026-11-10T00:00:00.000Z',
};
const input = {
  current,
  timeline: buildTimeline({
    unitIds: current.edl.segments.map((s) => s.unitId),
    units: ctx.units,
    clipDurations: new Map([['c1', RADWEG_DURATION]]),
  }),
  ctx,
  validation: validationContext(basics, ctx, null),
  feedback: 'Den Satz bei 12 Sekunden raus, und ein Hook-Titel wäre gut.',
  times: [12],
  sceneId: null,
  locale: 'de-DE' as const,
};

beforeEach(() => {
  aiObject.mockReset();
});

describe('reviseEdl', () => {
  it('sends broken ops and a hook outside the cut back, then applies a clean answer', async () => {
    const turns: StructuredValidation<unknown>[] = [];
    aiObject.mockImplementation(async (call: Call) => {
      turns.push(
        call.validate(
          { ops: [{ kind: 'remove_segment' }], zusammenfassung: 'x', antwort: 'x' },
          1,
          3
        )
      );
      turns.push(
        call.validate(
          {
            ops: [{ kind: 'set_hook', unitId: 'c1.s9' }],
            zusammenfassung: 'x',
            antwort: 'x',
          },
          2,
          3
        )
      );
      const good = {
        ops: [
          { kind: 'remove_segment', unitId: 'c1.s7' },
          {
            kind: 'add_overlay',
            overlay: {
              kind: 'titel',
              preset: 'hook',
              text: 'Sicherer Schulweg',
              atUnit: 'c1.s8',
              durationSeconds: 3,
            },
          },
        ],
        zusammenfassung: 'Satz raus, Hook-Titel',
        antwort: 'Ich habe den Satz entfernt und einen Hook-Titel gesetzt.',
      };
      const checked = call.validate(good, 3, 3);
      return checked.ok ? { ok: true, data: checked.value } : { ok: false, error: checked.error };
    });

    const revision = await reviseEdl(input);

    expect(turns[0]).toEqual({ ok: false, error: expect.stringContaining('unitId') });
    expect(turns[1]).toEqual({ ok: false, error: 'c1.s9 ist nicht im Schnitt.' });
    expect(revision.edl.segments.map((s) => s.unitId)).toEqual([
      'c1.s8',
      'c1.s5',
      'c1.s6',
      'c1.s11',
    ]);
    expect(revision.omitted).toEqual({ 'c1.s9': 'Abgebrochener Satz', 'c1.s7': REVISED_REASON });
    expect(revision.summary).toBe('Satz raus, Hook-Titel');
    expect((aiObject.mock.calls[0][0] as Call).lane).toBe('video_ai');
  });

  it('refuses a round whose hook removal moves b-roll onto the opening', async () => {
    let turn: StructuredValidation<unknown> | null = null;
    aiObject.mockImplementation(async (call: Call) => {
      turn = call.validate(
        { ops: [{ kind: 'set_hook', unitId: null }], zusammenfassung: 'x', antwort: 'x' },
        1,
        1
      );
      return { ok: false, error: 'x' };
    });
    const withBroll = {
      ...input,
      current: {
        ...current,
        edl: {
          ...current.edl,
          overlays: [
            // On c1.s5; without the hook c1.s5 opens the video.
            {
              kind: 'broll' as const,
              clipId: 'c2',
              sourceStart: 0,
              atUnit: 'c1.s5',
              durationSeconds: 2,
            },
          ],
        },
      },
    };
    await expect(reviseEdl(withBroll)).rejects.toThrow();
    expect(turn).toEqual({
      ok: false,
      error: expect.stringContaining('Im Stück #0 (Hook) kein Vollbild und keine B-Roll.'),
    });
  });

  it('shows the plan, the omitted sentences and where the person pointed', () => {
    const prompt = buildRevisePrompt(input);
    expect(prompt).toMatch(/#0 c1\.s8 \[0\.0–/);
    expect(prompt).toContain('c1.s9 „');
    expect(prompt).toContain('– Abgebrochener Satz');
    expect(prompt).toMatch(/12\.0 s → #\d c1\.s\d+/);
    expect(prompt).toContain('[0] {"kind":"bauchbinde"');
  });
});

const answerWith =
  (ops: unknown[], attempts = 2) =>
  async (call: Call) => {
    const answer = { ops, zusammenfassung: 'Alles erledigt', antwort: 'Ich habe alles geändert.' };
    let checked = call.validate(answer, 1, attempts);
    for (let a = 2; !checked.ok && a <= attempts; a++) checked = call.validate(answer, a, attempts);
    return checked.ok ? { ok: true, data: checked.value } : { ok: false, error: checked.error };
  };

const word = ctx.units.get('c1.s5')!.words[0];
const servus = { kind: 'correct_caption', unitId: 'c1.s5', from: word.word, to: 'Servus' };

describe('partial success', () => {
  it('asks for a repair first, then keeps the valid ops and says what did not work', async () => {
    const turns: boolean[] = [];
    aiObject.mockImplementation(async (call: Call) => {
      const spy: Call = {
        ...call,
        validate: (raw, a, n) => {
          const result = call.validate(raw, a, n);
          turns.push(result.ok);
          return result;
        },
      };
      return answerWith([
        servus,
        { kind: 'set_hook_title', text: 'Gibt es nicht' },
        { kind: 'remove_segment' },
        { kind: 'remove_segment', unitId: 'c1.s7' },
      ])(spy);
    });

    const revision = await reviseEdl(input);

    expect(turns).toEqual([false, true]);
    expect(revision.changed).toBe(true);
    expect(revision.edl.captionFixes).toHaveLength(1);
    expect(revision.edl.segments.map((s) => s.unitId)).not.toContain('c1.s7');
    expect(revision.summary).toBe('Untertitel korrigiert, Satz entfernt');
    expect(revision.reply).not.toContain('alles geändert');
    expect(revision.reply).toContain('Untertitel korrigiert, Satz entfernt');
    expect(revision.reply).toContain('Hook-Titel');
    expect(revision.reply).toContain('Im Schnitt gibt es keinen Hook-Titel.');
    expect(revision.reply).not.toMatch(/c\d+\.s\d+/);
  });

  it('keeps ops that need each other whatever order they came in', async () => {
    aiObject.mockImplementation(
      answerWith([
        {
          kind: 'add_overlay',
          overlay: {
            kind: 'titel',
            preset: 'statement',
            text: 'Jetzt bauen',
            atUnit: 'c1.s9',
            durationSeconds: 2,
          },
        },
        { kind: 'set_hook_title', text: 'Gibt es nicht' },
        { kind: 'restore_unit', unitId: 'c1.s9' },
      ])
    );
    const revision = await reviseEdl(input);
    expect(revision.edl.segments.map((s) => s.unitId)).toContain('c1.s9');
    expect(revision.edl.overlays).toHaveLength(2);
  });

  it('fails as before when nothing valid remains', async () => {
    aiObject.mockImplementation(answerWith([{ kind: 'set_hook_title', text: 'X' }]));
    await expect(reviseEdl(input)).rejects.toThrow('Im Schnitt gibt es keinen Hook-Titel.');
  });
});

describe('a correction limited to one scene', () => {
  const UNITS = ['c1.s5', 'c1.s6', 'c1.s7', 'c1.s8', 'c1.s11'];
  const plan: VideoAiEdl = ensureScenes(
    {
      ...current.edl,
      segments: UNITS.map((unitId) => ({ unitId })),
      scenes: [
        { id: 's1', name: 'Schulweg', unitIds: UNITS.slice(0, 3) },
        { id: 's2', name: 'Forderung', unitIds: UNITS.slice(3) },
      ],
    },
    ctx.units.keys()
  );
  const scoped = {
    ...input,
    current: { ...current, edl: plan },
    timeline: buildTimeline({
      unitIds: UNITS,
      units: ctx.units,
      clipDurations: new Map([['c1', RADWEG_DURATION]]),
    }),
    feedback: 'Kürzer',
    times: [],
    sceneId: 's1',
  };
  const answer = (unitId: string) => ({
    ops: [{ kind: 'remove_segment', unitId }],
    zusammenfassung: 'Kürzer',
    antwort: 'Ein Satz ist raus.',
  });

  it('"Kürzer" sends a cut in another scene back and leaves that scene as it was', async () => {
    const turns: StructuredValidation<unknown>[] = [];
    aiObject.mockImplementation(async (call: Call) => {
      turns.push(call.validate(answer('c1.s11'), 1, 3));
      const second = call.validate(answer('c1.s7'), 2, 3);
      return second.ok ? { ok: true, data: second.value } : { ok: false, error: second.error };
    });
    const { edl } = await reviseEdl(scoped);
    expect(turns[0]).toEqual({ ok: false, error: expect.stringContaining('nur für die Szene s1') });
    expect(edl.segments.map((s) => s.unitId)).toEqual(['c1.s5', 'c1.s6', 'c1.s8', 'c1.s11']);
    expect(edl.scenes?.[1]).toEqual(plan.scenes?.[1]);
    expect(edl.overlays).toEqual(plan.overlays);
    expect(edl.captions).toEqual(plan.captions);
  });
});

describe('caption corrections for the model', () => {
  it('offers correct_caption instead of set_caption_text', async () => {
    aiObject.mockImplementation(answerWith([]));
    await reviseEdl(input);
    const { schema, system } = aiObject.mock.calls[0][0] as {
      schema: { properties: { ops: { items: { properties: { kind: { enum: string[] } } } } } };
      system: string;
    };
    const kinds = schema.properties.ops.items.properties.kind.enum;
    expect(kinds).toContain('correct_caption');
    expect(kinds).not.toContain('set_caption_text');
    expect(system).toContain('correct_caption');
  });

  it('shows the sentences as the captions read now', () => {
    const edl = {
      ...current.edl,
      captionFixes: [{ unitId: 'c1.s5', start: word.start, text: 'Servus' }],
    };
    const prompt = buildRevisePrompt({ ...input, current: { ...current, edl } });
    expect(prompt).toMatch(/c1\.s5 \[[^\]]*\] „Servus /);
  });
});

describe('compileTimeline', () => {
  it('puts caption corrections on the word and streams clips from the proxy', () => {
    const word = ctx.units.get('c1.s5')!.words[0];
    const fixed: StoredVideoAiVersion = {
      ...current,
      edl: {
        ...current.edl,
        captionFixes: [{ unitId: 'c1.s5', start: word.start, text: 'Servus' }],
      },
    };
    const timeline = compileTimeline(
      {
        ...basics,
        id: '00000000-0000-4000-8000-000000000001',
        user_id: 'u',
        slug_suffix: 's',
        title: 'Radweg',
        status: 'ready',
        error: null,
        warnings: [],
        analysis,
        versions: [fixed],
        current_version: 1,
        handed_off_at: null,
        highlights: null,
        parent_project_id: null,
        themes: null,
        created_at: new Date(),
        inputs: [...basics.inputs],
      },
      analysis,
      fixed,
      new Map()
    );
    expect(timeline.words.filter((w) => w.segmentIndex === 1)[0].text).toBe('Servus');
    expect(timeline.words.filter((w) => w.segmentIndex === 1)[0].unitId).toBe('c1.s5');
    expect(timeline.clips[0]).toMatchObject({ shareToken: 'tok-c1', width: 1080, height: 1920 });
    expect(timeline.person).toEqual({ name: 'Annika Wolfsteiner', role: 'Stadträtin' });
  });
});
