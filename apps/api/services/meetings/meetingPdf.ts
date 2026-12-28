import { type MeetingTask } from '@gruenerator/contracts';
import { formatMeetingDuration } from '@gruenerator/shared/utils';

import { type PdfBlock, type PdfDocumentSpec } from '../pdf/pdfDocument.js';
import { type PdfLocale } from '../pdf/pdfRenderer.js';

import { type ReadyMeetingRow } from './meetingRepository.js';

type PdfMeeting = Pick<
  ReadyMeetingRow,
  'title' | 'started_at' | 'duration_seconds' | 'voices' | 'analysis' | 'reviewed_at'
>;

const who = ({ person, unsure }: MeetingTask): string =>
  person === null ? '–' : unsure ? `${person} (unsicher)` : person;

/**
 * The results of a meeting for those who took part. Without the transcript: a
 * PDF is passed on and cannot be taken back like a share.
 */
export function meetingToPdfSpec(meeting: PdfMeeting, locale: PdfLocale): PdfDocumentSpec {
  const { summary, topics, decisions, tasks } = meeting.analysis;
  // Once each: the parts of a long recording may have a voice of the same person each.
  const names = [...new Set(meeting.voices.flatMap(({ name }) => name ?? []))];
  const subtitle = [
    new Date(meeting.started_at).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Europe/Berlin',
    }),
    ...(meeting.duration_seconds === null ? [] : [formatMeetingDuration(meeting.duration_seconds)]),
    ...(names.length > 0 ? [names.join(', ')] : []),
  ].join(' · ');

  const blocks: PdfBlock[] = [];
  const section = (text: string, ...content: PdfBlock[]) =>
    blocks.push({ type: 'heading', level: 2, text }, ...content);

  const paragraphs = summary.split(/\n+/).filter((text) => text.trim());
  if (paragraphs.length > 0) {
    section(
      'Zusammenfassung',
      ...paragraphs.map((text): PdfBlock => ({ type: 'paragraph', text }))
    );
  }
  if (topics.length > 0) section('Themen', { type: 'list', items: topics });
  if (decisions.length > 0) {
    section('Beschlüsse', { type: 'list', ordered: true, items: decisions.map((d) => d.text) });
  }
  if (tasks.length > 0) {
    section('Aufgaben', {
      type: 'table',
      columns: ['Aufgabe', 'Wer'],
      rows: tasks.map((task) => [task.text, who(task)]),
    });
  }
  blocks.push({
    type: 'note',
    text:
      meeting.reviewed_at === null
        ? 'Mit KI ausgewertet und noch nicht geprüft. Namen, Beschlüsse und Aufgaben können falsch sein.'
        : 'Mit KI ausgewertet und von einem Menschen geprüft.',
  });

  return { title: meeting.title, subtitle, kind: 'document', language: locale, blocks };
}
