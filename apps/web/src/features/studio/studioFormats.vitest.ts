import { canvasFormatIdSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  isStudioCanvasFormat,
  newDesignTitle,
  STUDIO_FORMATS,
  studioFormatHref,
  visibleStudioFormats,
} from './studioFormats';

describe('STUDIO_FORMATS', () => {
  it('has unique ids', () => {
    const ids = STUDIO_FORMATS.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows the admin-only KI-Schnitt to instance admins alone', () => {
    const ids = (admin: boolean) => visibleStudioFormats(admin).map((f) => f.id);
    expect(ids(false)).not.toContain('ki-schnitt');
    expect(ids(true)).toContain('ki-schnitt');
  });

  it('starts only canvas formats the contract knows, and never print', () => {
    for (const f of STUDIO_FORMATS) {
      if (f.target.kind !== 'canvas') continue;
      expect(canvasFormatIdSchema.safeParse(f.target.format).success, f.id).toBe(true);
      expect(f.target.format.startsWith('print-'), f.id).toBe(false);
      expect(isStudioCanvasFormat(f.target.format), f.id).toBe(true);
    }
  });

  it('links a canvas format to the new-design page and creates the whiteboard on the click', () => {
    const byId = (id: string) => STUDIO_FORMATS.find((f) => f.id === id)!;
    expect(studioFormatHref(byId('story'))).toBe('/studio/sharepic/neu?format=story-portrait');
    expect(studioFormatHref(byId('reel'))).toBe('/studio/videoeditor');
    expect(studioFormatHref(byId('whiteboard'))).toBeNull();
  });

  it('refuses print and unknown ids', () => {
    expect(isStudioCanvasFormat('print-a4-hoch')).toBe(false);
    expect(isStudioCanvasFormat(null)).toBe(false);
  });

  it('titles a new design by its format', () => {
    expect(newDesignTitle('story-portrait')).toBe('Neue Story');
    expect(newDesignTitle('web-banner')).toBe('Website-Banner');
    expect(newDesignTitle('slide-16-9')).toBe('Neues Design');
  });
});
