/**
 * Thread titles are what the sidebar shows, so the two things pinned here are
 * WHICH text the title is derived from (the question, not the answer) and that
 * a sentence-shaped AI title never replaces a good fallback. Drizzle is faked
 * at the query level — the assertion is the title that reaches `set()`.
 */

import { inspect } from 'node:util';

import { DrizzleQueryError } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Titles handed to db.update().set(), in order. */
const written: string[] = [];
/** Tag lists handed to db.update().set(), in order. */
const taggedWith: string[][] = [];

/** Rows the conditional UPDATE reports back. `[]` = another writer had won
 *  (the thread carries a title nobody asked us to replace). */
let updateResult: unknown[] = [{ id: 't' }];
/** Makes the tag UPDATE throw, as a dropped connection would. */
let failTagWrite = false;
/** Makes the title UPDATE of that number (1 = fallback, 2 = AI title) throw. */
let failTitleWrite = 0;
/** Rows the "is this thread still unnamed?" SELECT reports back. */
let unnamedRows: unknown[] = [{ title: null }];

/** As Drizzle throws: the message carries the parameters. */
const queryError = (value: string) =>
  new DrizzleQueryError(
    'update "chat_threads" set "title" = $1',
    [value],
    Object.assign(new Error(`canceled while writing ${value}`), { code: '57014' })
  );

function makeDb() {
  return {
    update: () => {
      const chain: Record<string, unknown> = {
        set: (values: { title?: string; tags?: string[] }) => {
          if (typeof values.title === 'string') {
            written.push(values.title);
            if (written.length === failTitleWrite) {
              chain.returning = () => Promise.reject(queryError(values.title!));
            }
          }
          const tags = (values as { tags?: unknown }).tags;
          if (Array.isArray(tags)) {
            if (failTagWrite) {
              chain.returning = () => Promise.reject(queryError((tags as string[]).join()));
            }
            taggedWith.push(tags as string[]);
          }
          return chain;
        },
        where: () => chain,
        returning: () => Promise.resolve(updateResult),
        then: (resolve: (v: unknown) => unknown) => Promise.resolve(undefined).then(resolve),
      };
      return chain;
    },
    select: () => {
      const chain: Record<string, unknown> = {
        from: () => chain,
        where: () => chain,
        limit: () => Promise.resolve(unnamedRows),
      };
      return chain;
    },
  };
}

/** Everything any logger was handed on the way. */
const logged: unknown[][] = [];
vi.mock('../../utils/logger.js', () => {
  const record = (...args: unknown[]) => void logged.push(args);
  return { createLogger: () => ({ info: record, warn: record, error: record, debug: record }) };
});

vi.mock('../../database/services/DrizzleService.js', () => ({
  getDrizzleInstance: () => makeDb(),
}));

const executeProvider = vi.fn();
vi.mock('../ai/execution/index.js', () => ({
  executeProvider: (...args: unknown[]) => executeProvider(...args),
}));

const { extractFallbackTitle, generateThreadTitle, normalizeAiTitle, threadNeedsTitle } =
  await import('./threadTitleService.js');

/** Das Modell antwortet mit `content` — oder die ganze Kette fällt aus (`null`). */
function answering(content: string | null) {
  executeProvider.mockReset();
  if (content === null) {
    executeProvider.mockRejectedValue(new Error('lane down'));
    return;
  }
  executeProvider.mockResolvedValue({ content, success: true, stop_reason: 'stop' });
}

beforeEach(() => {
  written.length = 0;
  logged.length = 0;
  taggedWith.length = 0;
  failTagWrite = false;
  failTitleWrite = 0;
  updateResult = [{ id: 't' }];
  unnamedRows = [{ title: null }];
});

