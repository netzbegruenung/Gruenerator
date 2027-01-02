import { describe, expect, it } from 'vitest';

import { recipientsFromEnvelope } from './envelope.js';

const DOMAIN = 'post.gruenerator.eu';
const read = (headers: string) => recipientsFromEnvelope(headers, DOMAIN);

describe('recipientsFromEnvelope', () => {
  it('reads a folded comma list, lowercased, only our domain, ignoring To', () => {
    expect(
      read(
        'Envelope-to: Anna-K7M2QX@post.gruenerator.eu,\r\n ben-abcdef@post.gruenerator.eu, x@other.de\r\nTo: z@post.gruenerator.eu\r\n'
      )
    ).toEqual(['anna-k7m2qx@post.gruenerator.eu', 'ben-abcdef@post.gruenerator.eu']);
  });

  it('only counts the topmost Envelope-to line', () => {
    expect(
      read('Envelope-to: a@post.gruenerator.eu\nSubject: x\nEnvelope-to: b@post.gruenerator.eu\n')
    ).toEqual(['a@post.gruenerator.eu']);
  });

  it('does not fall through to a later line when the topmost has nothing for us', () => {
    expect(read('Envelope-to: a@other.de\nEnvelope-to: b@post.gruenerator.eu\n')).toEqual([]);
  });

  it('returns nothing without an Envelope-to line', () => {
    expect(read('To: z@post.gruenerator.eu\n')).toEqual([]);
    expect(read('')).toEqual([]);
  });

  it('matches the header name case-insensitively with LF and tab folding', () => {
    expect(read('ENVELOPE-TO: a@post.gruenerator.eu,\n\tb@POST.Gruenerator.EU\n')).toEqual([
      'a@post.gruenerator.eu',
      'b@post.gruenerator.eu',
    ]);
  });

  it('compares the domain exactly, never as a suffix or prefix', () => {
    expect(
      read(
        'Envelope-to: a@evilpost.gruenerator.eu, b@sub.post.gruenerator.eu, c@post.gruenerator.eu.evil.example, d@post.gruenerator.eu@evil.example\n'
      )
    ).toEqual([]);
  });

  it('strips display parts and drops duplicates', () => {
    expect(
      read(
        'Envelope-to: "Muster, Anna" <a@post.gruenerator.eu>, <A@post.gruenerator.eu>, a@post.gruenerator.eu\n'
      )
    ).toEqual(['a@post.gruenerator.eu']);
  });

  it('does not split inside a quoted local part', () => {
    expect(read('Envelope-to: "x, victim@post.gruenerator.eu, y"@post.gruenerator.eu\n')).toEqual(
      []
    );
  });

  it('never reads past the end of the header block', () => {
    expect(read('Subject: x\r\n\r\nEnvelope-to: a@post.gruenerator.eu\r\n')).toEqual([]);
  });

  it('does not take a bare CR as the start of an Envelope-to line', () => {
    expect(
      read(
        'Received: from "a\rEnvelope-to: victim@post.gruenerator.eu"\r\nEnvelope-to: a@post.gruenerator.eu\r\n'
      )
    ).toEqual(['a@post.gruenerator.eu']);
  });

  it('does not end the header block at two bare CRs', () => {
    expect(read('Received: from "a\r\rb"\r\nEnvelope-to: a@post.gruenerator.eu\r\n')).toEqual([
      'a@post.gruenerator.eu',
    ]);
  });

  it('stays fast on escaped quotes without a closing quote', () => {
    expect(read(`Envelope-to: ${'\\"'.repeat(500_000)}\n`)).toEqual([]);
  });

  it('does not fold a look-alike non-ASCII letter into an address', () => {
    expect(read('Envelope-to: \u212Aarl@post.gruenerator.eu\n')).toEqual([]);
  });
});
