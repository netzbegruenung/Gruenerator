/**
 * With an artifact open the composer says what the next message edits.
 */
import { AssistantRuntimeProvider, useLocalRuntime } from '@assistant-ui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';
import { useSharepicLiveStore } from '../../stores/sharepicLiveStore';

import { GrueneratorComposer } from './GrueneratorComposer';

function Harness({ placeholder }: { placeholder?: string }) {
  const runtime = useLocalRuntime({
    run: async function* () {
      yield { content: [{ type: 'text' as const, text: 'x' }] };
    },
  });
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <GrueneratorComposer
        variant="pill"
        showMentions={false}
        showPlusMenu={false}
        showToolToggles={false}
        showModelPicker={false}
        {...(placeholder ? { placeholder } : {})}
      />
    </AssistantRuntimeProvider>
  );
}

function mount(placeholder?: string) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness {...(placeholder ? { placeholder } : {})} />
    </QueryClientProvider>
  );
}

afterEach(() => {
  act(() => {
    useSharepicLiveStore.getState().setActiveVariant(null);
    useArtifactLiveStore.getState().setActiveArtifact(null);
  });
});

describe('GrueneratorComposer — artifact placeholder', () => {
  it('names the active sharepic', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      variantId: 'v1',
      canvasId: null,
      canvasType: 'zitat' as never,
      initialProps: {},
      label: 'Freibad',
    });
    mount();
    expect(screen.getByRole('textbox')).toHaveAttribute(
      'placeholder',
      'Änderung an „Freibad“ beschreiben …'
    );
  });

  it('falls back to „Sharepic“ without a label', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      variantId: 'v1',
      canvasId: null,
      canvasType: 'zitat' as never,
      initialProps: {},
    });
    mount();
    expect(screen.getByRole('textbox')).toHaveAttribute(
      'placeholder',
      'Änderung an „Sharepic“ beschreiben …'
    );
  });

  it('names a revised sharepic by its first slide, never „Überarbeitet“', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      variantId: 'v2',
      canvasId: null,
      canvasType: 'zitat' as never,
      initialProps: { revisionOf: 'v1' },
      label: 'Überarbeitet',
      altText: 'Freibad bleibt',
    });
    mount();
    expect(screen.getByRole('textbox')).toHaveAttribute(
      'placeholder',
      'Änderung an „Freibad bleibt“ beschreiben …'
    );
  });

  it('shortens a long title so the placeholder stays on one line', () => {
    useArtifactLiveStore.getState().setActiveArtifact({
      id: 'd',
      type: 'html',
      title: 'Antrag auf Ausbau des Radwegenetzes in Musterstadt',
      content: '<p/>',
    });
    mount();
    expect(screen.getByRole('textbox')).toHaveAttribute(
      'placeholder',
      'Änderung an „Antrag auf Ausbau des Radwe…“ beschreiben …'
    );
  });

  it('names an active html artifact', () => {
    useArtifactLiveStore
      .getState()
      .setActiveArtifact({ id: 'a', type: 'html', title: 'Seite', content: '<p/>' });
    mount();
    expect(screen.getByRole('textbox')).toHaveAttribute(
      'placeholder',
      'Änderung an „Seite“ beschreiben …'
    );
  });

  it('keeps the default placeholder otherwise and lets an explicit prop win', () => {
    mount();
    expect(screen.getByRole('textbox').getAttribute('placeholder')).not.toMatch(/Änderung/);
  });

  it('lets an explicit placeholder win', () => {
    useSharepicLiveStore.getState().setActiveVariant({
      variantId: 'v1',
      canvasId: null,
      canvasType: 'zitat' as never,
      initialProps: {},
      label: 'Freibad',
    });
    mount('Frage stellen');
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Frage stellen');
  });
});
