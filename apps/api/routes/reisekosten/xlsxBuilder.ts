/**
 * Fills the Landesverband's own Excel form (`Formular 1.7.25`) with a claim.
 *
 * The template is the LV's file, unchanged: only the yellow input cells get a
 * value, written straight into the sheet XML. Layout, merged cells, formulas
 * and the three Übernachtung checkboxes stay byte-for-byte the LV's — a
 * spreadsheet library that re-serialises the workbook drops some of that (the
 * form controls first). The form's own formulas do the sums; the inputs come
 * from the deterministic engine, so the Excel shows the same totals as the
 * chat. `fullCalcOnLoad` makes Excel recalculate on open, because the cached
 * formula results in the template are those of the empty form.
 *
 * The cell addresses belong to this edition of the form. A new edition needs a
 * new map; a template whose input cells are missing throws instead of writing
 * a half-filled file.
 */
import { type ReisekostenState } from '@gruenerator/contracts';
import { computeReisekosten, getRate } from '@gruenerator/shared/reisekosten';
import AdmZip from 'adm-zip';

const SHEET = 'xl/worksheets/sheet1.xml';
const WORKBOOK = 'xl/workbook.xml';
const VML = 'xl/drawings/vmlDrawing1.vml';

/** Übernachtung checkboxes in sheet order (rows 46–48), with their ctrlProps part. */
const CHECKBOXES = {
  lv_bezahlt: { index: 0, ctrlProps: 'xl/ctrlProps/ctrlProps2.xml' },
  beleg: { index: 1, ctrlProps: 'xl/ctrlProps/ctrlProps3.xml' },
  pauschal: { index: 2, ctrlProps: 'xl/ctrlProps/ctrlProps4.xml' },
} as const;

/** The four Verpflegung day columns of the form. */
const DAY_COLUMNS = ['D', 'E', 'F', 'G'] as const;

type CellValue = string | number;

/** Days since 1899-12-30, Excel's date origin. Calendar maths, no time zone. */
function excelDate(y: number, m: number, d: number): number {
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

/** `2026-12-02T07:30` → date serial and time fraction; null parts when absent. */
function splitDateTime(iso: string): { datum: number | null; zeit: number | null } {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return { datum: null, zeit: null };
  const [, y, mo, d, h, mi] = m;
  return {
    datum: excelDate(Number(y), Number(mo), Number(d)),
    zeit: h && mi ? (Number(h) * 60 + Number(mi)) / 1440 : null,
  };
}

function today(now: Date): number {
  return excelDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Which column a day goes to. The form has four: day 1 is the Anreise, two
 * Zwischentag columns, and the Abreise can sit in column 2, 3 or 4. Longer
 * trips sum their later Zwischentage into the third column, like the wizard
 * sums them into the last column of the PDF; the form's own sums (H40 = E40 +
 * F40) stay right, and the relabelled headers show which days a column holds.
 */
function dayColumn(index: number, typ: string): (typeof DAY_COLUMNS)[number] {
  if (index === 0) return 'D';
  if (typ === 'abreise') return DAY_COLUMNS[Math.min(index, 3)];
  return index === 1 ? 'E' : 'F';
}

/** Real departure/return when the claim covers only the official part of a trip. */
export type TatsaechlicheReise = { reisebeginn: string; rueckkehr: string } | null;

const KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const;
/** `2026-12-04` → `Fr 04.12.` */
function tagLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const tag = KURZ[new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay()];
  return `${tag} ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.`;
}

/**
 * The input cells to set, address → value. Exported for the tests. With
 * `tatsaechlich`, the header shows the real door-to-door times and the day
 * columns name their dates, so the form shows which days are claimed.
 */
