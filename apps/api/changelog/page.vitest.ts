import { describe, expect, it } from 'vitest';

import { germanDate, insertEntry, renderEntry } from './page.js';
import { type Entry } from './schemas.js';

const empty: Entry = { neu: [], verbessert: [], leftOut: [] };
const point = (text: string) => ({ text, doc: null, audience: 'all' as const, prs: [1] });

describe('renderEntry', () => {
  it('renders both parts with links and country notes', () => {
    const entry: Entry = {
      neu: [
        {
          title: '„Zuletzt“ in der Seitenleiste',
          text: 'Dokumente stehen neben deinen Chats.',
          doc: '/docs/guides/chat',
          audience: 'all',
          prs: [1],
        },
      ],
      verbessert: [{ ...point('Anträge laden schneller.'), audience: 'de-AT' }],
      leftOut: [{ number: 2, reason: 'too small' }],
    };

    expect(renderEntry(entry, '29. Dezember 2026')).toBe(
      [
        '## 29. Dezember 2026',
        '',
        '**Neu: „Zuletzt“ in der Seitenleiste.** Dokumente stehen neben deinen Chats. [Zur Anleitung](/docs/guides/chat)',
        '',
        '**Verbessert**',
        '',
        '- Anträge laden schneller. (nur Österreich)',
      ].join('\n')
    );
  });

  it('leaves out an empty part', () => {
    const neu = [{ ...point('Text.'), title: 'Titel' }];
    expect(renderEntry({ ...empty, neu }, 'X')).not.toContain('**Verbessert**');
    expect(renderEntry({ ...empty, verbessert: [point('Text.')] }, 'X')).not.toContain('Neu:');
  });

  it('escapes what MDX would read as code', () => {
    expect(renderEntry({ ...empty, verbessert: [point('a {b} <c>')] }, 'X')).toContain(
      '- a \\{b\\} \\<c>'
    );
  });

  it('keeps gender stars from becoming italics', () => {
    const text = 'Nutzer*innen und Kandidat*innen';
    expect(renderEntry({ ...empty, verbessert: [point(text)] }, 'X')).toContain(
      '- Nutzer\\*innen und Kandidat\\*innen'
    );
  });

  it('keeps a point on one line', () => {
    expect(renderEntry({ ...empty, verbessert: [point('a\n\n## b')] }, 'X')).toContain('- a ## b');
  });
});

describe('insertEntry', () => {
  const intro = '---\ntitle: Was ist neu\n---\n\n# Was ist neu\n\nEinleitung.\n';
  const edited = '## 1. Dezember 2026\n\nVon Hand   geändert, mit ## mitten im Satz.\n';

  it('puts the new entry above the first one and keeps the rest byte for byte', () => {
    expect(insertEntry(`${intro}\n${edited}`, '## Neu\n\nText')).toBe(
      `${intro}\n## Neu\n\nText\n\n${edited}`
    );
  });

  it('inserts into a page without entries', () => {
    expect(insertEntry(intro, '## Neu\n\nText')).toBe(`${intro}\n## Neu\n\nText\n`);
  });

  it('takes the text literally', () => {
    expect(insertEntry(`${intro}\n${edited}`, "## Preis $& $'")).toContain(
      "## Preis $& $'\n\n## 1."
    );
  });
});

it('uses the Berlin date', () => {
  expect(germanDate(new Date('2026-12-29T23:30:00Z'))).toBe('30. Dezember 2026');
});
