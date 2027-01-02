import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  ThreadPrimitive,
  useLocalRuntime,
  type ChatModelAdapter,
} from '@assistant-ui/react';
import { Announcer } from '@gruenerator/ui';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearAllDrafts } from '../../lib/composerDrafts';
import { useUserProfileStore } from '../../stores/userProfileStore';

import { ComposerShell } from './ComposerShell';
import { finishShellHandover, getShellDraft, updateShellDraft } from './composerShellDraft';
import { ComposerShellHandover } from './ComposerShellHandover';

const run = vi.fn(async () => ({ content: [{ type: 'text' as const, text: 'ok' }] }));
const model: ChatModelAdapter = { run: run as unknown as ChatModelAdapter['run'] };

function Runtime({ children }: { children: ReactNode }) {
  const runtime = useLocalRuntime(model);
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>;
}

// The swap as ChatInner does it on the start page.
function Composer({ surface, ready }: { surface: string; ready: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  useLayoutEffect(() => {
    if (live) finishShellHandover(surface, ref.current);
  }, [live, surface]);
  return (
    <div ref={ref}>
      {!live && <ComposerShell surface={surface} variant="pill" />}
      {ready && (
        <ThreadPrimitive.Root style={live ? undefined : { visibility: 'hidden' }}>
          {!live && <ComposerShellHandover surface={surface} onReady={() => setLive(true)} />}
          <ComposerPrimitive.Root>
            <ComposerPrimitive.Input aria-label="Echtes Feld" />
          </ComposerPrimitive.Root>
        </ThreadPrimitive.Root>
      )}
    </div>
  );
}

// Like GrueneratorChatProvider: the runtime's arrival mounts the page anew.
const page = (ready: boolean, surface = 'start') =>
  ready ? (
    <Runtime key="runtime">
      <Composer surface={surface} ready />
    </Runtime>
  ) : (
    <Composer key="bare" surface={surface} ready={false} />
  );

const shell = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const real = () => screen.findByLabelText<HTMLTextAreaElement>('Echtes Feld');

describe('ComposerShell', () => {
  beforeEach(() => {
    run.mockClear();
    clearAllDrafts();
    useUserProfileStore.setState({ isHydrated: true });
  });

  it('hands text, focus and caret to the real composer', async () => {
    const view = render(page(false));
    expect(shell()).toHaveFocus();
    fireEvent.change(shell(), { target: { value: 'Rede zum Radweg' } });
    shell().setSelectionRange(4, 8);

    view.rerender(page(true));

    const input = await real();
    await waitFor(() => expect(input).toHaveValue('Rede zum Radweg'));
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(input).toHaveFocus();
    expect([input.selectionStart, input.selectionEnd]).toEqual([4, 8]);
    expect(getShellDraft('start').text).toBe('');
    expect(run).not.toHaveBeenCalled();
  });

  it('does not take the focus back from another field', async () => {
    const view = render(page(false));
    act(() => shell().blur());
    view.rerender(page(true));
    expect(await real()).not.toHaveFocus();
  });

  it('sends with Enter as soon as the real composer and the profile are there', async () => {
    useUserProfileStore.setState({ isHydrated: false });
    render(<Announcer />);
    const view = render(page(false));
    fireEvent.change(shell(), { target: { value: 'Hallo' } });
    fireEvent.keyDown(shell(), { key: 'Enter' });
    await waitFor(() =>
      expect(document.querySelector('[data-announcer="polite"]')).toHaveTextContent('Wird gesendet')
    );

    view.rerender(page(true));
    expect(run).not.toHaveBeenCalled();
    act(() => useUserProfileStore.setState({ isHydrated: true }));

    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(await real()).toHaveValue('');
  });

  it('keeps the shell while a word is being composed', async () => {
    const inRuntime = (ready: boolean) => (
      <Runtime>
        <Composer surface="start" ready={ready} />
      </Runtime>
    );
    const view = render(inRuntime(false));
    const field = shell();
    fireEvent.compositionStart(field);
    view.rerender(inRuntime(true));
    expect(field).toBeInTheDocument();

    fireEvent.change(field, { target: { value: 'grün' } });
    expect(field).toBeInTheDocument();
    fireEvent.compositionEnd(field);

    await waitFor(() => expect(field).not.toBeInTheDocument());
    expect(await real()).toHaveValue('grün');
  });

  it('keeps drafts apart per surface and drops them on logout', () => {
    updateShellDraft('project-a', { text: 'geheim' });
    expect(getShellDraft('start').text).toBe('');
    clearAllDrafts();
    expect(getShellDraft('project-a').text).toBe('');
  });
});
