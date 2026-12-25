/**
 * Draws a claim onto the official form. The form has no AcroForm fields, so
 * every value goes to measured coordinates from the field map (kept next to
 * the PDF in the internal content repo). Runs in the browser: bank details and
 * address are drawn here and never leave the device.
 */
import { rgb, StandardFonts, type PDFDocument, type PDFFont, type PDFPage } from '@cantoo/pdf-lib';
import { fieldValues, formatEuro, splitDateTime } from '@gruenerator/shared/reisekosten';

import type {
  ComputeResult,
  FormField,
  ReisekostenFormMap,
  ReisekostenState,
  VerpflegungTag,
} from '@gruenerator/contracts';

const MIN_FONT_SIZE = 5;
const PADDING = 2;

export function encodable(font: PDFFont, text: string): string {
  let out = '';
  for (const ch of text.replace(/\s+/g, ' ')) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += '?';
    }
  }
  return out;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function drawInBox(
  page: PDFPage,
  font: PDFFont,
  text: string,
  box: Box,
  align: FormField['align'],
  size: number
): void {
  const value = encodable(font, text).trim();
  if (!value) return;
  const maxWidth = box.w - 2 * PADDING;
  let fontSize = size;
  while (fontSize > MIN_FONT_SIZE && font.widthOfTextAtSize(value, fontSize) > maxWidth) {
    fontSize -= 0.5;
  }
  const width = font.widthOfTextAtSize(value, fontSize);
  const x =
    align === 'right'
      ? box.x + box.w - PADDING - width
      : align === 'center'
        ? box.x + (box.w - width) / 2
        : box.x + PADDING;
  const y = box.y + (box.h - fontSize * 0.7) / 2;
  page.drawText(value, { x, y, size: fontSize, font, color: rgb(0, 0, 0) });
}

/** Number of day columns on the form; later days are summed into the last one. */
export const FORM_TAGE = 4;

function drawVerpflegung(
  page: PDFPage,
  font: PDFFont,
  grid: ReisekostenFormMap['verpflegung'],
  tage: VerpflegungTag[]
): void {
  type Row = keyof typeof grid.rows;
  const cells = new Map<string, number>();
  const sums = new Map<Row, number>();
  const add = (row: Row, col: number, amount: number) => {
    cells.set(`${row}:${col}`, (cells.get(`${row}:${col}`) ?? 0) + amount);
    sums.set(row, (sums.get(row) ?? 0) + amount);
  };
  tage.forEach((tag, i) => {
    const col = Math.min(i, FORM_TAGE - 1);
    add(tag.typ, col, tag.basis);
    if (tag.abzug > 0) add('abzug', col, -tag.abzug);
  });

  for (const [key, amount] of cells) {
    const [row = 'abzug', col = '0'] = key.split(':') as [Row, string];
    const column = grid.columns[Number(col)];
    if (!column) continue;
    drawInBox(page, font, formatEuro(amount), { ...column, ...grid.rows[row] }, 'right', 7);
  }
  for (const [row, amount] of sums) {
    drawInBox(page, font, formatEuro(amount), { ...grid.summe, ...grid.rows[row] }, 'right', 8);
  }
}

export async function fillForm(
  pdf: PDFDocument,
  map: ReisekostenFormMap,
  state: ReisekostenState,
  computed: ComputeResult,
  heute: Date
): Promise<void> {
  const page = pdf.getPage(map.formPage);
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  for (const box of map.whiteouts) {
    page.drawRectangle({ ...box, width: box.w, height: box.h, color: rgb(1, 1, 1) });
  }

  const values = fieldValues(state, computed, heute);
  for (const [key, field] of Object.entries(map.fields) as Array<
    [keyof ReisekostenFormMap['fields'], FormField]
  >) {
    const value = values[key];
    if (value) drawInBox(page, font, value, field, field.align, map.fontSize);
  }

  drawVerpflegung(page, font, map.verpflegung, computed.verpflegung.tage);

  if (state.uebernachtung) {
    const box = map.checkboxes[state.uebernachtung.modus];
    drawInBox(page, font, 'X', { ...box, x: box.x - 1, w: box.w + 2 }, 'center', 8);
  }
}

