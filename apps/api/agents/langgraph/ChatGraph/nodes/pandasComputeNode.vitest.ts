import { describe, expect, it, vi } from 'vitest';

const executeProvider = vi.fn();
vi.mock('../../../../services/ai/execution/index.js', () => ({
  executeProvider: (...args: unknown[]) => executeProvider(...args),
}));

const { pandasComputeNode, parseCodegenResponse, truncateTableContext } =
  await import('./pandasComputeNode.js');

import type { ChatGraphState } from '../types.js';

/** The request envelope of call `i`. */
function requestAt(i: number) {
  return (executeProvider.mock.calls[i] as [string, string, Record<string, any>])[2];
}

vi.mock('../../../../utils/logger.js', () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

// The real module drags in OCRService/env config — irrelevant for this unit.
vi.mock('../../../../routes/chat/services/attachmentProcessingService.js', () => ({
  isTabularAttachment: (name: string) =>
    name.endsWith('.csv') || name.endsWith('.xlsx') || name.endsWith('.xls'),
}));

function makeState(llmContent: string, overrides: Partial<ChatGraphState> = {}): ChatGraphState {
  executeProvider.mockReset();
  executeProvider.mockResolvedValue({ content: llmContent, success: true, stop_reason: 'stop' });
  return {
    messages: [{ role: 'user', content: 'wie hoch ist der gesamtgewinn?' }],
    searchQuery: null,
    threadAttachments: [
      {
        id: 'a1',
        name: 'umsatz.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        isImage: false,
        extractedText: 'Region | Umsatz | Gewinn\nNord | 100 | 20',
        documentId: null,
        summary: null,
        createdAt: new Date(),
      },
    ],
    attachmentContext: null,

    ...overrides,
  } as unknown as ChatGraphState;
}

describe('parseCodegenResponse', () => {
  it('parses the JSON-mode shape', () => {
    expect(parseCodegenResponse('{"related": true, "code": "print(1)"}')).toEqual({
      related: true,
      code: 'print(1)',
    });
  });

  it('parses the unrelated JSON shape', () => {
    expect(parseCodegenResponse('{"related": false, "code": ""}')).toEqual({
      related: false,
      code: '',
    });
  });

  it('parses JSON wrapped in a markdown fence', () => {
    expect(parseCodegenResponse('```json\n{"related": true, "code": "print(2)"}\n```')).toEqual({
      related: true,
      code: 'print(2)',
    });
  });

  it('falls back to raw code when the provider dropped JSON mode', () => {
    expect(parseCodegenResponse('print("Gesamtgewinn:", df["Gewinn"].sum())')).toEqual({
      related: true,
      code: 'print("Gesamtgewinn:", df["Gewinn"].sum())',
    });
    expect(parseCodegenResponse('```python\nprint(3)\n```')).toEqual({
      related: true,
      code: 'print(3)',
    });
  });

  it('recognizes the raw UNRELATED sentinel in fallback mode', () => {
    expect(parseCodegenResponse('UNRELATED')).toEqual({ related: false, code: '' });
  });
});

describe('truncateTableContext', () => {
  it('returns short table text unchanged', () => {
    const text = 'Region | Umsatz\nNord | 100\nGESAMT | 100';
    expect(truncateTableContext(text)).toBe(text);
  });

  it('keeps head AND tail of oversized tables (GESAMT rows live at the end)', () => {
    const rows = Array.from({ length: 800 }, (_, i) => `Zeile${i} | ${i * 10}`);
    rows.push('GESAMT | 999999');
    const text = rows.join('\n');
    const cut = truncateTableContext(text);

    expect(cut.length).toBeLessThan(text.length);
    expect(cut).toContain('Zeile0 | 0');
    // The load-bearing end of the table survives the cut.
    expect(cut).toContain('GESAMT | 999999');
    // Cut on line boundaries: the marker sits between complete lines.
    expect(cut).toContain('\n... [Tabelle gekürzt] ...\n');
  });
});

describe('pandasComputeNode', () => {
  it('returns generated code and asks the LLM with the raw user question + table context', async () => {
    const state = makeState('{"related": true, "code": "print(\\"Gesamtgewinn:\\", 42)"}');
    const { pythonCode } = await pandasComputeNode(state);
    expect(pythonCode).toBe('print("Gesamtgewinn:", 42)');

    const call = requestAt(0);
    expect(call.messages[0].content).toContain('wie hoch ist der gesamtgewinn?');
    expect(call.messages[0].content).toContain('Region | Umsatz | Gewinn');
    expect(call.options.response_format).toEqual({ type: 'json_object' });
  });

  it('prefers the raw last user message over a rewritten searchQuery', async () => {
    const state = makeState('{"related": true, "code": "print(1)"}', {
      searchQuery: 'Grüne Umsatzentwicklung Landesverband Bericht',
    } as Partial<ChatGraphState>);
    await pandasComputeNode(state);
    const call = requestAt(0);
    expect(call.messages[0].content).toContain('wie hoch ist der gesamtgewinn?');
    expect(call.messages[0].content).not.toContain('Landesverband Bericht');
  });

  it('includes the failed code + error in the correction round prompt', async () => {
    const state = makeState('{"related": true, "code": "print(2)"}');
    await pandasComputeNode(state, {
      previousCode: 'print(df["Gewinnn"].sum())',
      previousError: "KeyError: 'Gewinnn'",
    });
    const call = requestAt(0);
    expect(call.messages[0].content).toContain('FEHLGESCHLAGEN');
    expect(call.messages[0].content).toContain('print(df["Gewinnn"].sum())');
    expect(call.messages[0].content).toContain("KeyError: 'Gewinnn'");
  });

  it('returns null for unrelated questions (escape valve) WITHOUT flagging a failure', async () => {
    const state = makeState('{"related": false, "code": ""}');
    expect(await pandasComputeNode(state)).toEqual({ pythonCode: null });
  });

  it('flags an empty codegen response as a failure', async () => {
    const state = makeState('{"related": true, "code": ""}');
    expect(await pandasComputeNode(state)).toEqual({ pythonCode: null, computeFailed: true });
  });

  // Live 01.12.2026: a full survey analysis ran past 2000 chars and was cut
  // mid-line — a syntax error three times in a row.
  it('never truncates code: a full analysis runs whole, an oversized one is refused', async () => {
    const line = 'print("Ortsteil:", df["Ortsteil"].value_counts().to_dict())\n';
    const long = line.repeat(50); // ~3100 chars
    const ok = await pandasComputeNode(makeState(JSON.stringify({ related: true, code: long })));
    expect(ok.pythonCode).toBe(long.trim());

    const huge = line.repeat(200); // ~12400 chars
    expect(
      await pandasComputeNode(makeState(JSON.stringify({ related: true, code: huge })))
    ).toEqual({ pythonCode: null, computeFailed: true });
  });

  it('returns null without table context', async () => {
    const state = makeState('{"related": true, "code": "print(1)"}', {
      threadAttachments: [],
      attachmentContext: null,
    } as Partial<ChatGraphState>);
    expect(await pandasComputeNode(state)).toEqual({ pythonCode: null });
  });

  it('reads a vectorized first-turn table from turnTabularTexts (standing grant, no thread row yet)', async () => {
    const state = makeState('{"related": true, "code": "print(1)"}', {
      threadAttachments: [],
      attachmentContext: null,
      turnTabularTexts: [{ name: 'Buchungen.xlsx', text: 'Kostenstelle | Betrag\nKS-Web | 12,50' }],
    } as Partial<ChatGraphState>);
    const { pythonCode } = await pandasComputeNode(state, { mode: 'fill' });
    expect(pythonCode).toBe('print(1)');
    const { messages } = requestAt(0) as { messages: Array<{ content: string }> };
    const prompt = messages[0]!.content;
    expect(prompt).toContain('Kostenstelle | Betrag');
    expect(prompt).toContain(
      'Dateiname(n) im Arbeitsverzeichnis (exakt so verwenden): Buchungen.xlsx\n'
    );
  });

  // #7129: `threadAttachments` carries earlier turns only.
  it('shows a workbook added in a follow-up turn next to the earlier one, columns included', async () => {
    const long = (header: string) => `${header}\n${'Zeile | 1\n'.repeat(2000)}`;
    const base = makeState('{"related": true, "code": "print(1)"}');
    const state = {
      ...base,
      threadAttachments: [{ ...base.threadAttachments[0]!, extractedText: long('Ort | Umsatz') }],
      turnTabularTexts: [{ name: 'kosten.xlsx', text: long('Ort | Kosten') }],
    } as unknown as ChatGraphState;
    await pandasComputeNode(state);
    const prompt = requestAt(0).messages[0].content as string;
    expect(prompt).toContain('(exakt so verwenden): umsatz.xlsx, kosten.xlsx\n');
    expect(prompt).toContain('### umsatz.xlsx\nOrt | Umsatz');
    expect(prompt).toContain('### kosten.xlsx\nOrt | Kosten');
    expect(prompt.length).toBeLessThan(9000);
  });

  it('leaves the file list out when there is a single table to analyze', async () => {
    await pandasComputeNode(makeState('{"related": true, "code": "print(1)"}'));
    expect(requestAt(0).messages[0].content).not.toContain('Dateiname(n)');
  });

  it('recovers the exact filename from a labeled first-turn header in fill mode', async () => {
    // Regression: `### name.xlsx (Volltext-Auszug)` used to fail the tabular
    // extension check, dropping the file from the fill-mode prompt entirely.
    // The name now comes from the material item, not from the heading.
    const state = makeState('{"related": true, "code": "print(1)"}', {
      threadAttachments: [],
      attachmentContext: '### Ausgaben.xlsx (Volltext-Auszug)\n\nRegion | Umsatz\nNord | 100',
      turnMaterial: [
        {
          kind: 'upload',
          name: 'Ausgaben.xlsx',
          heading: 'Ausgaben.xlsx (Volltext-Auszug)',
          text: 'Region | Umsatz\nNord | 100',
        },
      ],
    } as Partial<ChatGraphState>);
    await pandasComputeNode(state, { mode: 'fill' });
    const call = requestAt(0);
    expect(call.messages[0].content).toContain(
      'Dateiname(n) im Arbeitsverzeichnis (exakt so verwenden): Ausgaben.xlsx\n'
    );
  });

  it('flags a thrown LLM call as a FAILURE, not a skip', async () => {
    // The distinction matters downstream: a skip means "the question wasn't
    // about the table" (answer normally), a failure means the model must NOT
    // compute the number itself.
    const state = makeState('');
    executeProvider.mockReset();
    executeProvider.mockRejectedValue(new Error('provider down'));
    expect(await pandasComputeNode(state)).toEqual({ pythonCode: null, computeFailed: true });
  });

  it('asks for German number and date output in the analysis prompt only (#5043)', async () => {
    // Pandas prints 2114.23 and 2004-01-31 00:00:00; the card shows stdout
    // verbatim and the answer copies it.
    await pandasComputeNode(makeState('{"related": true, "code": "print(1)"}'));
    const analyse = requestAt(0).systemPrompt as string;
    expect(analyse).toContain('→ 2.114,23');
    expect(analyse).toContain('strftime("%d.%m.%Y")');

    // Filling writes cells — formatted strings there would break the workbook.
    await pandasComputeNode(makeState('{"related": true, "code": "print(1)"}'), { mode: 'fill' });
    expect(requestAt(0).systemPrompt as string).not.toContain('→ 2.114,23');
  });

  it('tells the analysis codegen how to write a calendar file without icalendar', async () => {
    // Live: „calendar datei aus tabelle erstellen" with a CSV attached — the
    // export path existed, the format did not.
    await pandasComputeNode(makeState('{"related": true, "code": "print(1)"}'));
    const analyse = requestAt(0).systemPrompt as string;
    expect(analyse).toContain('TZID:Europe/Berlin');
    expect(analyse).toContain('RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU');
    expect(analyse).toContain('länger als 75 Bytes falten');
    // String.raw keeps the escapes as Python sees them, not as JS would read them.
    expect(analyse).toContain(String.raw`"\r\n"`);
    expect(analyse).toContain('Datei erstellt: termine.ics');
  });

  // #6231: ein beendeter Zug zahlte noch 77 s Codegen.
  it('hands the turn signal to the model call and stops when it aborts', async () => {
    const turn = new AbortController();
    const state = makeState('{"related": true, "code": "print(1)"}');
    await pandasComputeNode(state, { signal: turn.signal });
    expect(requestAt(0).signal).toBe(turn.signal);

    turn.abort();
    executeProvider.mockClear();
    expect(await pandasComputeNode(state, { signal: turn.signal })).toEqual({
      pythonCode: null,
      computeFailed: true,
    });
    expect(executeProvider).not.toHaveBeenCalled();
  });
});
