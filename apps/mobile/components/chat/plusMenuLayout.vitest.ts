import { describe, expect, it } from 'vitest';

import { greetingShift, plusMenuFrame } from './plusMenuLayout';

const base = {
  anchor: { x: 28, y: 645, width: 44, height: 44 },
  wide: false,
  screenWidth: 360,
  fontScale: 1,
  topLimit: 90,
};

describe('plusMenuFrame', () => {
  it('lies on the composer it grows out of', () => {
    expect(plusMenuFrame(base)).toEqual({ left: 20, bottom: 697, width: 208, maxHeight: 607 });
  });

  it('keeps its place above the wider composer that holds text', () => {
    expect(plusMenuFrame({ ...base, anchor: { ...base.anchor, x: 20 } }).left).toBe(20);
  });

  it('follows the composer column on a tablet', () => {
    const anchor = { ...base.anchor, x: 200 };
    expect(plusMenuFrame({ ...base, anchor, screenWidth: 1024 }).left).toBe(192);
  });

  it('widens with the text size but stays on a narrow screen', () => {
    expect(plusMenuFrame({ ...base, fontScale: 1.2 }).width).toBeCloseTo(249.6);
    expect(plusMenuFrame({ ...base, wide: true, fontScale: 2, screenWidth: 320 }).width).toBe(280);
  });
});

describe('greetingShift', () => {
  const text = { textTop: 348, textBottom: 384, topLimit: 90 };

  it('moves up by what the card would cover, and only then', () => {
    expect(greetingShift({ ...text, cardTop: 391 })).toBe(-17);
    expect(greetingShift({ ...text, cardTop: 500 })).toBe(0);
  });

  it('gives up where the greeting would run into the header', () => {
    expect(greetingShift({ ...text, cardTop: 120 })).toBeNull();
  });
});
