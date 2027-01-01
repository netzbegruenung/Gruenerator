/**
 * What the server ADVERTISES, independent of what the tools then do: which
 * collections are reachable, which capabilities are declared, and whether the
 * method is discoverable at all.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

import { getMcpExposedCollections } from '../../config/systemCollectionsConfig.js';

vi.mock('../../services/notebook/NotebookQAService.js', () => ({
  notebookQAService: { askSingleCollection: vi.fn() },
}));
vi.mock('../../database/services/NotebookQdrantHelper.js', () => ({
  NotebookQdrantHelper: class {},
}));
vi.mock('../../services/user/ProfileService.js', () => ({
  getProfileService: () => ({ getProfileById: vi.fn() }),
}));
vi.mock('../../services/monitor/UmfragenService.js', () => ({ lookupUmfragen: vi.fn() }));
vi.mock('../../services/monitor/MonitorService.js', () => ({
  findArticles: vi.fn(),
  getKeywordArticles: vi.fn(async () => ({ keywords: [], articles: [] })),
  getLatestSnapshot: vi.fn(async () => ({
    id: 's1',
    createdAt: '2026-12-03T09:15:00Z',
    topics: [{ topic: 'klima', score: 1, articleCount: 9, topArticles: [] }],
    keywords: [{ keyword: 'Klimageld', count: 12, topic: 'klima' }],
    socialTrends: [],
    totalArticles: 9,
    sources: [],
    articlesByLocale: { de: 9, at: 0 },
  })),
  searchArticlesByKeywords: vi.fn(async () => []),
}));
vi.mock('../../services/translation/DeepLService.js', () => ({
  getDeepLService: vi.fn(() => null),
}));
vi.mock('../../services/translation/translate.js', () => ({
  TEXT_MAX_CHARS: 100000,
  translateWithGlossary: vi.fn(),
  translationErrorMessage: () => 'Fehler',
}));
vi.mock('../chat/agents/directSearchExecutors.js', () => ({
  executeDirectSearch: vi.fn(),
  executeDirectExamplesSearch: vi.fn(),
  executeDirectPressemitteilungExamples: vi.fn(),
}));
vi.mock('../chat/services/intentExecutionService.js', () => ({
  runBoardGeneration: vi.fn(),
  runDocGeneration: vi.fn(),
}));

const { McpServer } = await import('@modelcontextprotocol/server');
const { buildAuthenticatedMcpServer } = await import('./serverFactory.js');
const { READ_ACTIONS } = await import('../chat/agents/notebookSourceTools.js');
const { WRITE_ACTIONS } = await import('../chat/agents/notebookSourceWriteActions.js');
const { makeBoardsTasksTool } = await import('../chat/agents/personalDataTools.js');

interface Built {
  tools: Map<string, { config: Record<string, unknown> }>;
  prompts: Map<string, { config: Record<string, unknown> }>;
  resources: Map<string, string>;
  instructions: string;
}

function build(
  scopes: string[],
  extra: {
    sitesEntitled?: boolean;
    schedulePollsEntitled?: boolean;
    calendarEntitled?: boolean;
    meetingsEntitled?: boolean;
  } = {}
): Built {
  const out: Built = {
    tools: new Map(),
    prompts: new Map(),
    resources: new Map(),
    instructions: '',
  };
  const spies = [
    vi.spyOn(McpServer.prototype, 'registerTool').mockImplementation((name, config) => {
      out.tools.set(name as string, { config: config as Record<string, unknown> });
      return {} as never;
    }),
    vi.spyOn(McpServer.prototype, 'registerPrompt').mockImplementation((name, config) => {
      out.prompts.set(name as string, { config: config as Record<string, unknown> });
      return {} as never;
    }),
    vi.spyOn(McpServer.prototype, 'registerResource').mockImplementation((name, uri) => {
      out.resources.set(name as string, String(uri));
      return {} as never;
    }),
  ];
  try {
    const server = buildAuthenticatedMcpServer({
      userId: 'user-1',
      scopes: new Set(scopes),
      userLocale: 'de-DE',
      ...extra,
      req: { app: { locals: {} } } as never,
    });
    out.instructions = (server.server as unknown as { _instructions: string })._instructions;
  } finally {
    spies.forEach((s) => s.mockRestore());
  }
  return out;
}

/** `collection` is an enum behind a `.default()` on one tool and bare on the
 *  other; read the options through the wrapper so both are comparable. */
