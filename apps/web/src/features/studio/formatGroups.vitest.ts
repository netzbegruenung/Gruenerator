import { buildWorkplaceManifest, STUDIO_FORMATS } from '@gruenerator/shared/studio';
import { describe, expect, it } from 'vitest';

import { buildFormatPicker, FORMAT_GROUPS, searchFormats } from './formatGroups';

const picker = (isAdmin = true) =>
  buildFormatPicker(buildWorkplaceManifest({ instance: 'production', isAdmin }).tiles);

const find = (query: string, isAdmin = true) =>
  searchFormats(picker(isAdmin).groups, query).map((f) => f.title);

describe('FORMAT_GROUPS', () => {
  it('sorts every format of the Workplace into exactly one group', () => {
    const sorted = FORMAT_GROUPS.flatMap((g) => g.formats.flatMap((f) => [...f.tiles])).sort();
    // „Importieren" is a button of the library, the Office templates have their own section.
    const expected = STUDIO_FORMATS.map((f) => f.id)
      .filter((id) => id !== 'import' && id !== 'vorlagen')
      .sort();
    expect(sorted).toEqual(expected);
  });
});

describe('buildFormatPicker', () => {
  it('groups the 16 formats and keeps where they lead', () => {
    const { groups, forYou, importTile } = picker();
    expect(groups.map((g) => [g.title, g.detail, g.formats.map((f) => f.title)])).toEqual([
      [
        'Social Media',
        'Beitrag, Story, Sticker',
        [
          'Instagram-Beitrag',
          'Instagram-Story',
          'Facebook-Beitrag',
          'LinkedIn-Beitrag',
          'Titelbild',
          'Sticker',
        ],
      ],
      ['Video', 'Editor, KI-Schnitt', ['Video', 'KI-Schnitt']],
      ['Dokumente', 'Text, Tabelle, PDF', ['Dokument', 'Tabelle', 'Präsentation', 'PDF öffnen']],
      ['Planung', 'Board, Whiteboard', ['Board', 'Whiteboard']],
      ['Web & Newsletter', 'Header, Banner', ['Newsletter-Header', 'Website-Banner']],
    ]);
    expect(forYou.map((f) => f.title)).toEqual(['Dokument', 'Instagram-Beitrag', 'Video']);
    expect(importTile?.action).toBe('import');

    const targets = Object.fromEntries(
      groups.flatMap((g) => g.formats.map((f) => [f.title, f.action ?? f.href]))
    );
    expect(targets).toEqual({
      'Instagram-Beitrag': '/studio/sharepic/neu?format=post-portrait',
      'Instagram-Story': '/studio/sharepic/neu?format=story-portrait',
      'Facebook-Beitrag': '/studio/sharepic/neu?format=profile-square',
      'LinkedIn-Beitrag': '/studio/sharepic/neu?format=post-landscape',
      Titelbild: '/studio/sharepic/neu?format=cover-wide',
      Sticker: '/studio/sticker/neu',
      Video: '/video',
      'KI-Schnitt': '/studio/ki-schnitt',
      Dokument: 'doc',
      Tabelle: 'sheet',
      Präsentation: '/studio/sharepic/neu?format=slide-16-9',
      'PDF öffnen': 'pdf',
      Board: 'board',
      Whiteboard: 'whiteboard',
      'Newsletter-Header': '/studio/sharepic/neu?format=newsletter-header',
      'Website-Banner': '/studio/sharepic/neu?format=web-banner',
    });
  });

  it('names nothing under a group that the person does not have', () => {
    const video = picker(false).groups.find((g) => g.id === 'video');
    expect(video?.formats.map((f) => f.title)).toEqual(['Video']);
    expect(video?.detail).toBe('Editor');
    expect(video?.columns).toBe(1);
  });

  it('leaves out a group without formats and keeps a tile it does not know reachable', () => {
    const { groups, forYou } = buildFormatPicker([
      {
        id: 'flyer-2027',
        title: 'Flyer',
        detail: 'A5',
        ratio: [148, 210],
        href: '/studio/flyer/neu',
        embeddable: false,
      },
    ]);
    expect(groups.map((g) => g.title)).toEqual(['Weitere']);
    expect(groups[0].formats[0].href).toBe('/studio/flyer/neu');
    expect(searchFormats(groups, 'fly')).toHaveLength(1);
    expect(forYou).toEqual([]);
  });
});

describe('searchFormats', () => {
  it('finds formats by any part of their search words', () => {
    expect(find('insta')).toEqual(['Instagram-Beitrag', 'Instagram-Story']);
    expect(find('reel')).toEqual(['Video', 'KI-Schnitt']);
    expect(find('excel')).toEqual(['Tabelle']);
    expect(find('xyz')).toEqual([]);
  });

  it('ignores case and spaces around, and finds nothing for an empty field', () => {
    expect(find('  EXCEL ')).toEqual(['Tabelle']);
    expect(find('   ')).toEqual([]);
  });

  it('finds every format by the name on its tile', () => {
    for (const format of picker().groups.flatMap((g) => g.formats)) {
      expect(find(format.title), format.title).toContain(format.title);
      expect(find(format.title.replace('-', ' ')), format.title).toContain(format.title);
    }
  });

  it('finds no format the person may not see', () => {
    expect(find('reel', false)).toEqual(['Video']);
  });
});
