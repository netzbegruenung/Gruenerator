/**
 * A correction round with Gemma: the person's words (and the preview times
 * they pointed at) become ops on the current plan. Ops, not a new plan, so
 * nothing the person did not mention drifts. The result passes applyOps and
 * the same validation as the first cut; a violation goes back as the repair
 * turn. Length is not enforced here — in a correction the person decides.
 */
import {
  VIDEO_AI_PERSON_ONLY_OPS,
  videoAiOpSchema,
  type VideoAiEdl,
  type VideoAiOp,
} from '@gruenerator/contracts';
import { z } from 'zod';

import { aiObject } from '../ai/generate.js';

import { applyOps, summarizeOps, type OpsResult } from './applyOps.js';
import { captionText } from './captionMatch.js';
import { checkDesign } from './decideDesign.js';
import { pinOverlayIds, REVISED_REASON } from './history.js';
import { type PlanContext } from './projectContext.js';
import { type StoredVideoAiVersion } from './projectTypes.js';
import { videoAiPrompt } from './prompts.js';
import { sceneOf } from './scenes.js';
import { outsideScope } from './sceneScope.js';
import { outputToSource, type Timeline } from './timeline.js';
import { validateEdl, type ValidationContext } from './validateEdl.js';

export interface ReviseInput {
  current: StoredVideoAiVersion;
  /** The current plan compiled; segment times and texts for the prompt. */
  timeline: Timeline;
  ctx: PlanContext;
  validation: ValidationContext;
  feedback: string;
  times: readonly number[];
  /** Only this scene may change; null = the whole reel. */
  sceneId: string | null;
  locale: 'de-DE' | 'de-AT';
}

export interface Revision {
  edl: VideoAiEdl;
  omitted: Record<string, string>;
  summary: string;
  reply: string;
  /** What was applied, overlays by id; empty when nothing changed. */
  ops: VideoAiOp[];
  /** False when the round found nothing to change; then no version is stored. */
  changed: boolean;
}

const answerSchema = z.object({
  ops: z.array(z.unknown()).max(20),
  zusammenfassung: z.string().min(1),
  antwort: z.string().min(1),
});
type Answer = z.infer<typeof answerSchema>;

/**
 * Word times it does not have, and moves it may not make: a sentence in another
 * place can change what was meant, so only the person moves.
 */
const NOT_FOR_THE_MODEL: ReadonlySet<VideoAiOp['kind']> = new Set([
  'set_caption_text',
  ...VIDEO_AI_PERSON_ONLY_OPS,
]);

/** Loose on purpose: the strict op shapes live in `validate`. */
const TOOL_SCHEMA = {
  type: 'object',
  properties: {
    ops: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: videoAiOpSchema.options
              .map((o) => o.shape.kind.value)
              .filter((kind) => !NOT_FOR_THE_MODEL.has(kind)),
          },
          unitId: { type: 'string', description: 'Satz-ID wie c1.s12' },
          withUnitId: { type: 'string', description: 'swap_take: der andere Anlauf' },
          framing: { type: 'string', enum: ['links', 'mitte', 'rechts'] },
          zoom: { type: 'string', enum: ['normal', 'nah'] },
          index: { type: 'integer', description: 'Nummer der Einblendung' },
          text: { type: 'string', description: 'set_hook_title: der neue Text des Hook-Titels' },
          from: {
            type: 'string',
            description: 'correct_caption: die Wörter, wie sie jetzt im Satz stehen',
          },
          to: { type: 'string', description: 'correct_caption: was dort stehen soll' },
          overlay: {
            type: 'object',
            description:
              'add_overlay: die vollständige Einblendung wie in der Liste, mit "kind". ' +
              'update_overlay: nur die Felder, die sich ändern.',
            properties: {
              kind: { type: 'string', enum: ['titel', 'bauchbinde', 'asset', 'broll', 'logo'] },
              preset: { type: 'string', enum: ['hook', 'statement'] },
              text: { type: 'string' },
              atUnit: { type: 'string', description: 'Satz-ID, bei der die Einblendung beginnt' },
              durationSeconds: { type: 'number' },
              assetId: { type: 'string' },
              layout: { type: 'string', enum: ['vollbild', 'bild-im-bild', 'sticker'] },
              clipId: { type: 'string' },
              sourceStart: { type: 'number' },
              placement: { type: 'string', enum: ['ecke', 'abspann'] },
            },
          },
          sceneId: { type: 'string', description: 'set_scene_enabled: Szenen-ID wie s2' },
          mode: { type: 'string', enum: ['immer', 'ende', 'aus'], description: 'set_logo' },
          enabled: { type: 'boolean' },
          template: { type: 'string' },
          music: {
            type: 'object',
            description: 'set_music: {assetId, volume}; weglassen, um die Musik zu entfernen',
            properties: { assetId: { type: 'string' }, volume: { type: 'string' } },
          },
        },
        required: ['kind'],
      },
    },
    zusammenfassung: { type: 'string' },
    antwort: { type: 'string' },
  },
  required: ['ops', 'zusammenfassung', 'antwort'],
};