function enumOptions(built: Built, tool: string, field: string): string[] {
  const shape = built.tools.get(tool)?.config.inputSchema as
    | Record<
        string,
        {
          options?: string[];
          removeDefault?: () => { options?: string[] };
          unwrap?: () => { options?: string[] };
        }
      >
    | undefined;
  const entry = shape?.[field];
  if (!entry) throw new Error(`${tool}.${field} not registered`);
  const inner =
    typeof entry.removeDefault === 'function'
      ? entry.removeDefault()
      : typeof entry.unwrap === 'function'
        ? entry.unwrap()
        : entry;
  return inner.options ?? [];
}

beforeEach(() => vi.clearAllMocks());

describe('sites tools', () => {
  it('lists them only for accounts with the Sites unlock', () => {
    const scopes = ['content:read', 'content:write'];
    expect([...build(scopes).tools.keys()].filter((n) => /^sites?_/.test(n))).toEqual([]);
    expect([...build(scopes, { sitesEntitled: true }).tools.keys()]).toEqual(
      expect.arrayContaining([
        'sites_lesen',
        'site_anlegen',
        'site_form_anlegen',
        'site_bearbeiten',
        'site_veroeffentlichen',
        'site_neu_aufbauen',
      ])
    );
  });
});

describe('Terminumfragen tools', () => {
  const names = (scopes: string[], schedulePollsEntitled: boolean) =>
    [...build(scopes, { schedulePollsEntitled }).tools.keys()].filter((n) =>
      n.startsWith('terminumfrage')
    );

  it('lists them only for accounts that may create polls, by scope', () => {
    expect(names(['content:read', 'content:write', 'groups:write'], false)).toEqual([]);
    expect(names(['content:read'], true)).toEqual(['terminumfragen_lesen']);
    expect(names(['content:read', 'content:write'], true)).not.toContain('terminumfrage_teilen');
    expect(names(['content:read', 'content:write', 'groups:write'], true)).toHaveLength(7);
  });
});

describe('Meeting and calendar tools', () => {
  const MEETING_TOOLS = [
    'kalender_lesen',
    'meetings_lesen',
    'meeting_aufgaben_uebernehmen',
    'meeting_teilen',
    'termin_anlegen',
    'termin_bearbeiten',
    'termin_loeschen',
  ];
  const names = (scopes: string[], entitled: boolean, calendarEntitled = entitled) =>
    [...build(scopes, { calendarEntitled, meetingsEntitled: entitled }).tools.keys()].filter((n) =>
      MEETING_TOOLS.includes(n)
    );

  it('lists them only for accounts that may use meetings, by scope', () => {
    expect(names(['content:read', 'content:write', 'groups:write'], false)).toEqual([]);
    expect(names(['content:read'], true)).toEqual(['kalender_lesen', 'meetings_lesen']);
    expect(names(['content:read', 'content:write', 'groups:write'], false, true)).toEqual([
      'kalender_lesen',
      'termin_anlegen',
      'termin_bearbeiten',
      'termin_loeschen',
    ]);
    expect(names(['content:read', 'content:write'], true)).toEqual(
      MEETING_TOOLS.filter((n) => n !== 'meeting_teilen')
    );
    expect(names(['content:read', 'content:write', 'groups:write'], true)).toEqual(MEETING_TOOLS);
  });
});

describe('search collections', () => {
  it('offers every mcp-exposed collection, not the chat agent’s narrower list', () => {
    // The chat allow-list has eight entries; the canonical config marks far
    // more as exposed, and v1 has served them all along.
    const expected = getMcpExposedCollections()
      .map((c) => c.key)
      .filter((k) => k !== 'examples')
      .sort();

    expect(enumOptions(build(['search']), 'gruenerator_search', 'collection')).toEqual(expected);
    expect(expected.length).toBeGreaterThan(15);
  });

  it('reaches the Landesverbände, which the chat list omits', () => {
    const options = enumOptions(build(['search']), 'gruenerator_search', 'collection');
    for (const lv of ['hessen', 'bayern', 'berlin', 'thueringen']) {
      expect(options).toContain(lv);
    }
  });

  it('offers the same collections for filter discovery as for search', () => {
    const built = build(['search']);
    expect(enumOptions(built, 'gruenerator_get_filters', 'collection')).toEqual(
      enumOptions(built, 'gruenerator_search', 'collection')
    );
  });
});

