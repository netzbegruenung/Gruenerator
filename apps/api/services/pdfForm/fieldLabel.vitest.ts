import { describe, it, expect } from 'vitest';

import { fieldLabel, nearestLabel, type LabelText } from './fieldLabel.js';

const widget = { x: 100, y: 200, w: 150, h: 20 };
const text = (str: string, x: number, y: number, width = 60, height = 8): LabelText => ({
  str,
  x,
  y,
  width,
  height,
});

describe('fieldLabel', () => {
  it('prefers /TU over nearby text and name', () => {
    expect(fieldLabel({ name: 'a', alternateName: ' Vorname ', nearbyText: 'Etwas' })).toBe(
      'Vorname'
    );
  });

  it('uses the nearby text when /TU is empty', () => {
    expect(fieldLabel({ name: 'a', alternateName: '  ', nearbyText: 'Etwas' })).toBe('Etwas');
  });

  it('prettifies the name as a last resort', () => {
    expect(fieldLabel({ name: 'ort_datum', alternateName: null, nearbyText: null })).toBe(
      'Ort datum'
    );
    expect(fieldLabel({ name: 'familienName', alternateName: null, nearbyText: null })).toBe(
      'Familien name'
    );
    expect(fieldLabel({ name: 'ort-datum.x', alternateName: null, nearbyText: null })).toBe(
      'Ort datum x'
    );
  });
});

describe('nearestLabel', () => {
  it('finds text just above the widget and strips a trailing colon', () => {
    expect(nearestLabel(widget, [text('Familienname:', 100, 194)])).toBe('Familienname');
  });

  it('finds a label left of the widget on the same row', () => {
    expect(nearestLabel(widget, [text('Ort', 60, 213, 30)])).toBe('Ort');
  });

  it('picks the closest candidate', () => {
    expect(nearestLabel(widget, [text('Weit', 100, 188), text('Nah', 100, 197)])).toBe('Nah');
  });

  it('ignores text that is too far away or elsewhere', () => {
    expect(
      nearestLabel(widget, [
        text('Fern', 100, 150),
        text('Links', 60, 240, 30),
        text('Rechts', 400, 213),
      ])
    ).toBeNull();
  });
});