export function buildRevisePrompt(input: ReviseInput): string {
  const { current, timeline, ctx } = input;
  const edl = current.edl;
  const shown = (unitId: string): string => {
    const unit = ctx.units.get(unitId);
    return unit ? captionText(unit, edl.captionFixes ?? []) : '';
  };
  const lines = [`# Aktueller Schnitt (${timeline.duration.toFixed(1)} s)`];
  const scenes = edl.scenes ?? [];
  let sceneId: string | null = null;
  edl.segments.forEach((s, i) => {
    const scene = sceneOf(scenes, s.unitId);
    if (scene && scene.id !== sceneId) {
      sceneId = scene.id;
      lines.push(`## Szene ${scene.id} „${scene.name}“`);
    }
    const pieces = timeline.pieces.filter((p) => p.segmentIndex === i);
    const from = pieces[0]?.outStart ?? 0;
    const to = pieces.at(-1)?.outEnd ?? from;
    lines.push(
      `#${i} ${s.unitId} [${from.toFixed(1)}–${to.toFixed(1)} s] „${shown(s.unitId)}“` +
        ` (Ausschnitt ${s.framing ?? 'mitte'}, Zoom ${s.zoom ?? 'normal'})`
    );
  });

  lines.push('', '# Einblendungen');
  if (edl.overlays.length === 0) lines.push('Keine.');
  edl.overlays.forEach(({ id: _id, ...o }, i) => lines.push(`[${i}] ${JSON.stringify(o)}`));
  lines.push(
    `Untertitel: ${edl.captions.enabled ? (edl.captions.template ?? 'tanne') : 'aus'}`,
    `Musik: ${edl.music ? `${edl.music.assetId} (${edl.music.volume})` : 'keine'}`
  );

  lines.push('', '# Rausgeschnitten');
  const omitted = Object.entries(current.omitted);
  if (omitted.length === 0) lines.push('Nichts.');
  for (const [id, reason] of omitted) {
    const scene = sceneOf(scenes, id);
    lines.push(`${id}${scene ? ` (Szene ${scene.id})` : ''} „${shown(id)}“ – ${reason}`);
  }
  if (ctx.cutInput.takes.length > 0) {
    lines.push('', '# Anläufe derselben Aussage');
    for (const t of ctx.cutInput.takes) lines.push(t.unitIds.join(', '));
  }

  lines.push('', '# Material');
  const material = [
    ...ctx.designBase.assets.map(
      (a) =>
        `${a.id}: ${a.kind === 'audio' ? 'Musik' : a.kind === 'logo' ? 'Logo' : 'Bild'} „${a.label}“` +
        (a.description ? ` – ${a.description}` : '')
    ),
    ...ctx.designBase.clips
      .filter((c) => c.role === 'broll')
      .map(
        (c) => `${c.id}: B-Roll, ${c.duration.toFixed(1)} s – ${c.summary || 'ohne Beschreibung'}`
      ),
  ];
  lines.push(...(material.length > 0 ? material : ['Keins.']));

  if (input.times.length > 0) {
    lines.push('', '# Die Person zeigt auf');
    for (const t of input.times) {
      const hit = outputToSource(timeline, t);
      lines.push(
        hit
          ? `${t.toFixed(1)} s → #${hit.piece.segmentIndex} ${hit.piece.unitId} „${shown(hit.piece.unitId)}“`
          : `${t.toFixed(1)} s → hinter dem Ende`
      );
    }
  }
  const scope = scenes.find((s) => s.id === input.sceneId);
  if (scope) {
    lines.push(
      '',
      '# Bereich',
      `Der Wunsch gilt nur für die Szene ${scope.id} „${scope.name}“. Ändere nichts außerhalb: ` +
        'nur Sätze dieser Szene und Einblendungen, die an ihnen hängen; kein Hook, keine ' +
        'Vorlage, kein Logo, keine Musik.'
    );
  }
  lines.push('', '# Wunsch', input.feedback);
  return lines.join('\n');
}

