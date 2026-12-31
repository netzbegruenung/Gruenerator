import { describe, expect, it } from 'vitest';

import { TOOL_APPROVAL_OPTIONS } from '../lib/toolApproval';

import { convertToThreadMessageLike, type LoadedMessage } from './messageConversion';

/**
 * The reload half of the live⇄reload contract, for the NATIVE converter.
 *
 * Web states the same contract as a list (`PASSTHROUGH_METADATA_FIELDS` in
 * runtime/threadMessageConversion.ts) with its own guard test; this file writes
 * it out by hand, and has drifted from it before. The symptom of a drop is not
 * an error: the card renders live, then vanishes on the next thread switch —
 * only on mobile, which is exactly the kind of gap nobody reports.
 */

function assistant(metadata: LoadedMessage['metadata']): LoadedMessage {
  return { id: 'm1', role: 'assistant', content: 'Antwort', metadata };
}

function custom(message: LoadedMessage): Record<string, unknown> {
  const [converted] = convertToThreadMessageLike([message]);
  return (converted?.metadata?.custom ?? {}) as Record<string, unknown>;
}

const IMAGES = [{ title: 'Bild', url: 'https://beispiel.de/1.jpg', domain: 'beispiel.de' }];

describe('convertToThreadMessageLike — rich metadata survives a reload', () => {
  it('carries web-search image hits back onto custom', () => {
    expect(custom(assistant({ searchImages: IMAGES }))).toMatchObject({ searchImages: IMAGES });
  });

  it('carries the freshly signed proxy handle with them', () => {
    const proxied = [{ ...IMAGES[0]!, proxyUrl: '/api/search-image?url=a&exp=1&sig=s' }];
    expect(custom(assistant({ searchImages: proxied }))).toMatchObject({ searchImages: proxied });
  });

  it('carries citations, the generated image and the interrupted marker', () => {
    const restored = custom(
      assistant({
        citations: [{ id: 1, title: 'Quelle', url: 'https://beispiel.de' }],
        generatedImage: { url: '/api/image/1' },
        interrupted: true,
      })
    );
    expect(restored.citations).toHaveLength(1);
    expect(restored.generatedImage).toEqual({ url: '/api/image/1' });
    expect(restored.interrupted).toBe(true);
  });

  it('leaves custom off entirely when a turn carried no rich metadata', () => {
    const [converted] = convertToThreadMessageLike([assistant({})]);
    expect(converted?.metadata).toBeUndefined();
  });

  // Tool-derived cards (#3288): these lived only on the web converter, so on
  // mobile the sharepic rendered live and vanished on the next thread switch.
  it('rebuilds the sharepic variant stack from the persisted tool call', () => {
    const restored = custom(
      assistant({
        toolCalls: [
          {
            toolCallId: 'tc1',
            toolName: 'sharepic',
            args: {},
            result: { variants: [{ id: 'v1', canvasType: 'dreizeilen', initialProps: {} }] },
          },
        ],
      })
    );
    expect(restored.sharepicData).toEqual({
      variants: [{ id: 'v1', canvasType: 'dreizeilen', initialProps: {} }],
    });
  });

  it('drops sharepic variants with a non-canonical canvasType', () => {
    const restored = custom(
      assistant({
        toolCalls: [
          {
            toolCallId: 'tc1',
            toolName: 'sharepic',
            args: {},
            result: { variants: [{ id: 'v1', canvasType: 'not-a-template', initialProps: {} }] },
          },
        ],
      })
    );
    expect(restored.sharepicData).toBeUndefined();
  });

  it('rebuilds the social post and the bahn board from persisted tool calls', () => {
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
    const restored = custom(
      assistant({
        toolCalls: [
          {
            toolCallId: 'tc1',
            toolName: 'social_post',
            args: {},
            result: {
              postId: 'p1',
              platform: 'instagram',
              text: 'Mein Post',
              hashtags: [],
              charCount: 9,
              version: 1,
            },
          },
          {
            toolCallId: 'tc2',
            toolName: 'bahn__get_planned_timetable',
            args: {},
            result: { content: JSON.stringify(board) },
          },
        ],
      })
    );
    expect(restored.socialPostData).toMatchObject({ postId: 'p1', text: 'Mein Post' });
    expect((restored.bahnData as { station?: string })?.station).toBe('Köln Hbf');
  });

  // An interrupted turn that never received a delta has nothing to show; a row
  // rendering only the marker would read as an answer that said nothing.
  it('drops an interrupted turn that produced no text at all', () => {
    expect(
      convertToThreadMessageLike([
        { id: 'm1', role: 'assistant', content: '', metadata: { interrupted: true } },
      ])
    ).toHaveLength(0);
  });
});

