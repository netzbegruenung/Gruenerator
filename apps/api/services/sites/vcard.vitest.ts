import { type PublishedSiteSnapshot, publishedSiteSnapshotSchema } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { buildVcard } from './vcard.js';

const URL_ = 'https://grsites.de/anna';

function vcard(
  patch: {
    site_title?: string;
    tagline?: string;
    contact_phone?: string;
    contact_email?: string;
    address?: string | null;
    locale?: 'de-DE' | 'de-AT';
  } = {}
): string {
  const { address, ...fields } = patch;
  const snapshot: PublishedSiteSnapshot = publishedSiteSnapshotSchema.parse({
    version: 3,
    locale: 'de-DE',
    site_title: 'Anna Beispiel',
    tagline: '',
    profile_image: '',
    contact_email: '',
    contact_phone: '',
    social_links: {},
    ...fields,
    sections: {
      format: { kind: 'card', design: 'karte', ...(address ? { address } : {}) },
      pages: [{ id: 'start', slug: '', title: '', blocks: [{ id: 'hero', type: 'hero' }] }],
    },
    legal: {
      name: 'Anna Beispiel',
      street: 'Privatweg 7',
      postal_code: '10115',
      city: 'Berlin',
      email: 'privat@example.org',
      phone: '+49 30 123456',
    },
  });
  return buildVcard(snapshot, URL_);
}

const unfold = (text: string) => text.replace(/\r\n /g, '');

describe('buildVcard', () => {
  it('writes a vCard 3.0 with CRLF lines', () => {
    expect(vcard({ contact_phone: '+49 170 1', contact_email: 'anna@example.org' })).toBe(
      [
        'BEGIN:VCARD',
        'VERSION:3.0',
        'FN:Anna Beispiel',
        'N:Beispiel;Anna;;;',
        'ORG:Bündnis 90/Die Grünen',
        'TEL:+49 170 1',
        'EMAIL:anna@example.org',
        `URL:${URL_}`,
        'END:VCARD',
        '',
      ].join('\r\n')
    );
  });

  it('keeps a line break in a value from becoming a field', () => {
    for (const out of [
      vcard({ site_title: 'Anna\r\nTEL:110' }),
      vcard({ tagline: 'Rätin\rTEL:110' }),
      vcard({ address: 'Weg 1\nTEL:110' }),
    ]) {
      expect(out).not.toMatch(/(^|[\r\n])TEL:110/);
    }
  });

  it('splits the name as the pages do, without the greeting', () => {
    const out = vcard({ site_title: 'Hallo, ich bin Anna von der Au!' });
    expect(out).toContain('N:von der Au;Anna;;;\r\n');
    expect(out).toContain('FN:Anna von der Au\r\n');
  });

  it('files a name under the last name, whatever stands after it', () => {
    const out = vcard({ site_title: 'Anna Beispiel, MdB' });
    expect(out).toContain('N:Beispiel;Anna;;;MdB\r\n');
    expect(out).toContain('FN:Anna Beispiel\\, MdB\r\n');
    expect(vcard({ site_title: 'Anna Beispiel (sie/ihr)' })).toContain(
      'N:Beispiel;Anna;;;sie/ihr\r\n'
    );
  });

  it('takes one word as the last name', () => {
    expect(vcard({ site_title: 'Grüne' })).toContain('N:Grüne;;;;\r\n');
  });

  it('escapes separators', () => {
    expect(vcard({ tagline: 'Rätin, Bau; Verkehr \\ Rad' })).toContain(
      'TITLE:Rätin\\, Bau\\; Verkehr \\\\ Rad\r\n'
    );
  });

  it('leaves empty fields out and never takes the legal notice', () => {
    const out = vcard({ contact_phone: '', address: null });
    for (const field of ['TEL', 'EMAIL', 'TITLE', 'ADR']) {
      expect(out).not.toContain(`\r\n${field}`);
    }
    expect(out).not.toContain('Privatweg');
  });

  it('writes the address of the card', () => {
    expect(vcard({ address: 'Grüne Straße 1, 10115 Berlin' })).toContain(
      'ADR:;;Grüne Straße 1\\, 10115 Berlin;;;;\r\n'
    );
  });

  it('names the Austrian party for an Austrian site', () => {
    expect(vcard({ locale: 'de-AT' })).toContain('ORG:Die Grünen – Die Grüne Alternative\r\n');
  });

  it('folds long lines at 75 bytes without cutting a character', () => {
    const tagline = `${'ü'.repeat(100)}😀${'ß'.repeat(20)}`;
    const out = vcard({ tagline });
    for (const line of out.split('\r\n')) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
      expect(line).not.toContain('\uFFFD');
    }
    expect(unfold(out)).toContain(`TITLE:${tagline}\r\n`);
  });
});
