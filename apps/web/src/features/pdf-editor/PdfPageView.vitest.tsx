import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { overlayTransform } from './pageLayers';
import { PdfPageView } from './PdfPageView';

describe('overlayTransform', () => {
  // Sheet of 100 x 200 css px unrotated; 90/270 display it as 200 x 100.
  it.each([
    [0, 100, 200, 'none'],
    [90, 200, 100, 'translateX(200px) rotate(90deg)'],
    [180, 100, 200, 'translate(100px, 200px) rotate(180deg)'],
    [270, 200, 100, 'translateY(100px) rotate(270deg)'],
  ] as const)('rotation %i', (rotation, dw, dh, expected) => {
    expect(overlayTransform(rotation, dw, dh)).toBe(expected);
  });
});

describe('PdfPageView overlay', () => {
  it('sizes the frame unrotated and rotates it over the sheet', () => {
    const page = {
      id: '11111111-1111-4111-8111-111111111111',
      source: 'blank',
      index: 0,
      rotation: 90 as const,
      width: 100,
      height: 200,
    };
    render(
      <PdfPageView
        page={page}
        doc={null}
        scale={2}
        root={null}
        label="S"
        renderPageOverlays={() => null}
      />
    );
    const frame = screen.getByTestId('pdfe-overlay-frame');
    expect(frame.style.width).toBe('200px');
    expect(frame.style.height).toBe('400px');
    // Rotated sheet is 400 x 200 css px.
    expect(frame.style.transform).toBe('translateX(400px) rotate(90deg)');
  });
});
