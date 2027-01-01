/**
 * Der Rollen-Dreiklang reist nur im Modus `eigener`.
 *
 * `customSystemPrompt`, `roleName` und `roleRef` gehören zusammen. Standen sie
 * getrennt — der Prompt im gemeinsamen Rumpf, die Referenz nur im
 * `eigener`-Zweig —, konnte der Prompttext einer frei getippten Rolle nach dem
 * Wechsel zurück auf „Chat" weiterlaufen, während `roleRef` fehlte. Genau diese
 * Kombination lässt serverseitig `roleBausteinActive` auf false und legte damit
 * die Rezept-Automatik still (#2929 zusammen mit #2928).
 *
 * Run with: pnpm --filter @gruenerator/chat test
 */

import { describe, it, expect, vi } from 'vitest';

import { buildRequestBody, type BuildRequestBodyParams } from './buildRequestBody';

const client = vi.hoisted(() => ({ platform: 'web' }));
vi.mock('../../stores/chatConfigStore', () => ({
  useChatConfigStore: { getState: () => ({ platform: client.platform }) },
}));
vi.mock('../../stores/lastComputeStore', () => ({
  useLastComputeStore: { getState: () => ({ result: null }) },
}));
vi.mock('../clientTools', () => ({ getAvailableClientTools: () => [] }));

const ROLE = { ebene: 'landesverband', rolle: 'Mitarbeiter*in Landesgeschäftsstelle' };

function build(overrides: {
  effectiveMode: BuildRequestBodyParams['effectiveMode'];
  customSystemPrompt?: string | null;
  customRoleName?: string | null;
  customRoleRef?: typeof ROLE | null;
  activeSkillMention?: string | null;
  activeRecipeId?: string | null;
  typedSkillMention?: string | null;
  notebookAnswerMode?: 'auto' | 'chat' | 'praezision';
  formattedMessages?: BuildRequestBodyParams['formattedMessages'];
  notebookSourceRefs?: BuildRequestBodyParams['notebookSourceRefs'];
  currentSharepic?: BuildRequestBodyParams['currentSharepic'];
  temporary?: boolean;
  modelId?: string;
  modelSelectionSource?: 'user' | 'auto';
}): Record<string, unknown> {
  return buildRequestBody({
    effectiveMode: overrides.effectiveMode,
    formattedMessages: overrides.formattedMessages ?? [
      { id: 'm1', role: 'user', parts: [{ type: 'text', text: 'Moin' }] },
    ],
    config: {
      ...(overrides.notebookAnswerMode && { notebookAnswerMode: overrides.notebookAnswerMode }),
      ...(overrides.modelId !== undefined && { modelId: overrides.modelId }),
      ...(overrides.modelSelectionSource !== undefined && {
        modelSelectionSource: overrides.modelSelectionSource,
      }),
      threadId: 'e4d1c0aa-0000-4000-8000-000000000001',
      customSystemPrompt: overrides.customSystemPrompt ?? null,
      customRoleName: overrides.customRoleName ?? null,
      customRoleRef: overrides.customRoleRef ?? null,
      activeSkillMention: overrides.activeSkillMention ?? null,
      activeRecipeId: overrides.activeRecipeId ?? null,
    } as unknown as BuildRequestBodyParams['config'],
    effectiveAgentId: 'gruenerator-universal',
    typedSkillMention: overrides.typedSkillMention ?? null,
    safeCustomEnabledTools: null,
    extractedAttachments: [],
    notebookIds: [],
    forcedTools: [],
    documentIds: [],
    textIds: [],
    boardIds: [],
    sheetIds: [],
    docMentionIds: [],
    wolkeFiles: [],
    connectFiles: [],
    webpageUrls: [],
    notebookSourceRefs: overrides.notebookSourceRefs ?? [],
    regenerate: false,
    replaceFromMessageId: undefined,
    mergedDocChatIds: [],
    hasDocumentChat: false,
    injectedCurrentDocument: undefined,
    injectedCurrentBoard: undefined,
    injectedCurrentCanvas: undefined,
    injectedAttachmentContext: undefined,
    seededInitialAssistantMessage: undefined,
    ...(overrides.temporary !== undefined ? { temporary: overrides.temporary } : {}),
    currentSharepic: overrides.currentSharepic ?? null,
    currentSocialPost: null,
  });
}

