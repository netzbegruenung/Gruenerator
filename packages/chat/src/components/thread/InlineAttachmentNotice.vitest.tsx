import { Announcer } from '@gruenerator/ui';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAttachmentNoticeStore } from '../../stores/attachmentNoticeStore';

import { InlineAttachmentNotice } from './InlineAttachmentNotice';

const assertive = () => document.querySelector('[data-announcer="assertive"]');

function flush() {
  act(() => {
    vi.advanceTimersByTime(100);
  });
}

describe('InlineAttachmentNotice', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useAttachmentNoticeStore.setState({ notice: null });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces a notice through the announcer, not a region of its own', () => {
    const { container } = render(
      <>
        <Announcer />
        <InlineAttachmentNotice />
      </>
    );
    act(() => {
      useAttachmentNoticeStore
        .getState()
        .setNotice({ title: 'Nachricht nicht gesendet', description: 'Datei zu groß' });
    });
    flush();
    expect(assertive()).toHaveTextContent('Nachricht nicht gesendet: Datei zu groß');
    expect(container.querySelector('[aria-live]:not([data-announcer])')).toBeNull();
  });

  it('says the same notice again when it is set again', () => {
    render(
      <>
        <Announcer />
        <InlineAttachmentNotice />
      </>
    );
    const notice = { title: 'Nicht gesendet', description: 'Fehler' };
    act(() => useAttachmentNoticeStore.getState().setNotice(notice));
    flush();
    assertive()!.textContent = '';
    act(() => useAttachmentNoticeStore.getState().setNotice(notice));
    flush();
    expect(assertive()).toHaveTextContent('Nicht gesendet: Fehler');
  });
});