describe('method discovery', () => {
  it('publishes prompts and resources even to a connection with no scopes', () => {
    // A client reads the method before it has anything to search. Die
    // Agenten-Prompts hängen aus demselben Grund an keinem Scope: sie sind
    // reiner Text und geben nichts frei.
    const built = build([]);
    const prompts = [...built.prompts.keys()];
    expect(prompts).toContain('recherche');
    expect(prompts).toContain('notebook-antwort');
    // Frozen alias: clients that bookmarked the pre-rename name keep working.
    expect(prompts).toContain('notizbuch-antwort');
    expect(built.resources.get('methode')).toBe('gruenerator://methode');
    expect(built.resources.get('sammlungen')).toBe('gruenerator://sammlungen');
  });

  it('trägt die Agenten als Prompts ohne den gruenerator-Präfix', () => {
    const prompts = [...build([]).prompts.keys()];
    // Der Präfix ist eine Registry-Konvention, kein Teil des Prompt-Namens —
    // und die Namen sind F0: eine Client-Konfiguration nennt sie wörtlich.
    expect(prompts.some((p) => p.startsWith('gruenerator-'))).toBe(false);
    expect(prompts).toContain('wahlprogramm');
    expect(prompts).toContain('universal');
  });

  it('points the search tool at the method rather than restating it', () => {
    const description = build(['search']).tools.get('gruenerator_search')!.config
      .description as string;
    expect(description).toContain('gruenerator://methode');
    expect(description).toContain('gruenerator://sammlungen');
  });

  it('registers filter discovery only together with the search scope', () => {
    expect(build(['search']).tools.has('gruenerator_get_filters')).toBe(true);
    expect(build(['content:read']).tools.has('gruenerator_get_filters')).toBe(false);
  });
});

describe('groups feed actions', () => {
  const actionsOf = (built: Built): string[] => {
    const shape = built.tools.get('groups')?.config.inputSchema as
      Record<string, { options?: string[] }> | undefined;
    return shape?.action?.options ?? [];
  };

  it('offers feed and aufgaben read-only with groups:read', () => {
    const actions = actionsOf(build(['groups:read']));
    expect(actions).toEqual(expect.arrayContaining(['feed', 'aufgaben']));
    expect(actions).not.toContain('post');
    expect(actions).not.toContain('comment');
    expect(actions).not.toContain('aufgabe_setzen');
  });

  it('offers post, comment and aufgabe_setzen only with groups:write, in groups_write', () => {
    const built = build(['groups:read', 'groups:write']);
    expect(actionsOf(built)).toEqual(expect.arrayContaining(['feed', 'aufgaben']));
    expect(enumOptions(built, 'groups_write', 'action')).toEqual(
      expect.arrayContaining(['post', 'comment', 'aufgabe_setzen'])
    );
    expect(build(['groups:read']).tools.has('groups_write')).toBe(false);
  });
});

describe('notebook source management', () => {
  it('offers the notebook_quellen write actions and notebooks update only with content:write', () => {
    const writer = build(['content:read', 'content:write']);
    // Aus den Werkzeug-Listen abgeleitet: kommt dort eine Aktion dazu, zieht
    // der MCP-Server mit, ohne dass diese Liste gepflegt werden muss.
    expect(enumOptions(writer, 'notebook_quellen', 'action')).toEqual([...READ_ACTIONS]);
    expect(enumOptions(writer, 'notebook_quellen_write', 'action')).toEqual([...WRITE_ACTIONS]);
    expect(enumOptions(writer, 'notebooks_write', 'action')).toContain('update');
    expect(enumOptions(writer, 'notebooks', 'action')).not.toContain('update');

    const reader = build(['content:read']);
    expect(enumOptions(reader, 'notebook_quellen', 'action')).toEqual([...READ_ACTIONS]);
    expect(reader.tools.has('notebook_quellen_write')).toBe(false);
    expect(reader.tools.has('notebooks_write')).toBe(false);
  });
});

/**
 * Anthropic's connector directory rejects a tool without a `title`, without the
 * read/destructive hints, with a name over 64 characters, or one that both
 * reads and writes through an `action` parameter
 * (https://claude.com/docs/connectors/building/review-criteria.md).
 */
