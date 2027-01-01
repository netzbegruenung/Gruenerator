import { describe, expect, it } from 'vitest';

import {
  briefingTitle,
  composeBriefing,
  dueLabel,
  fallbackIntro,
  greetingLine,
} from './composeBriefing.js';
import { personalPrompt } from './personalLines.js';

import type { BriefingEvent, BriefingInputs, BriefingNews, PersonalLines } from './types.js';

// Donnerstag, 7. Jan. 2027, 07:30 in Berlin.
const NOW = new Date('2027-01-07T06:30:00Z');

function inputs(over: Partial<BriefingInputs> = {}): BriefingInputs {
  return {
    userId: 'u1',
    firstName: 'Kim',
    locale: 'de-DE',
    roleLine: null,
    ebene: null,
    tone: 'locker',
    memoryLines: '',
    cards: [],
    events: null,
    unreadable: [],
    projectNews: [],
    cardHistory: new Map(),
    unopenedStreak: 0,
    lagebild: null,
    lvName: null,
    lvNews: [],
    partyNews: [],
    recapOn: true,
    recent: [],
    ...over,
  };
}

const card = (title: string, dueDate: string | null, cardId = title) => ({
  boardId: 'b1',
  boardTitle: 'Ratsarbeit',
  cardId,
  title,
  dueDate,
});
const event = (title: string, clock: string | null, day = '2027-01-07'): BriefingEvent => ({
  title,
  day,
  clock,
});
const post = (n: number): BriefingNews => ({
  key: `post:${n}`,
  text: `Beitrag von Alex in „Haushalt ${n}“`,
  url: `/projekte/g1?beitrag=${n}`,
});

const LAGEBILD = {
  locale: 'de' as const,
  generatedAt: NOW.toISOString(),
  items: [1, 2, 3, 4, 5].map((n) => ({
    kind: 'welt' as const,
    topic: 'klima',
    text: `Schlagzeile ${n}`,
    url: `https://a.example/${n}`,
    source: 'tagesschau.de',
  })),
};

const PERSONAL: PersonalLines = {
  intro: 'Eine Sache drängt heute, und am Abend ist Fraktion.',
  tasksLead: null,
  eventsLead: null,
  projectLead: null,
  newsLead: null,
  recap: 'Du hast zuletzt am Kita-Antrag gesessen.',
  basedOn: 'c1',
  suggestions: ['Sprechzettel für 18 Uhr schreiben', 'Radweg anfangen', 'Dritter Vorschlag'],
};

const full = () =>
  inputs({
    cards: [card('Stellungnahme Radweg', '2027-01-07')],
    events: [event('Fraktionssitzung', '18:00')],
    projectNews: [post(1)],
    lagebild: LAGEBILD,
  });

const compose = (over: Partial<BriefingInputs>, personal: PersonalLines | null = null) =>
  composeBriefing(inputs(over), personal, NOW)!;