describe('buildRequestBody — modelSelectionSource (DE-Modellkosten-Regel)', () => {
  it('reicht modelId und modelSelectionSource aus der Config unverändert durch', () => {
    const body = build({
      effectiveMode: 'chat',
      modelId: 'gruenerator-ultra',
      modelSelectionSource: 'user',
    });
    expect(body.modelId).toBe('gruenerator-ultra');
    expect(body.modelSelectionSource).toBe('user');
  });

  it('übernimmt die automatische Quelle als auto', () => {
    const body = build({
      effectiveMode: 'chat',
      modelId: 'gruenerator-ultra',
      modelSelectionSource: 'auto',
    });
    expect(body.modelSelectionSource).toBe('auto');
  });
});

describe('buildRequestBody — der Rollen-Dreiklang', () => {
  it('schickt im Modus eigener Prompt, Bezeichnung und Referenz', () => {
    const body = build({
      effectiveMode: 'eigener',
      customSystemPrompt: 'Du bist Sprecher*in des Klimabeirats.',
      customRoleName: ROLE.rolle,
      customRoleRef: ROLE,
    });
    expect(body.customSystemPrompt).toBe('Du bist Sprecher*in des Klimabeirats.');
    expect(body.roleName).toBe(ROLE.rolle);
    expect(body.roleRef).toEqual(ROLE);
    expect(body.agentId).toBeNull();
  });

  // Der Befund aus #2929: ein liegengebliebener Prompt einer frei getippten
  // Rolle lief hier weiter mit, obwohl der Chip längst weg war.
  it('schickt im Modus chat KEINEN Rollen-Prompt, auch wenn einer im Zustand liegt', () => {
    const body = build({
      effectiveMode: 'chat',
      customSystemPrompt: 'Du bist Sprecher*in des Klimabeirats.',
      customRoleName: ROLE.rolle,
      customRoleRef: ROLE,
    });
    expect(body.customSystemPrompt).toBeUndefined();
    expect(body.roleName).toBeUndefined();
    expect(body.roleRef).toBeUndefined();
    expect(body.agentId).toBe('gruenerator-universal');
  });

  it('lässt im Modus eigener ohne Rolle alle drei Felder weg', () => {
    const body = build({ effectiveMode: 'eigener' });
    expect(body.customSystemPrompt).toBeUndefined();
    expect(body.roleName).toBeUndefined();
    expect(body.roleRef).toBeUndefined();
  });

  it('trägt eine Katalogrolle als reine Referenz, ohne Prompttext', () => {
    // Der Auftrag einer Katalogrolle ist parteiintern und wird server-seitig
    // aufgelöst — der Client kennt ihn gar nicht.
    const body = build({
      effectiveMode: 'eigener',
      customRoleName: ROLE.rolle,
      customRoleRef: ROLE,
    });
    expect(body.customSystemPrompt).toBeUndefined();
    expect(body.roleRef).toEqual(ROLE);
  });
});

describe('buildRequestBody — activeRecipeId', () => {
  it('carries the ambient recipe id alongside its skill mention', () => {
    const body = build({
      effectiveMode: 'chat',
      activeSkillMention: 'omveinladungen',
      activeRecipeId: 'recipe-omv-1',
    });
    expect(body.activeSkillMention).toBe('omveinladungen');
    expect(body.activeRecipeId).toBe('recipe-omv-1');
  });

  it('leaves it out for a system skill (no id set)', () => {
    const body = build({ effectiveMode: 'chat', activeSkillMention: 'presse' });
    expect(body.activeSkillMention).toBe('presse');
    expect(body.activeRecipeId).toBeUndefined();
  });

  it('drops the ambient recipe id when the message types its own mention', () => {
    const body = build({
      effectiveMode: 'chat',
      activeSkillMention: 'omveinladungen',
      activeRecipeId: 'recipe-omv-1',
      typedSkillMention: 'presse',
    });
    expect(body.activeSkillMention).toBe('presse');
    expect(body.activeRecipeId).toBeUndefined();
  });

  it('carries the composer chip alongside a typed mention, so the server sees both picks', () => {
    const body = build({
      effectiveMode: 'chat',
      activeSkillMention: 'buerger-berlin',
      typedSkillMention: 'rechtsstand',
    });
    expect(body.activeSkillMention).toBe('rechtsstand');
    expect(body.ambientSkillMention).toBe('buerger-berlin');
  });

  it('sends no ambient mention without a typed one, or when both are the same', () => {
    expect(
      build({ effectiveMode: 'chat', activeSkillMention: 'presse' }).ambientSkillMention
    ).toBeUndefined();
    expect(
      build({ effectiveMode: 'chat', activeSkillMention: 'presse', typedSkillMention: 'presse' })
        .ambientSkillMention
    ).toBeUndefined();
  });
});

