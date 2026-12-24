import { type ProtokollTyp } from '@gruenerator/contracts';

import { createDocumentWithContent } from '../docs/DocGenerationService.js';
import { writeMinutes } from '../voice/protokollService.js';

import { cardTitle } from './meetingExport.js';
import { getMeetingForWork } from './meetingRepository.js';

/**
 * Minutes as a new document of whoever asks. Decisions and tasks come from the
 * stored analysis, so the document says the same as the page.
 */
export async function createMeetingProtokoll(
  meetingId: string,
  userId: string,
  protokollTyp: ProtokollTyp
): Promise<{ documentId: string } | null> {
  const meeting = await getMeetingForWork(meetingId, userId);
  if (!meeting) return null;
  const { row, role } = meeting;
  const text = await writeMinutes({
    inputText: row.transcript_text,
    protokollTyp,
    notes: role === 'owner' ? row.notes : null,
  });
  const section = (title: string, items: string[]) =>
    items.length ? `\n\n## ${title}\n\n${items.map((i) => `- ${i}`).join('\n')}` : '';
  const { decisions, tasks } = row.analysis;
  const content =
    text +
    section(
      'Beschlüsse',
      decisions.map((d) => d.text)
    ) +
    section('Aufgaben', tasks.map(cardTitle));
  const doc = await createDocumentWithContent(
    `Protokoll: ${row.title}`,
    content,
    'protokoll',
    userId,
    'ui'
  );
  return { documentId: doc.id };
}
