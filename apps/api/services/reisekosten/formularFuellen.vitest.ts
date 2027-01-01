import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib';
import { computeReisekosten, emptyReisekostenState } from '@gruenerator/shared/reisekosten';
import AdmZip from 'adm-zip';
import { describe, expect, it } from 'vitest';

import { saetzeAusAntwort, zuordnungAnwenden } from './formularAnalyse.js';
import { alsZahl, fuelleVorgabe, schreibeZelle, werteJeFeld } from './formularFuellen.js';

import type { ReisekostenState } from '@gruenerator/contracts';

function claim(): ReisekostenState {
  const s = emptyReisekostenState();
  s.stammdaten.name = 'Alex Beispiel';
  s.reise.anlass = 'Landesparteitag';
  s.reise.ziel = 'Erfurt';
  s.reise.reisebeginn = '2026-11-20T07:30';
  s.reise.rueckkehr = '2026-11-20T22:10';
  s.fahrt.bahn = { betrag: 64.2, belegVorhanden: true };
  s.saetze = {
    kmSatzPkw: 0.25,
    kmSatzMotorrad: 0.15,
    kmObergrenze: null,
    verpflegungEintaegig: 12,
    verpflegungAnreiseAbreise: 12,
    verpflegungZwischentag: 24,
    eintaegigMinStunden: 8,
    abzugFruehstueck: 4,
    abzugHauptmahlzeit: 8,
    uebernachtungPauschale: 20,
    fristMonate: 6,
  };
  return s;
}

describe('Sätze der Gliederung', () => {
  it('rechnet mit den Sätzen der Abrechnung statt mit NRW', () => {
    const c = computeReisekosten(claim());
    expect(c.verpflegung.summe).toBe(12);
  });

  it('übernimmt nur gültige Sätze und meldet den Rest als fehlend', () => {
    const { saetze, fehlen } = saetzeAusAntwort({
      kmSatzPkw: 0.3,
      kmSatzMotorrad: null,
      verpflegungZwischentag: 9999,
      fristMonate: 3,
    });
    expect(saetze).toEqual({ kmSatzPkw: 0.3, fristMonate: 3 });
    expect(fehlen).toContain('kmSatzMotorrad');
    expect(fehlen).toContain('verpflegungZwischentag');
    // No cap is a legitimate answer, never a gap.
    expect(fehlen).not.toContain('kmObergrenze');
  });
});

describe('Zuordnung', () => {
  it('behält nur bekannte Felder und lässt den Rest leer', () => {
    const felder = zuordnungAnwenden(
      {
        fuellart: 'acroform',
        felder: [
          { ref: 'Text1', label: 'Name', key: null },
          { ref: 'Text2', label: 'Unterschrift', key: null },
        ],
      },
      [
        { ref: 'Text1', key: 'name' },
        { ref: 'Erfunden', key: 'auszahlung' },
      ]
    );
    expect(felder).toEqual([
      { ref: 'Text1', label: 'Name', key: 'name' },
      { ref: 'Text2', label: 'Unterschrift', key: null },
    ]);
  });

  it('nimmt bei Excel nur echte Zelladressen, jede einmal', () => {
    const felder = zuordnungAnwenden({ fuellart: 'zellen', felder: [] }, [
      { ref: 'c4', key: 'name', label: 'Name' },
      { ref: 'C4', key: 'email' },
      { ref: 'Name', key: 'ziel' },
      { ref: 'D9', key: null },
    ]);
    expect(felder).toEqual([{ ref: 'C4', label: 'Name', key: 'name' }]);
  });
});

