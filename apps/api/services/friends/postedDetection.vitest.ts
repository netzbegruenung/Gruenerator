import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type SocialPost } from './socialPosts.js';

const { query, generateEmbedding, qdrantQuery, recordSignal } = vi.hoisted(() => ({
  query: vi.fn(),
  generateEmbedding: vi.fn(),
  qdrantQuery: vi.fn(),
  recordSignal: vi.fn(),
}));

vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({ query }),
}));
vi.mock('../../database/services/QdrantService/index.js', () => ({
  getQdrantInstance: () => ({
    init: async () => {},
    readClient: () => ({ query: qdrantQuery }),
  }),
}));
vi.mock('../mistral/index.js', () => ({
  mistralEmbeddingService: { init: async () => {}, generateEmbedding },
}));
vi.mock('./friendSignals.js', () => ({ recordSignal, SIGNAL_WINDOW_DAYS: 7 }));

const {
  DETECTION_INTERVAL_MS,
  detectPostedSuggestions,
  matchPostedSuggestion,
  normalizeAccount,
  POSTED_MIN_SIMILARITY,
  suggestionText,
} = await import('./postedDetection.js');
const { SHAREPIC_FAILED_NOTE } = await import('./friendSharepic.js');

const post = (publishedAt: string): SocialPost => ({
  url: `https://example.org/${publishedAt}`,
  platform: 'instagram',
  account: 'gruene_x',
  accountKind: null,
  country: 'DE',
  landesverband: null,
  publishedAt,
  text: 'Text',
});

const DAY = '2026-12-10';

describe('matchPostedSuggestion', () => {
  it('trifft einen ähnlichen Post am Tag selbst', () => {
    const p = post('2026-12-10T09:00:00Z');
    expect(matchPostedSuggestion({ day: DAY }, [{ post: p, score: 0.95 }])).toBe(p);
  });

  it('trifft bis 3 Tage danach', () => {
    const p = post('2026-12-13T20:00:00Z');
    expect(matchPostedSuggestion({ day: DAY }, [{ post: p, score: 0.93 }])).toBe(p);
  });

  it('ignoriert einen Post vor dem Tag', () => {
    expect(
      matchPostedSuggestion({ day: DAY }, [{ post: post('2026-12-09T23:00:00Z'), score: 0.99 }])
    ).toBeNull();
  });

  it('ignoriert einen ähnlichen Post 5 Tage später', () => {
    expect(
      matchPostedSuggestion({ day: DAY }, [{ post: post('2026-12-15T10:00:00Z'), score: 0.99 }])
    ).toBeNull();
  });

  it('ignoriert zu geringe Ähnlichkeit', () => {
    expect(
      matchPostedSuggestion({ day: DAY }, [
        { post: post('2026-12-10T10:00:00Z'), score: POSTED_MIN_SIMILARITY - 0.01 },
      ])
    ).toBeNull();
  });

  it('nimmt den ersten passenden Treffer und überspringt unpassende', () => {
    const late = post('2026-12-20T10:00:00Z');
    const ok = post('2026-12-11T10:00:00Z');
    expect(
      matchPostedSuggestion({ day: DAY }, [
        { post: late, score: 0.99 },
        { post: ok, score: 0.91 },
      ])
    ).toBe(ok);
  });
});

describe('normalizeAccount', () => {
  it('entfernt Leerzeichen und führende @', () => {
    expect(normalizeAccount('@gruene_hennef ')).toBe('gruene_hennef');
    expect(normalizeAccount('gruene_x')).toBe('gruene_x');
    expect(normalizeAccount(' @ ')).toBe('');
  });
});

describe('detectPostedSuggestions', () => {
  // Jeder Aufruf liegt ein Intervall weiter, damit die Drossel nicht greift.
  let clock = 0;
  const nextTick = () => (clock += DETECTION_INTERVAL_MS);
  beforeEach(() => {
    vi.clearAllMocks();
    query.mockResolvedValue([
      { user_id: 'u1', message_id: 'm1', day: DAY, account: '@gruene_x', content: 'Vorschlag' },
    ]);
  });

  it('schreibt bei passendem Treffer genau ein Signal', async () => {
    generateEmbedding.mockResolvedValue([0.1]);
    qdrantQuery.mockResolvedValue({
      points: [
        {
          score: 0.95,
          payload: {
            example_id: 'e1',
            platform: 'instagram',
            content: 'Post',
            published_at: '2026-12-11T10:00:00Z',
          },
        },
      ],
    });
    recordSignal.mockResolvedValue(true);
    expect(await detectPostedSuggestions(nextTick())).toBe(1);
    expect(recordSignal).toHaveBeenCalledTimes(1);
    expect(recordSignal).toHaveBeenCalledWith('u1', { messageId: 'm1' }, 'posted_detected');
    expect(JSON.stringify(qdrantQuery.mock.calls[0])).toContain('"value":"gruene_x"');
  });

  it('liefert 0 und wirft nicht, wenn das Einbetten scheitert', async () => {
    generateEmbedding.mockRejectedValue(new Error('down'));
    expect(await detectPostedSuggestions(nextTick())).toBe(0);
    expect(recordSignal).not.toHaveBeenCalled();
  });

  it('läuft je Prozess höchstens einmal im Intervall', async () => {
    const at = nextTick();
    query.mockResolvedValue([]);
    await detectPostedSuggestions(at);
    await detectPostedSuggestions(at + DETECTION_INTERVAL_MS - 1);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('fragt nur Vorschläge ab, die noch ein Posting finden können', async () => {
    query.mockResolvedValue([]);
    await detectPostedSuggestions(nextTick());
    expect(String(query.mock.calls[0]?.[0])).toContain('CURRENT_DATE - 4');
  });

  it('fragt nur Läufe von Soli', async () => {
    query.mockResolvedValue([]);
    await detectPostedSuggestions(nextTick());
    expect(String(query.mock.calls[0]?.[0])).toContain("r.friend_id = 'social'");
  });
});

describe('suggestionText', () => {
  it('drops the source list and the failed-sharepic note', () => {
    const content = [
      'Heute vor einem Jahr ging es um Windkraft.',
      'Vorschlag: Zehn Jahre Energiewende vor Ort.',
      SHAREPIC_FAILED_NOTE,
      '- [@gruene_x auf Instagram, 13. Dezember 2025](https://example.org/p): „Wind…“',
    ].join('\n\n');
    expect(suggestionText(content)).toBe(
      'Heute vor einem Jahr ging es um Windkraft.\n\nVorschlag: Zehn Jahre Energiewende vor Ort.'
    );
  });

  it('drops evidence without a link, but keeps an ordinary list', () => {
    const list = '- Erster Punkt\n- Zweiter Punkt';
    const evidence =
      '- Termin „Infostand“, 2026-12-24\n- Datei „Rede.docx“ in „Wolke“\n- [Karte „Flyer“, fällig 2026-12-24](/boards/b?card=c)';
    expect(suggestionText(`${list}\n\n${evidence}`)).toBe(list);
  });
});
