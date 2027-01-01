/**
 * Entwürfe je Thread über `composer.textChange`: gespeichert wird, was die
 * Person tippt, unter der `remoteId` des Threads; Senden löscht; beim Öffnen
 * kommt der Entwurf in einen leeren Composer zurück. Läuft gegen die echte
 * RemoteThreadList-Runtime, nicht gegen Attrappen der Events.
 */
import {
  AssistantRuntimeProvider,
  useLocalRuntime,
  useRemoteThreadListRuntime,
  type AssistantRuntime,
  type ChatModelAdapter,
  type RemoteThreadListAdapter,
} from '@assistant-ui/react';
import { act, render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clearAllDrafts, loadDraft, offerDraft, saveDraft } from '../lib/composerDrafts';

import { useComposerDraftPersistence } from './useComposerDraftPersistence';

import type * as ThreadListAdapterModule from '../runtime/GrueneratorThreadListAdapter';

const temporary = vi.hoisted(() => new Set<string>());
vi.mock('../runtime/GrueneratorThreadListAdapter', async (importOriginal) => ({
  ...(await importOriginal<typeof ThreadListAdapterModule>()),
  isThreadTemporary: (remoteId: string) => temporary.has(remoteId),
}));

const adapter: RemoteThreadListAdapter = {
  async list() {
    return {
      threads: ['thread-a', 'thread-b', 'thread-tmp'].map((remoteId) => ({
        remoteId,
        status: 'regular' as const,
      })),
    };
  },
  async fetch(remoteId: string) {
    return { remoteId, status: 'regular' as const };
  },
  async initialize() {
    return { remoteId: 'minted-thread' };
  },
  async rename() {},
  async archive() {},
  async unarchive() {},
  async delete() {},
  async generateTitle() {
    throw new Error('not used');
  },
};

const modelAdapter: ChatModelAdapter = {
  async *run() {
    yield { content: [{ type: 'text', text: 'Antwort' }] };
  },
};

let leave: () => void;
let back: () => void;

function useTestThreadRuntime() {
  return useLocalRuntime(modelAdapter);
}

function DraftPersistence() {
  useComposerDraftPersistence();
  return null;
}

async function mount() {
  const box: { current: AssistantRuntime | null } = { current: null };
  function Harness({ view = true }: { view?: boolean }) {
    const runtime = useRemoteThreadListRuntime({ runtimeHook: useTestThreadRuntime, adapter });
    useEffect(() => {
      box.current = runtime;
    }, [runtime]);
    return (
      <AssistantRuntimeProvider runtime={runtime}>
        {view && <DraftPersistence />}
      </AssistantRuntimeProvider>
    );
  }
  const { rerender } = render(<Harness />);
  /** Die Chat-Ansicht verlassen; die Runtime lebt weiter. */
  leave = () => rerender(<Harness view={false} />);
  back = () => rerender(<Harness />);
  const runtime = box.current as AssistantRuntime | null;
  if (!runtime) throw new Error('runtime not mounted');
  await waitFor(() => expect(runtime.threads.getState().threadIds).toContain('thread-a'));
  return runtime;
}

async function open(runtime: AssistantRuntime, threadId: string) {
  await act(async () => {
    await runtime.threads.switchToThread(threadId);
  });
  await waitFor(() => expect(runtime.threads.getState().mainThreadId).toBe(threadId));
}

function type(runtime: AssistantRuntime, text: string) {
  act(() => {
    runtime.thread.composer.setText(text, { origin: 'user' });
  });
}