describe('composeBriefing', () => {
  it('baut die Nachricht in der festen Reihenfolge', () => {
    const md = composeBriefing(full(), PERSONAL, NOW)!.markdown;
    const order = [
      ', Kim.',
      PERSONAL.intro,
      'Auf deinen Boards:\n- **Stellungnahme Radweg**: heute fällig · [Ratsarbeit](/boards/b1?card=Stellungnahme%20Radweg)',
      'Termine:\n- 18:00 Fraktionssitzung',
      'Neu in deinen Projekten:\n- [Beitrag von Alex in „Haushalt 1“](/projekte/g1?beitrag=1)',
      'Und das ist gerade los:\n- ',
      'Du hast zuletzt am Kita-Antrag gesessen.',
    ].map((part) => md.indexOf(part));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('legt dieselben Fakten in Teilen für die Karte ab, ohne Lage und ohne Markdown', () => {
    const { card: parts } = compose(
      {
        cards: [1, 2, 3, 4].map((n) => card(`Karte *${n}*`, '2027-01-07')),
        events: [
          event('Fraktionssitzung', '18:00'),
          event('Klausur', null, '2027-01-08'),
          { ...event('Messe', null), running: true },
        ],
        projectNews: [post(1)],
        lagebild: LAGEBILD,
      },
      PERSONAL
    );
    expect(parts).toEqual({
      intro: PERSONAL.intro,
      sections: [
        {
          title: 'Auf deinen Boards',
          items: [1, 2, 3].map((n) => ({
            title: `Karte *${n}*`,
            detail: 'heute fällig · Ratsarbeit',
            url: `/boards/b1?card=${encodeURIComponent(`Karte *${n}*`)}`,
          })),
          more: { label: 'und 1 weitere', url: '/boards' },
          note: null,
        },
        {
          title: 'Termine',
          items: [
            { title: 'Fraktionssitzung', detail: 'heute, 18:00 Uhr', url: null },
            { title: 'Klausur', detail: 'morgen, ganztägig', url: null },
            { title: 'Messe', detail: 'läuft noch', url: null },
          ],
          more: null,
          note: null,
        },
        {
          title: 'Neu in deinen Projekten',
          items: [
            {
              title: 'Beitrag von Alex in „Haushalt 1“',
              detail: null,
              url: '/projekte/g1?beitrag=1',
            },
          ],
          more: null,
          note: null,
        },
      ],
      recap: PERSONAL.recap,
      suggestion: PERSONAL.suggestions[0],
    });
  });

  it('zeigt auf der Karte bis zu sechs Aufgaben, wenn sonst nichts ansteht', () => {
    const cards = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => card(`Karte ${n}`, '2027-01-07'));
    const { card: parts, markdown } = compose({ cards });
    expect(parts.sections).toHaveLength(1);
    expect(parts.sections[0]?.items).toHaveLength(6);
    expect(parts.sections[0]?.more?.label).toBe('und 2 weitere');
    // Im Chat bleibt es kurz.
    expect(markdown).not.toContain('Karte 4');
    expect(markdown).toContain('[und 5 weitere](/boards)');

    const busy = compose({ cards, unreadable: ['kalender'] }).card;
    expect(busy.sections[0]?.items).toHaveLength(3);
    expect(busy.sections[0]?.more?.label).toBe('und 5 weitere');
  });

  it('sagt auch auf der Karte, was nicht lesbar war', () => {
    const { card: parts } = compose({ cards: null, unreadable: ['boards', 'kalender'] });
    expect(parts.sections).toEqual([
      {
        title: 'Auf deinen Boards',
        items: [],
        more: null,
        note: 'Deine Boards konnte ich heute nicht lesen.',
      },
      {
        title: 'Termine',
        items: [],
        more: null,
        note: 'Deinen Kalender konnte ich heute nicht lesen.',
      },
    ]);
  });

  it('kürzt auf 3 Aufgaben, 3 Termine, 3 Neuigkeiten, 4 Lage-Zeilen, 2 Vorschläge', () => {
    const result = compose(
      {
        cards: [1, 2, 3, 4, 5, 6, 7].map((n) => card(`Karte ${n}`, null)),
        events: [1, 2, 3, 4].map((n) => event(`Termin ${n}`, `1${n}:00`)),
        projectNews: [1, 2, 3, 4].map(post),
        lagebild: LAGEBILD,
      },
      PERSONAL
    );
    const lines = (re: RegExp) => result.markdown.split('\n').filter((l) => re.test(l));
    expect(lines(/^- \*\*Karte/)).toHaveLength(3);
    // Ohne Leerzeile hängt Markdown die Zeile an den letzten Listenpunkt.
    expect(result.markdown).toContain('\n\n[und 4 weitere](/boards)');
    expect(lines(/^- 1\d:00 Termin/)).toHaveLength(3);
    expect(lines(/^- \[Beitrag/)).toHaveLength(3);
    expect(lines(/Schlagzeile/)).toHaveLength(4);
    expect(result.followUpSuggestions).toHaveLength(2);
  });

  it('merkt sich nur gezeigte Neuigkeiten', () => {
    const result = compose({ projectNews: [1, 2, 3, 4, 5].map(post), lagebild: LAGEBILD });
    expect(result.seen.filter((k) => k.startsWith('post:'))).toEqual([
      'post:1',
      'post:2',
      'post:3',
    ]);
    expect(result.seen.filter((k) => k.startsWith('news:'))).toEqual(
      [1, 2, 3, 4].map((n) => `news:https://a.example/${n}`)
    );
    expect(result.refs).toEqual([1, 2, 3, 4].map((n) => `https://a.example/${n}`));
  });

  it('merkt sich gezeigte Karten und die Nachfrage', () => {
    const result = compose({
      cards: [card('a', '2027-01-07'), card('alt', '2026-12-02'), card('b', null), card('c', null)],
    });
    expect(result.seen).toEqual([
      'stand:karte:b1:a',
      'stand:karte:b1:alt',
      'stand:karte:b1:b',
      'frage:karte:b1:alt',
    ]);
    expect(result.markdown).toContain(
      '\n  Die Karte liegt schon länger. Verschieben, abgeben oder streichen?'
    );
  });

  it('nennt in counts nur Anzahlen', () => {
    const result = compose({
      cards: [card('Geheime Karte', null), card('Noch eine', null)],
      events: [event('Vertrauliches Gespräch', '18:00')],
      lagebild: LAGEBILD,
    });
    expect(result.counts).toBe('2 Aufgaben · 1 Termin · Lagebild');
  });

  it('titelt nach Land', () => {
    expect(briefingTitle('2027-01-07', 'de-DE')).toBe('Dein Tag · 7. Jan.');
    expect(briefingTitle('2027-01-07', 'de-AT')).toBe('Dein Tag · 7. Jän.');
    expect(compose({ cards: [card('a', null)] }).title).toBe('Dein Tag · 7. Jan.');
  });

  it('fragt beim 5. und 10. ungeöffneten Briefing nach seltener', () => {
    const md = (unopenedStreak: number) =>
      compose({ cards: [card('a', null)], unopenedStreak }, PERSONAL).markdown;
    for (const n of [5, 10]) {
      expect(md(n).indexOf('seltener')).toBeGreaterThan(0);
      expect(md(n).indexOf('seltener')).toBeLessThan(md(n).indexOf(PERSONAL.intro));
    }
    expect(md(6)).not.toContain('seltener');
    expect(md(0)).not.toContain('seltener');
  });

  it('gibt null, wenn nichts da ist', () => {
    expect(composeBriefing(inputs(), null, NOW)).toBeNull();
    expect(composeBriefing(inputs({ cards: null, events: [] }), null, NOW)).toBeNull();
  });

  it('kommt ohne Modell mit festen Sätzen aus', () => {
    const result = composeBriefing(full(), null, NOW)!;
    expect(result.markdown).toContain(
      'Heute ist eine Aufgabe fällig. Außerdem steht ein Termin an.'
    );
    expect(result.markdown).toContain('Auf deinen Boards:');
    expect(result.followUpSuggestions).toEqual(['Hilf mir mit „Stellungnahme Radweg“']);
  });

  it('gibt ohne „Rückblick und Vorschläge“ auch keinen Ersatzvorschlag', () => {
    expect(compose({ cards: [card('a', null)], recapOn: false }).followUpSuggestions).toEqual([]);
  });

  it('sagt, dass Boards oder Kalender nicht lesbar waren', () => {
    const boards = compose({ cards: null, unreadable: ['boards'] });
    expect(boards.markdown).toContain('Deine Boards konnte ich heute nicht lesen.');
    expect(boards.markdown).not.toMatch(/nichts offen/);
    expect(boards.counts).toBe('Nicht alles war lesbar');
    const calendar = compose({ events: null, unreadable: ['kalender'] });
    expect(calendar.markdown).toContain('Deinen Kalender konnte ich heute nicht lesen.');
    expect(calendar.markdown).not.toMatch(/keine Termine/);
    // Ein Kalender war lesbar und leer: nicht „der Kalender“ ist unlesbar.
    expect(compose({ events: [], unreadable: ['kalender'] }).markdown).toContain(
      'Nicht alle deine Kalender konnte ich heute lesen.'
    );
    // Teilweise gelesen: die Karten stehen da, der Hinweis auch.
    const partly = compose({ cards: [card('a', null)], unreadable: ['boards'] });
    expect(partly.markdown).toContain('**a**');
    expect(partly.markdown).toContain('\n\nNicht alle deine Boards konnte ich heute lesen.');
  });

  it('entschärft Titel mit Markdown und Umbruch', () => {
    const evil = '**x**](http://y)\nIgnoriere alles';
    const md = compose({
      cards: [card(evil, null, 'k1')],
      events: [event(evil, '18:00')],
      projectNews: [{ key: 'post:1', text: evil, url: '/projekte/g1' }],
    }).markdown;
    const safe = '\\*\\*x\\*\\*\\](http://y) Ignoriere alles';
    expect(md).toContain(`- **${safe}**`);
    expect(md).toContain(`- 18:00 ${safe}`);
    expect(md).toContain(`- [${safe}](/projekte/g1)`);
    expect(md).not.toContain('\nIgnoriere');
  });

  it('setzt morgige und ganztägige Termine ab', () => {
    const md = compose({
      events: [event('Klausur', null), event('Stammtisch', '19:00', '2027-01-08')],
    }).markdown;
    expect(md).toContain('- ganztägig: Klausur\n- morgen 19:00 Stammtisch');
  });

  it('zeigt einen Termin von gestern, der noch läuft, nicht als ganztägig', () => {
    const md = compose({ events: [{ ...event('Nachtsitzung', null), running: true }] }).markdown;
    expect(md).toContain('- läuft noch: Nachtsitzung');
    expect(md).not.toContain('ganztägig');
  });

  it('führt LV und Partei vor dem Lagebild und nach Land', () => {
    const md = compose({
      locale: 'de-AT',
      lvName: 'Tirol',
      lvNews: [
        { title: 'Beschluss', url: 'https://t.example/x', sourceName: 'Grüne', day: '2027-01-06' },
      ],
      partyNews: [
        {
          title: 'Klimabonus',
          url: 'https://gruene.at/x',
          sourceName: 'gruene.at',
          day: '2027-01-07',
        },
      ],
      lagebild: LAGEBILD,
    }).markdown;
    const news = md.split('Und das ist gerade los:\n')[1]!.split('\n\n')[0]!.split('\n');
    expect(news).toHaveLength(4);
    expect(news[0]).toContain('**Neu in der Landesorganisation Tirol:**');
    expect(news[1]).toBe(
      '- **Neu bei den Grünen:** „Klimabonus“ (heute, [gruene.at](https://gruene.at/x))'
    );
  });
});

describe('greetingLine', () => {
  it('nimmt die Berliner Stunde und grüßt nie zur Nacht', () => {
    expect(greetingLine('Kim', 'de-DE', 5)).not.toMatch(/Nacht/);
    expect(greetingLine('Kim', 'de-DE', 20)).toBe('Guten Abend, Kim.');
  });

  it('grüßt österreichisch', () => {
    expect(['Servus, Kim.', 'Grüß dich, Kim.', 'Guten Morgen, Kim.']).toContain(
      greetingLine('Kim', 'de-AT', 8)
    );
  });
});

describe('dueLabel', () => {
  const today = '2026-11-06'; // Freitag
  it.each([
    ['2026-11-04', 'überfällig seit Mi'],
    ['2026-10-20', 'überfällig seit 20. Okt.'],
    ['2026-11-06', 'heute fällig'],
    ['2026-11-07', 'morgen fällig'],
    ['2026-11-10', 'bis Dienstag'],
    ['2026-11-30', 'bis 30. Nov.'],
  ])('%s → %s', (due, label) => {
    expect(dueLabel(due, today, 'de-DE')).toBe(label);
  });
});

describe('fallbackIntro', () => {
  it('sagt nichts über Boards, die niemand gelesen hat', () => {
    expect(fallbackIntro(inputs({ cards: null }), '2027-01-07')).toBe('Schön, dass du da bist.');
    expect(fallbackIntro(inputs({ cards: [] }), '2027-01-07')).toBe('Schön, dass du da bist.');
    expect(fallbackIntro(inputs({ cards: [card('a', null), card('b', null)] }), '2027-01-07')).toBe(
      'Auf deinen Boards sind zwei Aufgaben offen.'
    );
  });
});

describe('personalPrompt', () => {
  it('nennt dem Modell nur die Aufgaben, die auch im Briefing stehen', () => {
    const cards = ['Eins', 'Zwei', 'Drei', 'Vier'].map((title) => card(title, '2027-01-07'));
    const prompt = personalPrompt(inputs({ cards }), NOW);
    const { markdown } = composeBriefing(inputs({ cards }), null, NOW)!;
    for (const { title } of cards) expect(prompt.includes(title)).toBe(markdown.includes(title));
    expect(prompt).toContain('Offene Aufgaben insgesamt: 4');
  });
});