describe('convertToThreadMessageLike — offene Loop-Rückfrage (#3220, Mobile-Pfad)', () => {
  const pendingClarification = {
    askTurnId: 'ask-1',
    toolCallId: 'call_ask',
    question: 'Welche Anna meinst du?',
    options: ['Anna Müller', 'Anna Meier'],
    resolved: false,
  };

  it('rehydriert die beantwortbare ask_human-Karte samt requires-action-Status', () => {
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'Ich habe zwei Kandidatinnen gefunden.',
        metadata: { pendingClarification },
      },
    ]);
    const ask = msg!.content.find((p) => p.type === 'tool-call' && p.toolName === 'ask_human');
    expect(ask).toMatchObject({
      toolCallId: 'call_ask',
      args: { question: 'Welche Anna meinst du?', options: ['Anna Müller', 'Anna Meier'] },
    });
    expect(ask).not.toHaveProperty('result');
    expect(msg!.status).toEqual({ type: 'requires-action', reason: 'tool-calls' });
  });

  it('gibt einer beantworteten Rückfrage echte args und die Antwort als String', () => {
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
    const asks = msg!.content.filter((p) => p.type === 'tool-call' && p.toolName === 'ask_human');
    expect(asks).toHaveLength(1);
    expect((asks[0] as { result?: unknown }).result).toBe('Anna Müller');
    expect(msg!.status).toBeUndefined();
  });
});

describe('convertToThreadMessageLike — pending tool approval', () => {
  const pendingApproval = {
    approvalTurnId: 'turn-1',
    calls: [
      {
        toolCallId: 'call-1',
        toolName: 'mcp__drive__share_file',
        args: { path: '/Plan.pdf', recipients: ['anna@example.org'] },
        title: 'Datei teilen',
        serverName: 'Google Drive',
      },
    ],
    resolved: false as const,
  };

  it('rehydrates a decidable card with full arguments, labels, and status', () => {
    const [message] = convertToThreadMessageLike([
      assistant({ interrupted: true, pendingApproval }),
    ]);
    const card = message?.content.find((part) => part.type === 'tool-call');

    expect(card).toMatchObject({
      toolCallId: 'call-1',
      toolName: 'mcp__drive__share_file',
      args: { path: '/Plan.pdf', recipients: ['anna@example.org'] },
      title: 'Datei teilen',
      serverName: 'Google Drive',
      approval: { id: 'call-1', options: TOOL_APPROVAL_OPTIONS },
    });
    expect(message?.status).toEqual({ type: 'requires-action', reason: 'tool-calls' });
  });

  it('keeps an otherwise empty interrupted turn when it contains an approval', () => {
    const converted = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: '',
        metadata: { interrupted: true, pendingApproval },
      },
    ]);

    expect(converted).toHaveLength(1);
    expect(converted[0]?.content.some((part) => part.type === 'tool-call')).toBe(true);
  });

  it('does not restore a card after the approval was resolved', () => {
    const [message] = convertToThreadMessageLike([
      assistant({ pendingApproval: { ...pendingApproval, resolved: true } }),
    ]);

    expect(message?.content.some((part) => part.type === 'tool-call')).toBe(false);
    expect(message?.status).toBeUndefined();
  });

  it('restores an expired approval as a terminal card', () => {
    const [message] = convertToThreadMessageLike([
      assistant({ pendingApproval: { ...pendingApproval, resolved: 'expired' } }),
    ]);
    const card = message?.content.find((part) => part.type === 'tool-call');

    expect(card).toMatchObject({ approval: { id: 'call-1', resolution: 'expired' } });
    expect(message?.status).toBeUndefined();
  });
});