function systemPrompt(locale: ReviseInput['locale']): string {
  const prompt = videoAiPrompt('korrektur.md');
  if (locale !== 'de-AT') return prompt;
  return `${prompt}\n## LÄNDERKONTEXT: ÖSTERREICH\n\nDie Person schreibt österreichisches Deutsch; antworte ebenso.\n`;
}

/**
 * The tool schema offers no `null` type (Melious refused `type: [..., 'null']`
 * as malformed, 10.11.2026), so "no hook" and "no music" arrive as a
 * missing field.
 */
function withNullDefaults(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return raw;
  const op = raw as Record<string, unknown>;
  if (op.kind === 'set_hook' && (op.unitId === undefined || op.unitId === '')) {
    return { ...op, unitId: null };
  }
  if (op.kind === 'set_music' && op.music === undefined) return { ...op, music: null };
  return op;
}

type Checked = { ok: true; revision: Revision } | { ok: false; error: string };

type Applied = Extract<OpsResult, { ok: true }>;

/** The ops on the current plan, held to the same rules as the first cut. */
function applyChecked(ops: readonly VideoAiOp[], input: ReviseInput): OpsResult {
  const forbidden = ops.find((op) => NOT_FOR_THE_MODEL.has(op.kind));
  if (forbidden) return { ok: false, error: `${forbidden.kind} geht in der Korrektur nicht.` };
  const applied = applyOps(input.current.edl, ops, {
    units: input.ctx.units,
    omitted: input.current.omitted,
    removedReason: REVISED_REASON,
  });
  if (!applied.ok) return applied;
  const v = validateEdl(applied.edl, input.validation, { baseline: input.current.edl });
  const outside = input.sceneId
    ? outsideScope(input.current.edl, applied.edl, input.sceneId, input.ctx.units.keys())
    : null;
  const problems = [
    ...(outside ? [outside] : []),
    ...checkDesign(applied.edl, input.ctx.designBase),
    ...(v.ok ? [] : v.errors),
  ];
  return problems.length > 0 ? { ok: false, error: problems.join('\n') } : applied;
}

/**
 * The largest set of ops that passes, grown one op at a time in their given
 * order. Repeated until nothing more fits: an op may need a later one (a title
 * on a sentence the round restores).
 */
function validSubset(
  ops: readonly VideoAiOp[],
  input: ReviseInput
): { accepted: VideoAiOp[]; applied: Applied | null; dropped: { op: VideoAiOp; error: string }[] } {
  const taken = new Set<number>();
  const errors = new Map<number, string>();
  let applied: Applied | null = null;
  let grew = true;
  while (grew) {
    grew = false;
    ops.forEach((_, i) => {
      if (taken.has(i)) return;
      const result = applyChecked(
        ops.filter((_, j) => j === i || taken.has(j)),
        input
      );
      if (result.ok) {
        taken.add(i);
        applied = result;
        grew = true;
      } else errors.set(i, result.error);
    });
  }
  return {
    accepted: ops.filter((_, i) => taken.has(i)),
    applied,
    dropped: ops.flatMap((op, i) =>
      taken.has(i) ? [] : [{ op, error: errors.get(i) ?? 'Das ging nicht.' }]
    ),
  };
}

