import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import Timeline from './Timeline';

const SEGMENTS = [
  { id: 1, startTime: 0, endTime: 1, text: 'Hallo zusammen.' },
  { id: 2, startTime: 1, endTime: 2, text: 'Heute zeige ich euch,' },
];

function Harness({ onSeek = vi.fn() }: { onSeek?: (t: number) => void }) {
  const [segments, setSegments] = useState(SEGMENTS);
  return (
    <Timeline
      duration={2}
      currentTime={0}
      segments={segments}
      selectedSegmentId={null}
      onSeek={onSeek}
      onSegmentClick={() => {}}
      onTextChange={(id, text) =>
        setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, text } : s)))
      }
    />
  );
}

const openSegment = (text: string) => {
  fireEvent.click(screen.getByText(text));
  return screen.getByRole('textbox') as HTMLInputElement;
};

describe('Timeline segment editing (mobile keyboard)', () => {
  it('does not select the whole line on focus, so typing does not replace it', () => {
    render(<Harness />);
    const input = openSegment('Hallo zusammen.');
    expect(document.activeElement).toBe(input);
    expect(input.selectionEnd! - input.selectionStart!).toBe(0);
  });

  it('Enter moves to the next segment and keeps an input focused', () => {
    const onSeek = vi.fn();
    render(<Harness onSeek={onSeek} />);
    const first = openSegment('Hallo zusammen.');
    expect(first.getAttribute('enterkeyhint')).toBe('next');

    fireEvent.keyDown(first, { key: 'Enter' });
    // A late blur of the old input must not close the newly opened one.
    fireEvent.blur(first);

    const second = screen.getByRole('textbox') as HTMLInputElement;
    expect(second.value).toBe('Heute zeige ich euch,');
    expect(second.getAttribute('enterkeyhint')).toBe('done');
    expect(document.activeElement).toBe(second);
    expect(onSeek).toHaveBeenLastCalledWith(1);
  });

  it('Enter on the last segment ends editing', () => {
    render(<Harness />);
    const last = openSegment('Heute zeige ich euch,');
    fireEvent.keyDown(last, { key: 'Enter' });
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
