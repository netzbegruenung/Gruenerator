import { randomUUID } from 'crypto';

import { describe, expect, it } from 'vitest';

import { detectFields } from './fieldDetection.js';

import type { PdfPageRef } from '@gruenerator/contracts';

function refs(sizes: Array<[number, number]>): PdfPageRef[] {
  return sizes.map(([width, height], index) => ({
    id: randomUUID(),
    source: 's1',
    index,
    rotation: 0,
    width,
    height,
  }));
}

async function acroPdf(): Promise<Buffer> {
  const { PDFDocument } = await import('@cantoo/pdf-lib');
  const doc = await PDFDocument.create();
  doc.addPage([600, 400]);
  const p2 = doc.addPage([600, 400]);
  const form = doc.getForm();
  const t = form.createTextField('vorname');
  t.addToPage(p2, { x: 50, y: 320, width: 300, height: 20 });
  const d = form.createDropdown('land');
  d.addOptions(['Bayern', 'Berlin']);
  d.addToPage(p2, { x: 50, y: 200, width: 200, height: 20 });
  return Buffer.from(await doc.save());
}

async function zeroRectPdf(): Promise<Buffer> {
  const { PDFDocument, PDFName, PDFNumber, PDFArray } = await import('@cantoo/pdf-lib');
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const field = doc.getForm().createTextField('unsichtbar');
  field.addToPage(page, { x: 50, y: 300, width: 200, height: 20 });
  const zero = PDFArray.withContext(doc.context);
  for (let i = 0; i < 4; i++) zero.push(PDFNumber.of(0));
  for (const w of (
    field as unknown as {
      acroField: { getWidgets(): Array<{ dict: { set(k: unknown, v: unknown): void } }> };
    }
  ).acroField.getWidgets()) {
    w.dict.set(PDFName.of('Rect'), zero);
  }
  // 7-pt label so anchor detection has something to find.
  const { StandardFonts } = await import('@cantoo/pdf-lib');
  page.drawText('Vorname(n)', {
    x: 61,
    y: 700,
    size: 7,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  page.drawText('Nachname', {
    x: 61,
    y: 660,
    size: 7,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  return Buffer.from(await doc.save());
}

async function flatPdf(labels: string[]): Promise<Buffer> {
  const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  let y = 700;
  for (const l of labels) {
    page.drawText(l, { x: 61, y, size: 7, font });
    y -= 40;
  }
  return Buffer.from(await doc.save());
}

describe('detectFields', () => {
  it('maps AcroForm fields onto pages with top-left boxes', async () => {
    const pages = refs([
      [600, 400],
      [600, 400],
    ]);
    const fields = await detectFields(await acroPdf(), pages);
    expect(fields.map((f) => f.id).sort()).toEqual(['acro:land', 'acro:vorname']);
    const v = fields.find((f) => f.name === 'vorname')!;
    expect(v).toMatchObject({
      origin: 'acroform',
      kind: 'text',
      label: 'Vorname',
      pageId: pages[1].id,
    });
    expect(v.box.x).toBeCloseTo(50, -1);
    expect(v.box.y).toBeCloseTo(60, -1);
    expect(v.box.w).toBeCloseTo(300, -1);
    expect(v.box.h).toBeCloseTo(20, -1);
    const l = fields.find((f) => f.name === 'land')!;
    expect(l.kind).toBe('dropdown');
    expect(l.options).toEqual(['Bayern', 'Berlin']);
  });

  it('keeps ids unique and schema-valid for long field names', async () => {
    const { PDFDocument } = await import('@cantoo/pdf-lib');
    const { pdfFieldDefSchema } = await import('@gruenerator/contracts');
    const prefix = 'topmostSubform[0].Seite1[0].'.padEnd(70, 'x');
    const names = [`${prefix}aaaaaaaaaa`, `${prefix}bbbbbbbbbb`];
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 400]);
    names.forEach((n, i) =>
      doc
        .getForm()
        .createTextField(n)
        .addToPage(page, { x: 50, y: 300 - i * 40, width: 200, height: 20 })
    );
    const pages = refs([[600, 400]]);
    const fields = await detectFields(Buffer.from(await doc.save()), pages);
    expect(new Set(fields.map((f) => f.id)).size).toBe(2);
    expect(fields.map((f) => f.name).sort()).toEqual(names);
    for (const f of fields) expect(pdfFieldDefSchema.safeParse(f).success).toBe(true);
  });

  it('falls back to anchors when all widgets are zero-size', async () => {
    const pages = refs([[595, 842]]);
    const fields = await detectFields(await zeroRectPdf(), pages);
    expect(fields.length).toBeGreaterThan(0);
    expect(fields.every((f) => f.origin === 'anchor')).toBe(true);
    expect(fields[0].id).toBe('anchor:1:0');
    expect(fields[0].pageId).toBe(pages[0].id);
  });

  it('derives kind from the label on flat forms', async () => {
    const pages = refs([[595, 842]]);
    const fields = await detectFields(
      await flatPdf(['Vorname(n)', 'Geburtsdatum', 'Unterschrift Antragsteller']),
      pages
    );
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]));
    expect(byName['Vorname(n)'].kind).toBe('text');
    expect(byName['Geburtsdatum'].kind).toBe('date');
    expect(byName['Unterschrift Antragsteller'].kind).toBe('signature');
    // top-left conversion: label at y=700 (bottom-left) -> box lies below it => top y > 142
    expect(byName['Vorname(n)'].box.y).toBeGreaterThan(842 - 700 - 1);
  });

  it('detects checkbox anchors', async () => {
    const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      ),
      (c) => c.charCodeAt(0)
    );
    const img = await doc.embedPng(png);
    const page = doc.addPage([595, 842]);
    page.drawImage(img, { x: 61, y: 600, width: 10, height: 10 });
    page.drawText('verheiratet', { x: 76, y: 602, size: 7, font });
    page.drawText('Familienstand', { x: 61, y: 650, size: 7, font });
    const fields = await detectFields(Buffer.from(await doc.save()), refs([[595, 842]]));
    expect(fields.some((f) => f.kind === 'checkbox')).toBe(true);
  });

  it('returns no fields for an ordinary text document', async () => {
    const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('Sehr geehrte Damen', { x: 60, y: 700, size: 14, font });
    page.drawText('Mit freundlichen Gruessen', { x: 60, y: 660, size: 14, font });
    expect(await detectFields(Buffer.from(await doc.save()), refs([[595, 842]]))).toEqual([]);
  });

  it('returns no fields for a text page with small captions above body paragraphs', async () => {
    const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    let y = 780;
    for (const caption of ['Einleitung', 'Hintergrund', 'Vorgehen', 'Ergebnis']) {
      page.drawText(caption, { x: 61, y, size: 7, font });
      for (let line = 1; line <= 3; line++) {
        page.drawText('Dies ist ein normaler Absatz im Fliesstext.', {
          x: 61,
          y: y - 8 - line * 13,
          size: 11,
          font,
        });
      }
      y -= 100;
    }
    expect(await detectFields(Buffer.from(await doc.save()), refs([[595, 842]]))).toEqual([]);
  });

  it('keeps all 9 fields of a flat form with labels above bordered empty boxes', async () => {
    const { PDFDocument, StandardFonts, rgb } = await import('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    const names = [
      'Vorname',
      'Familienname',
      'Strasse',
      'Hausnummer',
      'Postleitzahl',
      'Wohnort',
      'Telefon',
      'E-Mail',
      'Staatsangehoerigkeit',
    ];
    let y = 760;
    for (const n of names) {
      page.drawText(n, { x: 61, y, size: 7, font });
      page.drawRectangle({
        x: 58,
        y: y - 24,
        width: 400,
        height: 20,
        borderColor: rgb(0, 0, 0),
        borderWidth: 0.5,
      });
      y -= 60;
    }
    const fields = await detectFields(Buffer.from(await doc.save()), refs([[595, 842]]));
    expect(fields.map((f) => f.name).sort()).toEqual([...names].sort());
  });

  it('does not turn a 10-pt header into a field, but keeps the form labels', async () => {
    const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib');
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText('Stadt Musterstadt Buergerbuero', { x: 61, y: 800, size: 10, font });
    page.drawText('Vorname(n)', { x: 61, y: 700, size: 7, font });
    page.drawText('Familienname', { x: 61, y: 660, size: 7, font });
    const fields = await detectFields(Buffer.from(await doc.save()), refs([[595, 842]]));
    expect(fields.map((f) => f.name).sort()).toEqual(['Familienname', 'Vorname(n)']);
  });

  it('honours the MediaBox origin of a cropped flat form', async () => {
    const { PDFDocument, StandardFonts } = await import('@cantoo/pdf-lib');
    const make = async (offset: boolean) => {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const page = doc.addPage([595, 842]);
      const dx = offset ? 20 : 0;
      const dy = offset ? 30 : 0;
      if (offset) page.setMediaBox(20, 30, 575, 812);
      page.drawText('Vorname(n)', { x: 61 + dx, y: 700 + dy, size: 7, font });
      page.drawText('Familienname', { x: 61 + dx, y: 660 + dy, size: 7, font });
      return Buffer.from(await doc.save());
    };
    const frame: Array<[number, number]> = [[575, 812]];
    const plain = await detectFields(await make(false), refs([[595, 842]]));
    const shifted = await detectFields(await make(true), refs(frame));
    const a = plain.find((f) => f.name === 'Vorname(n)')!;
    const b = shifted.find((f) => f.name === 'Vorname(n)')!;
    // Same label, same place relative to the page frame: x identical, y moved only by the
    // smaller frame height (812 vs 842).
    expect(b.box.x).toBeCloseTo(a.box.x, 0);
    expect(b.box.y).toBeCloseTo(a.box.y - 30 - (842 - 812) + 30, 0);
    expect(b.box.w).toBeGreaterThan(0);
  });

  it('measures a /Rotate 90 flat form in the unrotated frame', async () => {
    const { PDFDocument, StandardFonts, degrees } = await import('@cantoo/pdf-lib');
    const make = async (rotate: boolean) => {
      const doc = await PDFDocument.create();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const page = doc.addPage([595, 842]);
      page.drawText('Vorname(n)', { x: 61, y: 700, size: 7, font });
      page.drawText('Familienname', { x: 61, y: 660, size: 7, font });
      if (rotate) page.setRotation(degrees(90));
      return Buffer.from(await doc.save());
    };
    const upright = await detectFields(await make(false), refs([[595, 842]]));
    const rotated = await detectFields(await make(true), refs([[595, 842]]));
    expect(rotated.map((f) => f.box)).toEqual(upright.map((f) => f.box));
  });
});
