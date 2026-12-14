import { STUDIO_FORMATS } from '@gruenerator/shared/studio';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@gruenerator/shared/stores', () => ({ useAuthStore: vi.fn() }));

const { appStudioFormats } = await import('./studioFormatsApp');

const ids = (options: { isAdmin: boolean; videoEditorSupported: boolean }) =>
  appStudioFormats(options).map((f) => f.id);

describe('appStudioFormats', () => {
  it('offers the office tiles it can create natively, and not the others', () => {
    const shown = ids({ isAdmin: true, videoEditorSupported: true });
    for (const id of ['dokument', 'tabelle', 'board']) expect(shown).toContain(id);
    for (const id of ['whiteboard', 'pdf', 'import', 'vorlagen']) expect(shown).not.toContain(id);
  });

  it('shows KI-Schnitt to admins only, as on web', () => {
    expect(ids({ isAdmin: true, videoEditorSupported: true })).toContain('ki-schnitt');
    expect(ids({ isAdmin: false, videoEditorSupported: true })).not.toContain('ki-schnitt');
  });

  it('shows the Reel tile only where the Video-Editor can export', () => {
    expect(ids({ isAdmin: false, videoEditorSupported: true })).toContain('reel');
    expect(ids({ isAdmin: false, videoEditorSupported: false })).not.toContain('reel');
  });

  it("keeps every other tile in web's order", () => {
    const webOnly = ['whiteboard', 'pdf', 'import', 'vorlagen', 'ki-schnitt'];
    const expected = STUDIO_FORMATS.map((f) => f.id).filter((id) => !webOnly.includes(id));
    expect(ids({ isAdmin: false, videoEditorSupported: true })).toEqual(expected);
  });
});
