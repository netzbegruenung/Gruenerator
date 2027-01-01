import { describe, expect, it } from 'vitest';

import { aiMarkerXmp, hasAiMarker, injectAiMarker } from './aiMarker.js';

const bytes = (base64: string): Uint8Array => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const text = (image: Uint8Array): string => new TextDecoder().decode(image);

const PNG = bytes(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
);
const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9);
const WEBP = bytes('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==');

describe('aiMarker', () => {
  it.each([
    ['PNG', PNG],
    ['JPEG', JPEG],
    ['WebP', WEBP],
  ])('schreibt den Marker in %s und findet ihn wieder', (_format, image) => {
    expect(hasAiMarker(image)).toBe(false);
    for (const type of [
      'trainedAlgorithmicMedia',
      'compositeWithTrainedAlgorithmicMedia',
    ] as const) {
      const marked = injectAiMarker(image, type);
      expect(marked && hasAiMarker(marked)).toBe(true);
      expect(marked && text(marked)).toContain(aiMarkerXmp(type));
    }
  });

  it('ersetzt den Marker eines ganz gemalten Bildes durch den eines Werks mit KI-Bildern', () => {
    const painted = injectAiMarker(PNG, 'trainedAlgorithmicMedia') as Uint8Array;
    const composed = injectAiMarker(painted, 'compositeWithTrainedAlgorithmicMedia') as Uint8Array;
    expect(text(composed)).not.toContain('digitalsourcetype/trainedAlgorithmicMedia');
    expect(text(composed)).toContain('digitalsourcetype/compositeWithTrainedAlgorithmicMedia');
  });

  it('zählt andere Quellenangaben nicht als KI', () => {
    const photo = new TextEncoder().encode(
      'http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture'
    );
    expect(hasAiMarker(photo)).toBe(false);
  });

  it('fasst nichts an, was kein Bild ist', () => {
    expect(
      injectAiMarker(new TextEncoder().encode('kein bild'), 'trainedAlgorithmicMedia')
    ).toBeNull();
  });
});
