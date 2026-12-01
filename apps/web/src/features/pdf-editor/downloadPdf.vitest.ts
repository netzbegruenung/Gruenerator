import { afterEach, describe, expect, it, vi } from 'vitest';

const platformFetch = vi.hoisted(() => vi.fn());
vi.mock('../../utils/platformFetch', () => ({ platformFetch }));

import { downloadPdf, exportWarningMessages, PdfExportError } from './downloadPdf';

describe('downloadPdf errors', () => {
  afterEach(() => vi.clearAllMocks());

  it('explains a 503 busy answer', async () => {
    platformFetch.mockResolvedValue(new Response('{}', { status: 503 }));
    const error = await downloadPdf('id', 't').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfExportError);
    expect((error as Error).message).toBe(
      'Gerade werden viele PDFs erstellt. Bitte versuch es in ein paar Sekunden noch einmal.'
    );
  });

  it('explains too_many_redacted_pages', async () => {
    platformFetch.mockResolvedValue(
      new Response(JSON.stringify({ error: 'too_many_redacted_pages', limit: 200 }), {
        status: 422,
      })
    );
    const error = await downloadPdf('id', 't').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PdfExportError);
    expect((error as Error).message).toBe(
      'Zu viele geschwärzte Seiten: höchstens 200 pro Download.'
    );
  });

  it('takes the redaction limit from the 422 body', async () => {
    platformFetch.mockResolvedValue(
      new Response(JSON.stringify({ error: 'too_many_redacted_pages', limit: 150 }), {
        status: 422,
      })
    );
    const error = await downloadPdf('id', 't').catch((e: unknown) => e);
    expect((error as Error).message).toBe(
      'Zu viele geschwärzte Seiten: höchstens 150 pro Download.'
    );
  });

  it('keeps other failures generic', async () => {
    platformFetch.mockResolvedValue(new Response('{}', { status: 500 }));
    const error = await downloadPdf('id', 't').catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(PdfExportError);
  });
});

describe('exportWarningMessages', () => {
  it('uses the singular for one item', () => {
    expect(
      exportWarningMessages({
        skippedUnconfirmed: 1,
        skippedFields: 1,
        droppedChars: 1,
        droppedComments: 1,
      })
    ).toEqual([
      '1 Feld ist nicht im PDF, weil seine Position noch nicht geprüft ist.',
      '1 Wert konnte nicht ins PDF übernommen werden.',
      '1 Zeichen kann die Schrift nicht darstellen; es fehlt im PDF.',
      '1 Kommentar lag in einem geschwärzten Bereich und fehlt im PDF.',
    ]);
  });

  it('uses the plural for several', () => {
    expect(
      exportWarningMessages({
        skippedUnconfirmed: 2,
        skippedFields: 3,
        droppedChars: 4,
        droppedComments: 2,
      })
    ).toEqual([
      '2 Felder sind nicht im PDF, weil ihre Position noch nicht geprüft ist.',
      '3 Werte konnten nicht ins PDF übernommen werden.',
      '4 Zeichen kann die Schrift nicht darstellen; sie fehlen im PDF.',
      '2 Kommentare lagen in einem geschwärzten Bereich und fehlen im PDF.',
    ]);
  });

  it('says nothing when nothing was skipped', () => {
    expect(
      exportWarningMessages({
        skippedUnconfirmed: 0,
        skippedFields: 0,
        droppedChars: 0,
        droppedComments: 0,
      })
    ).toEqual([]);
  });
});