const TAG_LABEL: Record<VerpflegungTag['typ'], string> = {
  eintaegig: 'Eintägig',
  anreise: 'Anreisetag',
  zwischen: 'Zwischentag',
  abreise: 'Abreisetag',
};

/**
 * A plain day-by-day table for trips longer than the form's four columns, so
 * the reviewer can follow how the summed fourth column came about.
 */
export async function addTagesaufstellung(pdf: PDFDocument, tage: VerpflegungTag[]): Promise<void> {
  const page = pdf.addPage([595.28, 841.89]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  page.drawText('Anlage: Verpflegungsmehraufwand – Tagesaufstellung', {
    x: 50,
    y: 790,
    size: 13,
    font: bold,
  });
  const cols = [50, 140, 260, 360, 460];
  const header = ['Datum', 'Art', 'Pauschale', 'Abzug', 'Betrag'];
  header.forEach((h, i) => page.drawText(h, { x: cols[i] ?? 50, y: 760, size: 9, font: bold }));
  let y = 742;
  for (const tag of tage) {
    const row = [
      splitDateTime(tag.datum).datum,
      TAG_LABEL[tag.typ],
      formatEuro(tag.basis),
      tag.abzug > 0 ? `– ${formatEuro(tag.abzug)}` : '',
      formatEuro(tag.summe),
    ];
    row.forEach((t, i) => page.drawText(t, { x: cols[i] ?? 50, y, size: 9, font }));
    y -= 16;
  }
  const summe = tage.reduce((acc, t) => acc + t.summe, 0);
  page.drawText('Summe Verpflegung', { x: 50, y: y - 6, size: 9, font: bold });
  page.drawText(formatEuro(summe), { x: 460, y: y - 6, size: 9, font: bold });
}

/** Greedy word wrap to `maxWidth`; keeps the user's line breaks and splits overlong words. */
export function wrapText(font: PDFFont, text: string, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const absatz of text.split(/\r?\n/)) {
    let line = '';
    for (const word of encodable(font, absatz).split(' ')) {
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > maxWidth) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > maxWidth) cut--;
        if (line) lines.push(line);
        line = '';
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      const next = line ? `${line} ${rest}` : rest;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) {
        line = next;
      } else {
        lines.push(line);
        line = rest;
      }
    }
    lines.push(line);
  }
  return lines;
}

/**
 * The form has no field for remarks, so they get a page of their own: the
 * general note first, then each attached beleg's comment under its number.
 */
export async function addAnmerkungen(
  pdf: PDFDocument,
  anmerkungen: string,
  belegKommentare: ReadonlyArray<{ titel: string; text: string }>
): Promise<void> {
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const size = 10;
  const leading = 14;
  const left = 50;
  const maxWidth = 595.28 - 2 * left;
  let page = pdf.addPage([595.28, 841.89]);
  let y = 790;
  const draw = (text: string, f: PDFFont, s: number, gap = leading) => {
    if (y < 60) {
      page = pdf.addPage([595.28, 841.89]);
      y = 790;
    }
    page.drawText(text, { x: left, y, size: s, font: f });
    y -= gap;
  };

  draw('Anlage: Anmerkungen zur Abrechnung', bold, 13, 28);
  if (anmerkungen.trim()) {
    for (const line of wrapText(font, anmerkungen.trim(), size, maxWidth)) draw(line, font, size);
    y -= leading;
  }
  if (belegKommentare.length > 0) {
    draw('Kommentare zu den Belegen', bold, 11, 20);
    for (const k of belegKommentare) {
      draw(encodable(bold, k.titel), bold, size);
      for (const line of wrapText(font, k.text.trim(), size, maxWidth)) draw(line, font, size);
      y -= 6;
    }
  }
}
