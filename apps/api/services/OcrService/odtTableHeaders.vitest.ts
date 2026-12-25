import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';

import { keepOdtTableHeaders, ODT_MIME_TYPE } from './odtTableHeaders.js';
import { getMediaType } from './validation.js';

const odt = (contentXml: string): Buffer => {
  const zip = new AdmZip(undefined, { noSort: true });
  zip.addFile('mimetype', Buffer.from(ODT_MIME_TYPE));
  zip.addFile('content.xml', Buffer.from(contentXml));
  return zip.toBuffer();
};
const contentOf = (buffer: Buffer): string => new AdmZip(buffer).readAsText('content.xml');

describe('keepOdtTableHeaders', () => {
  it('unwraps header rows and keeps their cells', () => {
    const row = '<table:table-row><table:table-cell>Größe</table:table-cell></table:table-row>';
    const result = keepOdtTableHeaders(
      odt(`<t><table:table-header-rows>${row}</table:table-header-rows>${row}</t>`)
    );
    expect(contentOf(result)).toBe(`<t>${row}${row}</t>`);
    const [first] = new AdmZip(result, { noSort: true }).getEntries();
    expect(first?.entryName).toBe('mimetype');
    expect(first?.getData().toString()).toBe(ODT_MIME_TYPE);
  });

  it('returns files without header rows and broken files unchanged', () => {
    const plain = odt('<t/>');
    const broken = Buffer.from('kein ZIP');
    expect(keepOdtTableHeaders(plain)).toBe(plain);
    expect(keepOdtTableHeaders(broken)).toBe(broken);
  });

  it('is reached by uploads: the extension maps to the ODT media type', () => {
    expect(getMediaType('.odt')).toBe(ODT_MIME_TYPE);
  });
});
