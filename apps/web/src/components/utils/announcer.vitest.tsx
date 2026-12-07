import { Announcer, announce, useAnnouncement } from '@gruenerator/ui';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { announceFormError, announceFormSuccess } from './accessibilityHelpers';

const region = (p: 'polite' | 'assertive') => document.querySelector(`[data-announcer="${p}"]`);

function flush() {
  act(() => {
    vi.advanceTimersByTime(100);
  });
}

function Probe({ message }: { message: string }) {
  useAnnouncement(message);
  return null;
}

describe('central announcer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders two empty live regions', () => {
    render(<Announcer />);
    expect(region('polite')).toHaveAttribute('aria-live', 'polite');
    expect(region('assertive')).toHaveAttribute('aria-live', 'assertive');
    expect(region('polite')).toBeEmptyDOMElement();
  });

  it('re-announces the same text by clearing first', () => {
    render(<Announcer />);
    act(() => announce('Gespeichert'));
    flush();
    expect(region('polite')).toHaveTextContent('Gespeichert');
    act(() => announce('Gespeichert'));
    expect(region('polite')).toBeEmptyDOMElement();
    flush();
    expect(region('polite')).toHaveTextContent('Gespeichert');
  });

  it('useAnnouncement speaks changes, not the first value', () => {
    const view = render(
      <>
        <Announcer />
        <Probe message="3 Ergebnisse" />
      </>
    );
    flush();
    expect(region('polite')).toBeEmptyDOMElement();
    view.rerender(
      <>
        <Announcer />
        <Probe message="5 Ergebnisse" />
      </>
    );
    flush();
    expect(region('polite')).toHaveTextContent('5 Ergebnisse');
  });

  it('useAnnouncement speaks an assertive message already present on mount, like role=alert', () => {
    function ErrorProbe({ message }: { message: string }) {
      useAnnouncement(message, 'assertive');
      return null;
    }
    render(
      <>
        <Announcer />
        <ErrorProbe message="Speichern fehlgeschlagen." />
      </>
    );
    flush();
    expect(region('assertive')).toHaveTextContent('Speichern fehlgeschlagen.');
  });

  it('routes the old form helpers through it', () => {
    render(<Announcer />);
    act(() => announceFormError('Pflichtfeld', 'E-Mail'));
    flush();
    expect(region('assertive')).toHaveTextContent('Fehler in Feld E-Mail: Pflichtfeld');
    act(() => announceFormSuccess());
    flush();
    expect(region('polite')).toHaveTextContent('Formular erfolgreich übermittelt');
  });
});
