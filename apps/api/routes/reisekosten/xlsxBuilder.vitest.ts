/**
 * The Excel form is the LV's file and lives in the private content checkout,
 * so the round trip runs against a synthetic workbook with the same input
 * cells. What matters: values land in the yellow cells with their style kept,
 * the long-trip days fold into the form's four columns, Excel recalculates on
 * open, and the chosen Übernachtung checkbox is ticked.
 */
import { emptyReisekostenState } from '@gruenerator/shared/reisekosten';
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';

import { buildReisekostenXlsx, reisekostenCells } from './xlsxBuilder.js';

import type { ReisekostenState } from '@gruenerator/contracts';

const NOW = new Date('2026-12-13T10:00:00');

function bdkState(): ReisekostenState {
  const s = emptyReisekostenState();
  return {
    ...s,
    stammdaten: {
      ...s.stammdaten,
      name: 'Alex Beispiel',
      funktion: 'Delegierte*r zur 52. BDK',
      strasse: 'Villestr.',
      hausnr: '6',
      plz: '53347',
      ort: 'Alfter',
      email: 'alex@example.org',
    },
    reise: {
      anlass: '52. Bundesdelegiertenkonferenz',
      ziel: 'CityCube Berlin, Messedamm 26, 14055 Berlin',
      reisebeginn: '2026-12-02T07:30',
      rueckkehr: '2026-12-06T21:15',
    },
    fahrt: { ...s.fahrt, bahn: { betrag: 119.8, belegVorhanden: true } },
    verpflegungAbzuege: [
      { datum: '2026-12-05', fruehstueck: true, mittagessen: false, abendessen: false },
    ],
    uebernachtung: { modus: 'beleg', betrag: 412, naechte: null },
  };
}

describe('reisekostenCells', () => {
  it('maps a five-day trip onto the four day columns', () => {
    const cells = reisekostenCells(bdkState(), NOW);
    expect(cells.get('B8')).toBe('Alex Beispiel');
    expect(cells.get('B10')).toBe('53347 Alfter');
    expect(cells.get('C15')).toBe(46358); // 02.12.2026
    expect(cells.get('E15')).toBeCloseTo(7.5 / 24);
    expect(cells.get('L18')).toBe(119.8);
    // Mi Anreise 14 | Do Zwischentag 28 | Fr+Sa summed into the third column | So Abreise
    expect(cells.get('D39')).toBe(14);
    expect(cells.get('E40')).toBe(28);
    expect(cells.get('F40')).toBe(56);
    expect(cells.get('G41')).toBe(14);
    expect(cells.get('F42')).toBe(5.6); // Saturday's breakfast, folded with Friday
    expect(cells.get('I47')).toBe(412);
    expect(cells.get('B57')).toBe(46369); // 13.12.2026
    expect(cells.has('B11')).toBe(false); // no IBAN given → left for handwriting
    expect(cells.get('F35')).toBe('3.–4. Tag');
    expect(cells.get('G35')).toBe('5. Tag');
  });

  it('puts the Abreise of a two-day trip in the second column', () => {
    const s = bdkState();
    const cells = reisekostenCells(
      { ...s, reise: { ...s.reise, reisebeginn: '2026-12-05T08:00' } },
      NOW
    );
    expect(cells.get('D39')).toBe(14);
    expect(cells.get('E41')).toBe(14);
    expect(cells.has('E40')).toBe(false);
    expect(cells.has('F35')).toBe(false); // short trip keeps the form's labels
  });

  it('keeps the real trip in the header and dates the claimed day columns', () => {
    const s = bdkState();
    const cells = reisekostenCells(
      { ...s, reise: { ...s.reise, reisebeginn: '2026-12-04T00:00' } },
      NOW,
      { reisebeginn: '2026-12-02T07:30', rueckkehr: '2026-12-06T21:15' }
    );
    expect(cells.get('C15')).toBe(46358); // Wednesday, the real departure
    expect(cells.get('E15')).toBeCloseTo(7.5 / 24);
    expect(cells.get('D39')).toBe(14); // Friday is the claimed Anreisetag
    expect(cells.get('D35')).toBe('Fr 04.12.');
    expect(cells.get('E35')).toBe('Sa 05.12.');
    expect(cells.get('F35')).toBe('So 06.12.'); // three days: the Abreise sits in column 3
  });

  it('splits Kfz km at the 500 km cap only with a Vorstandsbeschluss', () => {
    const s = bdkState();
    const kfz = (vorstandsbeschluss: boolean) =>
      reisekostenCells(
        {
          ...s,
          fahrt: {
            ...s.fahrt,
            bahn: null,
            kfz: {
              km: 640,
              fahrzeug: 'pkw',
              routenplanerVorhanden: true,
              dbFlexpreis: null,
              vorstandsbeschluss,
            },
          },
        },
        NOW
      );
    expect(kfz(false).get('I22')).toBe(500);
    expect(kfz(false).has('I24')).toBe(false);
    expect(kfz(true).get('I24')).toBe(140);
  });
});

