import { MEETING_TASKS_MAX } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type AiObjectCall } from '../../ai/generate.js';

const aiObject = vi.hoisted(() => vi.fn());
vi.mock('../../ai/generate.js', () => ({ aiObject, aiText: vi.fn() }));

const { readMeeting, splitTranscript } = await import('../transcriptReader.js');
const { AI_LANES } = await import('../../ai/lanes.js');
const { TRANSCRIPTION_CHAIN } = await import('../../transcription/providerPolicy.js');

type Call = AiObjectCall<unknown>;
const isSection = (call: Call) => call.prompt?.includes('<abschnitt>') ?? false;
const text = 'Karin Albers: Das sehe ich genauso.\n\n'.repeat(450);

/** Answers like the model would: through the call's own validator. */
function answer(section: (n: number) => unknown, total: unknown = overall) {
  let n = 0;
  aiObject.mockImplementation((call: Call) => {
    const checked = call.validate(isSection(call) ? section(++n) : total, 1, 1);
    return Promise.resolve(
      checked.ok ? { ok: true, data: checked.value } : { ok: false, error: checked.error }
    );
  });
}
const overall = {
  titel: 'Fraktion',
  zusammenfassung: 'Es ging um den Haushalt.',
  themen: ['Haushalt'],
};
const section = (over: object) => ({
  verlauf: '- Beitrag',
  beschluesse: [],
  aufgaben: [],
  ...over,
});

beforeEach(() => {
  aiObject.mockReset();
});

describe('readMeeting', () => {
  it('marks every call as confidential, so rejected answers stay out of the log', async () => {
    answer(() => section({}));
    await readMeeting(text);
    expect(aiObject.mock.calls.length).toBeGreaterThan(1);
    for (const [call] of aiObject.mock.calls) expect(call.isConfidential).toBe(true);
  });

  it('collects decisions and tasks of every section in order', async () => {
    expect(splitTranscript(text)).toHaveLength(2);
    answer((n) =>
      section({
        verlauf: `- Verlauf ${n}`,
        beschluesse: [`Beschluss ${n}`],
        aufgaben: [{ text: `Aufgabe ${n}`, person: 'Jonas' }],
      })
    );
    const result = await readMeeting(text);
    expect(result.decisions).toEqual([{ text: 'Beschluss 1' }, { text: 'Beschluss 2' }]);
    expect(result.tasks.map((t) => t.text)).toEqual(['Aufgabe 1', 'Aufgabe 2']);
    expect(result).toMatchObject({
      title: 'Fraktion',
      summary: 'Es ging um den Haushalt.',
      topics: ['Haushalt'],
    });
    const last = aiObject.mock.calls.at(-1)?.[0] as Call;
    expect(last.prompt).toContain('Verlauf 1');
    expect(last.prompt).toContain('Verlauf 2');
  });

  it('lists a task repeated in two sections once', async () => {
    answer(() =>
      section({
        beschluesse: ['Antrag angenommen'],
        aufgaben: [
          { text: 'Raum buchen', person: 'Mira' },
          { text: 'Raum buchen', person: 'Jonas' },
        ],
      })
    );
    const { tasks, decisions } = await readMeeting(text);
    expect(tasks.map((t) => t.person)).toEqual(['Mira', 'Jonas']);
    expect(decisions).toHaveLength(1);
  });

  it('turns an empty or missing person into null and drops empty tasks', async () => {
    answer(() =>
      section({
        aufgaben: [{ text: 'A', person: ' ' }, { text: 'B' }, { text: ' ', person: 'Mira' }],
      })
    );
    expect((await readMeeting('kurz')).tasks).toEqual([
      { text: 'A', person: null },
      { text: 'B', person: null },
    ]);
  });

  it('stops at what one board export can write', async () => {
    answer(() =>
      section({
        aufgaben: Array.from({ length: 130 }, (_, i) => ({ text: `A${i}`, person: null })),
      })
    );
    expect((await readMeeting('kurz')).tasks).toHaveLength(MEETING_TASKS_MAX);
  });

  it('fails as a whole when one section cannot be read', async () => {
    answer((n) => (n === 2 ? 'kein Objekt' : section({})));
    await expect(readMeeting(text)).rejects.toThrow();
  });
});

it('keeps every provider that reads a meeting in the EU', () => {
  const EU = ['melious', 'cortecs', 'mistral', 'greenpt'];
  const lane = AI_LANES.protokoll;
  const providers = [lane.provider, ...(lane.fallback ?? []).map((f) => f.provider)];
  expect(providers.length).toBeGreaterThan(1);
  for (const provider of providers) expect(EU).toContain(provider);
  // Voxtral is Mistral's own model on Mistral's API.
  for (const provider of TRANSCRIPTION_CHAIN) expect(['voxtral', 'greenpt']).toContain(provider);
});