describe('convertToThreadMessageLike — entschiedene Freigaben (#5051, Mobile-Pfad)', () => {
  const decided = (turn: string, id: string, approved: boolean) => ({
    approvalTurnId: turn,
    calls: [{ toolCallId: id, toolName: 'tabelle_auswerten', args: {} }],
    resolved: true as const,
    decisions: [{ toolCallId: id, approved, optionId: approved ? 'allow-once' : 'reject-once' }],
  });

  it('baut die Pillen aller Freigaben eines Zuges nach, jede vor ihrer Karte', () => {
    const [message] = convertToThreadMessageLike([
      assistant({
        decidedApprovals: [decided('t1', 'c1', true)],
        pendingApproval: decided('t2', 'c2', false),
        toolCalls: [{ toolCallId: 'c1', toolName: 'tabelle_auswerten', args: {}, result: {} }],
      }),
    ]);
    const parts = (message?.content ?? []).filter((part) => part.type === 'tool-call');

    // Die abgelehnte Freigabe hat keine Karte und steht danach.
    expect(parts.map((part) => part.toolCallId)).toEqual(['c1__approval', 'c1', 'c2__approval']);
    expect(parts[0]).toMatchObject({ approval: { id: 'c1', approved: true } });
    expect(parts[2]).toMatchObject({ approval: { id: 'c2', approved: false } });
    expect(message?.status).toBeUndefined();
  });
});

describe('convertToThreadMessageLike — tool-call ids stay unique (Mobile-Pfad)', () => {
  const idsOf = (content: ReadonlyArray<{ type: string; toolCallId?: string }>) =>
    content.flatMap((p) => (p.type === 'tool-call' && p.toolCallId ? [p.toolCallId] : []));

  it('gives every id-less step its own fallback id', () => {
    const step = { toolCallId: '', toolName: 'web_search', args: {}, result: {} };
    const [msg] = convertToThreadMessageLike([
      { id: 'm1', role: 'assistant', content: 'x', metadata: { toolCalls: [step, step] } },
    ]);
    expect(idsOf(msg!.content)).toEqual(['tc_m1_0', 'tc_m1_1']);
  });

  it('keeps one card when a persisted step repeats the open question', () => {
    const [msg] = convertToThreadMessageLike([
      {
        id: 'm1',
        role: 'assistant',
        content: 'x',
        metadata: {
          toolCalls: [
            { toolCallId: 'call_ask', toolName: 'ask_human', args: { question: 'Wer?' } },
          ],
          pendingClarification: {
            askTurnId: 'ask-1',
            toolCallId: 'call_ask',
            question: 'Wer?',
            resolved: false,
          },
        },
      },
    ]);
    expect(idsOf(msg!.content)).toEqual(['call_ask']);
  });
});

describe('convertToThreadMessageLike — grant cards', () => {
  const grant = {
    serverId: 's1',
    serverName: 'Demo',
    added: ['themes-get_theme'],
    changed: [],
    threadId: 't1',
  };

  it('restores the card, and an answered one keeps its decision', () => {
    const [message] = convertToThreadMessageLike([
      assistant({ toolGrants: [grant, { ...grant, serverId: 's2', resolved: 'session' }] }),
    ]);
    const cards = message?.content.filter((part) => part.type === 'tool-call') ?? [];

    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({ toolCallId: 'mcp_tool_grant:s1', args: grant });
    expect(cards[1]).toMatchObject({ args: { serverId: 's2', resolved: 'session' } });
  });
});

describe('convertToThreadMessageLike — confirm cards', () => {
  it('restores persisted cards and drops invalid ones', () => {
    const [message] = convertToThreadMessageLike([
      assistant({
        confirmActions: [
          { actionId: 'a1', type: 'change_friend_settings', title: 'Einstellungen ändern' },
          { actionId: 42 },
        ],
      }),
    ]);
    expect(message?.metadata?.custom?.confirmActions).toEqual([
      expect.objectContaining({ actionId: 'a1', confirmLabel: 'Bestätigen' }),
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
