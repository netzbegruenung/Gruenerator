import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { dkimSign } from 'mailauth/lib/dkim/sign';
import { describe, expect, it, vi } from 'vitest';

import { MAX_HTML_LENGTH, MAX_MAIL_BYTES, parseMail, UNREADABLE_TEXT } from './parseMail.js';

const dnsMock = vi.hoisted(() => ({
  options: [] as unknown[],
  resolveTxt: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock('node:dns/promises', () => ({
  Resolver: class {
    constructor(options: unknown) {
      dnsMock.options.push(options);
    }
    resolveTxt = dnsMock.resolveTxt;
    cancel = dnsMock.cancel;
  },
}));

/** Stands in for DNS: these tests must never resolve anything for real. */
const noDns = async (): Promise<string[][]> => {
  throw Object.assign(new Error('no record'), { code: 'ENOTFOUND' });
};

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url));

const parse = (raw: Buffer | string) =>
  parseMail(typeof raw === 'string' ? Buffer.from(raw) : raw, { resolver: noDns });

const mail = (headers: string[], body = 'Hallo') => `${headers.join('\r\n')}\r\n\r\n${body}\r\n`;

describe('parseMail: forwards', () => {
  it.each([
    ['gmail-forward.eml', 'Fwd: Frage zur Grünfläche', 'Wann wird die Fläche begrünt?'],
    ['outlook-forward.eml', 'WG: Straßenlärm in der Schützengasse', 'Der Lärm ist unerträglich.'],
    ['apple-mail-forward.eml', 'Wtr: Einladung für Spätsommer', 'Wir laden für den Spätsommer'],
    ['thunderbird-forward.eml', 'Wg: Bürger•steig überqueren', 'Bitte beantworten'],
  ])('%s keeps subject and text', async (name, subject, text) => {
    const parsed = await parse(fixture(name));
    expect(parsed.subject).toBe(subject);
    expect(parsed.text).toContain(text);
    expect(parsed.fromAddress).toBe('erika.beispiel@example.org');
    expect(parsed.fromDomain).toBe('example.org');
    expect(parsed.autoSubmitted).toBe(false);
  });

  it('reads headers from the raw bytes', async () => {
    const parsed = await parse(fixture('gmail-forward.eml'));
    expect(parsed.messageKey).toBe('CAF-gmail-1234@mail.example.org');
    expect(parsed.authResultsHeaders.map((value) => value.trim())).toEqual([
      'mx.example.org;\tdkim=pass header.d=example.org;\tdmarc=pass header.from=example.org',
    ]);
  });

  it('keeps attachments', async () => {
    const { attachments } = await parse(fixture('outlook-forward.eml'));
    expect(attachments.map(({ name, mimeType }) => [name, mimeType])).toEqual([
      ['Messwerte.pdf', 'application/pdf'],
    ]);
    expect(attachments[0].content.toString()).toContain('%PDF');
  });

  it('keeps a mail forwarded as attachment', async () => {
    const { attachments } = await parse(fixture('thunderbird-forward.eml'));
    expect(attachments).toHaveLength(1);
    expect(attachments[0].name).toBe('Buergersteig.eml');
    expect(attachments[0].content.toString()).toContain('Der Buergersteig ist kaputt.');
  });

  it('puts an inline nested mail into the text', async () => {
    const parts = [
      '--b',
      'Content-Type: message/rfc822',
      'Content-Disposition: inline',
      '',
      'Subject: Innen',
      'Content-Type: text/plain',
      '',
      'Innerer Text',
      '--b--',
    ];
    const parsed = await parse(
      mail(['From: a@example.org', 'Content-Type: multipart/mixed; boundary=b'], parts.join('\r\n'))
    );
    expect(parsed.text).toContain('Innerer Text');
  });
});

describe('parseMail: other mails', () => {
  it('turns HTML into text', async () => {
    const { text } = await parse(fixture('html-only.eml'));
    expect(text).toContain('Radweg');
    expect(text).not.toContain('<');
  });

  it('turns an HTML-only alternative into text', async () => {
    const parsed = await parse(
      mail(
        ['From: a@example.org', 'Content-Type: multipart/alternative; boundary=b'],
        '--b\r\nContent-Type: text/html\r\n\r\n<p>Nur hier</p>\r\n--b--'
      )
    );
    expect(parsed.text.trim()).toBe('Nur hier');
  });

  it('marks an out-of-office reply', async () => {
    expect((await parse(fixture('out-of-office.eml'))).autoSubmitted).toBe(true);
  });

  it.each([
    ['Auto-Submitted: auto-generated', true],
    ['Auto-Submitted: no', false],
    ['Precedence: list', true],
    ['Return-Path: <>', true],
    ['Return-Path: <a@example.org>', false],
  ])('%s → autoSubmitted %s', async (header, expected) => {
    expect((await parse(mail([header]))).autoSubmitted).toBe(expected);
  });

  it('hashes a mail without Message-ID', async () => {
    const raw = mail(['From: a@example.org', 'Subject: Ohne ID']);
    const first = await parse(raw);
    expect(first.messageKey).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect((await parse(raw)).messageKey).toBe(first.messageKey);
    expect(first.sentAt).toBeNull();
  });

  it('hashes a Message-ID that is too long for the index', async () => {
    const parsed = await parse(mail([`Message-ID: <${'x'.repeat(501)}@example.org>`]));
    expect(parsed.messageKey).toMatch(/^sha256:/);
  });

  it('strips NUL characters', async () => {
    const parsed = await parse(mail(['Subject: a\u0000b', 'Message-ID: <a\u0000b>'], 'c\u0000d'));
    expect(parsed.subject).toBe('ab');
    expect(parsed.messageKey).toBe('ab');
    expect(parsed.text.trim()).toBe('cd');
  });

  it('reads only the headers of a mail over the limit', async () => {
    const raw = mail(
      ['From: a@example.org', 'Subject: Gross', 'Message-ID: <big@example.org>'],
      'x'.repeat(MAX_MAIL_BYTES)
    );
    const parsed = await parse(raw);
    expect(parsed).toMatchObject({
      subject: 'Gross',
      fromAddress: 'a@example.org',
      messageKey: 'big@example.org',
      text: '',
      attachments: [],
      dkim: [],
    });
  });

  it('keeps the headers of a mail the parser rejects', async () => {
    const parts = '--b\r\nContent-Type: text/plain\r\n\r\nx\r\n'.repeat(1100);
    const parsed = await parse(
      mail(
        ['From: a@example.org', 'Subject: Kaputt', 'Content-Type: multipart/mixed; boundary=b'],
        `${parts}--b--`
      )
    );
    expect(parsed).toMatchObject({ subject: 'Kaputt', text: UNREADABLE_TEXT, attachments: [] });
  });

  const deep = `${'<div>'.repeat(1100)}Text`;

  it('says so when the HTML is nested too deeply to be read', async () => {
    const parsed = await parse(mail(['From: a@example.org', 'Content-Type: text/html'], deep));
    expect(parsed.text).toBe(UNREADABLE_TEXT);
  });

  it('says so above a footer when that HTML is only one part', async () => {
    const parts = `--m\r\nContent-Type: text/html\r\n\r\n${deep}\r\n--m\r\nContent-Type: text/plain\r\nContent-Disposition: inline\r\n\r\nFusszeile\r\n--m--`;
    const parsed = await parse(
      mail(['From: a@example.org', 'Content-Type: multipart/mixed; boundary=m'], parts)
    );
    expect(parsed.text).toContain(UNREADABLE_TEXT);
    expect(parsed.text).toContain('Fusszeile');
  });

  const tooLong = '<p>Wort</p>'.repeat(MAX_HTML_LENGTH / 10);

  it('does not convert HTML over the limit', async () => {
    const parsed = await parse(mail(['From: a@example.org', 'Content-Type: text/html'], tooLong));
    expect(parsed.text).toBe(UNREADABLE_TEXT);
  });

  it('counts the HTML of all parts together', async () => {
    const part = `--m\r\nContent-Type: text/html\r\n\r\n${'<p>Wort</p>'.repeat(5_000)}\r\n`;
    const parsed = await parse(
      mail(
        ['From: a@example.org', 'Content-Type: multipart/mixed; boundary=m'],
        `${part.repeat(MAX_HTML_LENGTH / 50_000)}--m--`
      )
    );
    expect(parsed.text).toBe(UNREADABLE_TEXT);
  });

  it('shows the plain alternative of HTML over the limit', async () => {
    const parts = `--a\r\nContent-Type: text/plain\r\n\r\nKurz\r\n--a\r\nContent-Type: text/html\r\n\r\n${tooLong}\r\n--a--`;
    const parsed = await parse(
      mail(['From: a@example.org', 'Content-Type: multipart/alternative; boundary=a'], parts)
    );
    expect(parsed.text.trim()).toBe('Kurz');
  });

  it('leaves a mail that is really empty empty', async () => {
    expect((await parse(mail(['From: a@example.org'], ''))).text.trim()).toBe('');
  });
});

describe('parseMail: HTML and text parts', () => {
  const mixed = (first: string[]) =>
    mail(
      ['From: a@example.org', 'Content-Type: multipart/mixed; boundary=m'],
      [
        '--m',
        ...first,
        '--m',
        'Content-Type: text/plain',
        'Content-Disposition: inline',
        '',
        'Vertraulich, bitte nicht weiterleiten.',
        '--m--',
      ].join('\r\n')
    );
  const html = '<p>Wann kommt der Zebrastreifen?</p>';
  const count = (text: string, part: string) => text.split(part).length - 1;

  it.each([
    ['HTML', ['Content-Type: text/html', '', html]],
    [
      'an HTML-only alternative',
      [
        'Content-Type: multipart/alternative; boundary=a',
        '',
        '--a',
        'Content-Type: text/html',
        '',
        html,
        '--a--',
      ],
    ],
    [
      'an alternative',
      [
        'Content-Type: multipart/alternative; boundary=a',
        '',
        '--a',
        'Content-Type: text/plain',
        '',
        'Wann kommt der Zebrastreifen?',
        '--a',
        'Content-Type: text/html',
        '',
        html,
        '--a--',
      ],
    ],
  ])('shows %s before a footer exactly once', async (_label, part) => {
    const { text } = await parse(mixed(part));
    expect(count(text, 'Zebrastreifen')).toBe(1);
    expect(count(text, 'Vertraulich')).toBe(1);
  });

  it('keeps an HTML body without a single word next to a plain footer', async () => {
    const { text } = await parse(mixed(['Content-Type: text/html', '', '<p>Ja, 5 €</p>']));
    expect(text).toContain('Ja, 5 €');
    expect(text).toContain('Vertraulich');
  });
});

describe('parseMail: sender', () => {
  it.each([
    [['From: a@example.org, b@example.org']],
    [['From: a@example.org', 'From: b@example.org']],
    [['From: Team: a@example.org;']],
    [['From: <a@example.org> <b@example.org>']],
    [['From: "a@example.org"']],
    [['Subject: ohne Absender']],
    [['From: a@example.org', 'From', ' : b@example.org']],
    [['From: a@example.org', 'kein Feld']],
    [[' From: b@example.org', 'From: a@example.org']],
    [['From: <ali(x)ce@example.org>']],
    [['From: <"x"alice@example.org>']],
    [['From: <alice@example.org"x">']],
    [['From: real@gruene.example <x@evil.example>']],
  ])('%j has no sender', async (headers) => {
    const parsed = await parse(mail(headers));
    expect(parsed.fromAddress).toBe('');
    expect(parsed.fromDomain).toBe('');
  });

  it.each([
    ['From: "real@gruene.example" <x@evil.example>', 'x@evil.example'],
    ['From: x@evil.example (real@gruene.example)', 'x@evil.example'],
    ['From: =?utf-8?B?TcO8bGxlcg==?= <A@XN--MNCHEN-3YA.example>', 'a@xn--mnchen-3ya.example'],
  ])('%s → %s', async (header, expected) => {
    expect((await parse(mail([header]))).fromAddress).toBe(expected);
  });
});

describe('parseMail: DKIM', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const key = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const dns = async (name: string): Promise<string[][]> => {
    if (name !== 'test._domainkey.example.org') return noDns();
    return [[`v=DKIM1; k=rsa; p=${key}`]];
  };

  async function signed(
    extra: {
      algorithm?: string;
      maxBodyLength?: number;
      headers?: string[];
      signingDomain?: string;
      body?: string;
      headerList?: string;
    } = {}
  ) {
    const message = mail(
      extra.headers ?? ['From: a@example.org', 'Subject: Signiert'],
      extra.body ?? 'Erste Zeile'
    );
    const { signatures } = await dkimSign(message, {
      algorithm: extra.algorithm,
      headerList: extra.headerList,
      signatureData: [
        {
          signingDomain: extra.signingDomain ?? 'example.org',
          selector: 'test',
          privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }),
          maxBodyLength: extra.maxBodyLength,
        },
      ],
    });
    return `${signatures}${message}`;
  }

  const verdicts = async (raw: string) =>
    (await parseMail(Buffer.from(raw), { resolver: dns })).dkim;

  it('passes a signature over the whole body', async () => {
    expect(await verdicts(await signed())).toEqual([{ domain: 'example.org', pass: true }]);
  });

  // Replays: the signature stays valid, the headers on top are what would be shown.
  it.each([
    'Subject: Untergeschoben',
    'sUBJECT \t: Untergeschoben',
    'Subject\r\n : Untergeschoben',
    'Message-ID: <neu@example.org>',
    'message-id : <neu@example.org>',
  ])('has no sender with %j on top of a signed mail', async (header) => {
    const original = await signed({
      headers: ['From: a@example.org', 'Subject: Signiert', 'Message-ID: <alt@example.org>'],
    });
    const parsed = await parseMail(Buffer.from(`${header}\r\n${original}`), { resolver: dns });
    expect(parsed).toMatchObject({ fromAddress: '', fromDomain: '' });
  });

  it('does not count a signature that leaves the subject out', async () => {
    const original = await signed({ headers: ['From: a@example.org'] });
    expect(await verdicts(original)).toEqual([{ domain: 'example.org', pass: true }]);
    expect(await verdicts(`Subject: Untergeschoben\r\n${original}`)).toEqual([
      { domain: 'example.org', pass: false },
    ]);
  });

  const DATED = [
    'From: a@example.org',
    'Subject: Signiert',
    'Date: Sat, 2 Jan 2027 10:15:00 +0100',
  ];

  it('reads the date only if the signature covers it', async () => {
    const sentAt = async (raw: string) =>
      (await parseMail(Buffer.from(raw), { resolver: dns })).sentAt?.toISOString() ?? null;

    expect(await sentAt(await signed({ headers: DATED }))).toBe('2027-01-02T09:15:00.000Z');
    const unsigned = await signed({ headers: DATED, headerList: 'From:Subject' });
    expect(await verdicts(unsigned)).toEqual([{ domain: 'example.org', pass: true }]);
    expect(await sentAt(unsigned)).toBeNull();
    expect(await sentAt(await signed({ headers: DATED, signingDomain: 'example.net' }))).toBeNull();
  });

  describe('with a Content-Type outside the signature', () => {
    const type = (value: string) => `Content-Type: ${value}`;
    const original = type('multipart/mixed; boundary="aussen"');
    const body = [
      '--aussen',
      type('multipart/alternative; boundary="innen"'),
      '',
      '--innen',
      type('text/plain'),
      '',
      'Innen',
      '--innen--',
      '--aussen--',
    ].join('\r\n');
    const multipart = (extra: { headerList?: string; body?: string } = {}) =>
      signed({
        headers: ['From: a@example.org', 'Subject: Signiert', original],
        headerList: 'From:Subject',
        body,
        ...extra,
      });
    const passes = async (raw: string) => (await verdicts(raw)).map(({ pass }) => pass);

    it('accepts the type that belongs to the body', async () => {
      expect(await passes(await multipart())).toEqual([true]);
      const withPreamble = `This is a multi-part message in MIME format.\r\n${body}`;
      expect(await passes(await multipart({ body: withPreamble }))).toEqual([true]);
    });

    it.each([
      type('multipart/mixed; boundary="innen"'),
      type('multipart/mixed; boundary="fremd"'),
      type('multipart/mixed'),
      type('text/plain'),
      'X-Ohne: Typ',
    ])('refuses %j in its place', async (header) => {
      expect(await passes((await multipart()).replace(original, header))).toEqual([false]);
    });

    it('accepts a plain mail with a signature separator', async () => {
      const raw = await signed({ headerList: 'From:Subject', body: 'Hallo\r\n-- \r\nErika' });
      expect(await passes(raw)).toEqual([true]);
    });

    it('refuses a plain mail turned into a multipart one', async () => {
      const raw = await signed({ headerList: 'From:Subject' });
      expect(await passes(`${type('multipart/mixed; boundary=x')}\r\n${raw}`)).toEqual([false]);
    });
  });

  it('fails a changed body', async () => {
    const raw = (await signed()).replace('Erste', 'Andere');
    expect(await verdicts(raw)).toEqual([{ domain: 'example.org', pass: false }]);
  });

  it('fails text appended behind an l= signature', async () => {
    const raw = `${await signed({ maxBodyLength: 13 })}Angehaengt\r\n`;
    expect(await verdicts(raw)).toEqual([{ domain: 'example.org', pass: false }]);
  });

  it('does not accept rsa-sha1', async () => {
    const raw = await signed({ algorithm: 'rsa-sha1' });
    expect(await verdicts(raw)).toEqual([{ domain: 'example.org', pass: false }]);
  });

  it('does not pass when DNS fails', async () => {
    const parsed = await parse(await signed());
    expect(parsed.dkim).toEqual([{ domain: 'example.org', pass: false }]);
  });

  it('looks keys up with a bounded resolver by default', async () => {
    dnsMock.resolveTxt.mockImplementation(dns);

    const parsed = await parseMail(Buffer.from(await signed()));

    expect(parsed.dkim).toEqual([{ domain: 'example.org', pass: true }]);
    expect(dnsMock.resolveTxt).toHaveBeenCalledWith('test._domainkey.example.org');
    expect(dnsMock.options).toEqual([{ timeout: 2000, tries: 2 }]);
    expect(dnsMock.cancel).toHaveBeenCalled();
  });

  it('gives all lookups of a mail one shared deadline', async () => {
    const message = mail(['From: a@example.org', 'Subject: Langsam']);
    const { signatures } = await dkimSign(message, {
      signatureData: ['eins', 'zwei', 'drei'].map((selector) => ({
        signingDomain: 'example.org',
        selector,
        privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }),
      })),
    });
    let asked = () => {};
    const firstLookup = new Promise<void>((resolve) => {
      asked = resolve;
    });
    const resolver = vi.fn(() => {
      asked();
      return new Promise<string[][]>(() => {});
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const parsing = parseMail(Buffer.from(`${signatures}${message}`), { resolver });
      await firstLookup;
      await vi.advanceTimersByTimeAsync(8_000);
      const parsed = await parsing;

      expect(parsed.dkim).toHaveLength(3);
      expect(parsed.dkim.some(({ pass }) => pass)).toBe(false);
      expect(parsed.dkimUndecided).toBe(true);
      // Nothing is asked once the deadline has passed.
      expect(resolver).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['ETIMEOUT', 'example.org', true],
    ['ESERVFAIL', 'example.org', true],
    ['ENOTFOUND', 'example.org', false],
    ['ENODATA', 'example.org', false],
    ['ETIMEOUT', 'example.net', false],
  ])('%s for a signature of %s → undecided: %s', async (code, signingDomain, expected) => {
    const resolver = async (): Promise<string[][]> => {
      throw Object.assign(new Error('lookup failed'), { code });
    };

    const parsed = await parseMail(Buffer.from(await signed({ signingDomain })), { resolver });

    expect(parsed.dkimUndecided).toBe(expected);
  });

  it('is decided when the signature passes', async () => {
    const parsed = await parseMail(Buffer.from(await signed()), { resolver: dns });
    expect(parsed.dkimUndecided).toBe(false);
  });

  it('lists nothing for an unsigned mail', async () => {
    expect(await verdicts(mail(['From: a@example.org']))).toEqual([]);
  });
});
