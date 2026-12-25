/**
 * Fills a claim into a Gliederung's uploaded form (experimental), by the field
 * matching made on upload (`formularAnalyse.ts`). Deterministic: the values are
 * the same `fieldValues` the browser draws onto the NRW form.
 *
 * - `acroform`: written into the PDF's own fields and flattened.
 * - `flach`: drawn into the box under each matched label.
 * - `zellen`: written into the first sheet's cells, keeping each cell's style;
 *   amounts and counts as numbers so the form's own formulas keep adding up.
 *
 * A PDF form gets the itemised statement (per-day meals, notes) appended:
 * uploaded forms are matched on single values, a day table is not filled.
 */
import { type ComputeResult, type ReisekostenState } from '@gruenerator/contracts';
import { fieldValues } from '@gruenerator/shared/reisekosten';
import AdmZip from 'adm-zip';

import { fillFormFields } from '../pdfForm/pdfFormService.js';

import type { Fuellart, GespeichertesFeld } from './formularAnalyse.js';

export interface FuellVorlage {
  art: 'pdf' | 'xlsx';
  fuellart: Fuellart;
  bytes: Buffer;
  felder: GespeichertesFeld[];
}

/** Text per field ref; refs without a matched key or value are left out. */
export function werteJeFeld(
  felder: GespeichertesFeld[],
  state: ReisekostenState,
  c: ComputeResult,
  heute: Date
): Map<string, string> {
  const werte = fieldValues(state, c, heute);
  const out = new Map<string, string>();
  for (const f of felder) {
    const v = f.key ? werte[f.key] : undefined;
    if (v) out.set(f.ref, v);
  }
  return out;
}

async function zeichneFlach(
  bytes: Buffer,
  felder: GespeichertesFeld[],
  werte: Map<string, string>
) {
  const { PDFDocument, StandardFonts, rgb } = await import('@cantoo/pdf-lib');
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPages();
  for (const f of felder) {
    const text = werte.get(f.ref);
    const page = f.box ? pages[f.box.page - 1] : undefined;
    if (!text || !f.box || !page) continue;
    // Anchor boxes are relative to the page frame's bottom-left corner.
    const origin = page.getMediaBox();
    let size = Math.min(10, Math.max(6, f.box.height - 3));
    const sauber = [...text.replace(/\s+/g, ' ')]
      .map((ch) => {
        try {
          font.encodeText(ch);
          return ch;
        } catch {
          return '?';
        }
      })
      .join('');
    while (size > 5 && font.widthOfTextAtSize(sauber, size) > f.box.width - 4) size -= 0.5;
    page.drawText(sauber, {
      x: origin.x + f.box.x + 2,
      y: origin.y + f.box.y + Math.max(1, (f.box.height - size) / 2),
      size,
      font,
      color: rgb(0, 0, 0.55),
    });
  }
  return Buffer.from(await pdf.save());
}

async function anhaengen(form: Buffer, aufstellung: Buffer): Promise<Buffer> {
  const { PDFDocument } = await import('@cantoo/pdf-lib');
  const out = await PDFDocument.load(form, { ignoreEncryption: true });
  const extra = await PDFDocument.load(aufstellung);
  const pages = await out.copyPages(extra, extra.getPageIndices());
  for (const p of pages) out.addPage(p);
  return Buffer.from(await out.save());
}

