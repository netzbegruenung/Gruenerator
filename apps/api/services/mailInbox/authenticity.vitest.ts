import { describe, expect, it } from 'vitest';

import { type DkimVerdict, judgeAuthenticity } from './authenticity.js';

const ID = 'www100.your-server.de';
const GENUINE =
  ' www100.your-server.de; iprev=pass (mail.example.org) smtp.remote-ip=192.0.2.1; spf=pass smtp.mailfrom=gmail.com; dkim=pass header.d=gmail.com header.s=s1 header.a=rsa-sha256; dmarc=pass header.from=gmail.com';
const DKIM: DkimVerdict[] = [{ domain: 'gmail.com', pass: true }];

const judge = (
  authResultsHeaders: string[],
  fromDomain = 'gmail.com',
  dkim: DkimVerdict[] = DKIM
) => judgeAuthenticity({ authResultsHeaders, authservId: ID, fromDomain, dkim });

const line = (rest: string) => `${ID}; ${rest}`;
const PASS = line('dmarc=pass header.from=gmail.com');
const OK = { authentic: true };
const no = (why: string) => ({ authentic: false, why });

describe('judgeAuthenticity', () => {
  it('accepts the genuine line with an aligned DKIM pass', () => {
    expect(judge([GENUINE])).toEqual(OK);
  });

  it('accepts a folded line with CRLF or LF', () => {
    expect(judge([`${ID};\r\n spf=pass;\r\n\tdmarc=pass\r\n header.from=gmail.com`])).toEqual(OK);
    expect(judge([`${ID};\n dmarc=pass\n header.from=gmail.com`])).toEqual(OK);
  });

  it('rejects two lines with the id, wherever the genuine one is', () => {
    expect(judge([GENUINE, PASS])).toEqual(no('duplicate_result'));
    expect(judge([PASS, 'other.example; spf=pass', GENUINE])).toEqual(no('duplicate_result'));
  });

  it.each([
    'WWW100.Your-Server.DE; dmarc=pass header.from=gmail.com',
    'www100.your-server.de 1; dmarc=pass header.from=gmail.com',
    '(a (nested) comment) www100.your-server.de; dmarc=pass header.from=gmail.com',
    '"www100.your-server.de"; dmarc=pass header.from=gmail.com',
    '"www100\\.your-server.de"; dmarc=pass header.from=gmail.com',
    '\r\n www100.your-server.de (x); dmarc=pass header.from=gmail.com',
    'www100.your-server.de.; dmarc=pass header.from=gmail.com',
    'www100.your-server.de dmarc=pass header.from=gmail.com',
  ])('counts an unusually spelled line as a duplicate: %j', (forged) => {
    expect(judge([forged, GENUINE])).toEqual(no('duplicate_result'));
  });

  it('stays fast on a long run of dots', () => {
    expect(judge([`${'.'.repeat(1_000_000)}x; spf=pass`])).toEqual(no('no_result'));
  });

  it('ignores lines of another id', () => {
    expect(judge(['mx.evil.example; dmarc=pass header.from=gmail.com'])).toEqual(no('no_result'));
    expect(judge([`evil-${PASS}`, `${ID}.evil.example; dmarc=pass`])).toEqual(no('no_result'));
    expect(judge([`(${ID}) mx.evil.example; dmarc=pass header.from=gmail.com`])).toEqual(
      no('no_result')
    );
    expect(judge([])).toEqual(no('no_result'));
  });

  it('is never authentic with an empty configured id', () => {
    expect(
      judgeAuthenticity({
        authResultsHeaders: ['; dmarc=pass header.from=gmail.com'],
        authservId: '',
        fromDomain: 'gmail.com',
        dkim: DKIM,
      })
    ).toEqual(no('no_result'));
  });

  it.each([
    ['fail', line('dmarc=fail header.from=gmail.com')],
    ['other header.from', line('dmarc=pass header.from=evil.de')],
    ['suffix header.from', line('dmarc=pass header.from=gmail.com.evil.de')],
    ['no header.from', line('dmarc=pass')],
    ['two header.from', line('dmarc=pass header.from=evil.de header.from=gmail.com')],
    ['no dmarc entry', line('spf=pass smtp.mailfrom=gmail.com')],
    [
      'two dmarc entries',
      line('dmarc=pass header.from=gmail.com; dmarc=fail header.from=gmail.com'),
    ],
    [
      'two passing dmarc entries',
      line('dmarc=pass header.from=gmail.com; DMARC=pass header.from=gmail.com'),
    ],
    ['result with suffix', line('dmarc=pass-not header.from=gmail.com')],
    ['junk in the entry', line('dmarc=pass header.from=gmail.com junk')],
    ['junk before the first semicolon', `${ID} junk; dmarc=pass header.from=gmail.com`],
    ['unclosed comment', line('dmarc=pass header.from=gmail.com (open')],
    ['unclosed quote', line('dmarc=pass header.from=gmail.com; x.y="open')],
    ['stray parenthesis', line('dmarc=pass header.from=gmail.com; x.y=a)')],
    ['pass only in a comment', line('spf=pass (x; dmarc=pass header.from=gmail.com)')],
    ['pass only in a nested comment', line('spf=pass (a (b) ; dmarc=pass header.from=gmail.com )')],
    [
      'pass only after an escaped paren',
      line('spf=pass (\\) ; dmarc=pass header.from=gmail.com )'),
    ],
    [
      'pass only in a quoted local part',
      line('spf=pass smtp.mailfrom="x; dmarc=pass header.from=gmail.com"@evil.example'),
    ],
    [
      'pass only after an escaped quote',
      line('spf=pass smtp.mailfrom="x\\"; dmarc=pass header.from=gmail.com"@evil.example'),
    ],
    ['header.from only in a comment', line('dmarc=pass (header.from=gmail.com)')],
  ])('rejects %s', (_name, header) => {
    expect(judge([header])).toEqual(no('dmarc'));
  });

  it('keeps the genuine verdict when quoted or commented text imitates another one', () => {
    expect(
      judge([
        line(
          'spf=pass (x; dmarc=fail) smtp.mailfrom="y; dmarc=fail header.from=evil.de"@gmail.com; dmarc=pass (p=none; sp=none) header.from=GMail.com;'
        ),
      ])
    ).toEqual(OK);
  });

  it('is never authentic with an empty from domain', () => {
    expect(judge([line('dmarc=pass header.from=""')], '')).toEqual(no('dmarc'));
    expect(judge([PASS], '', [{ domain: '', pass: true }])).toEqual(no('dmarc'));
  });

  it('needs an own DKIM pass for the from domain or a parent of it', () => {
    expect(judge([PASS], 'gmail.com', [{ domain: 'evil.de', pass: true }])).toEqual(no('dkim'));
    expect(judge([PASS], 'gmail.com', [{ domain: 'gmail.com', pass: false }])).toEqual(no('dkim'));
    expect(judge([PASS], 'gmail.com', [{ domain: 'mail.com', pass: true }])).toEqual(no('dkim'));
    expect(judge([PASS], 'gmail.com', [{ domain: 'a.gmail.com', pass: true }])).toEqual(no('dkim'));
    expect(judge([PASS], 'gmail.com', [{ domain: '', pass: true }])).toEqual(no('dkim'));
    expect(judge([PASS], 'gmail.com', [])).toEqual(no('dkim'));
  });

  it('accepts a DKIM pass of the parent domain', () => {
    expect(
      judge([line('dmarc=pass header.from=mail.gruene.de')], 'mail.gruene.de', [
        { domain: 'evil.de', pass: true },
        { domain: 'Gruene.de', pass: true },
      ])
    ).toEqual(OK);
  });
});