describe('Ausfüllen', () => {
  const felder = [
    { ref: 'B2', label: 'Name', key: 'name' as const },
    { ref: 'B3', label: 'Bahn', key: 'bahn' as const },
    { ref: 'B4', label: 'Gesamt', key: 'gesamtbetrag' as const },
    { ref: 'B5', label: 'IBAN', key: 'iban' as const },
  ];

  it('liefert Text je Feld und lässt Leeres weg', () => {
    const s = claim();
    const werte = werteJeFeld(felder, s, computeReisekosten(s), new Date('2026-12-14'));
    expect(werte.get('B2')).toBe('Alex Beispiel');
    expect(werte.get('B3')).toMatch(/^64,20\s€$/);
    expect(werte.has('B5')).toBe(false);
  });

  it('liest Beträge als Zahl', () => {
    expect(alsZahl('1.234,50 €')).toBe(1234.5);
    expect(alsZahl('64,20 €')).toBe(64.2);
    expect(alsZahl('3')).toBe(3);
    expect(alsZahl('Erfurt')).toBeNull();
    expect(alsZahl('20.11.2026')).toBeNull();
  });

  it('schreibt in vorhandene Zellen mit Stil und legt fehlende in Reihenfolge an', () => {
    const xml =
      '<worksheet><sheetData><row r="2"><c r="A2" t="s"><v>0</v></c><c r="C2" s="4"/></row>' +
      '<row r="5"><c r="A5"><v>1</v></c></row></sheetData></worksheet>';
    let out = schreibeZelle(xml, 'C2', 'Erfurt');
    expect(out).toContain(
      '<c r="C2" s="4" t="inlineStr"><is><t xml:space="preserve">Erfurt</t></is></c>'
    );
    out = schreibeZelle(out, 'B2', '64,20 €');
    expect(out.indexOf('r="B2"')).toBeGreaterThan(out.indexOf('r="A2"'));
    expect(out.indexOf('r="B2"')).toBeLessThan(out.indexOf('r="C2"'));
    expect(out).toContain('<c r="B2"><v>64.2</v></c>');
    out = schreibeZelle(out, 'B3', 'x');
    expect(out.indexOf('<row r="3">')).toBeGreaterThan(out.indexOf('<row r="2"'));
    expect(out.indexOf('<row r="3">')).toBeLessThan(out.indexOf('<row r="5"'));
  });

  it('füllt ein Excel-Formular auf dem ersten Blatt', async () => {
    const zip = new AdmZip();
    zip.addFile(
      'xl/workbook.xml',
      Buffer.from(
        '<workbook xmlns:r="r"><sheets><sheet name="Antrag" sheetId="1" r:id="rId7"/></sheets></workbook>'
      )
    );
    zip.addFile(
      'xl/_rels/workbook.xml.rels',
      Buffer.from(
        '<Relationships><Relationship Id="rId7" Target="worksheets/antrag.xml"/></Relationships>'
      )
    );
    zip.addFile(
      'xl/worksheets/antrag.xml',
      Buffer.from(
        '<worksheet><sheetData><row r="2"><c r="A2"><v>1</v></c></row></sheetData></worksheet>'
      )
    );
    const s = claim();
    const out = await fuelleVorgabe(
      { art: 'xlsx', fuellart: 'zellen', bytes: zip.toBuffer(), felder },
      s,
      computeReisekosten(s),
      new Date('2026-12-14'),
      null
    );
    const filled = new AdmZip(out);
    const sheet = filled.getEntry('xl/worksheets/antrag.xml')!.getData().toString('utf8');
    expect(sheet).toContain('Alex Beispiel');
    expect(sheet).toContain('<c r="B3"><v>64.2</v></c>');
    expect(filled.getEntry('xl/workbook.xml')!.getData().toString('utf8')).toContain(
      'fullCalcOnLoad="1"'
    );
  });

  it('füllt ein AcroForm-PDF und hängt die Aufstellung an', async () => {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const form = pdf.getForm();
    const name = form.createTextField('Antragsteller');
    name.addToPage(page, { x: 50, y: 700, width: 200, height: 20, font });
    const blank = Buffer.from(await pdf.save());

    const extra = await PDFDocument.create();
    extra.addPage();
    const aufstellung = Buffer.from(await extra.save());

    const s = claim();
    const out = await fuelleVorgabe(
      {
        art: 'pdf',
        fuellart: 'acroform',
        bytes: blank,
        felder: [{ ref: 'Antragsteller', label: 'Name', key: 'name' }],
      },
      s,
      computeReisekosten(s),
      new Date('2026-12-14'),
      aufstellung
    );
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
    // Flattened: no fields left to edit.
    expect(doc.getForm().getFields()).toHaveLength(0);
  });
});
