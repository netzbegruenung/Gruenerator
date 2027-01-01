import { type Meeting } from '@gruenerator/contracts';

/** A finished meeting nobody has reviewed, for the tests. */
export const MEETING: Meeting = {
  id: '11111111-1111-4111-8111-111111111111',
  slugSuffix: 'abcd23',
  title: 'Fraktionssitzung',
  preview: 'Tempo 30.',
  startedAt: '2026-12-22T18:00:00.000Z',
  durationSeconds: 5520,
  status: 'ready',
  errorStep: null,
  error: null,
  isOwner: true,
  recordingId: null,
  source: 'upload',
  step: null,
  isReviewed: false,
  hasAudio: true,
  voices: [
    { id: 's1', name: 'Lena', isMe: false },
    { id: 's2', name: null, isMe: false },
  ],
  transcript: [
    { start: 0, end: 4, voice: 's1', speaker: 'Lena', text: 'Dann kommen wir zur Schulstraße.' },
    {
      start: 65,
      end: 70,
      voice: 's2',
      speaker: 'Stimme 2',
      text: 'Wir brauchen die Unfallzahlen.',
    },
  ],
  analysis: {
    summary: 'Die Fraktion bringt den Antrag ein.',
    topics: [],
    decisions: [
      { id: '33333333-3333-4333-8333-333333333331', text: 'Antrag auf Tempo 30 einbringen', at: 0 },
    ],
    tasks: [
      {
        id: '44444444-4444-4444-8444-444444444441',
        text: 'Unfallzahlen anfragen',
        voice: 's1',
        person: 'Lena',
        unsure: true,
        at: 65,
      },
      {
        id: '44444444-4444-4444-8444-444444444442',
        text: 'Haushalt aufbereiten',
        voice: 's2',
        person: 'Stimme 2',
        unsure: false,
        at: 65,
      },
      {
        id: '44444444-4444-4444-8444-444444444443',
        text: 'Raum buchen',
        voice: null,
        person: null,
        unsure: false,
        at: null,
      },
    ],
  },
  lastExport: null,
};