describe('connector directory criteria', () => {
  const ALL_SCOPES = [
    'search',
    'content:read',
    'content:write',
    'groups:read',
    'groups:write',
    'media:read',
    'media:write',
  ];
  // Every action a read-only tool may expose. A new read action lands here; a
  // write action never does.
  const READS = new Set<string>([
    ...READ_ACTIONS,
    'list',
    'get',
    'search',
    'overview',
    'find',
    'tree',
    'content',
    'feed',
    'aufgaben',
    'list_boards',
    'get_cards',
    'get_card',
    'my_tasks',
    'list_comments',
    'transcript',
    'recent',
    'list_connections',
  ]);

  it('gives every tool a title, both hints and a short name', () => {
    const built = build(ALL_SCOPES, { calendarEntitled: true, meetingsEntitled: true });
    expect(built.tools.size).toBeGreaterThan(20);
    for (const [name, { config }] of built.tools) {
      expect(name.length, name).toBeLessThanOrEqual(64);
      expect(typeof config.title === 'string' && config.title.length > 0, name).toBe(true);
      const hints = config.annotations as Record<string, unknown> | undefined;
      expect(typeof hints?.readOnlyHint, name).toBe('boolean');
      expect(typeof hints?.destructiveHint, name).toBe('boolean');
      // Directory policy §5.E: the title is an annotation too.
      expect(hints?.title, name).toBe(config.title);
    }
  });

  // OpenAI's directory scan flags a write tool that reaches outside the
  // Grünerator (Wolke, a fetched web page, a public listing) but claims
  // openWorldHint: false.
  it('marks write tools that reach outside the Grünerator as open-world', () => {
    const tools = build(ALL_SCOPES).tools;
    for (const name of ['notebooks_write', 'notebook_quellen_write', 'groups_write']) {
      const hints = tools.get(name)?.config.annotations as { openWorldHint?: boolean };
      expect(hints?.openWorldHint, name).toBe(true);
    }
  });

  it('keeps groups_write closed-world when it only offers add_text', () => {
    const tools = build(ALL_SCOPES.filter((scope) => scope !== 'groups:write')).tools;
    const hints = tools.get('groups_write')?.config.annotations as { openWorldHint?: boolean };
    expect(hints?.openWorldHint).toBe(false);
  });

  it('never mixes read and write actions in one tool', () => {
    for (const [name, { config }] of build(ALL_SCOPES).tools) {
      const shape = config.inputSchema as Record<string, { options?: string[] }> | undefined;
      const actions = shape?.action?.options;
      if (!actions) continue;
      const readOnly = (config.annotations as { readOnlyHint?: boolean }).readOnlyHint === true;
      const offending = actions.filter((a) => READS.has(a) !== readOnly);
      expect(offending, `${name} (${readOnly ? 'read-only' : 'write'})`).toEqual([]);
    }
  });
});

describe('board tools', () => {
  const ALL = ['content:read', 'content:write'];

  // The lock against drift: a new chat board action has to land in exactly one MCP tool.
  it('every boards_tasks chat action is exposed by exactly one MCP board tool', () => {
    const chatTool = makeBoardsTasksTool({
      state: {} as never,
      sse: {} as never,
      threadId: null,
      sourceRegistry: {} as never,
    }) as unknown as { inputSchema: { shape: { action: { options: string[] } } } };
    const chatActions = [...chatTool.inputSchema.shape.action.options].sort();
    const built = build(ALL);
    const exposed = ['boards_tasks', 'boards_tasks_write', 'boards_delete'].flatMap((tool) =>
      enumOptions(built, tool, 'action')
    );
    expect([...exposed].sort()).toEqual(chatActions);
  });

  it('boards_delete holds the destructive actions and is marked destructive', () => {
    const built = build(ALL);
    expect(enumOptions(built, 'boards_delete', 'action').sort()).toEqual([
      'delete_board',
      'delete_card',
      'delete_column',
    ]);
    const hints = built.tools.get('boards_delete')?.config.annotations as {
      destructiveHint?: boolean;
    };
    expect(hints.destructiveHint).toBe(true);
    expect(build(['content:read']).tools.has('boards_delete')).toBe(false);
  });
});

describe('edit_artifact', () => {
  it('is offered only with content:write', () => {
    expect(build(['content:read', 'content:write']).tools.has('edit_artifact')).toBe(true);
    expect(build(['content:read']).tools.has('edit_artifact')).toBe(false);
  });
});

