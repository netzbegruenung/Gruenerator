import { expect, it } from 'vitest';

import { renderPdf } from '../pdf/pdfRenderer.js';

import { meetingToPdfSpec } from './meetingPdf.js';

type PdfMeeting = Parameters<typeof meetingToPdfSpec>[0];

const MEETING: PdfMeeting = {
  title: 'Vorstandssitzung',
  // Already the next day in Berlin.
  started_at: new Date('2027-01-21T23:30:00Z'),
  duration_seconds: 5520,
  reviewed_at: null,
  voices: [
    { id: 's1', name: 'Miriam', isMe: true },
    { id: 's2', name: null, isMe: false },
    { id: 's3', name: 'Miriam', isMe: true },
    { id: 's4', name: 'Jonas', isMe: false },
  ],
  analysis: {
    summary: 'Der Vorstand plant den Infostand.\n\nDer Haushalt steht.',
    topics: ['Infostand', 'Haushalt'],
    decisions: [{ id: 'd1', text: 'Der Infostand findet statt.', at: 12 }],
    tasks: [
      { id: 't1', text: 'Flyer bestellen', at: 1, voice: 's4', person: 'Jonas', unsure: false },
      { id: 't2', text: 'Raum anfragen', at: 2, voice: null, person: 'Aylin', unsure: true },
      { id: 't3', text: 'Plakate holen', at: null, voice: null, person: null, unsure: false },
    ],
  },
};

const headings = (meeting: PdfMeeting) =>
  meetingToPdfSpec(meeting, 'de-DE').blocks.flatMap((b) => (b.type === 'heading' ? [b.text] : []));

it('holds the results: when, who, summary, topics, decisions and tasks', () => {
  const spec = meetingToPdfSpec(MEETING, 'de-DE');
  expect(spec.title).toBe('Vorstandssitzung');
  expect(spec.subtitle).toBe('22. Januar 2027 · 1 Std. 32 Min. · Miriam, Jonas');
  expect(headings(MEETING)).toEqual(['Zusammenfassung', 'Themen', 'Beschlüsse', 'Aufgaben']);
  expect(spec.blocks.filter((b) => b.type === 'paragraph')).toHaveLength(2);
  expect(spec.blocks.find((b) => b.type === 'table')).toMatchObject({
    rows: [
      ['Flyer bestellen', 'Jonas'],
      ['Raum anfragen', 'Aylin (unsicher)'],
      ['Plakate holen', '–'],
    ],
  });
});

it('names the month the Austrian way', () => {
  expect(meetingToPdfSpec(MEETING, 'de-AT').subtitle).toContain('22. Jänner 2027');
});

it('says whether somebody has reviewed it', () => {
  const note = (meeting: PdfMeeting) => meetingToPdfSpec(meeting, 'de-DE').blocks.at(-1);
  expect(note(MEETING)).toMatchObject({ text: expect.stringContaining('noch nicht geprüft') });
  expect(note({ ...MEETING, reviewed_at: new Date() })).toMatchObject({
    text: expect.not.stringContaining('noch nicht geprüft'),
  });
});

it('leaves out what there is none of', async () => {
  const bare: PdfMeeting = {
    ...MEETING,
    duration_seconds: null,
    voices: [],
    analysis: { summary: 'Kurz.', topics: [], decisions: [], tasks: [] },
  };
  expect(headings(bare)).toEqual(['Zusammenfassung']);
  const spec = meetingToPdfSpec(bare, 'de-DE');
  expect(spec.subtitle).toBe('22. Januar 2027');
  const { bytes } = await renderPdf(spec, { locale: 'de-DE' });
  expect(Buffer.from(bytes).subarray(0, 4).toString()).toBe('%PDF');
});
