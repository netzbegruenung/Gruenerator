import { describe, expect, it } from 'vitest';

import { boundedTarget, isChapterCut } from './slide-navigation';
import { slideRole, surfaceForSlide } from './surfaces';

describe('boundedTarget', () => {
  it('stops at an unanswered quiz when moving forward', () => {
    expect(boundedTarget(0, 5, [false, false, true, false, false, false])).toBe(2);
  });

  it('lets the reader reach the end once nothing is blocked', () => {
    expect(boundedTarget(0, 9, [false, false, false])).toBe(2);
  });

  it('never blocks backward navigation', () => {
    expect(boundedTarget(3, 0, [false, true, true, true])).toBe(0);
  });

  it('stays on a blocked slide itself', () => {
    expect(boundedTarget(2, 3, [false, false, true, false])).toBe(2);
  });
});

describe('surfaces', () => {
  it('derives the role from the slide id prefix', () => {
    expect(slideRole('intro')).toBe('cover');
    expect(slideRole('intro-du')).toBe('section');
    expect(slideRole('quiz-strom')).toBe('quiz');
    expect(slideRole('info-fussabdruck')).toBe('info');
    expect(slideRole('reveal-werke')).toBe('reveal');
    expect(surfaceForSlide('quiz-monat')).toBe('mint');
  });

  it('cuts with a flood only between chapters', () => {
    expect(isChapterCut('reveal-werke', 'reveal-anfragen')).toBe(false);
    expect(isChapterCut('reveal-anfragen', 'intro-du')).toBe(true);
  });
});
