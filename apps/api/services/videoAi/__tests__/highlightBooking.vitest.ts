import { videoAiHighlightTreeUnits, videoAiTreeUnits } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

describe('highlights booking', () => {
  it('books one Baum per 15 minutes of material, at least one', () => {
    expect(videoAiHighlightTreeUnits(60)).toBe(100);
    expect(videoAiHighlightTreeUnits(900)).toBe(100);
    expect(videoAiHighlightTreeUnits(3 * 3600)).toBe(1200);
  });

  it('is cheaper than the KI-Schnitt for the same material', () => {
    expect(videoAiHighlightTreeUnits(3 * 3600)).toBeLessThan(videoAiTreeUnits(3 * 3600));
  });
});
