import { beforeEach, describe, expect, it } from 'vitest';

import { applyDefaultModel, useAgentStore } from './chatStore';

/**
 * Wer Skill-Mention und angehefteten Konnektor über Thread-Übergänge trägt.
 *
 * Der erste Send eines neuen Chats LEGT den Thread an (lazy `initialize()`
 * bzw. `onThreadCreated` aus dem SSE-Stream) — diese Münz-Stellen rufen
 * `mintThreadFromDraft`: eine Fortsetzung desselben Gesprächs, kein Wechsel.
 * Vorher lief das über `setCurrentThread`, dessen pauschales Abräumen den auf
 * der Startseite angehefteten Konnektor mit dem ersten gestreamten
 * Antwort-Event tötete — Chip weg, Folgefragen ohne MCP-Scope. Dasselbe traf
 * das gewählte Rezept (bekannt vom handgetippten /skill, #2755).
 *
 * `setCurrentThread` bleibt der Navigations-Schreiber (Sidebar/URL-Sync) und
 * räumt WEITERHIN bedingungslos ab — auch bei `null → id`: Der Wechsel vom
 * verlassenen Entwurf in einen bereits existierenden Thread sieht für den
 * Store identisch aus wie das Münzen, und ein dort vergessener Pin darf nicht
 * in einen fremden Thread lecken.
 */

const PINNED = { id: 'system-gesetze', label: 'Gesetze' };

beforeEach(() => {
  useAgentStore.setState({
    currentThreadId: null,
    pinnedConnector: { ...PINNED },
    activeSkillMention: 'presse',
    activeRecipeId: 'recipe-presse-1',
    messageCount: 5,
  });
});

describe('mintThreadFromDraft', () => {
  it('behält Konnektor und Rezept (samt Rezept-Id), wenn der Entwurf zum Thread wird', () => {
    useAgentStore.getState().mintThreadFromDraft('thread-neu');

    const state = useAgentStore.getState();
    expect(state.pinnedConnector).toEqual(PINNED);
    expect(state.activeSkillMention).toBe('presse');
    expect(state.activeRecipeId).toBe('recipe-presse-1');
  });

  it('setzt den restlichen Thread-Zustand beim Münzen trotzdem zurück', () => {
    useAgentStore.getState().mintThreadFromDraft('thread-neu');

    const state = useAgentStore.getState();
    expect(state.currentThreadId).toBe('thread-neu');
    expect(state.messageCount).toBe(0);
  });
});

describe('setCurrentThread', () => {
  it('räumt auch bei Entwurf → existierendem Thread ab (Sidebar-Klick, kein Münzen)', () => {
    useAgentStore.getState().setCurrentThread('thread-fremd');

    const state = useAgentStore.getState();
    expect(state.pinnedConnector).toBeNull();
    expect(state.activeSkillMention).toBeNull();
    expect(state.activeRecipeId).toBeNull();
  });

  it('räumt beim Wechsel zwischen zwei Threads ab', () => {
    useAgentStore.setState({ currentThreadId: 'thread-alt' });

    useAgentStore.getState().setCurrentThread('thread-anderer');

    const state = useAgentStore.getState();
    expect(state.pinnedConnector).toBeNull();
    expect(state.activeSkillMention).toBeNull();
    expect(state.activeRecipeId).toBeNull();
  });

  it('räumt beim Verlassen in den Entwurf ab (neuer Chat)', () => {
    useAgentStore.setState({ currentThreadId: 'thread-alt' });

    useAgentStore.getState().setCurrentThread(null);

    const state = useAgentStore.getState();
    expect(state.pinnedConnector).toBeNull();
    expect(state.activeSkillMention).toBeNull();
    expect(state.activeRecipeId).toBeNull();
  });
});

describe('setActiveSkillMention', () => {
  it('setzt Mention UND Rezept-Id, wenn eine Id mitgegeben wird (Auswahl einer Textform)', () => {
    useAgentStore.getState().setActiveSkillMention('omveinladungen', 'recipe-omv-1');
    expect(useAgentStore.getState().activeSkillMention).toBe('omveinladungen');
    expect(useAgentStore.getState().activeRecipeId).toBe('recipe-omv-1');
  });

  it('räumt eine zuvor gesetzte Rezept-Id ab, wenn ohne Id aufgerufen wird (Systemrezept)', () => {
    useAgentStore.setState({
      activeSkillMention: 'omveinladungen',
      activeRecipeId: 'recipe-omv-1',
    });

    useAgentStore.getState().setActiveSkillMention('presse');

    expect(useAgentStore.getState().activeSkillMention).toBe('presse');
    expect(useAgentStore.getState().activeRecipeId).toBeNull();
  });
});

