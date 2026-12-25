import { type SchedulePoll } from '@gruenerator/contracts';

export const TOKEN = 'a'.repeat(32);
export const POLL_ID = '33333333-3333-4333-8333-333333333333';
export const [EVENING, WHOLE_DAY] = [
  '44444444-4444-4444-8444-444444444444',
  '55555555-5555-4555-8555-555555555555',
];

/** As the owner sees it. */
export const POLL: SchedulePoll = {
  title: 'Vorstand im Januar',
  description: 'Bitte alle antworten.',
  location: 'Geschäftsstelle',
  status: 'open',
  closesOn: '2099-01-05',
  deletedAfter: '2099-04-12',
  ownerName: 'Mira',
  options: [
    {
      id: EVENING,
      day: '2099-01-10',
      startTime: '18:00',
      endTime: '20:00',
      yes: 1,
      maybe: 1,
      no: 0,
      isBest: true,
      isChosen: false,
    },
    {
      id: WHOLE_DAY,
      day: '2099-01-12',
      startTime: null,
      endTime: null,
      yes: 0,
      maybe: 0,
      no: 1,
      isBest: false,
      isChosen: false,
    },
  ],
  answerCount: 2,
  answers: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      name: 'Freda',
      isGuest: false,
      isMine: false,
      votes: { [EVENING]: 'yes', [WHOLE_DAY]: 'no' },
    },
    {
      id: '77777777-7777-4777-8777-777777777777',
      name: 'Tarik',
      isGuest: true,
      isMine: false,
      votes: { [EVENING]: 'maybe' },
    },
  ],
  myAnswer: null,
  viewer: 'owner',
  manage: { id: POLL_ID, linkAccess: 'public' },
};

export const ACCOUNT_VIEW: SchedulePoll = { ...POLL, viewer: 'account', manage: null };
export const GUEST_VIEW: SchedulePoll = { ...ACCOUNT_VIEW, viewer: 'guest', answers: null };
