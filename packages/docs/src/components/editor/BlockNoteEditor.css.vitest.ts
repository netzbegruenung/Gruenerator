import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, it, expect } from 'vitest';

/**
 * BlockNote 0.57 rendert die Labels der Slash-Menü-Items nur über rohe
 * Tailwind-Utilities, die das Host-App-Tailwind aus @blocknote/shadcn/dist
 * scannen muss. Fehlt eine davon, bleiben die Item-Labels unsichtbar, während
 * die Gruppen-Labels stehen bleiben (#6586). Diese Regeln in
 * BlockNoteEditor.css sichern die Label-Farben über die stabilen bn-Klassen
 * ab — dieser Test stellt sicher, dass sie nicht wieder entfernt werden.
 */
const HIER = path.dirname(fileURLToPath(import.meta.url));
const CSS = readFileSync(path.join(HIER, 'BlockNoteEditor.css'), 'utf8');

describe('BlockNoteEditor.css Slash-Menü-Labels (#6586)', () => {
  it('sichert Textfarbe und Hintergrund am Menü-Root', () => {
    expect(CSS).toMatch(/\.bn-suggestion-menu\s*\{[^}]*color:\s*var\(--bn-colors-menu-text/);
    expect(CSS).toMatch(
      /\.bn-suggestion-menu\s*\{[^}]*background-color:\s*var\(--bn-colors-menu-background/
    );
  });

  it('sichert Schriftgröße und Textfarbe an den Items', () => {
    expect(CSS).toMatch(/\.bn-suggestion-menu-item\s*\{[^}]*font-size:/);
    expect(CSS).toMatch(/\.bn-suggestion-menu-item\s*\{[^}]*color:\s*inherit/);
  });

  it('hält den markierten Eintrag lesbar (Kontrast zur Balkenfarbe)', () => {
    expect(CSS).toMatch(
      /\.bn-suggestion-menu-item\[aria-selected='true'\]\s*\{[^}]*color:\s*var\(--bn-colors-menu-text/
    );
  });
});

describe('BlockNoteEditor.css Code-Block (#7121)', () => {
  it('lässt BlockNotes dunklen Grund stehen, zu dem die weiße Schrift gehört', () => {
    const rule = /^\.bn-block-content\[data-content-type='codeBlock'\]\s*\{([^}]*)\}/m.exec(CSS);
    expect(rule?.[1]).toBeDefined();
    expect(rule?.[1]).not.toContain('background');
  });
});