describe('extractFallbackTitle', () => {
  it('keeps the title inside the sidebar width', () => {
    const title = extractFallbackTitle(
      'Fasse die Protokolle vom 30. Juni und 1. Juli der Fraktionssitzung zusammen'
    );
    expect(title).not.toBeNull();
    expect(title!.length).toBeLessThanOrEqual(32);
  });

  it('cuts at a word boundary, without an ellipsis', () => {
    const title = extractFallbackTitle(
      'Analyse von Budget und Standortfragen der kommunalen Verwaltung'
    );
    expect(title).toBe('Analyse von Budget');
  });

  it('strips politeness lead-ins so the topic stays visible', () => {
    expect(extractFallbackTitle('Kannst du mir bitte den Antrag zur Radinfrastruktur')).toBe(
      'Antrag zur Radinfrastruktur'
    );
    expect(extractFallbackTitle('Bitte einen Timer auf 10 Minuten setzen')).toBe(
      'Timer auf 10 Minuten setzen'
    );
  });

  it('skips salutations and takes the next sentence', () => {
    expect(extractFallbackTitle('Hallo! Wie hoch ist die Pendlerpauschale?')).toBe('Wie hoch ist');
  });

  it('strips markdown and trailing sentence punctuation', () => {
    expect(extractFallbackTitle('**Kommunaler Klimaplan** 2027!')).toBe(
      'Kommunaler Klimaplan 2027'
    );
  });

  it('does not treat a German ordinal date as a sentence end', () => {
    expect(extractFallbackTitle('Protokoll vom 30. Juni. Und was folgt daraus?')).toBe(
      'Protokoll vom 30. Juni'
    );
  });

  it('keeps a date that opens the message instead of reading it as a list marker', () => {
    expect(extractFallbackTitle('30. Juni ist ein wichtiger Termin')).toBe(
      '30. Juni ist ein wichtiger'
    );
    // A real numbered-list marker must still go.
    expect(extractFallbackTitle('1. Punkt der Tagesordnung besprechen')).toBe(
      'Punkt der Tagesordnung'
    );
  });

  it('accepts short questions that the old 10-character floor dropped', () => {
    expect(extractFallbackTitle('Timer setzen')).toBe('Timer setzen');
  });

  it('strips an imperative opener and capitalises the topic (#3400)', () => {
    // The AI prompt forbids an imperative; the fallback used to smuggle one in.
    expect(extractFallbackTitle('erstelle eine stellenanzeige als sharepic')).toBe(
      'Stellenanzeige als sharepic'
    );
    expect(extractFallbackTitle('Schreib mir eine Pressemitteilung')).toBe('Pressemitteilung');
  });

  it('leaves a verb form alone that is also a German noun', () => {
    // "Suche", "Plane" and "Frage" carry the topic — stripping them empties it.
    expect(extractFallbackTitle('Suche nach dem Windkraft-Beschluss')).toBe('Suche');
  });

  it('does not recapitalise a word that already carries a capital', () => {
    expect(extractFallbackTitle('iPhone-Vergleich für die Fraktion')).toBe('iPhone-Vergleich');
  });

  it('falls back to the image label and otherwise to null', () => {
    expect(extractFallbackTitle('', true)).toBe('Generiertes Bild');
    expect(extractFallbackTitle('')).toBeNull();
    expect(extractFallbackTitle('Hi')).toBeNull();
  });
});