describe('setSelectedModel — selectedModelSource (DE-Modellkosten-Regel)', () => {
  it('eine Wahl im Wähler markiert die Quelle als user', () => {
    useAgentStore.setState({ selectedModel: 'auto', selectedModelSource: 'restored' });
    useAgentStore.getState().setSelectedModel('gruenerator-ultra');
    expect(useAgentStore.getState().selectedModel).toBe('gruenerator-ultra');
    expect(useAgentStore.getState().selectedModelSource).toBe('user');
    useAgentStore.getState().setSelectedModel('auto');
    expect(useAgentStore.getState().selectedModelSource).toBe('user');
  });

  it('aus Persistenz übernommene Werte bleiben restored', () => {
    useAgentStore.setState({ selectedModel: 'gruenerator-ultra', selectedModelSource: 'restored' });
    expect(useAgentStore.getState().selectedModelSource).toBe('restored');
  });
});

describe('setSelectedAgent / resetThreadContext / resetChatContext', () => {
  it('räumen die Rezept-Id mit der Skill-Mention gemeinsam ab', () => {
    useAgentStore.getState().setSelectedAgent('anderer-agent');
    expect(useAgentStore.getState().activeSkillMention).toBeNull();
    expect(useAgentStore.getState().activeRecipeId).toBeNull();

    useAgentStore.setState({ activeSkillMention: 'presse', activeRecipeId: 'recipe-presse-1' });
    useAgentStore.getState().resetThreadContext();
    expect(useAgentStore.getState().activeSkillMention).toBeNull();
    expect(useAgentStore.getState().activeRecipeId).toBeNull();

    useAgentStore.setState({ activeSkillMention: 'presse', activeRecipeId: 'recipe-presse-1' });
    useAgentStore.getState().resetChatContext();
    expect(useAgentStore.getState().activeSkillMention).toBeNull();
    expect(useAgentStore.getState().activeRecipeId).toBeNull();
  });
});

describe('notebookAnswerMode persistence (v18, v20)', () => {
  const options = useAgentStore.persist.getOptions();
  const migrate = (persisted: Record<string, unknown>, version: number) =>
    options.migrate!(persisted, version) as Record<string, unknown>;

  it('seeds "auto" for a store written before v18', () => {
    const state = migrate({ notebookDepth: 'deep' }, 17);
    expect(state.notebookAnswerMode).toBe('auto');
    expect(state.notebookDepth).toBe('deep');
  });

  it('drops a value that is not a wire mode', () => {
    expect(migrate({ notebookAnswerMode: 'turbo' }, 17).notebookAnswerMode).toBe('auto');
  });

  it('is persisted and settable', () => {
    useAgentStore.getState().setNotebookAnswerMode('manuell');
    expect(useAgentStore.getState().notebookAnswerMode).toBe('manuell');
    const persisted = options.partialize!(useAgentStore.getState()) as Record<string, unknown>;
    expect(persisted.notebookAnswerMode).toBe('manuell');
    expect(options.version).toBe(20);
  });

  it.each([
    ['chat', 'auto'],
    ['praezision', 'auto'],
    ['auto', 'auto'],
    ['manuell', 'manuell'],
  ])('v20 maps a stored %s to %s', (stored, expected) => {
    expect(migrate({ notebookAnswerMode: stored }, 19).notebookAnswerMode).toBe(expected);
  });
});

describe('notebookSourceTiers persistence (v19)', () => {
  const options = useAgentStore.persist.getOptions();

  it('starts empty for a store written before v19 and keeps the rest', () => {
    const state = options.migrate!({ notebookDepth: 'deep' }, 18) as Record<string, unknown>;
    expect(state.notebookSourceTiers).toEqual({});
    expect(state.notebookDepth).toBe('deep');
  });

  it('is set and persisted per notebook', () => {
    useAgentStore.getState().setNotebookSourceTier('landtag-nrw-system', 'documents-first');
    useAgentStore.getState().setNotebookSourceTier('landtag-berlin-system', 'equal');
    const persisted = options.partialize!(useAgentStore.getState()) as Record<string, unknown>;
    expect(persisted.notebookSourceTiers).toEqual({
      'landtag-nrw-system': 'documents-first',
      'landtag-berlin-system': 'equal',
    });
  });
});

describe('applyDefaultModel', () => {
  it('setzt das Standardmodell, solange niemand gewählt hat', () => {
    useAgentStore.setState({ selectedModel: 'auto', selectedModelSource: 'restored' });
    applyDefaultModel('gruenerator-speed');
    expect(useAgentStore.getState().selectedModel).toBe('gruenerator-speed');
    expect(useAgentStore.getState().selectedModelSource).toBe('restored');
  });

  it('überschreibt keine Wahl im Composer', () => {
    useAgentStore.getState().setSelectedModel('gruenerator-ultra');
    applyDefaultModel('gruenerator-small');
    expect(useAgentStore.getState().selectedModel).toBe('gruenerator-ultra');
  });

  it('lässt einen unbekannten Wert auf Ausgewogen', () => {
    useAgentStore.setState({ selectedModel: 'auto', selectedModelSource: 'restored' });
    applyDefaultModel('weg-lane' as never);
    expect(useAgentStore.getState().selectedModel).toBe('auto');
  });

  it('null führt zurück auf Ausgewogen', () => {
    useAgentStore.setState({ selectedModel: 'gruenerator-speed', selectedModelSource: 'restored' });
    applyDefaultModel(null);
    expect(useAgentStore.getState().selectedModel).toBe('auto');
  });
});
