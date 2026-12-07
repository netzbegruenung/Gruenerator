import { type Slide } from '@gruenerator/contracts';
import { Announcer } from '@gruenerator/ui';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SlideThumbnailList } from './SlideThumbnailList.js';

// The miniature is aria-hidden and measures itself with ResizeObserver, which
// jsdom lacks; these tests are about the controls around it.
vi.mock('./ScaledSlide.js', () => ({ ScaledSlide: () => null }));

function slide(n: number): Slide {
  return { id: `s${n}`, layout: 'content', title: `Titel ${n}`, body: '' } as Slide;
}

/** Mirrors PresentationEditor's state handling, so the list sees the same
 * re-render after each action as in the app. */
function Harness({ initial }: { initial: Slide[] }) {
  const [slides, setSlides] = useState(initial);
  const [activeIndex, setActiveIndex] = useState(1);
  return (
    <>
      <Announcer />
      <SlideThumbnailList
        slides={slides}
        activeIndex={activeIndex}
        editable
        onSelect={setActiveIndex}
        onAdd={() => {
          setSlides((s) => [...s, slide(s.length + 1)]);
          setActiveIndex(slides.length);
        }}
        onDelete={(index) => {
          setSlides((s) => s.filter((_, i) => i !== index));
          setActiveIndex((i) => Math.max(0, i >= index ? i - 1 : i));
        }}
        onMove={(from, to) => {
          setSlides((s) => {
            const next = [...s];
            const [moved] = next.splice(from, 1);
            next.splice(to, 0, moved!);
            return next;
          });
          setActiveIndex(to);
        }}
      />
    </>
  );
}

const polite = () => document.querySelector('[data-announcer="polite"]')?.textContent ?? '';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('SlideThumbnailList keyboard and screen reader', () => {
  it('moves focus to the next selected slide after deleting one', () => {
    render(<Harness initial={[slide(1), slide(2), slide(3)]} />);
    const deleteButtons = screen.getAllByRole('button', { name: 'Folie löschen' });
    deleteButtons[1]!.focus();
    fireEvent.click(deleteButtons[1]!);

    const current = document.querySelector('[aria-current="true"]');
    expect(current).not.toBeNull();
    expect(document.activeElement).toBe(current);
    expect(current?.textContent).toContain('Titel 1');
  });

  it('announces delete, move and add', () => {
    render(<Harness initial={[slide(1), slide(2), slide(3)]} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Folie löschen' })[2]!);
    act(() => vi.advanceTimersByTime(100));
    expect(polite()).toBe('Folie 3 gelöscht. Noch 2 Folien.');

    fireEvent.click(screen.getAllByRole('button', { name: 'Nach hinten' })[0]!);
    act(() => vi.advanceTimersByTime(100));
    expect(polite()).toBe('Folie verschoben, jetzt Position 2 von 2.');

    fireEvent.click(screen.getByRole('button', { name: 'Neue Folie' }));
    act(() => vi.advanceTimersByTime(100));
    expect(polite()).toBe('Neue Folie hinzugefügt, 3 Folien.');
  });
});
