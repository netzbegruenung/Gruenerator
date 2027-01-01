import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  embeddedSurfaceShape,
  expectsPageChrome,
  fallbackTitle,
  headerKind,
  hidesKeyboardBar,
  leaveAction,
  pagePath,
  SELF_CHROMED_PATH_PREFIXES,
} from './hostChrome';

describe('pagePath', () => {
  const origin = 'https://gruenerator.eu';
  it('follows the page from the creator to the editor it opens in place', () => {
    expect(pagePath('https://gruenerator.eu/sites/erstellen?embedded=1', origin)).toBe(
      '/sites/erstellen'
    );
    expect(pagePath('https://gruenerator.eu/sites/anna', origin)).toBe('/sites/anna');
    expect(headerKind(pagePath('https://gruenerator.eu/sites/anna', origin) ?? '')).toBe('editor');
  });

  it('ignores the login handoff and other origins', () => {
    expect(pagePath('https://gruenerator.eu/api/auth/v2/web-handoff?ott=x', origin)).toBeNull();
    expect(pagePath('https://evil.example/sites/anna', origin)).toBeNull();
    expect(pagePath('not a url', origin)).toBeNull();
  });
});

describe('headerKind', () => {
  it('draws the editor bar for the editors', () => {
    expect(headerKind('/studio/canvas/abc-123')).toBe('editor');
    expect(headerKind('/studio/vorlage/abc?mitBeitrag=1')).toBe('editor');
    expect(headerKind('/boards/abc-123')).toBe('editor');
    expect(headerKind('/office/abc-123')).toBe('editor');
    expect(headerKind('/sites/anna')).toBe('editor');
    expect(headerKind('/studio/profilbild?share=abc')).toBe('editor');
    expect(headerKind('/studio/sticker/neu')).toBe('editor');
    // The gallery is no editor.
    expect(headerKind('/studio/sticker')).toBe('plain');
  });

  it('keeps the plain bar for the site creator, which is no editor', () => {
    expect(headerKind('/sites/erstellen')).toBe('plain');
    expect(headerKind('/sites/erstellen?vorname=Anna')).toBe('plain');
    expect(embeddedSurfaceShape('/sites/erstellen')).toBeNull();
  });

  it('lets a meeting and a Terminumfrage report to the bar, with the pages below them', () => {
    expect(headerKind('/meetings/fraktion-abcd23')).toBe('page');
    expect(headerKind('/meetings/fraktion-abcd23/pruefen')).toBe('page');
    expect(headerKind('/termine/abc?teilen=1')).toBe('page');
    expect(headerKind('/termine/abc/bearbeiten')).toBe('page');
    // The form for a new one is no single Terminumfrage.
    expect(headerKind('/meetings/termine/neu')).toBe('plain');
  });

  it('draws the plain bar everywhere else', () => {
    expect(headerKind('/notebooks/abc-123')).toBe('plain');
    expect(headerKind('/texte/abc-123')).toBe('plain');
    expect(headerKind('/gruenerator/mein-agent')).toBe('plain');
    expect(headerKind('/documents/abc-123')).toBe('plain');
    expect(headerKind('')).toBe('plain');
    expect(headerKind('/')).toBe('plain');
  });

  it('judges by the pathname, not by the query string', () => {
    expect(headerKind('/datenbank/vorlagen?selected=abc')).toBe('plain');
    expect(headerKind('/boards/abc?tab=archiv')).toBe('editor');
  });

  it('does not let a neighbouring path borrow the prefix', () => {
    // The trailing slash is what separates `/boards/` from `/boards-admin`.
    expect(headerKind('/boards-admin/abc')).toBe('plain');
    expect(headerKind('/office-intern/abc')).toBe('plain');
    expect(headerKind('/studio/canvas-archiv/abc')).toBe('plain');
  });
});

describe('expectsPageChrome', () => {
  it('opens boards and text documents without the native bar', () => {
    expect(expectsPageChrome('/boards/abc?tab=archiv', undefined)).toBe(true);
    expect(expectsPageChrome('/office/abc', 'page')).toBe(true);
  });

  it('keeps it for everything else, other office editors included', () => {
    expect(expectsPageChrome('/office/abc', undefined)).toBe(false);
    expect(expectsPageChrome('/studio/canvas/abc', undefined)).toBe(false);
    expect(expectsPageChrome('/boards-admin/abc', undefined)).toBe(false);
  });
});

describe('leaveAction', () => {
  it('goes back to the native Sites screen the creator was opened from', () => {
    expect(leaveAction('/sites/erstellen')).toBe('back');
    expect(leaveAction('/sites/erstellen?vorname=Anna')).toBe('back');
  });

  it('goes back from a meeting and a Terminumfrage, but closes the tasks below them', () => {
    expect(leaveAction('/meetings/fraktion-abcd23')).toBe('back');
    expect(leaveAction('/termine/abc?teilen=1')).toBe('back');
    expect(leaveAction('/meetings/fraktion-abcd23/pruefen')).toBe('close');
    expect(leaveAction('/meetings/termine/neu')).toBe('close');
    expect(leaveAction('/termine/abc/bearbeiten')).toBe('close');
  });

  it('closes everything else', () => {
    expect(leaveAction('/boards/abc')).toBe('close');
    expect(leaveAction('/notebooks/xyz')).toBe('close');
    expect(leaveAction('/sitesfoo')).toBe('close');
  });
});

