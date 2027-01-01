import { describe, it, expect } from 'vitest';
import { fromThreadMessageLike } from '@assistant-ui/react';

import { ATTACHMENT_META_PART_NAME } from '../lib/attachmentMeta';
import { PASTED_TEXT_ATTACHMENT_NAME, PASTED_TEXT_PREVIEW_PART_NAME } from '../lib/pastedText';

import {
  convertNotebookLoadedMessages,
  convertToThreadMessageLike,
  PASSTHROUGH_METADATA_FIELDS,
  type LoadedMessage,
} from './threadMessageConversion';

// Regression guard for the live⇄reload contract: rich content that renders live
// (via SSE, onto `custom.*`) must be reconstructable from persisted metadata so a
// reloaded thread renders the same as the live session. This test would have
// caught the charts / createdDocument / agentId reload regressions.

/** Extract the reconstructed `custom` render metadata from a single persisted message. */
function customOf(metadata: LoadedMessage['metadata']): Record<string, unknown> {
  const [msg] = convertToThreadMessageLike([
    { id: 'm1', role: 'assistant', content: 'hello', ...(metadata ? { metadata } : {}) },
  ]);
  return (msg?.metadata?.custom ?? {}) as Record<string, unknown>;
}

// A representative persisted value for every 1:1 passthrough field. Keyed by the
// field name so the `it.each` below cannot pass unless each key is handled.
const PASSTHROUGH_SAMPLES: Record<(typeof PASSTHROUGH_METADATA_FIELDS)[number], unknown> = {
  memoryUpdated: true,
  followUpSuggestions: ['Was steht heute an?'],
  citations: [{ id: 'c1', title: 'Quelle' }],
  searchImages: [
    {
      title: 'Demo in Berlin',
      url: 'https://example.test/demo.jpg',
      domain: 'example.test',
      // Present on the wire but never in the database — the backend mints it
      // fresh on every load, so what reaches this converter already carries one.
      proxyUrl: '/api/search-image?url=x&exp=1&sig=y',
    },
  ],
  generatedImage: { url: 'https://example.test/i.png', filename: 'i.png' },
  createdDocument: {
    documentId: 'doc_1',
    title: 'Antrag',
    subtype: 'antrag',
    url: '/docs/doc_1',
  },
  computeData: {
    operation: 'Tabellen-Berechnung',
    entries: [{ label: 'Gesamtgewinn', value: '60.0' }],
    summary: 'Gesamtgewinn: 60.0',
    figures: ['aGVsbG8='],
  },
  browserSession: {
    id: 'b1',
    startUrl: 'https://example.test/',
    status: 'done',
    steps: [
      {
        n: 1,
        url: 'https://example.test/',
        title: 'Start',
        action: 'click',
        target: 'Suche',
        xPct: 0.5,
        yPct: 0.2,
        thought: null,
        imageUrl: '/api/chat-service/compute-assets/a.jpg',
      },
    ],
    screenshots: [{ name: 'a.png', url: '/api/chat-service/compute-assets/b.png' }],
    summary: 'Gefunden.',
  },
  agentId: 'gruenerator-pressemitteilung',
  roleName: 'Sprecher:in',
  interrupted: true,
  turnDurationMs: 100_000,
};