const INPUT_CELLS = [
  'B8',
  'G8',
  'K8',
  'B9',
  'G9',
  'I9',
  'B10',
  'J10',
  'B11',
  'J11',
  'C14',
  'I14',
  'C15',
  'E15',
  'I15',
  'K15',
  'L18',
  'L20',
  'I22',
  'I24',
  'I26',
  'L28',
  'L30',
  'L32',
  'D37',
  'D39',
  'E40',
  'F40',
  'E41',
  'F41',
  'G41',
  'D42',
  'E42',
  'F42',
  'G42',
  'I47',
  'G48',
  'L51',
  'B57',
];

function template(): Buffer {
  const zip = new AdmZip();
  const labels = ['F35', 'G35'].map((c) => `<c r="${c}" s="33" t="s"><v>56</v></c>`).join('');
  const cells = INPUT_CELLS.map((c) => `<c r="${c}" s="7"/>`).join('') + labels;
  zip.addFile(
    'xl/worksheets/sheet1.xml',
    Buffer.from(`<worksheet><sheetData><row r="1">${cells}</row></sheetData></worksheet>`)
  );
  zip.addFile(
    'xl/workbook.xml',
    Buffer.from('<workbook><calcPr iterateCount="100" refMode="A1"/></workbook>')
  );
  const box =
    '<v:shape><x:ClientData ObjectType="Checkbox"><x:Anchor>0</x:Anchor></x:ClientData></v:shape>';
  zip.addFile('xl/drawings/vmlDrawing1.vml', Buffer.from(`<xml>${box}${box}${box}</xml>`));
  for (const n of [2, 3, 4]) {
    zip.addFile(
      `xl/ctrlProps/ctrlProps${n}.xml`,
      Buffer.from('<formControlPr xmlns="x" objectType="CheckBox"/>')
    );
  }
  return zip.toBuffer();
}

const read = (bytes: Buffer, name: string) =>
  new AdmZip(bytes).getEntry(name)?.getData().toString('utf8') ?? '';

describe('buildReisekostenXlsx', () => {
  it('fills the input cells, keeps their style and asks Excel to recalculate', () => {
    const out = buildReisekostenXlsx(bdkState(), template(), NOW);
    const sheet = read(out, 'xl/worksheets/sheet1.xml');
    expect(sheet).toContain(
      '<c r="B8" s="7" t="inlineStr"><is><t xml:space="preserve">Alex Beispiel</t></is></c>'
    );
    expect(sheet).toContain('<c r="L18" s="7"><v>119.8</v></c>');
    expect(sheet).toContain('<c r="B11" s="7"/>');
    expect(sheet).toContain(
      '<c r="F35" s="33" t="inlineStr"><is><t xml:space="preserve">3.–4. Tag</t></is></c>'
    );
    expect(read(out, 'xl/workbook.xml')).toContain('<calcPr fullCalcOnLoad="1" iterateCount');
  });

  it('escapes text and ticks the chosen Übernachtung box only', () => {
    const s = bdkState();
    const out = buildReisekostenXlsx(
      { ...s, reise: { ...s.reise, anlass: 'BDK <52> & Länderrat' } },
      template(),
      NOW
    );
    expect(read(out, 'xl/worksheets/sheet1.xml')).toContain('BDK &lt;52&gt; &amp; Länderrat');
    const vml = read(out, 'xl/drawings/vmlDrawing1.vml');
    expect(vml.split('<x:Checked>1</x:Checked>')).toHaveLength(2);
    const boxes = vml.split('ObjectType="Checkbox"').slice(1);
    expect(boxes.map((b) => b.includes('<x:Checked>'))).toEqual([false, true, false]); // beleg
    expect(read(out, 'xl/ctrlProps/ctrlProps3.xml')).toContain('checked="Checked"');
    expect(read(out, 'xl/ctrlProps/ctrlProps2.xml')).not.toContain('checked');
  });

  it('refuses a template without the expected input cells', () => {
    const zip = new AdmZip(template());
    zip.updateFile('xl/worksheets/sheet1.xml', Buffer.from('<worksheet/>'));
    expect(() => buildReisekostenXlsx(bdkState(), zip.toBuffer(), NOW)).toThrow(/B8/);
  });
});