describe('hidesKeyboardBar', () => {
  it('drops the bar over the keyboard only where the chat is the one text field', () => {
    expect(hidesKeyboardBar('/meetings/fraktion-abcd23')).toBe(true);
    expect(hidesKeyboardBar('/meetings/fraktion-abcd23/pruefen')).toBe(false);
    expect(hidesKeyboardBar('/meetings/termine/neu')).toBe(false);
    expect(hidesKeyboardBar('/termine/abc')).toBe(false);
  });
});

describe('fallbackTitle', () => {
  it('names the editor until the page reports a title', () => {
    expect(fallbackTitle('/studio/vorlage/abc')).toBe('Sharepic');
    expect(fallbackTitle('/office/abc')).toBe('Dokument');
    expect(fallbackTitle('/boards/abc')).toBe('Board');
    expect(fallbackTitle('/notebooks/abc')).toBe('Web');
  });
});

/**
 * App binaries from before the native editor bar draw no header on these
 * surfaces, so the page's own bar is their only way out — on iOS the only one at
 * all.
 *
 * So each entry is tied to the web file that draws its bar, and the file must
 * still call `useHostAwareBack` (the hook whose embedded branch posts `CLOSE`).
 * Deleting or renaming that call — the way a back button quietly disappears —
 * fails here rather than in the field.
 */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

const WAY_OUT: Record<string, readonly string[]> = {
  '/boards/': ['apps/web/src/features/boards/components/BoardInlineHeader.tsx'],
  '/office/': [
    'apps/web/src/features/sheets/SheetsEditorPage.tsx',
    'apps/web/src/features/docs/DocsEditorPage.tsx',
    'apps/web/src/features/presentations/PresentationsEditorPage.tsx',
  ],
  '/studio/canvas/': ['apps/web/src/features/image-studio/CollabCanvasStudioPage.tsx'],
  '/studio/vorlage/': ['apps/web/src/features/vorlagen/SharepicVorlageInstantiatePage.tsx'],
  '/studio/sharepic/neu': ['apps/web/src/features/studio/NewSharepicPage.tsx'],
  '/studio/druck/': ['apps/web/src/features/vorlagen/PrintVorlageInstantiatePage.tsx'],
  '/sites/': ['apps/web/src/features/sites/SitesEditPage.tsx'],
  '/studio/profilbild': ['apps/web/src/features/studio-tools/components/ProfilbildEditor.tsx'],
  '/studio/sticker/neu': ['apps/web/src/features/studio-assets/creator/StickerCreatorPage.tsx'],
};

describe('every self-chromed surface has a way out', () => {
  it('names one for each prefix', () => {
    expect(Object.keys(WAY_OUT).sort()).toEqual([...SELF_CHROMED_PATH_PREFIXES].sort());
  });

  it.each(Object.entries(WAY_OUT).flatMap(([prefix, files]) => files.map((f) => [prefix, f])))(
    '%s — %s calls useHostAwareBack',
    (_prefix, file) => {
      const absolute = path.join(REPO_ROOT, file);
      expect(fs.existsSync(absolute), `${file} is gone — the prefix has to go with it`).toBe(true);
      expect(fs.readFileSync(absolute, 'utf8')).toContain('useHostAwareBack(');
    }
  );
});

/**
 * The loading skeleton draws whatever this returns. A new self-chromed surface
 * that nobody gave a shape would quietly get a spinner over an empty screen —
 * the exact state the skeletons were added to remove — so the two lists are
 * tied together here rather than trusted to stay in step.
 */
describe('embeddedSurfaceShape', () => {
  it('gives every self-chromed surface a shape', () => {
    for (const prefix of SELF_CHROMED_PATH_PREFIXES) {
      expect(embeddedSurfaceShape(`${prefix}abc-123`), `${prefix} has no skeleton`).not.toBeNull();
    }
  });

  it('names them apart — the three do not look alike', () => {
    expect(embeddedSurfaceShape('/boards/abc')).toBe('board');
    expect(embeddedSurfaceShape('/office/abc')).toBe('office');
    expect(embeddedSurfaceShape('/studio/canvas/abc')).toBe('canvas');
    expect(embeddedSurfaceShape('/studio/vorlage/abc')).toBe('canvas');
  });

  it('promises nothing for a page whose layout it does not know', () => {
    expect(embeddedSurfaceShape('/notebooks/abc')).toBeNull();
    expect(embeddedSurfaceShape('/texte/abc')).toBeNull();
    expect(embeddedSurfaceShape('/gruenerator/mein-agent')).toBeNull();
    expect(embeddedSurfaceShape('/datenbank/vorlagen?selected=abc')).toBeNull();
    expect(embeddedSurfaceShape('')).toBeNull();
  });

  it('judges by the pathname, and does not let a neighbour borrow the prefix', () => {
    expect(embeddedSurfaceShape('/boards/abc?tab=archiv')).toBe('board');
    expect(embeddedSurfaceShape('/boards-admin/abc')).toBeNull();
    expect(embeddedSurfaceShape('/studio/canvas-archiv/abc')).toBeNull();
  });
});
