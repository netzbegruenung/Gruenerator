import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';

import { isSearchableName, searchableText, xmlToText } from './searchableText.js';

function zipOf(parts: Record<string, string>): Buffer {
  const zip = new AdmZip();
  for (const [name, content] of Object.entries(parts)) zip.addFile(name, Buffer.from(content));
  return zip.toBuffer();
}

/** Ein echtes, minimales PDF mit korrekter xref — ohne Text ist es ein „Scan". */
function pdfWith(text: string | null): Buffer {
  const stream = text ? `BT /F1 12 Tf 72 720 Td (${text}) Tj ET` : '';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(body, 'latin1');
}

describe('xmlToText', () => {
  it('keeps paragraphs as lines and decodes entities', () => {
    const xml =
      '<w:body><w:p><w:r><w:t>Antrag &amp; Beschluss</w:t></w:r></w:p><w:p><w:r><w:t>Zeile</w:t><w:tab/><w:t>zwei</w:t></w:r></w:p></w:body>';
    expect(xmlToText(xml)).toBe('Antrag & Beschluss\nZeile zwei');
  });
});

describe('searchableText', () => {
  it('reads the body of a DOCX without OCR', async () => {
    const docx = zipOf({
      'word/document.xml': '<w:p><w:t>Radwegekonzept für die Innenstadt</w:t></w:p>',
      'word/styles.xml': '<w:style>Nicht mitlesen</w:style>',
    });
    const result = await searchableText('Antrag.docx', docx);
    expect(result).toEqual({ kind: 'text', text: 'Radwegekonzept für die Innenstadt' });
  });

  it('reads PPTX slides in slide order, slide10 after slide2', async () => {
    const pptx = zipOf({
      'ppt/slides/slide10.xml': '<a:p><a:t>Zehn</a:t></a:p>',
      'ppt/slides/slide2.xml': '<a:p><a:t>Zwei</a:t></a:p>',
    });
    const result = await searchableText('Folien.pptx', pptx);
    expect(result.kind === 'text' && result.text).toBe('Zwei\n\nZehn');
  });

  it('reads ODT content', async () => {
    const odt = zipOf({ 'content.xml': '<text:p>Kreisverband Musterstadt</text:p>' });
    const result = await searchableText('Protokoll.odt', odt);
    expect(result.kind === 'text' && result.text).toBe('Kreisverband Musterstadt');
  });

  it('reads the text layer of a PDF', async () => {
    const line = 'Windkraft im Landkreis: der Kreistag beschliesst neue Vorrangflaechen';
    const result = await searchableText('Rede.pdf', pdfWith(line));
    expect(result.kind).toBe('text');
    expect(result.kind === 'text' && result.text).toContain('Windkraft im Landkreis');
  });

  it('calls a PDF without text layer a scan instead of returning nothing', async () => {
    expect(await searchableText('Scan.pdf', pdfWith(null))).toEqual({ kind: 'needs_ocr' });
  });

  it('marks images as needing OCR and unknown formats as unsupported', async () => {
    expect(await searchableText('Foto.jpg', Buffer.from('x'))).toEqual({ kind: 'needs_ocr' });
    expect(await searchableText('Video.mp4', Buffer.from('x'))).toEqual({ kind: 'unsupported' });
  });

  it('reports a broken file as unreadable instead of throwing', async () => {
    expect(await searchableText('Kaputt.docx', Buffer.from('kein zip'))).toEqual({
      kind: 'unreadable',
    });
  });

  it('reads text files and tables', async () => {
    const md = await searchableText('Notiz.md', Buffer.from('# Klausur\nThemen'));
    expect(md.kind === 'text' && md.text).toContain('Klausur');
    const csv = await searchableText('Liste.csv', Buffer.from('Name;Ort\nAnna;Kiel'));
    expect(csv.kind === 'text' && csv.text).toContain('Kiel');
  });
});

describe('isSearchableName', () => {
  it('accepts text formats and rejects images and media', () => {
    expect(isSearchableName('a.pdf')).toBe(true);
    expect(isSearchableName('a.odt')).toBe(true);
    expect(isSearchableName('a.xlsx')).toBe(true);
    expect(isSearchableName('a.png')).toBe(false);
    expect(isSearchableName('a.mp4')).toBe(false);
  });
});