beforeEach(() => {
  localStorage.clear();
  temporary.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useComposerDraftPersistence', () => {
  it('persists typed text under the thread remoteId', async () => {
    const runtime = await mount();
    await open(runtime, 'thread-a');
    type(runtime, 'Halbfertig');
    await waitFor(() => expect(loadDraft('thread-a')).toBe('Halbfertig'), { timeout: 2000 });
    expect(loadDraft('thread-b')).toBeNull();
  });

  it('drops a pending write when all drafts are cleared (logout mid-typing)', async () => {
    const runtime = await mount();
    await open(runtime, 'thread-a');
    type(runtime, 'Nach dem Abmelden weg');
    await act(async () => {});
    clearAllDrafts();
    await new Promise((r) => setTimeout(r, 500));
    expect(loadDraft('thread-a')).toBeNull();
  });

  it('clears the draft on send', async () => {
    const runtime = await mount();
    await open(runtime, 'thread-a');
    type(runtime, 'Gleich weg');
    await waitFor(() => expect(loadDraft('thread-a')).toBe('Gleich weg'), { timeout: 2000 });
    act(() => {
      runtime.thread.composer.send();
    });
    await waitFor(() => expect(loadDraft('thread-a')).toBeNull());
  });

  it('restores the draft into an empty composer when the thread opens', async () => {
    saveDraft('thread-b', 'Wiederhergestellt');
    const runtime = await mount();
    await open(runtime, 'thread-b');
    await waitFor(() => expect(runtime.thread.composer.getState().text).toBe('Wiederhergestellt'));
  });

  it('does not overwrite a non-empty composer on restore', async () => {
    const runtime = await mount();
    await open(runtime, 'thread-a');
    type(runtime, 'Schon da');
    await open(runtime, 'thread-b');
    // Ein anderer Tab hat inzwischen einen älteren Stand geschrieben.
    saveDraft('thread-a', 'Älterer Entwurf');
    await open(runtime, 'thread-a');
    await new Promise((r) => setTimeout(r, 50));
    expect(runtime.thread.composer.getState().text).toBe('Schon da');
  });

  it('setzt ein Angebot beim erneuten Öffnen desselben Threads ein, ohne zu senden', async () => {
    const runtime = await mount();
    await open(runtime, 'thread-a');
    leave();
    offerDraft('thread-a', 'Erster Vorschlag');
    back();
    await waitFor(() => expect(runtime.thread.composer.getState().text).toBe('Erster Vorschlag'));

    leave();
    offerDraft('thread-a', 'Zweiter Vorschlag');
    back();
    await waitFor(() => expect(runtime.thread.composer.getState().text).toBe('Zweiter Vorschlag'));
    expect(runtime.thread.getState().messages).toHaveLength(0);
  });

  it('does not persist programmatic (external) writes', async () => {
    const runtime = await mount();
    await open(runtime, 'thread-a');
    act(() => {
      runtime.thread.composer.setText('Vorlage aus dem Rezept', { origin: 'external' });
    });
    await new Promise((r) => setTimeout(r, 400));
    expect(loadDraft('thread-a')).toBeNull();
  });

  it('never persists in a temporary thread', async () => {
    temporary.add('thread-tmp');
    saveDraft('thread-tmp', 'Darf nicht zurückkommen');
    const runtime = await mount();
    await open(runtime, 'thread-tmp');
    type(runtime, 'Geheim');
    await new Promise((r) => setTimeout(r, 400));
    expect(localStorage.getItem('gruenerator:chat-draft:thread-tmp')).toContain(
      'Darf nicht zurückkommen'
    );
    expect(runtime.thread.composer.getState().text).toBe('Geheim');
  });

  it('ignores edit composers', async () => {
    const runtime = await mount();
    await open(runtime, 'thread-a');
    act(() => {
      runtime.thread.composer.setText('Erste Frage', { origin: 'user' });
      runtime.thread.composer.send();
    });
    await waitFor(() => expect(runtime.thread.getState().messages.length).toBeGreaterThan(0));
    const edit = runtime.thread.getMessageByIndex(0).composer;
    act(() => {
      edit.beginEdit();
      edit.setText('Umformuliert', { origin: 'user' });
    });
    await new Promise((r) => setTimeout(r, 400));
    expect(loadDraft('thread-a')).toBeNull();
  });

  it('does not persist a thread without remoteId', async () => {
    const runtime = await mount();
    type(runtime, 'Neuer Chat');
    await new Promise((r) => setTimeout(r, 400));
    expect(localStorage.length).toBe(0);
  });
});