describe('convertToThreadMessageLike — reload reconstruction', () => {
  it('rehydrates pasted text as a display-only attachment', () => {
    const [message] = convertToThreadMessageLike([
      {
        id: 'm-paste',
        role: 'user',
        content: 'Bitte fasse das zusammen.',
        attachments: [
          {
            id: 'a-paste',
            name: PASTED_TEXT_ATTACHMENT_NAME,
            contentType: 'text/plain',
            preview: 'Erster Absatz aus dem eingefügten Text.',
            truncated: false,
          },
        ],
      },
    ]);

    const attachments = (
      message as { attachments?: Array<{ content: Array<{ name?: string; data?: unknown }> }> }
    ).attachments;
    expect(attachments).toHaveLength(1);
    expect(attachments?.[0]?.content[0]).toEqual({
      type: 'data',
      name: PASTED_TEXT_PREVIEW_PART_NAME,
      data: { text: 'Erster Absatz aus dem eingefügten Text.', truncated: false },
    });
  });

  it('rehydrates uploaded files as metadata chips (size, page count, preview)', () => {
    const [message] = convertToThreadMessageLike([
      {
        id: 'm-file',
        role: 'user',
        content: 'Was steht in dem PDF?',
        attachments: [
          {
            id: 'a-pdf',
            name: 'migration-0.14.pdf',
            contentType: 'application/pdf',
            preview: 'Kapitel 1: Breaking Changes …',
            truncated: true,
            size: 1258291,
            pageCount: 14,
          },
          {
            id: 'a-img',
            name: 'composer-regression.png',
            contentType: 'image/png',
            preview: '',
            truncated: false,
            size: 421888,
          },
        ],
      },
    ]);

    const attachments = (
      message as {
        attachments?: Array<{ type: string; content: Array<{ name?: string; data?: unknown }> }>;
      }
    ).attachments;
    expect(attachments).toHaveLength(2);
    expect(attachments?.[0]?.type).toBe('document');
    expect(attachments?.[0]?.content[0]).toEqual({
      type: 'data',
      name: ATTACHMENT_META_PART_NAME,
      data: {
        size: 1258291,
        pageCount: 14,
        preview: 'Kapitel 1: Breaking Changes …',
        truncated: true,
      },
    });
    // Images come back as metadata-only chips too — bytes are not persisted,
    // and an empty preview must not produce a preview dialog.
    expect(attachments?.[1]?.type).toBe('image');
    expect(attachments?.[1]?.content[0]).toEqual({
      type: 'data',
      name: ATTACHMENT_META_PART_NAME,
      data: { size: 421888 },
    });
  });

  it('tolerates legacy attachment rows without size/pageCount', () => {
    const [message] = convertToThreadMessageLike([
      {
        id: 'm-legacy',
        role: 'user',
        content: 'Alt',
        attachments: [
          {
            id: 'a-old',
            name: 'alt.docx',
            contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            preview: '',
            truncated: false,
          },
        ],
      },
    ]);

    const attachments = (message as { attachments?: Array<{ content: Array<{ data?: unknown }> }> })
      .attachments;
    expect(attachments).toHaveLength(1);
    expect(attachments?.[0]?.content[0]?.data).toEqual({});
  });

  it.each(PASSTHROUGH_METADATA_FIELDS)(
    'rehydrates the "%s" passthrough field onto custom',
    (field) => {
      const custom = customOf({ [field]: PASSTHROUGH_SAMPLES[field] });
      expect(custom[field]).toEqual(PASSTHROUGH_SAMPLES[field]);
    }
  );

  it('has a sample for every passthrough field (guards against silent list drift)', () => {
    for (const field of PASSTHROUGH_METADATA_FIELDS) {
      expect(PASSTHROUGH_SAMPLES[field]).toBeDefined();
    }
  });

  it('does not copy a persisted answerMode into custom', () => {
    const custom = customOf({
      answerMode: 'praezision',
      answerModeReason: 'pregate',
    } as Parameters<typeof customOf>[0]);
    expect('answerMode' in custom).toBe(false);
    expect('answerModeReason' in custom).toBe(false);
  });

  it('rehydrates the source tier note only for documents-first', () => {
    expect(customOf({ sourceTier: 'documents-first' }).sourceTier).toBe('documents-first');
    expect('sourceTier' in customOf({ sourceTier: 'equal' })).toBe(false);
    expect('sourceTier' in customOf({ intent: 'direct' })).toBe(false);
  });

  it('rehydrates persisted confirm cards with their decision state (#6838)', () => {
    const custom = customOf({
      confirmActions: [
        {
          actionId: 'a1',
          type: 'save_as_doc',
          title: 'Dokument erstellen',
          status: 'confirmed',
          resultUrl: '/document/doc-1',
          threadId: 't1',
        },
        { actionId: 'a2', type: 'modify_board', title: 'Board bearbeiten', status: 'expired' },
        { actionId: 'a3', type: 'create_group', title: 'Projekt erstellen', status: 'open' },
      ],
    });
    expect(custom.confirmActions).toEqual([
      {
        actionId: 'a1',
        type: 'save_as_doc',
        title: 'Dokument erstellen',
        description: '',
        icon: 'file-text',
        metadata: [],
        confirmLabel: 'Bestätigen',
        cancelLabel: 'Abbrechen',
        threadId: 't1',
        status: 'confirmed',
        resultUrl: '/document/doc-1',
      },
      expect.objectContaining({ actionId: 'a2', status: 'expired' }),
      expect.objectContaining({ actionId: 'a3', status: 'open' }),
    ]);
  });

  it('drops invalid persisted confirm cards and unsafe result urls (#6838)', () => {
    const custom = customOf({
      confirmActions: [
        null,
        { actionId: 42 },
        {
          actionId: 'a1',
          type: 'save_as_doc',
          title: 'X',
          status: 'confirmed',
          resultUrl: 'javascript:alert(1)',
        },
        { actionId: 'a2', type: 'save_as_doc', title: 'Y', status: 'bogus' },
      ],
    });
    expect(custom.confirmActions).toEqual([
      expect.objectContaining({ actionId: 'a1', status: 'confirmed' }),
    ]);
    expect((custom.confirmActions as Array<{ resultUrl?: string }>)[0]?.resultUrl).toBeUndefined();
  });

  it('drops an interrupted assistant row that has neither text nor tool cards', () => {
    const result = convertToThreadMessageLike([
      { id: 'm1', role: 'assistant', content: '', metadata: { interrupted: true } },
    ]);
    expect(result).toHaveLength(0);
  });

  it('keeps an interrupted row with partial text and rehydrates the marker', () => {
    const [msg] = convertToThreadMessageLike([
      { id: 'm1', role: 'assistant', content: 'Teilantw', metadata: { interrupted: true } },
    ]);
    expect(msg).toBeDefined();
    expect((msg?.metadata?.custom as Record<string, unknown>)?.interrupted).toBe(true);
  });

  it('rehydrates the sharepic variant stack from the persisted tool call', () => {
    const custom = customOf({
      toolCalls: [
        {
          toolCallId: 'tc1',
          toolName: 'sharepic',
          args: {},
          result: { variants: [{ id: 'v1', canvasType: 'dreizeilen', initialProps: {} }] },
        },
      ],
    });
    expect(custom.sharepicData).toEqual({
      variants: [{ id: 'v1', canvasType: 'dreizeilen', initialProps: {} }],
    });
  });

  it('rehydrates the card of an edit_sharepic call and ignores a failed one', () => {
    const custom = customOf({
      toolCalls: [
        {
          toolCallId: 'tc1',
          toolName: 'edit_sharepic',
          args: {},
          result: { variants: [{ id: 'v2', canvasType: 'freeform', initialProps: {} }] },
        },
        {
          toolCallId: 'tc2',
          toolName: 'edit_sharepic',
          args: {},
          result: { error: 'unverändert', unchanged: true },
        },
      ],
    });
    expect(custom.sharepicData).toEqual({
      variants: [{ id: 'v2', canvasType: 'freeform', initialProps: {} }],
    });
  });

  it('drops sharepic variants with a non-canonical canvasType', () => {
    const custom = customOf({
      toolCalls: [
        {
          toolCallId: 'tc1',
          toolName: 'sharepic',
          args: {},
          result: { variants: [{ id: 'v1', canvasType: 'not-a-real-template', initialProps: {} }] },
        },
      ],
    });
    expect(custom.sharepicData).toBeUndefined();
  });

  it('rehydrates the social post text from the persisted social_post tool call', () => {
    const persisted = {
      postId: 'p1',
      platform: 'instagram',
      text: 'Mein Post #Klimaschutz',
      hashtags: ['#Klimaschutz'],
      charCount: 22,
      version: 2,
      versions: [
        {
          text: 'Alter Text',
          hashtags: [],
          charCount: 10,
          version: 1,
          summary: 'Erstellt',
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
    const custom = customOf({
      toolCalls: [{ toolCallId: 'tc1', toolName: 'social_post', args: {}, result: persisted }],
    });
    // Head fields survive; the schema strips the `versions` history.
    expect(custom.socialPostData).toEqual({
      postId: 'p1',
      platform: 'instagram',
      text: 'Mein Post #Klimaschutz',
      hashtags: ['#Klimaschutz'],
      charCount: 22,
      version: 2,
    });
  });

  it('drops a malformed social_post tool result', () => {
    const custom = customOf({
      toolCalls: [
        { toolCallId: 'tc1', toolName: 'social_post', args: {}, result: { postId: 'p1' } },
      ],
    });
    expect(custom.socialPostData).toBeUndefined();
  });

  it('ignores a legacy persisted bundestag payload without crashing (card retired)', () => {
    const legacyPayload = {
      kind: 'document',
      document: {
        drucksache: {
          id: 'd1',
          titel: 'Entwurf eines Gesetzes',
          dokumentnummer: '21/50',
          drucksachetyp: 'Gesetzentwurf',
          wahlperiode: 21,
          datum: '2025-06-01',
          urheber: ['Bundesregierung'],
          pdfUrl: 'https://dserver.bundestag.de/btd/21/000/2100050.pdf',
        },
        siblings: [],
        vorgang: null,
      },
      notes: [],
      metadata: {
        query: 'Drucksache 21/50',
        extractedName: null,
        matchedDokumentnummer: '21/50',
        fetchTimeMs: 120,
      },
    };
    const custom = customOf({
      toolCalls: [{ toolCallId: 'tc1', toolName: 'bundestag', args: {}, result: legacyPayload }],
    });
    expect('bundestagData' in custom).toBe(false);
  });

  it('rehydrates the LAST persisted bahn__* step onto custom.bahnData', () => {
    const board = (station: string) => ({
      kind: 'timetable',
      station,
      date: '2026-07-17',
      hour: '09',
      entries: [
        {
          id: 'e1',
          category: 'ICE',
          number: '204',
          line: null,
          departureTime: '09:11',
          departurePlatform: '5',
          arrivalTime: '09:05',
          arrivalPlatform: '5',
          destination: 'Hamburg-Altona',
          via: ['Düsseldorf Hbf'],
        },
      ],
    });
    const custom = customOf({
      toolCalls: [
        {
          toolCallId: 'tc1',
          toolName: 'bahn__get_planned_timetable',
          args: {},
          result: { content: JSON.stringify(board('Köln Hbf')) },
        },
        {
          toolCallId: 'tc2',
          toolName: 'bahn__get_planned_timetable',
          args: {},
          result: { content: JSON.stringify(board('Bonn Hbf')) },
        },
      ],
    });
    expect((custom.bahnData as { station?: string })?.station).toBe('Bonn Hbf');
  });

  it('keeps the board when a raw bahn step follows the condensed one', () => {
    const board = {
      kind: 'timetable',
      station: 'Köln Hbf',
      date: '2026-07-17',
      hour: '09',
      entries: [
        {
          id: 'e1',
          category: 'ICE',
          number: '204',
          line: null,
          departureTime: '09:11',
          departurePlatform: '5',
          arrivalTime: null,
          arrivalPlatform: null,
          destination: 'Hamburg-Altona',
          via: [],
        },
      ],
    };
    const custom = customOf({
      toolCalls: [
        {
          toolCallId: 'tc1',
          toolName: 'bahn__get_planned_timetable',
          args: {},
          result: { content: JSON.stringify(board) },
        },
        // promptHint step 3: raw changes lookup AFTER the condensed board.
        {
          toolCallId: 'tc2',
          toolName: 'bahn__get_full_timetable_changes',
          args: {},
          result: { content: '{"@station":"Köln Hbf","s":[{"raw":true}]}' },
        },
      ],
    });
    expect((custom.bahnData as { station?: string })?.station).toBe('Köln Hbf');
  });

  it('ignores a raw (non-condensed) bahn tool result', () => {
    const custom = customOf({
      toolCalls: [
        {
          toolCallId: 'tc1',
          toolName: 'bahn__get_station_by_name',
          args: {},
          result: { content: '{"number":3320,"name":"Köln Hbf"}' },
        },
      ],
    });
    expect(custom.bahnData).toBeUndefined();
  });

  it('derives streamMetadata from intent so message actions rehydrate', () => {
    const custom = customOf({ intent: 'research', searchCount: 3 });
    expect(custom.streamMetadata).toEqual({ intent: 'research', searchCount: 3 });
  });

  it('emits no custom metadata for a bare message but the stored row of an answer', () => {
    const [question, answer] = convertToThreadMessageLike([
      { id: 'm0', role: 'user', content: 'hey' },
      { id: 'm1', role: 'assistant', content: 'hi' },
    ]);
    expect(question?.metadata).toBeUndefined();
    expect(answer?.metadata).toEqual({ custom: { persistedMessageId: 'm1' } });
  });

  it('carries the persisted timestamp as a Date (day separators need it on reload)', () => {
    const [msg] = convertToThreadMessageLike([
      { id: 'm1', role: 'assistant', content: 'hi', createdAt: '2026-08-01T09:30:00.000Z' },
    ]);
    expect(msg?.createdAt).toEqual(new Date('2026-08-01T09:30:00.000Z'));
  });

  it('omits createdAt when the persisted value is missing or unparsable', () => {
    const [bare, broken] = convertToThreadMessageLike([
      { id: 'm1', role: 'assistant', content: 'hi' },
      { id: 'm2', role: 'assistant', content: 'ho', createdAt: 'not-a-date' },
    ]);
    expect(bare?.createdAt).toBeUndefined();
    expect(broken?.createdAt).toBeUndefined();
  });
});

// Stufe 2 (Interleaving on reload): when persisted tool calls carry a numeric
// textOffset, the answer text is sliced at each offset so cards render between
// prose in the live order. Without offsets the layout stays cards-first.

type ContentPart =
  | { type: 'text'; text: string }
  | {
      type: 'tool-call';
      toolCallId: string;
      toolName: string;
      parentId?: string;
      result?: unknown;
      narration?: string;
    };

function contentOf(metadata: LoadedMessage['metadata'], text = 'ABCDEFGHIJ'): ContentPart[] {
  const [msg] = convertToThreadMessageLike([
    { id: 'm1', role: 'assistant', content: text, ...(metadata ? { metadata } : {}) },
  ]);
  return (msg?.content ?? []) as ContentPart[];
}

describe('convertToThreadMessageLike — interleaved reload', () => {
  it('slices text at each offset, ordering cards between prose', () => {
    // text "ABCDEFGHIJ": card1 at 3 → "ABC" | card1 | "DEFG" | card2 | "HIJ".
    const content = contentOf({
      toolCalls: [
        { toolCallId: 't1', toolName: 'gruenerator_search', args: {}, result: {}, textOffset: 3 },
        { toolCallId: 't2', toolName: 'web_search', args: {}, result: {}, textOffset: 7 },
      ],
    });
    expect(content.map((p) => p.type)).toEqual(['text', 'tool-call', 'text', 'tool-call', 'text']);
    expect((content[0] as { text: string }).text).toBe('ABC');
    expect((content[2] as { text: string }).text).toBe('DEFG');
    expect((content[4] as { text: string }).text).toBe('HIJ');
    expect((content[1] as { toolCallId: string }).toolCallId).toBe('t1');
    expect((content[3] as { toolCallId: string }).toolCallId).toBe('t2');
  });

  it('keeps one card per toolCallId when a persisted turn repeats an id', () => {
    // assistant-ui throws "Duplicate key toolCallId-…" on a repeat and takes the
    // whole message down; rows written before the backend fix still carry them.
    const content = contentOf({
      toolCalls: [
        {
          toolCallId: 'wsnY18LfD',
          toolName: 'notebook_search',
          args: {},
          result: {},
          textOffset: 0,
        },
        { toolCallId: 'wsnY18LfD', toolName: 'artifact_edit', args: {}, result: {}, textOffset: 0 },
        { toolCallId: 't2', toolName: 'web_search', args: {}, result: {}, textOffset: 5 },
      ],
    });
    const cards = content.filter(
      (p): p is ContentPart & { toolCallId: string; toolName: string } => p.type === 'tool-call'
    );
    expect(cards.map((c) => [c.toolCallId, c.toolName])).toEqual([
      ['wsnY18LfD', 'notebook_search'],
      ['t2', 'web_search'],
    ]);
  });

  it('gives every id-less step its own fallback id', () => {
    const idsOf = (content: ContentPart[]) =>
      content.flatMap((p) => (p.type === 'tool-call' ? [p.toolCallId] : []));
    const step = { toolCallId: '', toolName: 'web_search', args: {}, result: {} };
    // Interleaved and legacy (no offsets) layouts build their cards separately.
    const interleaved = idsOf(
      contentOf({
        toolCalls: [
          { ...step, textOffset: 2 },
          { ...step, textOffset: 5 },
        ],
      })
    );
    const legacy = idsOf(contentOf({ toolCalls: [step, step] }));
    expect(interleaved).toEqual(['tc_m1_0', 'tc_m1_1']);
    expect(legacy).toEqual(['tc_m1_0', 'tc_m1_1']);
  });

  it('sorts tool calls by offset (stable) before slicing', () => {
    const content = contentOf({
      toolCalls: [
        { toolCallId: 't2', toolName: 'web_search', args: {}, result: {}, textOffset: 7 },
        { toolCallId: 't1', toolName: 'gruenerator_search', args: {}, result: {}, textOffset: 3 },
      ],
    });
    const cards = content.filter(
      (p): p is ContentPart & { toolCallId: string } => p.type === 'tool-call'
    );
    expect(cards.map((c) => c.toolCallId)).toEqual(['t1', 't2']);
  });

  it('groups contiguous cards (same offset, no text between) into one run via parentId', () => {
    // Both cards at offset 0: no text before either → same run, share t1's id.
    const content = contentOf({
      toolCalls: [
        { toolCallId: 't1', toolName: 'gruenerator_search', args: {}, result: {}, textOffset: 0 },
        { toolCallId: 't2', toolName: 'web_search', args: {}, result: {}, textOffset: 0 },
      ],
    });
    const cards = content.filter(
      (p): p is ContentPart & { parentId?: string } => p.type === 'tool-call'
    );
    expect(cards[0].parentId).toBe('t1');
    expect(cards[1].parentId).toBe('t1');
  });

  it('starts a new run for a card that follows a non-empty text slice', () => {
    const content = contentOf({
      toolCalls: [
        { toolCallId: 't1', toolName: 'gruenerator_search', args: {}, result: {}, textOffset: 0 },
        { toolCallId: 't2', toolName: 'web_search', args: {}, result: {}, textOffset: 5 },
      ],
    });
    const cards = content.filter(
      (p): p is ContentPart & { parentId?: string } => p.type === 'tool-call'
    );
    // t1 at 0 (own run), t2 after "ABCDE" text → own run.
    expect(cards[0].parentId).toBe('t1');
    expect(cards[1].parentId).toBe('t2');
  });

  it('textOffset=0 puts the card before all text (empty leading slice dropped)', () => {
    const content = contentOf({
      toolCalls: [
        { toolCallId: 't1', toolName: 'gruenerator_search', args: {}, result: {}, textOffset: 0 },
      ],
    });
    expect(content.map((p) => p.type)).toEqual(['tool-call', 'text']);
    expect((content[1] as { text: string }).text).toBe('ABCDEFGHIJ');
  });

  it('always appends a trailing text part (even empty) matching live buildResult', () => {
    // Offset at end of text → no trailing prose, but the tail text part stays.
    const content = contentOf({
      toolCalls: [
        { toolCallId: 't1', toolName: 'gruenerator_search', args: {}, result: {}, textOffset: 10 },
      ],
    });
    expect(content.map((p) => p.type)).toEqual(['text', 'tool-call', 'text']);
    expect((content[2] as { text: string }).text).toBe('');
  });

  it('without offsets keeps the legacy cards-first layout unchanged', () => {
    const content = contentOf({
      toolCalls: [
        { toolCallId: 't1', toolName: 'gruenerator_search', args: {}, result: { results: [] } },
        { toolCallId: 't2', toolName: 'web_search', args: {}, result: { results: [] } },
      ],
    });
    expect(content.map((p) => p.type)).toEqual(['tool-call', 'tool-call', 'text']);
    expect((content[2] as { text: string }).text).toBe('ABCDEFGHIJ');
    // Legacy cards carry no parentId.
    expect((content[0] as { parentId?: string }).parentId).toBeUndefined();
  });

  // Narration survives reload on the durable channel (split-mode cards-first):
  // the field must round-trip onto the tool-call part so ToolNarration renders
  // it above the card, exactly as parentId does — pins it against an
  // assistant-ui upgrade silently stripping unknown part fields.
  it('carries persisted narration onto cards-first tool parts', () => {
    const content = contentOf({
      toolCalls: [
        {
          toolCallId: 't1',
          toolName: 'gruenerator_search',
          args: {},
          result: { results: [] },
          narration: 'Ich suche jetzt nach passenden Beschlüssen.',
        },
        { toolCallId: 't2', toolName: 'web_search', args: {}, result: { results: [] } },
      ],
    });
    const cards = content.filter(
      (p): p is ContentPart & { narration?: string } => p.type === 'tool-call'
    );
    expect(cards[0].narration).toBe('Ich suche jetzt nach passenden Beschlüssen.');
    expect(cards[1].narration).toBeUndefined();
  });

  it('carries persisted narration onto interleaved (offset) tool parts', () => {
    const content = contentOf({
      toolCalls: [
        {
          toolCallId: 't1',
          toolName: 'gruenerator_search',
          args: {},
          result: {},
          textOffset: 3,
          narration: 'Zuerst prüfe ich das Parteiprogramm.',
        },
      ],
    });
    const card = content.find(
      (p): p is ContentPart & { narration?: string } => p.type === 'tool-call'
    );
    expect(card?.narration).toBe('Zuerst prüfe ich das Parteiprogramm.');
  });
});

// The notebook surface persists its conversations but had no way to read them
// back, so every older one opened as a blank start page. These guard the shape
// the notebook renderer expects: mapped citations for the badges, the raw ones
// for the fallback, the sources for the panel and the Word export, and the
// question the answer replied to.
describe('convertNotebookLoadedMessages', () => {
  const rawCitation = {
    index: '2',
    document_title: 'Grundsatzprogramm',
    source_url: 'https://example.test/gsp',
    cited_text: 'Klimaneutral bis 2035.',
    collection_name: 'Grundsatz',
    document_id: 'doc_9',
    chunk_index: 4,
    similarity_score: 0.82,
    collection_id: 'grundsatz-system',
  };

  const rows: LoadedMessage[] = [
    { id: 'u1', role: 'user', content: 'Was steht zum Klima drin?' },
    {
      id: 'a1',
      role: 'assistant',
      content: 'Das Programm nennt Klimaneutralität [cite:2].',
      // Cast because the declared `citations` type describes the chat path's
      // already-mapped records, while the notebook path stores what its
      // retrieval returned — raw and snake_case, exactly as written here.
      metadata: {
        citations: [rawCitation],
        sources: [{ id: 'doc_9', title: 'Grundsatzprogramm' }],
      } as unknown as LoadedMessage['metadata'],
    },
  ];

  it('brings back the recipe line of an answer, with and without a trace', () => {
    const recipesUsed = [{ mention: 'wahlpruefstein-nrw', title: 'Wahlprüfsteine NRW' }];
    const custom = (metadata: Record<string, unknown>) =>
      (
        convertNotebookLoadedMessages([
          { id: 'a3', role: 'assistant', content: 'Antwort', metadata },
        ])[0]!.metadata as { custom: Record<string, unknown> }
      ).custom;
    expect(custom({ recipesUsed }).streamMetadata).toEqual({
      intent: 'direct',
      searchCount: 0,
      recipesUsed,
    });
    expect(custom({ recipesUsed, traceId: 't1' }).streamMetadata).toMatchObject({
      traceId: 't1',
      recipesUsed,
    });
    expect(custom({}).streamMetadata).toBeUndefined();
  });

  it('keeps one card per toolCallId in a precision answer', () => {
    const [answer] = convertNotebookLoadedMessages([
      {
        id: 'a2',
        role: 'assistant',
        content: 'Antwort',
        metadata: {
          toolCalls: [
            { toolCallId: 'x1', toolName: 'notebook_search', args: {}, result: {} },
            { toolCallId: 'x1', toolName: 'notebook_search', args: {}, result: {} },
            { toolCallId: '', toolName: 'notebook_search', args: {}, result: {} },
          ],
        },
      },
    ]);
    const ids = ((answer?.content ?? []) as ContentPart[]).flatMap((p) =>
      p.type === 'tool-call' ? [p.toolCallId] : []
    );
    expect(ids).toEqual(['x1', 'tc_a2_2']);
  });

  it('rewrites [cite:N] markers to the [N] form the badge layer matches', () => {
    const [, answer] = convertNotebookLoadedMessages(rows);
    expect(answer?.content).toEqual([
      { type: 'text', text: 'Das Programm nennt Klimaneutralität [2].' },
    ]);
  });

  it('maps the stored snake_case citations into the rendered shape', () => {
    const [, answer] = convertNotebookLoadedMessages(rows);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect(custom.citations).toEqual([
      {
        id: 2,
        title: 'Grundsatzprogramm',
        url: 'https://example.test/gsp',
        snippet: 'Klimaneutral bis 2035.',
        citedText: 'Klimaneutral bis 2035.',
        source: 'Grundsatz',
        collectionName: 'Grundsatz',
        documentId: 'doc_9',
        chunkIndex: 4,
        similarityScore: 0.82,
        pageNumber: null,
        collectionId: 'grundsatz-system',
      },
    ]);
  });

  /**
   * Der Live-Pfad (`NotebookModelAdapter`) bildet `page_number` ab, der Verlauf
   * lief lange daran vorbei — „S. 12" stand auf der Quellenkarte bis zum
   * Reload und war danach weg.
   */
  it('carries the page number of a reloaded citation', () => {
    const [, answer] = convertNotebookLoadedMessages([
      rows[0]!,
      {
        ...rows[1]!,
        metadata: {
          citations: [{ ...rawCitation, page_number: 12 }],
        } as unknown as LoadedMessage['metadata'],
      },
    ]);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect((custom.citations as { pageNumber: number | null }[])[0]!.pageNumber).toBe(12);
  });

  it('keeps the raw citations and the sources for the panel and the export', () => {
    const [, answer] = convertNotebookLoadedMessages(rows);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect(custom.rawCitations).toEqual([rawCitation]);
    expect(custom.sources).toEqual([{ id: 'doc_9', title: 'Grundsatzprogramm' }]);
  });

  it('recovers the question from the message the answer replied to', () => {
    const [, answer] = convertNotebookLoadedMessages(rows);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect(custom.question).toBe('Was steht zum Klima drin?');
  });

  // An answer can outlive its question: the two are persisted separately, the
  // answer is kept when the question's write fails, and no question row is
  // written at all when the text is empty. Taking the row before blindly would
  // then caption an answer with the previous answer's text.
  it('skips a preceding answer when looking for the question', () => {
    const [, , second] = convertNotebookLoadedMessages([
      { id: 'u1', role: 'user', content: 'Erste Frage?' },
      { id: 'a1', role: 'assistant', content: 'Erste Antwort.' },
      { id: 'a2', role: 'assistant', content: 'Zweite Antwort, deren Frage fehlt.' },
    ]);
    const custom = second?.metadata?.custom as Record<string, unknown>;
    expect(custom.question).toBe('Erste Frage?');
  });

  it('leaves the question empty when no user message precedes the answer at all', () => {
    const [answer] = convertNotebookLoadedMessages([
      { id: 'a1', role: 'assistant', content: 'Antwort ohne jede Frage.' },
      { id: 'a2', role: 'assistant', content: 'Und noch eine.' },
    ]);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect(custom.question).toBe('');
  });

  // Thumbs feedback targets the Langfuse trace of the turn, and the buttons
  // only appear when `custom.streamMetadata.traceId` is there. The live path
  // builds that in NotebookModelAdapter; reload has to rebuild the same shape
  // or the thumbs vanish the moment the conversation is reopened.
  it('rebuilds streamMetadata from the persisted traceId', () => {
    const traceId = 'a'.repeat(32);
    const [answer] = convertNotebookLoadedMessages([
      { id: 'a1', role: 'assistant', content: 'Antwort.', metadata: { traceId } },
    ]);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect(custom.streamMetadata).toEqual({ intent: 'direct', searchCount: 0, traceId });
  });

  it('leaves streamMetadata off an answer that has no traceId', () => {
    const [, answer] = convertNotebookLoadedMessages(rows);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect(custom.streamMetadata).toBeUndefined();
  });

  it('reads an answer without citations as an empty list, not a crash', () => {
    const [answer] = convertNotebookLoadedMessages([
      { id: 'a1', role: 'assistant', content: 'Dazu finde ich nichts.' },
    ]);
    const custom = answer?.metadata?.custom as Record<string, unknown>;
    expect(custom.citations).toEqual([]);
    expect(custom.sources).toEqual([]);
    expect(custom.question).toBe('');
  });

  describe('persisted precision turns', () => {
    const precisionRow: LoadedMessage = {
      id: 'a1',
      role: 'assistant',
      content: 'Es sind drei Quellen [1].',
      metadata: {
        toolCalls: [
          {
            toolCallId: 's1',
            toolName: 'notebook_quellen',
            args: { action: 'list' },
            result: { count: 3 },
          },
          {
            toolCallId: 's2',
            toolName: 'notebook_quellen',
            args: { action: 'read' },
            result: { error: 'nicht gefunden' },
            ok: false,
          },
        ],
      },
    };

    it('does not copy answerMode on reload', () => {
      const [answer] = convertNotebookLoadedMessages([
        {
          ...precisionRow,
          metadata: {
            ...precisionRow.metadata,
            answerMode: 'praezision',
          } as LoadedMessage['metadata'],
        },
      ]);
      const custom = answer?.metadata?.custom as Record<string, unknown>;
      expect('answerMode' in custom).toBe(false);
      expect('answerModeReason' in custom).toBe(false);
    });

    it('rebuilds the loop steps as cards before the text, failures included', () => {
      const [answer] = convertNotebookLoadedMessages([precisionRow]);
      expect(answer?.content).toEqual([
        {
          type: 'tool-call',
          toolCallId: 's1',
          toolName: 'notebook_quellen',
          args: { query: '' },
          result: { count: 3 },
          parentId: 's1',
        },
        {
          type: 'tool-call',
          toolCallId: 's2',
          toolName: 'notebook_quellen',
          args: { query: '' },
          result: { error: 'nicht gefunden', ok: false },
          // Same run as the first card, so the group renders as one.
          parentId: 's1',
        },
        { type: 'text', text: 'Es sind drei Quellen [1].' },
      ]);
    });
  });
});

describe('convertToThreadMessageLike — offene Loop-Rückfrage (#3220)', () => {
  const pendingClarification = {
    askTurnId: 'ask-1',
    toolCallId: 'call_ask',
    question: 'Welche Anna meinst du?',
    options: ['Anna Müller', 'Anna Meier'],
    resolved: false,
  };

  it('rehydriert die beantwortbare ask_human-Karte samt requires-action', () => {
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'Ich habe zwei Kandidatinnen gefunden.',
        metadata: { pendingClarification },
      },
    ]);
    const parts = msg!.content as unknown as Array<Record<string, unknown>>;
    const ask = parts.find((p) => p.type === 'tool-call' && p.toolName === 'ask_human');
    expect(ask).toMatchObject({
      toolCallId: 'call_ask',
      args: { question: 'Welche Anna meinst du?', options: ['Anna Müller', 'Anna Meier'] },
    });
    expect(ask).not.toHaveProperty('result');
    expect(msg!.status).toEqual({ type: 'requires-action', reason: 'tool-calls' });
  });

  it('rehydriert eine BEANTWORTETE Rückfrage als kollabierte Karte (String-Antwort)', () => {
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'Anna Müller stimmte dafür.',
        metadata: {
          pendingClarification: { ...pendingClarification, resolved: true, answer: 'Anna Müller' },
          toolCalls: [
            {
              toolCallId: 'call_ask',
              toolName: 'ask_human',
              args: { question: 'Welche Anna meinst du?' },
              result: { answer: 'Anna Müller' },
            },
          ],
        },
      },
    ]);
    const parts = msg!.content as unknown as Array<Record<string, unknown>>;
    const asks = parts.filter((p) => p.type === 'tool-call' && p.toolName === 'ask_human');
    // Nur die Karte aus toolCalls — keine zweite aus pendingClarification.
    expect(asks).toHaveLength(1);
    // Die Karte rendert String(result): die Antwort muss als String ankommen,
    // sonst steht dort "[object Object]".
    expect(asks[0]!.result).toBe('Anna Müller');
    expect(asks[0]!.args).toMatchObject({ question: 'Welche Anna meinst du?' });
    expect(msg!.status).toBeUndefined();
  });
});