export function reisekostenCells(
  state: ReisekostenState,
  now: Date,
  tatsaechlich: TatsaechlicheReise = null
): Map<string, CellValue> {
  const cells = new Map<string, CellValue>();
  const set = (addr: string, value: CellValue | null | undefined) => {
    if (value === null || value === undefined || value === '' || value === 0) return;
    cells.set(addr, value);
  };
  const add = (addr: string, value: number) => {
    if (value === 0) return;
    cells.set(addr, Math.round(((Number(cells.get(addr)) || 0) + value) * 100) / 100);
  };

  const s = state.stammdaten;
  set('B8', s.name);
  set('G8', s.funktion);
  set('K8', s.wahlBeschlussVom);
  set('B9', s.strasse);
  set('G9', s.hausnr);
  set('I9', s.email);
  set('B10', [s.plz, s.ort].filter(Boolean).join(' '));
  set('J10', s.telefon);
  set('B11', s.iban);
  set('J11', s.bic);

  set('C14', state.reise.anlass);
  set('I14', state.reise.ziel);
  const beginn = splitDateTime((tatsaechlich ?? state.reise).reisebeginn);
  const rueckkehr = splitDateTime((tatsaechlich ?? state.reise).rueckkehr);
  set('C15', beginn.datum);
  set('E15', beginn.zeit);
  set('I15', rueckkehr.datum);
  set('K15', rueckkehr.zeit);

  const f = state.fahrt;
  set('L18', f.bahn?.betrag);
  set('L20', f.oepnv?.betrag);
  if (f.kfz && f.kfz.km > 0) {
    const rate = getRate(state.rateKey);
    const bisGrenze = Math.min(f.kfz.km, rate.kmObergrenze);
    const mehr = f.kfz.vorstandsbeschluss ? f.kfz.km - bisGrenze : 0;
    if (f.kfz.fahrzeug === 'motorrad') {
      set('I26', bisGrenze + mehr);
    } else {
      set('I22', bisGrenze);
      set('I24', mehr);
    }
  }
  set('L28', f.miete?.betrag);
  set('L30', f.taxi?.betrag);
  set('L32', f.sonstiges?.betrag);

  const { tage } = computeReisekosten(state).verpflegung;
  if (tatsaechlich) {
    // Name each column's dates: the claimed days differ from the header's trip.
    const spalten = new Map<string, string[]>();
    tage.forEach((tag, i) => {
      const col = dayColumn(i, tag.typ);
      spalten.set(col, [...(spalten.get(col) ?? []), tag.datum]);
    });
    for (const [col, daten] of spalten) {
      const erste = daten[0] ?? '';
      const letzte = daten.at(-1) ?? erste;
      set(
        `${col}35`,
        erste === letzte ? tagLabel(erste) : `${tagLabel(erste)}–${tagLabel(letzte)}`
      );
    }
  } else if (tage.length > DAY_COLUMNS.length) {
    // The third column holds days 3 … n-1, the fourth the Abreise: say so in the header.
    set('F35', `3.–${tage.length - 1}. Tag`);
    set('G35', `${tage.length}. Tag`);
  }
  tage.forEach((tag, i) => {
    const col = dayColumn(i, tag.typ);
    const row = { eintaegig: 37, anreise: 39, zwischen: 40, abreise: 41 }[tag.typ];
    add(`${col}${row}`, tag.basis);
    add(`${col}42`, tag.abzug);
  });

  const u = state.uebernachtung;
  if (u?.modus === 'beleg') set('I47', u.betrag);
  if (u?.modus === 'pauschal') set('G48', u.naechte);

  set('L51', state.spende);
  set('B57', today(now));
  return cells;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Replaces cell `addr` (empty, or a header label) with one holding `value`, keeping its style. */
function writeCell(xml: string, addr: string, value: CellValue): string {
  const re = new RegExp(`<c r="${addr}"( s="\\d+")?(?: t="\\w+")?\\s*(?:/>|>.*?</c>)`);
  const match = re.exec(xml);
  if (!match) throw new Error(`Reisekosten Excel template: input cell ${addr} not found`);
  const style = match[1] ?? '';
  const cell =
    typeof value === 'number'
      ? `<c r="${addr}"${style}><v>${value}</v></c>`
      : `<c r="${addr}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  return xml.slice(0, match.index) + cell + xml.slice(match.index + match[0].length);
}

/** Ticks the `index`-th checkbox in the VML drawing (sheet order). */
function checkVml(vml: string, index: number): string {
  let seen = -1;
  return vml.replace(/<x:ClientData ObjectType="Checkbox"[^>]*>/g, (tag) => {
    seen += 1;
    return seen === index ? `${tag}<x:Checked>1</x:Checked>` : tag;
  });
}

function readText(zip: AdmZip, name: string): string {
  const entry = zip.getEntry(name);
  if (!entry) throw new Error(`Reisekosten Excel template: ${name} missing`);
  return entry.getData().toString('utf8');
}

export function buildReisekostenXlsx(
  state: ReisekostenState,
  template: Buffer,
  now: Date = new Date(),
  tatsaechlich: TatsaechlicheReise = null
): Buffer {
  const zip = new AdmZip(template);

  let sheet = readText(zip, SHEET);
  for (const [addr, value] of reisekostenCells(state, now, tatsaechlich)) {
    sheet = writeCell(sheet, addr, value);
  }
  zip.updateFile(SHEET, Buffer.from(sheet, 'utf8'));

  const workbook = readText(zip, WORKBOOK).replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"');
  zip.updateFile(WORKBOOK, Buffer.from(workbook, 'utf8'));

  const modus = state.uebernachtung?.modus;
  if (modus) {
    const box = CHECKBOXES[modus];
    zip.updateFile(VML, Buffer.from(checkVml(readText(zip, VML), box.index), 'utf8'));
    const props = readText(zip, box.ctrlProps).replace(
      '<formControlPr ',
      '<formControlPr checked="Checked" '
    );
    zip.updateFile(box.ctrlProps, Buffer.from(props, 'utf8'));
  }

  return zip.toBuffer();
}