/** What a dropped op wanted, for the reply. */
function wish(op: VideoAiOp): string {
  if (op.kind === 'correct_caption') return `Untertitel „${op.from}“ → „${op.to}“`;
  if (op.kind === 'set_hook_title') return `Hook-Titel „${op.text}“`;
  return summarizeOps([op]);
}

/** Errors are written for the model; the person gets no ids or list numbers. */
function forPerson(error: string, input: ReviseInput): string {
  return error
    .replace(/(?:Overlay|Einblendung) \d+(?: \([a-z]+\))?: /g, '')
    .replace(/\bc\d+\.s\d+\b/g, (id) => {
      const text = input.ctx.units.get(id)?.text;
      return text ? `„${text.length > 40 ? `${text.slice(0, 40)}…` : text}“` : 'der Satz';
    })
    .replace(/\s*\n\s*/g, ' ');
}

/**
 * `partial` is the last model attempt: what still does not work then is left
 * out, and the reply is written here, so it claims nothing that was dropped.
 */
function checkRevision(answer: Answer, input: ReviseInput, partial: boolean): Checked {
  const parsedOps: VideoAiOp[] = [];
  const errors: string[] = [];
  answer.ops.forEach((raw, i) => {
    const parsed = videoAiOpSchema.safeParse(withNullDefaults(raw));
    if (parsed.success) parsedOps.push(parsed.data);
    else
      errors.push(
        `Änderung ${i + 1} (${JSON.stringify(raw)}): ` +
          parsed.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; ') +
          (parsed.error.issues.some((x) => x.path[0] === 'overlay')
            ? '. Gib die Einblendung vollständig an, mit "kind" und allen Feldern wie in der Liste.'
            : '')
      );
  });

  const ops = pinOverlayIds(input.current.edl, parsedOps);
  const all = errors.length === 0 ? applyChecked(ops, input) : null;
  if (all?.ok) {
    return {
      ok: true,
      revision: {
        edl: all.edl,
        omitted: all.omitted,
        summary: answer.zusammenfassung.trim().slice(0, 80),
        reply: answer.antwort.trim(),
        ops,
        changed: ops.length > 0,
      },
    };
  }
  const failure = all ? all.error : errors.join('\n');
  if (!partial) return { ok: false, error: failure };

  const { accepted, applied, dropped } = validSubset(ops, input);
  if (!applied) return { ok: false, error: failure };
  const summary = summarizeOps(accepted);
  const missed = dropped.map((d) => `${wish(d.op)}: ${forPerson(d.error, input)}`);
  if (errors.length > 0) missed.push('Eine Änderung war unvollständig.');
  return {
    ok: true,
    revision: {
      edl: applied.edl,
      omitted: applied.omitted,
      summary,
      reply: `Ich konnte nur einen Teil umsetzen. Erledigt: ${summary}. Nicht gegangen – ${missed.join(' ')}`,
      ops: accepted,
      changed: true,
    },
  };
}

export async function reviseEdl(input: ReviseInput): Promise<Revision> {
  const result = await aiObject<Revision>({
    lane: 'video_ai',
    system: systemPrompt(input.locale),
    prompt: buildRevisePrompt(input),
    toolName: 'schnitt_aendern',
    toolDescription: 'Ändert den bestehenden Schnitt so wenig wie möglich.',
    schema: TOOL_SCHEMA,
    reasoning: 'medium',
    temperature: 0.2,
    maxOutputTokens: 8000,
    timeoutMs: 90_000,
    label: 'video_ai_revise',
    validate: (raw, attempt, attempts) => {
      const parsed = answerSchema.safeParse(raw);
      if (!parsed.success) return { ok: false, error: parsed.error.message };
      const checked = checkRevision(parsed.data, input, attempt >= attempts);
      return checked.ok ? { ok: true, value: checked.revision } : checked;
    },
  });
  if (!result.ok) throw result.cause ?? new Error(result.error);
  return result.data;
}
