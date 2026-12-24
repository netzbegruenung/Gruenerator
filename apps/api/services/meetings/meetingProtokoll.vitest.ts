import { meetingsContract } from '@gruenerator/contracts';
import { beforeEach, expect, it, vi } from 'vitest';

const getMeetingForWork = vi.hoisted(() => vi.fn());
const aiText = vi.hoisted(() => vi.fn());
const createDocumentWithContent = vi.hoisted(() => vi.fn());
vi.mock('./meetingRepository.js', () => ({ getMeetingForWork }));
vi.mock('../ai/generate.js', () => ({ aiText, aiObject: vi.fn() }));
vi.mock('../ai/providers.js', () => ({ getModel: vi.fn(), isProviderConfigured: vi.fn() }));
vi.mock('../docs/DocGenerationService.js', () => ({ createDocumentWithContent }));

const { createMeetingProtokoll } = await import('./meetingProtokoll.js');

const row = {
  title: 'Fraktion',
  notes: 'Jonas wirkte genervt',
  transcript_text: 'Mira: Guten Tag.',
  analysis: {
    decisions: [{ text: 'Der Antrag geht in den Ausschuss.' }],
    tasks: [
      { text: 'Unfallzahlen anfragen', person: 'Tarik' },
      { text: 'Raum buchen', person: null },
    ],
  },
};
const promptOf = () => aiText.mock.calls.map(([call]) => call.prompt).join('\n');

beforeEach(() => {
  vi.clearAllMocks();
  aiText.mockResolvedValue('# Protokoll\n\nTOP 1');
  createDocumentWithContent.mockResolvedValue({ id: 'd1' });
});

it('writes a document of the person who asked, with every task exactly once', async () => {
  getMeetingForWork.mockResolvedValue({ row, role: 'owner' });
  expect(await createMeetingProtokoll('m1', 'u1', 'Ergebnisprotokoll')).toEqual({
    documentId: 'd1',
  });
  const [title, content, subtype, userId] = createDocumentWithContent.mock.calls[0] ?? [];
  expect([title, subtype, userId]).toEqual(['Protokoll: Fraktion', 'protokoll', 'u1']);
  for (const text of [
    'Der Antrag geht in den Ausschuss.',
    'Tarik: Unfallzahlen anfragen',
    'Raum buchen',
  ]) {
    expect(content.split(text)).toHaveLength(2);
  }
  expect(promptOf()).toContain('Ergebnisprotokoll');
});

it('uses the notes only for the person who wrote them', async () => {
  getMeetingForWork.mockResolvedValue({ row, role: 'owner' });
  await createMeetingProtokoll('m1', 'u1', 'Sitzungsprotokoll');
  expect(promptOf()).toContain('genervt');
  aiText.mockClear();
  getMeetingForWork.mockResolvedValue({ row, role: 'reader' });
  await createMeetingProtokoll('m1', 'u2', 'Sitzungsprotokoll');
  expect(promptOf()).not.toContain('genervt');
});

it('leaves empty lists out and answers null without access', async () => {
  const analysis = { decisions: [], tasks: [] };
  getMeetingForWork.mockResolvedValueOnce({ row: { ...row, analysis }, role: 'owner' });
  await createMeetingProtokoll('m1', 'u1', 'Sitzungsprotokoll');
  expect(createDocumentWithContent.mock.calls[0]?.[1]).not.toMatch(/## (Aufgaben|Beschlüsse)/);
  getMeetingForWork.mockResolvedValueOnce(null);
  expect(await createMeetingProtokoll('m1', 'u1', 'Sitzungsprotokoll')).toBeNull();
});

it('gives the model and the page the time a long meeting needs', async () => {
  getMeetingForWork.mockResolvedValue({ row, role: 'owner' });
  await createMeetingProtokoll('m1', 'u1', 'Sitzungsprotokoll');
  expect(aiText.mock.calls[0]?.[0].timeoutMs).toBeGreaterThan(290_000);
  expect(meetingsContract.protokoll).toHaveProperty('metadata', { serverTask: true });
});
