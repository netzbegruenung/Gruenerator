import { workplaceManifestSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { STUDIO_FORMATS } from './formats';
import { buildWorkplaceManifest, knownStudioFormat, workplaceFormats } from './workplace';

const ids = (instance: 'production' | 'bgst', isAdmin: boolean) =>
  workplaceFormats({ instance, isAdmin, hasSites: isAdmin }).map((f) => f.id);

describe('workplaceFormats', () => {
  it('shows KI-Schnitt to instance admins and unlocked accounts alone', () => {
    expect(ids('production', false)).not.toContain('ki-schnitt');
    expect(ids('production', true)).toContain('ki-schnitt');
    const unlocked = { instance: 'production', isAdmin: false, hasSites: false } as const;
    expect(workplaceFormats({ ...unlocked, hasKiSchnitt: true }).map((f) => f.id)).toContain(
      'ki-schnitt'
    );
  });

  it('shows the Website tile to accounts unlocked for Sites alone', () => {
    const shown = (hasSites: boolean) =>
      workplaceFormats({ instance: 'production', isAdmin: false, hasSites }).map((f) => f.id);
    expect(shown(false)).not.toContain('website');
    expect(shown(true)).toContain('website');
  });

  it('shows the same tiles on every instance while none hides a tool', () => {
    expect(ids('bgst', false)).toEqual(ids('production', false));
  });

  it('never shows the Office template tile; the page has its own Vorlagen sections', () => {
    expect(ids('production', true)).not.toContain('vorlagen');
  });

  it('keeps the order of STUDIO_FORMATS', () => {
    const order = STUDIO_FORMATS.map((f) => f.id as string);
    const shown = ids('production', true);
    expect([...shown].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(shown);
  });
});

describe('buildWorkplaceManifest', () => {
  it('answers in the shape of the contract', () => {
    const manifest = buildWorkplaceManifest({
      instance: 'production',
      isAdmin: true,
      hasSites: true,
    });
    expect(workplaceManifestSchema.safeParse(manifest).success).toBe(true);
    expect(manifest.sections[0]).toBe('formats');
  });

  it('marks a tile embeddable only where the predicate licenses its page', () => {
    const manifest = buildWorkplaceManifest(
      { instance: 'production', isAdmin: true, hasSites: true },
      (href) => href.startsWith('/studio/sharepic/neu')
    );
    const byId = new Map(manifest.tiles.map((t) => [t.id, t]));
    expect(byId.get('sharepic')).toMatchObject({
      href: '/studio/sharepic/neu?format=post-portrait',
      embeddable: true,
    });
    expect(byId.get('sticker')?.embeddable).toBe(false);
    // An action tile has no page to open.
    expect(byId.get('dokument')).toMatchObject({ href: null, embeddable: false });
  });

  it('licenses nothing without a predicate', () => {
    const manifest = buildWorkplaceManifest({
      instance: 'production',
      isAdmin: false,
      hasSites: false,
    });
    expect(manifest.tiles.every((t) => !t.embeddable)).toBe(true);
  });
});

describe('knownStudioFormat', () => {
  it('finds a bundled tile and answers null for one this build does not know', () => {
    expect(knownStudioFormat('story')?.title).toBe('Instagram-Story');
    expect(knownStudioFormat('kommt-erst-2027')).toBeNull();
  });
});
