import { platformFetch } from '../../utils/platformFetch';

import { pdfApiPath } from './pdfApiPath';

export interface PdfExportWarnings {
  skippedUnconfirmed: number;
  skippedFields: number;
  droppedChars: number;
  droppedComments: number;
}

const num = (res: Response, name: string) => Number(res.headers.get(name)) || 0;

export function exportWarningMessages(w: PdfExportWarnings): string[] {
  const out: string[] = [];
  if (w.skippedUnconfirmed === 1) {
    out.push('1 Feld ist nicht im PDF, weil seine Position noch nicht geprüft ist.');
  } else if (w.skippedUnconfirmed > 1) {
    out.push(
      `${w.skippedUnconfirmed} Felder sind nicht im PDF, weil ihre Position noch nicht geprüft ist.`
    );
  }
  if (w.skippedFields === 1) {
    out.push('1 Wert konnte nicht ins PDF übernommen werden.');
  } else if (w.skippedFields > 1) {
    out.push(`${w.skippedFields} Werte konnten nicht ins PDF übernommen werden.`);
  }
  if (w.droppedChars === 1) {
    out.push('1 Zeichen kann die Schrift nicht darstellen; es fehlt im PDF.');
  } else if (w.droppedChars > 1) {
    out.push(`${w.droppedChars} Zeichen kann die Schrift nicht darstellen; sie fehlen im PDF.`);
  }
  if (w.droppedComments === 1) {
    out.push('1 Kommentar lag in einem geschwärzten Bereich und fehlt im PDF.');
  } else if (w.droppedComments > 1) {
    out.push(
      `${w.droppedComments} Kommentare lagen in einem geschwärzten Bereich und fehlen im PDF.`
    );
  }
  return out;
}

/** An export refusal whose message is German copy the page can show as-is. */
export class PdfExportError extends Error {}

const BUSY_MESSAGE =
  'Gerade werden viele PDFs erstellt. Bitte versuch es in ein paar Sekunden noch einmal.';
const TOO_MANY_REDACTED_MESSAGE = 'Zu viele geschwärzte Seiten: höchstens 200 pro Download.';

async function exportError(res: Response): Promise<Error> {
  if (res.status === 503) return new PdfExportError(BUSY_MESSAGE);
  if (res.status === 422) {
    const body: unknown = await res.json().catch(() => null);
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      body.error === 'too_many_redacted_pages'
    ) {
      return new PdfExportError(TOO_MANY_REDACTED_MESSAGE);
    }
  }
  return new Error(`export failed: ${res.status}`);
}

/** Fetches the export with the session cookie and saves it via a temporary link. */
export async function downloadPdf(
  documentId: string,
  title: string,
  options: { withComments?: boolean; guest?: boolean } = {}
): Promise<PdfExportWarnings> {
  const query = options.withComments && !options.guest ? '?comments=1' : '';
  const res = await platformFetch(
    `${pdfApiPath(documentId, options.guest === true)}/export${query}`,
    {
      credentials: 'include',
    }
  );
  if (!res.ok) throw await exportError(res);
  const warnings = {
    skippedUnconfirmed: num(res, 'X-Skipped-Unconfirmed'),
    skippedFields: num(res, 'X-Skipped-Fields'),
    droppedChars: num(res, 'X-Dropped-Chars'),
    droppedComments: num(res, 'X-Dropped-Comments'),
  };
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = /\.pdf$/i.test(title) ? title : `${title}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return warnings;
}