describe('briefing_lesen', () => {
  it('is offered with the search scope only', () => {
    expect(build(['search']).tools.has('briefing_lesen')).toBe(true);
    expect(build(['content:read']).tools.has('briefing_lesen')).toBe(false);
  });

  it('keeps the topics when no article matches, instead of reporting no hits', async () => {
    let handler: ((args: Record<string, unknown>) => Promise<unknown>) | null = null;
    const spy = vi
      .spyOn(McpServer.prototype, 'registerTool')
      .mockImplementation((name, _config, cb) => {
        if (name === 'briefing_lesen') handler = cb as typeof handler;
        return {} as never;
      });
    try {
      buildAuthenticatedMcpServer({
        userId: 'user-1',
        scopes: new Set(['search']),
        userLocale: 'de-DE',
        req: { app: { locals: {} } } as never,
      });
    } finally {
      spy.mockRestore();
    }

    const out = (await handler!({ bereiche: ['themen'] })) as {
      content: Array<{ text: string }>;
      isError?: boolean;
    };
    expect(out.isError).toBeFalsy();
    expect(out.content[0]!.text).toContain('Klima & Umwelt');
    expect(out.content[0]!.text).not.toContain('Keine Treffer');
  });
});

describe('read_artifact', () => {
  it('is offered with content:read and absent without it', () => {
    expect(build(['content:read']).tools.has('read_artifact')).toBe(true);
    expect(build(['search']).tools.has('read_artifact')).toBe(false);
  });
});

describe('text_uebersetzen', () => {
  it('is offered with the search scope and a DeepL key, read-only', async () => {
    const { getDeepLService } = await import('../../services/translation/DeepLService.js');
    vi.mocked(getDeepLService).mockReturnValue({} as never);
    const built = build(['search']);
    expect(built.tools.get('text_uebersetzen')?.config.annotations).toMatchObject({
      readOnlyHint: true,
    });
    expect(build(['content:read']).tools.has('text_uebersetzen')).toBe(false);
  });

  it('is not offered without a DeepL key', async () => {
    const { getDeepLService } = await import('../../services/translation/DeepLService.js');
    vi.mocked(getDeepLService).mockReturnValue(null);
    expect(build(['search']).tools.has('text_uebersetzen')).toBe(false);
  });

  it('passes the input to the translation facade for the calling user', async () => {
    const { getDeepLService } = await import('../../services/translation/DeepLService.js');
    vi.mocked(getDeepLService).mockReturnValue({} as never);
    const { translateWithGlossary } = await import('../../services/translation/translate.js');
    vi.mocked(translateWithGlossary).mockResolvedValue({
      text: 'Hello',
      detectedSourceLang: 'DE',
      targetLang: 'EN-GB',
      billedCharacters: 5,
      glossaryApplied: false,
    } as never);
    let handler: ((args: Record<string, unknown>) => Promise<unknown>) | null = null;
    const spy = vi
      .spyOn(McpServer.prototype, 'registerTool')
      .mockImplementation((name, _config, cb) => {
        if (name === 'text_uebersetzen') handler = cb as typeof handler;
        return {} as never;
      });
    try {
      buildAuthenticatedMcpServer({
        userId: 'user-1',
        scopes: new Set(['search']),
        userLocale: 'de-DE',
        req: { app: { locals: {} } } as never,
      });
      const res = (await handler!({ text: 'Hallo', zielsprache: 'EN-GB' })) as {
        content: Array<{ text: string }>;
      };
      expect(translateWithGlossary).toHaveBeenCalledWith({
        userId: 'user-1',
        text: 'Hallo',
        targetLang: 'EN-GB',
        sourceLang: null,
        formality: null,
      });
      expect(res.content[0]!.text).toContain('Hello');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('the instructions', () => {
  it('name calendar and meeting tools only for accounts that may use them', () => {
    const without = build(['content:read', 'content:write']).instructions;
    expect(without).toContain('gruenerator_search');
    expect(without).not.toMatch(/kalender_lesen|termin_|meetings_lesen/);
    const entitled = build(['content:read'], {
      calendarEntitled: true,
      meetingsEntitled: true,
    }).instructions;
    expect(entitled).toMatch(/kalender_lesen.*termin_anlegen[\s\S]*meetings_lesen/);
  });
});