// ── Excel ────────────────────────────────────────────────────────────────────

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function spalteNr(addr: string): number {
  const letters = /^[A-Z]+/.exec(addr)?.[0] ?? 'A';
  return [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
}

/** `12,30 €` / `250` / `2` → number; anything else stays text. */
export function alsZahl(text: string): number | null {
  const m = /^(-?\d{1,3}(?:\.\d{3})*|-?\d+)(?:,(\d+))?(?:\s*€)?$/.exec(text.trim());
  if (!m) return null;
  return Number(`${m[1]!.replace(/\./g, '')}.${m[2] ?? '0'}`);
}

function zellXml(addr: string, style: string, wert: string): string {
  const zahl = alsZahl(wert);
  return zahl !== null
    ? `<c r="${addr}"${style}><v>${zahl}</v></c>`
    : `<c r="${addr}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(wert)}</t></is></c>`;
}

/**
 * Write `wert` into cell `addr` of a worksheet's XML. An existing cell keeps its
 * style; a cell the sheet does not list yet is inserted in column order, its
 * row created in row order when needed.
 */
export function schreibeZelle(xml: string, addr: string, wert: string): string {
  const vorhanden = new RegExp(`<c r="${addr}"( s="\\d+")?(?: t="\\w+")?\\s*(?:/>|>.*?</c>)`, 's');
  const m = vorhanden.exec(xml);
  if (m) {
    return (
      xml.slice(0, m.index) + zellXml(addr, m[1] ?? '', wert) + xml.slice(m.index + m[0].length)
    );
  }
  const zeile = Number(/\d+$/.exec(addr)![0]);
  const neu = zellXml(addr, '', wert);
  const row = new RegExp(`<row r="${zeile}"[^>]*?(?:/>|>(.*?)</row>)`, 's').exec(xml);
  if (row) {
    const offen = row[0].endsWith('/>');
    const kopf = offen ? row[0].slice(0, -2) + '>' : row[0].slice(0, row[0].indexOf('>') + 1);
    const inhalt = offen ? '' : (row[1] ?? '');
    // Insert before the first cell further right.
    const zellen = [...inhalt.matchAll(/<c r="([A-Z]+)\d+"/g)];
    const danach = zellen.find((z) => spalteNr(z[1]!) > spalteNr(addr));
    const pos = danach ? danach.index : inhalt.length;
    const neuerInhalt = inhalt.slice(0, pos) + neu + inhalt.slice(pos);
    return (
      xml.slice(0, row.index) + `${kopf}${neuerInhalt}</row>` + xml.slice(row.index + row[0].length)
    );
  }
  const neueZeile = `<row r="${zeile}">${neu}</row>`;
  const spaeter = [...xml.matchAll(/<row r="(\d+)"/g)].find((r) => Number(r[1]) > zeile);
  if (spaeter) return xml.slice(0, spaeter.index) + neueZeile + xml.slice(spaeter.index);
  if (xml.includes('<sheetData/>'))
    return xml.replace('<sheetData/>', `<sheetData>${neueZeile}</sheetData>`);
  return xml.replace('</sheetData>', `${neueZeile}</sheetData>`);
}

/** Zip path of the workbook's first worksheet. */
function ersteTabelle(zip: AdmZip): string {
  const workbook = zip.getEntry('xl/workbook.xml')?.getData().toString('utf8') ?? '';
  const rels = zip.getEntry('xl/_rels/workbook.xml.rels')?.getData().toString('utf8') ?? '';
  const rid = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1];
  const target = rid
    ? (new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ??
      new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`).exec(rels)?.[1])
    : undefined;
  if (!target) return 'xl/worksheets/sheet1.xml';
  return target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
}

function fuelleZellen(bytes: Buffer, werte: Map<string, string>): Buffer {
  const zip = new AdmZip(bytes);
  const pfad = ersteTabelle(zip);
  const entry = zip.getEntry(pfad);
  if (!entry) throw new Error(`Excel-Formular: ${pfad} fehlt`);
  let xml = entry.getData().toString('utf8');
  for (const [addr, wert] of werte) xml = schreibeZelle(xml, addr, wert);
  zip.updateFile(pfad, Buffer.from(xml, 'utf8'));
  const wb = zip.getEntry('xl/workbook.xml');
  if (wb) {
    const text = wb.getData().toString('utf8');
    const mitRechnen = /<calcPr\b/.test(text)
      ? text.replace(/<calcPr\b(?![^>]*fullCalcOnLoad)/, '<calcPr fullCalcOnLoad="1"')
      : text.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>');
    zip.updateFile('xl/workbook.xml', Buffer.from(mitRechnen, 'utf8'));
  }
  return zip.toBuffer();
}

/**
 * The filled form. `aufstellung` (the statement PDF) is appended to a PDF form;
 * an Excel form stays one file.
 */
export async function fuelleVorgabe(
  vorlage: FuellVorlage,
  state: ReisekostenState,
  c: ComputeResult,
  heute: Date,
  aufstellung: Buffer | null
): Promise<Buffer> {
  const werte = werteJeFeld(vorlage.felder, state, c, heute);
  if (vorlage.fuellart === 'zellen') return fuelleZellen(vorlage.bytes, werte);
  const form =
    vorlage.fuellart === 'acroform'
      ? (await fillFormFields(vorlage.bytes, Object.fromEntries(werte), { flatten: true })).bytes
      : await zeichneFlach(vorlage.bytes, vorlage.felder, werte);
  return aufstellung ? anhaengen(form, aufstellung) : form;
}