describe('normalizeAiTitle', () => {
  it('accepts a short noun phrase', () => {
    expect(normalizeAiTitle('E-Auto-Förderung Stand')).toBe('E-Auto-Förderung Stand');
  });

  it('strips quotes, trailing punctuation and extra lines', () => {
    expect(normalizeAiTitle('"Protokolle Juni/Juli."')).toBe('Protokolle Juni/Juli');
    expect(normalizeAiTitle('Timer setzen\n\nSoll ich noch etwas tun?')).toBe('Timer setzen');
  });

  it('accepts a title that contains an ordinal date', () => {
    expect(normalizeAiTitle('Termin 30. Juni')).toBe('Termin 30. Juni');
    expect(normalizeAiTitle('Sitzung 1. Juli')).toBe('Sitzung 1. Juli');
  });

  it('shortens a long nominal phrase instead of discarding it (#3400)', () => {
    // Three words, 43 characters: German compounds blow any tight char cap,
    // and the old length gate threw the whole title away for a lowercase
    // imperative fallback. Shape decides; length only clamps.
    expect(normalizeAiTitle('Sharepic Stellenanzeige Wahlkampfmanagement')).toBe(
      'Sharepic Stellenanzeige'
    );
    expect(normalizeAiTitle('Wahlkampfmanagement Stellenausschreibung')).toBe(
      'Wahlkampfmanagement'
    );
  });

  it('does not clamp an article + compound down to the bare article', () => {
    // The only word boundary sits after "Die"; a mid-word cut the sidebar can
    // ellipsize beats a stub.
    expect(normalizeAiTitle('Die Verwaltungsvorschriftenänderung')).toBe(
      'Die Verwaltungsvorschriftenänder'
    );
  });

  it('never returns more than the sidebar budget', () => {
    const title = normalizeAiTitle('Zusammenfassung der letzten Fraktionssitzung');
    expect(title!.length).toBeLessThanOrEqual(32);
    expect(title).toBe('Zusammenfassung der letzten');
  });

  it('rejects sentence-shaped answers so the fallback survives', () => {
    expect(
      normalizeAiTitle('Hier ist eine ausführliche Zusammenfassung der letzten Fraktionssitzung')
    ).toBeNull();
    expect(normalizeAiTitle('Der Titel lautet: Klima. Passt das so für dich?')).toBeNull();
    expect(normalizeAiTitle('ok')).toBeNull();
    expect(normalizeAiTitle(null)).toBeNull();
  });
});

describe('generateThreadTitle', () => {
  const ANSWER =
    'Die Protokolle vom 30. Juni und 1. Juli behandeln vor allem den Haushaltsentwurf ' +
    'und die Standortfrage der neuen Kita.';

  it('derives the fallback from the question, not from the answer', async () => {
    answering('Protokolle Juni/Juli');
    await generateThreadTitle(
      't-1',
      'Fasse die Protokolle vom 30. Juni und 1. Juli zusammen',
      ANSWER
    );

    expect(written[0]).toBe('Protokolle vom 30. Juni und 1.');
    expect(written[0]).not.toContain('behandeln');
  });

  it('upgrades the fallback once the AI title arrives', async () => {
    answering('"Pendlerpauschale Höhe"');
    await generateThreadTitle('t-2', 'Wie hoch ist die Pendlerpauschale?', ANSWER);

    await vi.waitFor(() => expect(written).toHaveLength(2));
    expect(written[1]).toBe('Pendlerpauschale Höhe');
  });

  it('keeps the fallback when the AI answers with a sentence', async () => {
    answering('Hier ist ein passender Titel für diese Konversation über die Pendlerpauschale');
    await generateThreadTitle('t-3', 'Wie hoch ist die Pendlerpauschale?', ANSWER);

    await vi.waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]).toBe('Wie hoch ist');
  });

  it('keeps the fallback when the AI lane fails', async () => {
    answering(null);
    await generateThreadTitle('t-4', 'Kommunaler Klimaplan 2027', ANSWER);

    await vi.waitFor(() => expect(written).toEqual(['Kommunaler Klimaplan 2027']));
  });

  it('falls back to the answer when the question carries no usable text', async () => {
    answering('Protokolle Juni/Juli');
    await generateThreadTitle('t-5', '?', ANSWER);

    expect(written[0]).toBe('Die Protokolle vom 30. Juni');
  });

  it('names a thread whose first message was only a pasted attachment', async () => {
    // The paste path persists an EMPTY user message (the text travels as a file
    // part), so the answer is the only text there is. Nothing may bail out here
    // — this used to be the turn after which the thread stayed unnamed forever.
    answering(null);
    const title = await generateThreadTitle('t-6', '', ANSWER);

    expect(title).toBe('Die Protokolle vom 30. Juni');
    expect(written[0]).toBe('Die Protokolle vom 30. Juni');
  });

  it('takes title and tags from ONE model call', async () => {
    answering('Pendlerpauschale Höhe\n["pendlerpauschale","steuern"]');
    await generateThreadTitle('t-9', 'Wie hoch ist die Pendlerpauschale?', ANSWER, {
      waitForAi: true,
    });

    expect(executeProvider).toHaveBeenCalledTimes(1);
    expect(written[1]).toBe('Pendlerpauschale Höhe');
    expect(taggedWith).toEqual([['pendlerpauschale', 'steuern']]);
  });

  it('still writes the AI title when storing the tags fails', async () => {
    failTagWrite = true;
    answering('Pendlerpauschale Höhe\n["pendlerpauschale","steuern"]');
    await generateThreadTitle('t-11', 'Wie hoch ist die Pendlerpauschale?', ANSWER, {
      waitForAi: true,
    });

    expect(written[1]).toBe('Pendlerpauschale Höhe');
  });

  it('keeps the title when the answer carries no tag line', async () => {
    answering('Pendlerpauschale Höhe');
    await generateThreadTitle('t-10', 'Wie hoch ist die Pendlerpauschale?', ANSWER, {
      waitForAi: true,
    });

    expect(written[1]).toBe('Pendlerpauschale Höhe');
    expect(taggedWith).toEqual([]);
  });

  it('returns the title it wrote, so a route can hand it to the client', async () => {
    const title = await generateThreadTitle('t-7', 'Wie hoch ist die Pendlerpauschale?', ANSWER);

    expect(title).toBe(written[0]);
  });

  it('leaves a thread alone that someone renamed by hand', async () => {
    // The conditional UPDATE matches nothing → no rows back.
    updateResult = [];

    const title = await generateThreadTitle('t-8', 'Kommunaler Klimaplan 2027', ANSWER);

    expect(title).toBeNull();
  });
});

