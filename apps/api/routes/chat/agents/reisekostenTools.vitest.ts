/**
 * `reisekosten_abrechnung` against the real engine and PDF builder; only the
 * asset storage is mocked. The guarantees under test: no PDF while the claim
 * is incomplete, and a missing IBAN never blocks the PDF.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { datumMitWochentag, makeReisekostenTool, toReisekostenState } from './reisekostenTools.js';

import type { ChatGraphState } from '../../../agents/langgraph/ChatGraph/types.js';
import type { SSEWriter } from '../services/sseHelpers.js';

const persistComputeAssets = vi.fn();

const deliverableContactOf = vi.fn((_userId: string) => Promise.resolve<unknown>(null));

vi.mock('../../../services/user/accountContact.js', () => ({
  deliverableContactOf: (userId: string) => deliverableContactOf(userId),
}));

vi.mock('../services/computeAssetStorage.js', () => ({
  persistComputeAssets: (...args: unknown[]) => persistComputeAssets(...args),
}));

function makeCtx() {
  const sent: Array<{ event: string; payload: unknown }> = [];
  const state = { agentConfig: { userId: 'user-1' } } as unknown as ChatGraphState;
  const sse = {
    send: (event: string, payload: unknown) => sent.push({ event, payload }),
  } as unknown as SSEWriter;
  return { ctx: { state, sse }, sent, state };
}

const run = (tool: unknown, input: unknown) =>
  (tool as { execute: (i: unknown, o: unknown) => Promise<Record<string, unknown>> }).execute(
    input,
    { toolCallId: 'c1', messages: [] }
  );

// The official NRW worked example (325,13 € gesamt, 270,58 € Auszahlung),
// with a return date recent enough for the 3-month deadline.
const complete = () => {
  const rueckkehr = new Date(Date.now() - 2 * 86_400_000);
  const beginn = new Date(rueckkehr.getTime() - 86_400_000);
  const local = (d: Date) => `${d.toISOString().slice(0, 10)}T12:00`;
  return {
    stammdaten: {
      name: 'Alex Beispiel',
      strasse: 'Hauptstr.',
      hausnr: '1',
      plz: '40211',
      ort: 'Düsseldorf',
      email: 'alex@example.org',
    },
    reise: {
      anlass: 'Länderrat',
      ziel: 'Westhafenstraße 1, 13353 Berlin',
      reisebeginn: local(beginn),
      rueckkehr: local(rueckkehr),
    },
    bahn: { betrag: 164.69, belegVorhanden: true },
    verpflegungAbzuege: [{ datum: local(rueckkehr).slice(0, 10), fruehstueck: true }],
    uebernachtung: { modus: 'beleg' as const, betrag: 138.04 },
    spende: 54.55,
  };
};

describe('reisekosten_abrechnung', () => {
  beforeEach(() => {
    persistComputeAssets.mockReset();
    persistComputeAssets.mockImplementation((_user: string, payload: unknown) =>
      Promise.resolve(payload)
    );
  });

  it('computes with the engine and lists what is missing', async () => {
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), { bahn: { betrag: 50 }, pdfErstellen: false });
    expect(out.ok).toBe(true);
    expect((out.aufstellung as { gesamt: number }).gesamt).toBe(50);
    expect(out.fehler).toEqual(expect.arrayContaining(['Name fehlt.', 'Reisebeginn fehlt.']));
    expect(persistComputeAssets).not.toHaveBeenCalled();
  });

  it('refuses the PDF while the claim is incomplete', async () => {
    const { ctx, sent } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), { bahn: { betrag: 50 }, pdfErstellen: true });
    expect(out.error).toMatch(/NICHT erstellt/);
    expect(persistComputeAssets).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  it('builds the PDF without an IBAN and hands it to the compute card', async () => {
    const { ctx, sent, state } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), { ...complete(), pdfErstellen: true });

    expect(out.error).toBeUndefined();
    expect(out.ok).toBe(true);
    expect(out.aufstellung).toMatchObject({ gesamt: 325.13, auszahlung: 270.58 });
    expect(out.hinweise).toEqual(
      expect.arrayContaining([expect.stringMatching(/IBAN.*handschriftlich/)])
    );
    expect(persistComputeAssets).toHaveBeenCalledTimes(1);
    const payload = persistComputeAssets.mock.calls[0]![1] as {
      files: Array<{ name: string; b64: string }>;
    };
    expect(payload.files[0]!.name).toMatch(/^reisekosten-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(Buffer.from(payload.files[0]!.b64, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
    expect(sent.map((e) => e.event)).toEqual(['compute']);
    expect(state.computedResultFresh).toBe(true);
  });

  it('never echoes the IBAN back into the tool result', async () => {
    const { ctx } = makeCtx();
    const iban = 'DE89370400440532013000';
    const input = { ...complete(), pdfErstellen: true };
    const out = await run(makeReisekostenTool(ctx), {
      ...input,
      stammdaten: { ...input.stammdaten, iban },
    });
    expect(JSON.stringify(out)).not.toContain(iban);
  });
});

describe('weekdays next to the event', () => {
  it('puts „Mittwoch 07:30“ before and „Sonntag“ after the BDK', () => {
    const state = toReisekostenState({
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: 'Mittwoch 07:30', rueckkehr: 'sonntag um 19.45 Uhr' },
      pdfErstellen: false,
    });
    expect(state.reise.reisebeginn).toBe('2026-12-02T07:30');
    expect(state.reise.rueckkehr).toBe('2026-12-06T19:45');
  });

  it('counts the event day itself and leaves dates alone', () => {
    const state = toReisekostenState({
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: 'Freitag', rueckkehr: '2026-12-07T10:00' },
      pdfErstellen: false,
    });
    expect(state.reise.reisebeginn).toBe('2026-12-04');
    expect(state.reise.rueckkehr).toBe('2026-12-07T10:00');
  });

  it('reports a weekday it cannot place', async () => {
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), {
      reise: { reisebeginn: 'Mittwoch' },
      pdfErstellen: false,
    });
    expect(out.fehler).toContain('Reisebeginn: Datum fehlt („Mittwoch").');
  });
});

describe('dates and open questions', () => {
  it('names the weekday so the model can check „Mittwoch angereist“', () => {
    expect(datumMitWochentag('2026-12-02T07:30')).toBe('Mittwoch, 02.12.2026, 07:30 Uhr');
    expect(datumMitWochentag('2026-12-02')).toBe('Mittwoch, 02.12.2026 (Uhrzeit fehlt)');
  });

  it('treats a date without time as missing time and asks for travel and lodging', async () => {
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: '2026-12-02', rueckkehr: '2026-12-06T21:00' },
      pdfErstellen: false,
    });
    expect(out.fehler).toContain('Uhrzeit des Reisebeginns fehlt (Verlassen der Wohnung).');
    expect(out.reise).toEqual({
      beginn: 'Mittwoch, 02.12.2026 (Uhrzeit fehlt)',
      rueckkehr: 'Sonntag, 06.12.2026, 21:00 Uhr',
    });
    const fragen = out.rueckfragen as string[];
    expect(fragen).toHaveLength(2);
    expect(fragen[0]).toMatch(/Wie bist du gereist/);
    expect(fragen[1]).toMatch(/übernachtet/);
  });
});

describe('only what the person said', () => {
  const said = (...texts: string[]) => {
    const c = makeCtx();
    (c.state as unknown as { messages: unknown[] }).messages = texts.map((content) => ({
      role: 'user',
      content,
    }));
    return c;
  };

  it('drops a return day nobody mentioned and asks for it', async () => {
    const { ctx } = said('reisekosten für die bdk, ich bin mittwoch angereist');
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: 'Mittwoch', rueckkehr: 'Freitag' },
      pdfErstellen: false,
    });
    expect((out.reise as { rueckkehr: string }).rueckkehr).toBe('');
    expect(out.fehler).toContain(
      'Rückkehr Freitag, 11.12.2026 steht weder in einer Nachricht noch in einem Beleg und wurde nicht übernommen – nach Tag und Uhrzeit fragen.'
    );
    expect(out.fehler).not.toContain('Rückkehr fehlt.');
    expect((out.reise as { beginn: string }).beginn).toBe('Mittwoch, 02.12.2026 (Uhrzeit fehlt)');
  });

  it('takes days and times from an uploaded ticket', async () => {
    const { ctx } = said('mach mir die reisekosten aus den belegen');
    const st = ctx.state as unknown as { attachmentContext: string; threadAttachments: unknown[] };
    st.attachmentContext = 'Roisdorf 02.12. ab 09:58 2 RB48';
    st.threadAttachments = [{ extractedText: 'Roisdorf 06.12. an 23:20 1' }];
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: '2026-12-02T09:58', rueckkehr: '2026-12-06T23:20' },
      pdfErstellen: false,
    });
    expect(out.reise).toEqual({
      beginn: 'Mittwoch, 02.12.2026, 09:58 Uhr',
      rueckkehr: 'Sonntag, 06.12.2026, 23:20 Uhr',
    });
  });

  it('reads German dates with weekday and time', async () => {
    const { ctx } = said('ab mittwoch 02.12. um 09:58, zurück sonntag 06.12. um 23:20');
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: {
        reisebeginn: 'Mittwoch 02.12.2026 09:58',
        rueckkehr: 'Sonntag, 06.12.2026, 23:20 Uhr',
      },
      pdfErstellen: false,
    });
    expect(out.reise).toEqual({
      beginn: 'Mittwoch, 02.12.2026, 09:58 Uhr',
      rueckkehr: 'Sonntag, 06.12.2026, 23:20 Uhr',
    });
    expect((out.fehler as string[]).join(' ')).not.toMatch(/Datum|Frist|Uhrzeit/);
  });

  it('keeps days and times named as weekday, date or clock time', async () => {
    const { ctx } = said('mittwoch angereist', 'los um 7:30, zurück am 6.12. um 19 uhr');
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: 'Mittwoch 07:30', rueckkehr: '2026-12-06T19:00' },
      pdfErstellen: false,
    });
    expect(out.reise).toEqual({
      beginn: 'Mittwoch, 02.12.2026, 07:30 Uhr',
      rueckkehr: 'Sonntag, 06.12.2026, 19:00 Uhr',
    });
  });

  it('strips an invented time but keeps the named day', async () => {
    const { ctx } = said('mittwoch hin, sonntag zurück');
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: 'Mittwoch 08:00', rueckkehr: 'Sonntag 18:00' },
      pdfErstellen: false,
    });
    expect(out.reise).toEqual({
      beginn: 'Mittwoch, 02.12.2026 (Uhrzeit fehlt)',
      rueckkehr: 'Sonntag, 06.12.2026 (Uhrzeit fehlt)',
    });
  });
});

describe('meals', () => {
  it('puts weekday meals on the trip dates and hotel breakfast on every morning after a night', () => {
    const state = toReisekostenState({
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: 'Mittwoch 07:30', rueckkehr: 'Sonntag 19:45' },
      verpflegungAbzuege: [
        { datum: 'Samstag', mittagessen: true },
        { datum: 'Sonntag', mittagessen: true },
      ],
      uebernachtung: { modus: 'beleg', betrag: 412, naechte: 4, fruehstueckInklusive: true },
      pdfErstellen: false,
    });
    expect(state.verpflegungAbzuege).toEqual([
      { datum: '2026-12-03', fruehstueck: true, mittagessen: false, abendessen: false },
      { datum: '2026-12-04', fruehstueck: true, mittagessen: false, abendessen: false },
      { datum: '2026-12-05', fruehstueck: true, mittagessen: true, abendessen: false },
      { datum: '2026-12-06', fruehstueck: true, mittagessen: true, abendessen: false },
    ]);
  });

  it('reports a meal day outside the trip', async () => {
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: 'Freitag 07:30', rueckkehr: 'Sonntag 19:45' },
      verpflegungAbzuege: [{ datum: 'Mittwoch', mittagessen: true }],
      pdfErstellen: false,
    });
    expect(out.fehler).toContain(
      'Mahlzeit „Mittwoch": Tag liegt nicht in der Reise – Datum prüfen.'
    );
  });
});

describe('privately extended trip', () => {
  const said = (...texts: string[]) => {
    const c = makeCtx();
    (c.state as unknown as { messages: unknown[] }).messages = texts.map((content) => ({
      role: 'user',
      content,
    }));
    return c;
  };
  const bdk = {
    veranstaltung: 'bdk-52',
    reise: {
      reisebeginn: 'Mittwoch 07:30',
      rueckkehr: 'Sonntag 19:45',
      offiziellAb: 'Freitag',
    },
    bahn: { betrag: 119.8, belegVorhanden: true },
    uebernachtung: { modus: 'beleg', betrag: 412, naechte: 4, fruehstueckInklusive: true },
    verpflegungAbzuege: [
      { datum: 'Samstag', mittagessen: true },
      { datum: 'Sonntag', mittagessen: true },
    ],
    pdfErstellen: false,
  };

  it('claims meals and hotel from the official day and keeps the real departure', async () => {
    const { ctx } = said(
      'mittwoch angereist um 7:30, auf eigene kosten, offiziell ab freitag',
      'zurück sonntag 19:45'
    );
    const out = await run(makeReisekostenTool(ctx), bdk);
    expect(out.reise).toEqual({
      beginn: 'Mittwoch, 02.12.2026, 07:30 Uhr',
      rueckkehr: 'Sonntag, 06.12.2026, 19:45 Uhr',
      abgerechnet: 'Freitag, 04.12.2026 – Sonntag, 06.12.2026',
    });
    const a = out.aufstellung as {
      verpflegung: { tage: Array<{ datum: string; typ: string; summe: number }>; summe: number };
      uebernachtung: number;
      gesamt: number;
    };
    // Fr Anreise 14 − Frühstück 5,60 | Sa 28 − 16,80 | So Abreise 14 − 14
    expect(a.verpflegung.tage.map((t) => [t.datum, t.typ, t.summe])).toEqual([
      ['2026-12-04', 'anreise', 8.4],
      ['2026-12-05', 'zwischen', 11.2],
      ['2026-12-06', 'abreise', 0],
    ]);
    expect(a.uebernachtung).toBe(206);
    expect(a.gesamt).toBe(345.4);
    expect((out.hinweise as string[]).join(' ')).toMatch(/Hotel anteilig: 2 von 4 Nächten/);
  });

  it('ignores an official start the person never named', async () => {
    const { ctx } = said('mittwoch angereist um 7:30', 'zurück sonntag 19:45');
    const out = await run(makeReisekostenTool(ctx), bdk);
    expect(out.reise).not.toHaveProperty('abgerechnet');
    expect(out.fehler).toContain(
      'Offiziell ab Freitag, 04.12.2026 hat die Person nicht genannt und wurde nicht übernommen – nachfragen, ob sie privat früher an- bzw. später abgereist ist.'
    );
  });
});

describe('event plausibility', () => {
  it('rejects a trip that starts after the event begins or returns before it ends', async () => {
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: '2026-12-09T07:30', rueckkehr: '2026-12-05T19:45' },
      pdfErstellen: false,
    });
    expect(out.fehler).toContain(
      'Reisebeginn Mittwoch, 09.12.2026 liegt nach dem Beginn der Veranstaltung (Freitag, 04.12.2026) – Datum prüfen.'
    );
    expect(out.fehler).toContain(
      'Rückkehr Samstag, 05.12.2026 liegt vor dem Ende der Veranstaltung (Sonntag, 06.12.2026) – Datum prüfen.'
    );
  });

  it('accepts arriving early for the event', async () => {
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), {
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: '2026-12-02T07:30', rueckkehr: '2026-12-06T19:45' },
      pdfErstellen: false,
    });
    expect((out.fehler as string[] | undefined)?.join(' ') ?? '').not.toMatch(/Datum prüfen/);
  });
});

describe('account prefill', () => {
  beforeEach(() => deliverableContactOf.mockResolvedValue(null));

  it('takes name and e-mail from the account when the model gave none', async () => {
    deliverableContactOf.mockResolvedValue({
      email: 'kim@example.org',
      nameGiven: 'Kim',
      nameFamily: 'Muster',
    });
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), { bahn: { betrag: 50 }, pdfErstellen: false });
    expect(deliverableContactOf).toHaveBeenCalledWith('user-1');
    expect(out.fehler).not.toContain('Name fehlt.');
    expect(out.fehler).not.toContain('E-Mail fehlt.');
  });

  it('keeps what the model gave and asks when the account has no address', async () => {
    deliverableContactOf.mockResolvedValue(null);
    const { ctx } = makeCtx();
    const out = await run(makeReisekostenTool(ctx), { bahn: { betrag: 50 }, pdfErstellen: false });
    expect(out.fehler).toContain('Name fehlt.');
  });
});

describe('toReisekostenState', () => {
  it('fills the flags the model did not set with the safe default', () => {
    const state = toReisekostenState({ kfz: { km: 600 }, pdfErstellen: false });
    expect(state.fahrt.kfz).toEqual({
      km: 600,
      fahrzeug: 'pkw',
      routenplanerVorhanden: false,
      dbFlexpreis: null,
      vorstandsbeschluss: false,
    });
    expect(state.rateKey).toBe('de-DE/nrw');
  });

  it('takes Anlass, Ziel and Funktion from a known event unless the model gave them', () => {
    const state = toReisekostenState({
      veranstaltung: 'bdk-52',
      reise: { reisebeginn: '2026-12-02T07:30' },
      pdfErstellen: false,
    });
    expect(state.reise.anlass).toBe('52. Bundesdelegiertenkonferenz');
    expect(state.reise.ziel).toBe('CityCube Berlin, Messedamm 26, 14055 Berlin');
    expect(state.reise.reisebeginn).toBe('2026-12-02T07:30');
    expect(state.stammdaten.funktion).toBe('Delegierte*r zur 52. BDK');

    const own = toReisekostenState({
      veranstaltung: 'bdk-52',
      stammdaten: { funktion: 'Gast' },
      pdfErstellen: false,
    });
    expect(own.stammdaten.funktion).toBe('Gast');
  });

  it('splits a house number off the street', () => {
    const split = (strasse: string, hausnr?: string) =>
      toReisekostenState({
        stammdaten: { strasse, ...(hausnr && { hausnr }) },
        pdfErstellen: false,
      }).stammdaten;
    expect(split('Villestr. 6')).toMatchObject({ strasse: 'Villestr.', hausnr: '6' });
    expect(split('Am Hang 12a')).toMatchObject({ strasse: 'Am Hang', hausnr: '12a' });
    expect(split('Straße des 17. Juni 3-5')).toMatchObject({
      strasse: 'Straße des 17. Juni',
      hausnr: '3-5',
    });
    expect(split('Villestr.', '6')).toMatchObject({ strasse: 'Villestr.', hausnr: '6' });
    expect(split('Marktplatz')).toMatchObject({ strasse: 'Marktplatz', hausnr: '' });
  });
});