describe('convertToThreadMessageLike — entschiedene Freigabe (#5043)', () => {
  const pendingApproval = {
    approvalTurnId: 'appr-1',
    calls: [
      {
        toolCallId: 'call_tab',
        toolName: 'tabelle_auswerten',
        args: { auftrag: 'Summe der Beträge je Monat' },
      },
    ],
    resolved: true as const,
    decisions: [{ toolCallId: 'call_tab', approved: true, optionId: 'allow-once' }],
  };
  const step = {
    toolCallId: 'call_tab',
    toolName: 'tabelle_auswerten',
    args: { auftrag: 'Summe der Beträge je Monat' },
    result: { code: 'print(1)', stdout: '1' },
  };

  it.each([
    ['ohne Versätze', step],
    ['mit Versätzen', { ...step, textOffset: 0 }],
  ])('zeigt Pille und Auftragszeile nach dem Reload (%s)', (_label, persisted) => {
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'Die Summe ist 1.',
        metadata: { pendingApproval, toolCalls: [persisted] },
      },
    ]);
    const parts = (msg!.content as unknown as Array<Record<string, unknown>>).filter(
      (p) => p.type === 'tool-call'
    );
    // Pille zuerst, dann die Karte des ausgeführten Aufrufs — wie live.
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({
      toolCallId: 'call_tab__approval',
      toolName: 'tabelle_auswerten',
      approval: { approved: true, optionId: 'allow-once' },
    });
    expect(parts[1]).toMatchObject({
      toolCallId: 'call_tab',
      args: { auftrag: 'Summe der Beträge je Monat' },
      result: { code: 'print(1)' },
    });
    expect(parts[1]).not.toHaveProperty('approval');
    expect(msg!.status).toBeUndefined();
  });

  it('zeigt eine abgelehnte Freigabe auch ohne Karte des Aufrufs', () => {
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'Dann eben nicht.',
        metadata: {
          pendingApproval: {
            ...pendingApproval,
            decisions: [{ toolCallId: 'call_tab', approved: false, optionId: 'reject-once' }],
          },
        },
      },
    ]);
    const parts = (msg!.content as unknown as Array<Record<string, unknown>>).filter(
      (p) => p.type === 'tool-call'
    );
    expect(parts).toEqual([
      expect.objectContaining({ approval: expect.objectContaining({ approved: false }) }),
    ]);
  });

  // #5051: pausiert die Fortsetzung erneut, trägt `pendingApproval` nur die
  // letzte Freigabe; die frühere steht in `decidedApprovals`.
  it('zeigt die Pillen aller Freigaben eines Zuges, jede vor ihrer Karte', () => {
    const second = {
      approvalTurnId: 'appr-2',
      calls: [{ toolCallId: 'call_tab2', toolName: 'tabelle_auswerten', args: {} }],
      resolved: true as const,
      decisions: [{ toolCallId: 'call_tab2', approved: true, optionId: 'allow-always' }],
    };
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'Erst 1, dann 2.',
        metadata: {
          decidedApprovals: [pendingApproval],
          pendingApproval: second,
          toolCalls: [step, { ...step, toolCallId: 'call_tab2' }],
        },
      },
    ]);
    const ids = (msg!.content as unknown as Array<Record<string, unknown>>)
      .filter((p) => p.type === 'tool-call')
      .map((p) => p.toolCallId);
    expect(ids).toEqual(['call_tab__approval', 'call_tab', 'call_tab2__approval', 'call_tab2']);
  });
});