describe('threadNeedsTitle', () => {
  it('is true while the row is unnamed', async () => {
    unnamedRows = [{ title: null }];
    expect(await threadNeedsTitle('t-1')).toBe(true);
  });

  it('is false once the row carries a real title', async () => {
    // The query itself filters on "unnamed", so a named thread returns no row.
    unnamedRows = [];
    expect(await threadNeedsTitle('t-1')).toBe(false);
  });
});

describe('generateThreadTitle keeps the text out of the log', () => {
  // Every marker is one word of the question, the answer or the model's title.
  const question = 'Zahnarzttermin Quittenweg eintragen';
  const answer = 'Eingetragen: Zahnarzttermin Quittenweg.';
  const everything = () =>
    JSON.stringify(logged, (_key, value: unknown) =>
      value instanceof Error ? `${value.name} ${value.message}` : value
    );

  it.each([
    ['an accepted AI title', 'Praxisbesuch Holunder\n["holunder"]'],
    ['a rejected AI title', 'Ich habe den Zahnarzttermin im Quittenweg für dich eingetragen.'],
    ['a failed model call', null],
  ])('with %s', async (_case, content) => {
    answering(content);
    await generateThreadTitle('t', question, answer, { waitForAi: true });
    expect(logged.length).toBeGreaterThan(0);
    for (const marker of ['Zahnarzttermin', 'Quittenweg', 'Praxisbesuch', 'holunder']) {
      expect(everything()).not.toContain(marker);
    }
  });

  const MARKERS = ['Zahnarzttermin', 'Quittenweg', 'Praxisbesuch', 'holunder'];

  it('when the fallback cannot be written: the thrown error names the operation only', async () => {
    failTitleWrite = 1;
    const error: unknown = await generateThreadTitle('t', question, answer).catch((e) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).cause).toBeUndefined();
    expect((error as Error).message).toBe('thread title write failed for thread t: Error 57014');
    for (const marker of MARKERS) {
      expect(inspect(error, { depth: 10 })).not.toContain(marker);
    }
  });

  it('when the AI title and the tags cannot be written', async () => {
    failTitleWrite = 2;
    failTagWrite = true;
    answering('Praxisbesuch Holunder\n["holunder"]');
    await generateThreadTitle('t', question, answer, { waitForAi: true });
    await new Promise((resolve) => setImmediate(resolve));

    expect(written).toHaveLength(2);
    expect(everything()).toContain('thread tags write failed for thread t: Error 57014');
    for (const marker of MARKERS) expect(everything()).not.toContain(marker);
  });

  it('when the text is too short to title', async () => {
    await generateThreadTitle('t', 'Qux', '', { waitForAi: true });
    expect(everything()).not.toContain('Qux');
  });
});