describe('buildRequestBody — notebook history', () => {
  it('never sends answerMode, and the history entries carry none', () => {
    const body = build({
      effectiveMode: 'notebook',
      formattedMessages: [
        { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'Liste alle Quellen' }] },
        { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: '1. …' }] },
        { id: 'u2', role: 'user', parts: [{ type: 'text', text: 'und die zweite?' }] },
      ],
    });
    expect(body).not.toHaveProperty('answerMode');
    expect(body.messages).toEqual([
      { role: 'user', content: 'Liste alle Quellen' },
      { role: 'assistant', content: '1. …' },
      { role: 'user', content: 'und die zweite?' },
    ]);
  });

  it('sends model + modelSelectionSource in the notebook branch (mobile notebook chat; the endpoint reads `model`, not `modelId`)', () => {
    const body = build({
      effectiveMode: 'notebook',
      modelId: 'gruenerator-ultra',
      modelSelectionSource: 'user',
    });
    expect(body.model).toBe('gruenerator-ultra');
    expect(body.modelSelectionSource).toBe('user');
    expect(body).not.toHaveProperty('modelId');
  });

  it('chat branch keeps the chat-contract field name `modelId`', () => {
    const body = build({
      effectiveMode: 'chat',
      modelId: 'gruenerator-ultra',
      modelSelectionSource: 'user',
    });
    expect(body.modelId).toBe('gruenerator-ultra');
    expect(body.modelSelectionSource).toBe('user');
  });
});

describe('buildRequestBody — notebookSourceRefs', () => {
  const ref = { collectionId: 'hamburg-system', sourceUrl: 'https://gruene-hamburg.de/hitze' };

  it('declares every sharepic size this bundle can show', () => {
    expect(build({ effectiveMode: 'chat' }).sharepicSizes).toEqual(['4:5', '3:4', '1:1', '9:16']);
  });

  it('sends the documents handed over from the reader', () => {
    expect(build({ effectiveMode: 'chat', notebookSourceRefs: [ref] }).notebookSourceRefs).toEqual([
      ref,
    ]);
  });

  it('leaves the field out when there are none', () => {
    expect(build({ effectiveMode: 'chat' }).notebookSourceRefs).toBeUndefined();
  });
});

describe('buildRequestBody — Bereich markieren', () => {
  it('schickt die Markierung mit currentSharepic', () => {
    const region = { page: 2, x: 0.1, y: 0.1, w: 0.4, h: 0.4 };
    const body = build({
      effectiveMode: 'chat',
      currentSharepic: { variantId: 'v1', canvasId: 'c1', canvasType: 'zitat-pure', region },
    });
    expect((body.currentSharepic as { region: unknown }).region).toEqual(region);
  });
});

describe('buildRequestBody — Temporärer Chat', () => {
  it('sends temporary on a turn of an existing temporary thread too', () => {
    // The thread id is already set: the flag still travels, so a server that
    // has to re-create a reaped thread keeps it temporary.
    const body = build({ effectiveMode: 'chat', temporary: true });
    expect(body.threadId).toBeTruthy();
    expect(body.temporary).toBe(true);
  });

  it('omits it otherwise', () => {
    expect(build({ effectiveMode: 'chat', temporary: false })).not.toHaveProperty(
      'temporary',
      false
    );
    expect(build({ effectiveMode: 'chat' }).temporary).toBeUndefined();
  });
});

describe('buildRequestBody — MCP elicitation', () => {
  it('offers it only where the card is drawn', () => {
    expect(build({ effectiveMode: 'chat' }).mcpElicitation).toBe(true);
    client.platform = 'mobile';
    expect(build({ effectiveMode: 'chat' }).mcpElicitation).toBe(false);
    client.platform = 'web';
  });
});

describe('buildRequestBody — design card of link pages and cards', () => {
  const cards = () => build({ effectiveMode: 'chat' }).confirmActions as string[];

  it('announces create_site_form on the web', () => {
    client.platform = 'web';
    expect(cards()).toContain('create_site_form');
  });

  it('does not announce it in the app, which has no card for it', () => {
    client.platform = 'mobile';
    expect(cards()).not.toContain('create_site_form');
    expect(cards()).toContain('save_as_doc');
    client.platform = 'web';
  });
});