describe('convertToThreadMessageLike — grant cards', () => {
  it('restores the grant card as a tool-call part with the grant as args', () => {
    const grant = {
      serverId: 's1',
      serverName: 'Demo',
      added: ['neu'],
      changed: [],
      threadId: 't1',
    };
    const [msg] = convertToThreadMessageLike([
      { id: 'm1', role: 'assistant', content: 'Antwort', metadata: { toolGrants: [grant] } },
    ]);
    const parts: ReadonlyArray<{ type?: string }> = Array.isArray(msg?.content)
      ? (msg.content as ReadonlyArray<{ type?: string }>)
      : [];
    const card = parts.find((p) => p.type === 'tool-call');
    expect(card).toMatchObject({
      toolCallId: 'mcp_tool_grant:s1',
      toolName: 'mcp_tool_grant',
      args: grant,
    });
  });
});

// assistant-ui core 0.3.43 (#11433) verwirft beim Einlesen jeden Tool-Aufruf,
// dessen `approval` nicht exakt die deklarierte Form hat — still, ohne Fehler.
// Unser Speicherformat muss deshalb durch `fromThreadMessageLike` kommen, sonst
// verschwindet nach dem Update jede gespeicherte Freigabe-Karte.
describe('convertToThreadMessageLike — Freigaben überstehen fromThreadMessageLike', () => {
  const call = {
    toolCallId: 'call_mail',
    toolName: 'mail__send',
    args: { to: 'a@example.test' },
    title: 'E-Mail senden',
    serverName: 'Mail',
  };

  function toolPartsAfterImport(metadata: LoadedMessage['metadata']) {
    const [like] = convertToThreadMessageLike([
      { id: 'm1', role: 'assistant', content: 'Darf ich?', ...(metadata ? { metadata } : {}) },
    ]);
    const message = fromThreadMessageLike(like!, 'm1', { type: 'complete', reason: 'unknown' });
    return message.content.filter((p) => p.type === 'tool-call');
  }

  it('keeps a stored pending tool approval as a valid approval part', () => {
    const parts = toolPartsAfterImport({
      pendingApproval: { approvalTurnId: 'appr-1', calls: [call] },
    });
    expect(parts).toHaveLength(1);
    const part = parts[0]!;
    expect(part.toolCallId).toBe('call_mail');
    expect(typeof part.approval?.id).toBe('string');
    expect(part.approval?.id).not.toBe('');
    expect(part.approval?.approved).toBeUndefined();
    expect(part.result).toBeUndefined();
  });

  it('keeps a stored decided approval pill', () => {
    const parts = toolPartsAfterImport({
      pendingApproval: {
        approvalTurnId: 'appr-1',
        calls: [call],
        resolved: true,
        decisions: [{ toolCallId: 'call_mail', approved: false, optionId: 'reject-once' }],
      },
    });
    expect(parts).toEqual([
      expect.objectContaining({
        toolCallId: 'call_mail__approval',
        approval: expect.objectContaining({ approved: false, optionId: 'reject-once' }),
      }),
    ]);
  });
});

describe('convertToThreadMessageLike — open question after a declined approval', () => {
  it('keeps the open question behind the decided card, as in the live turn', () => {
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'x',
        metadata: {
          pendingApproval: {
            approvalTurnId: 'turn-1',
            calls: [{ toolCallId: 'call_a', toolName: 'reisekosten_abrechnung', args: {} }],
            resolved: true,
            decisions: [{ toolCallId: 'call_a', approved: false }],
          },
          pendingClarification: {
            askTurnId: 'ask-1',
            toolCallId: 'call_ask',
            question: 'Ab wann?',
            resolved: false,
          },
        },
      },
    ]);
    const ids = (msg!.content as unknown as Array<{ type: string; toolCallId?: string }>).flatMap(
      (p) => (p.type === 'tool-call' ? [p.toolCallId] : [])
    );
    expect(ids).toEqual(['call_a__approval', 'call_ask']);
  });
});
