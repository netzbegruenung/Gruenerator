import { MAX_TASK_EXTRACTION_CHARS, TRANSCRIPT_SECTION_CHARS } from '@gruenerator/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type AiCall } from '../../ai/generate.js';

const aiText = vi.hoisted(() => vi.fn<(call: AiCall) => Promise<string>>());

const generateText = vi.hoisted(() => vi.fn());
vi.mock('ai', () => ({ generateText }));
vi.mock('../../ai/generate.js', () => ({ aiText }));
vi.mock('../../ai/providers.js', () => ({ getModel: vi.fn(), isProviderConfigured: () => true }));

const { extractTodoList, generateProtokoll, identifySpeakers } =
  await import('../protokollService.js');
const { readTranscript, splitTranscript } = await import('../transcriptReader.js');

const isReading = (call: AiCall) => call.prompt?.includes('<abschnitt>') ?? false;
const FILLER = 'Karin Albers: Das sehe ich genauso.\n\n';
const longText = (chars: number) => FILLER.repeat(Math.ceil(chars / FILLER.length));

/** One task per section, numbered in the order the sections are asked for. */
function answerSections() {
  let n = 0;
  aiText.mockImplementation((call) => {
    if (!isReading(call)) return Promise.resolve('# Sitzungsprotokoll\n\nTOP 1');
    n += 1;
    return Promise.resolve(
      `## Verlauf\n- Beitrag ${n}\n\n## Aufgaben\n### Thema ${n}\n- Aufgabe ${n} <b> (Jonas, Freitag)`
    );
  });
}

beforeEach(() => {
  aiText.mockReset();
  answerSections();
});

describe('splitTranscript', () => {
  it('keeps every word and stays below the section size', () => {
    const text = longText(50_000);
    const sections = splitTranscript(text);
    expect(sections.length).toBeGreaterThan(4);
    expect(sections.every((s) => s.length <= TRANSCRIPT_SECTION_CHARS)).toBe(true);
    expect(sections.join('')).toBe(text);
  });

  it('cuts a transcript without line breaks between sentences', () => {
    const text = 'Das ist ein Satz ohne Absatz. '.repeat(1000);
    const sections = splitTranscript(text);
    expect(sections.length).toBeGreaterThan(1);
    expect(sections.every((s) => s.startsWith('Das ist'))).toBe(true);
    expect(sections.join('')).toBe(text);
  });
});

describe('extractTodoList', () => {
  it('collects the tasks of every section in order', async () => {
    const text = longText(30_000);
    const result = await extractTodoList(text, 'Sitzung & Co');
    expect(aiText).toHaveBeenCalledTimes(splitTranscript(text).length);
    expect(result.content).toContain('<h1>Sitzung &amp; Co</h1>');
    expect(result.content).toContain(
      '<h2>Thema 1</h2>\n<ul>\n<li><input type="checkbox">Aufgabe 1 &lt;b&gt; (Jonas, Freitag)</li>'
    );
    expect(result.content.indexOf('Aufgabe 1 ')).toBeLessThan(result.content.indexOf('Aufgabe 3 '));
    expect(result.truncated).toBe(false);
  });

  it.each(['### Aufgaben', '## Aufgaben:', '## **Aufgaben**'])(
    'finds the tasks under "%s", whatever the list looks like',
    async (heading) => {
      aiText.mockResolvedValueOnce(`## Verlauf\n- Beitrag\n\n${heading}\n1. Eins\n• Zwei\n- Drei`);
      const { content } = await extractTodoList(FILLER);
      expect(content.match(/(?<=checkbox">)\w+/g)).toEqual(['Eins', 'Zwei', 'Drei']);
    }
  );

  it.each(['### Verlauf', '## Verlauf:', '## **Verlauf**'])(
    'keeps the heading "%s" out of the notes',
    async (heading) => {
      aiText.mockResolvedValueOnce(`${heading}\n- Beitrag\n\n## Aufgaben\n- Eins`);
      expect(await readTranscript(FILLER)).toEqual({ course: '- Beitrag', tasks: '- Eins' });
    }
  );

  it('fails as a whole when one section cannot be read', async () => {
    aiText.mockRejectedValueOnce(new Error('provider down'));
    await expect(extractTodoList(longText(30_000))).rejects.toThrow('provider down');
  });

  it('says so when a text is longer than it can read', async () => {
    const text = longText(MAX_TASK_EXTRACTION_CHARS + 1000);
    expect(await extractTodoList(text)).toMatchObject({
      truncated: true,
      coveredChars: MAX_TASK_EXTRACTION_CHARS,
      totalChars: text.length,
    });
  });
});

describe('generateProtokoll', () => {
  it('writes a short protocol from the transcript in one call', async () => {
    await generateProtokoll({ inputText: FILLER, protokollTyp: 'Sitzungsprotokoll' });
    expect(aiText).toHaveBeenCalledTimes(1);
    expect(aiText.mock.calls[0]![0].prompt).toContain(FILLER);
    expect(aiText.mock.calls[0]![0].timeoutMs).toBe(300_000);
  });

  it('writes a long protocol from the notes and appends every task', async () => {
    const text = longText(30_000);
    const content = await generateProtokoll({ inputText: text, protokollTyp: 'Sitzungsprotokoll' });
    const writing = aiText.mock.calls.map(([call]) => call).find((call) => !isReading(call))!;
    expect(writing.prompt).toContain('Beitrag 3');
    expect(writing.prompt).not.toContain(FILLER);
    expect(content).toContain('TOP 1');
    for (let n = 1; n <= splitTranscript(text).length; n++)
      expect(content).toContain(`- Aufgabe ${n} `);
  });

  it.each([FILLER, longText(30_000)])(
    'lets the own notes guide the protocol',
    async (inputText) => {
      const write = async (notes: string | null = null) => {
        aiText.mockClear();
        answerSections();
        await generateProtokoll({ inputText, protokollTyp: 'Sitzungsprotokoll', notes });
        return aiText.mock.calls.map(([call]) => call).find((call) => !isReading(call))!.prompt!;
      };
      const prompt = await write('Radweg an der Schulstraße');
      expect(prompt).toContain('<stichworte>\nRadweg an der Schulstraße\n</stichworte>');
      expect(prompt).toContain(
        'Stichworte zeigen, was wichtig war. Fakten kommen aus der Transkription.'
      );

      const without = await write();
      expect(without).not.toMatch(/stichworte/i);
      expect(await write('  \n')).toBe(without);
    }
  );

  it('notes in the protocol when the text was cut', async () => {
    const content = await generateProtokoll({
      inputText: longText(MAX_TASK_EXTRACTION_CHARS * 2),
      protokollTyp: 'Sitzungsprotokoll',
    });
    expect(content).toContain('nur die ersten 50 %');
  });
});

describe('identifySpeakers', () => {
  it('keeps only names that are text', async () => {
    generateText.mockResolvedValue({
      text: '{"speaker_0": "Mira", "speaker_1": {"name": "Jonas"}, "speaker_2": null}',
    });
    expect(await identifySpeakers('[speaker_0] a\n[speaker_1] b\n[speaker_2] c')).toEqual({
      speaker_0: 'Mira',
    });
  });
});
