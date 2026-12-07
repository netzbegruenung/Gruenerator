import { Announcer } from '@gruenerator/ui';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useRunAnnouncements } from './useRunAnnouncements';

type Status = { type: 'complete' } | { type: 'incomplete'; reason: 'error' | 'cancelled' };
let lastStatus: Status = { type: 'complete' };

vi.mock('@assistant-ui/store', () => ({
  useAuiState: (select: (s: unknown) => unknown) =>
    select({ thread: { messages: [{ role: 'assistant', status: lastStatus }] } }),
}));

function Probe({ isRunning }: { isRunning: boolean }) {
  useRunAnnouncements(isRunning);
  return null;
}

function renderProbe(isRunning: boolean) {
  const view = render(
    <>
      <Announcer />
      <Probe isRunning={isRunning} />
    </>
  );
  return (next: boolean) =>
    view.rerender(
      <>
        <Announcer />
        <Probe isRunning={next} />
      </>
    );
}

function flush() {
  act(() => {
    vi.advanceTimersByTime(100);
  });
}

const region = (p: 'polite' | 'assertive') => document.querySelector(`[data-announcer="${p}"]`);

describe('useRunAnnouncements', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    lastStatus = { type: 'complete' };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says nothing on mount', () => {
    renderProbe(false);
    flush();
    expect(region('polite')).toBeEmptyDOMElement();
  });

  it('announces start and end of a reply', () => {
    const rerender = renderProbe(false);
    rerender(true);
    flush();
    expect(region('polite')).toHaveTextContent('Antwort wird erstellt');
    rerender(false);
    flush();
    expect(region('polite')).toHaveTextContent('Antwort fertig');
  });

  it('announces a failed reply assertively', () => {
    const rerender = renderProbe(true);
    lastStatus = { type: 'incomplete', reason: 'error' };
    rerender(false);
    flush();
    expect(region('assertive')).toHaveTextContent('Antwort fehlgeschlagen');
  });

  it('announces a cancelled reply', () => {
    const rerender = renderProbe(true);
    lastStatus = { type: 'incomplete', reason: 'cancelled' };
    rerender(false);
    flush();
    expect(region('polite')).toHaveTextContent('Antwort abgebrochen');
  });
});
