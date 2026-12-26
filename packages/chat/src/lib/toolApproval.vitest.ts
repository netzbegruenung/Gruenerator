import { describe, expect, it } from 'vitest';

import { approvalDetailLines } from './toolApproval';

const TOOL = 'terminumfrage_antworten';

describe('approvalDetailLines', () => {
  it('names the Terminumfrage and reads each answer as a line, by date', () => {
    const antworten = [
      { tag: '2031-01-15', antwort: 'zur_not' },
      { tag: '2031-01-14', von: '18:00', bis: '20:00', antwort: 'ja' },
    ];
    expect(approvalDetailLines(TOOL, { umfrage: 'Vorstand', antworten })).toEqual([
      'Umfrage: Vorstand',
      'Dienstag, 14. Januar 2031, 18:00–20:00 Uhr: Ja',
      'Mittwoch, 15. Januar 2031: Zur Not',
    ]);
    expect(approvalDetailLines(TOOL, { umfrage: 'V', antworten }, 'de-AT')[1]).toContain('Jänner');
  });

  it('says when the answer goes, and leaves everything else to the raw values', () => {
    expect(approvalDetailLines(TOOL, { umfrage: 'V', zurueckziehen: true })).toEqual([
      'Umfrage: V',
      'Deine Antwort wird entfernt.',
    ]);
    expect(approvalDetailLines(TOOL, { antworten: 'x' })).toEqual([]);
    expect(approvalDetailLines('terminumfrage_teilen', { umfrage: 'V' })).toEqual([]);
  });
});
