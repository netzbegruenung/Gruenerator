/** A briefing that lists appointments of a connected calendar marks the friend's chat. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const statements = vi.hoisted(() => [] as string[]);
vi.mock('../../database/services/PostgresService.js', () => ({
  getPostgresInstance: () => ({
    transaction: (run: (client: unknown) => Promise<unknown>) =>
      run({
        query: async (sql: string) => {
          statements.push(sql);
          return { rows: [{ id: 'm2' }] };
        },
      }),
  }),
}));
vi.mock('../chat/threadRunLock.js', () => ({
  acquireThreadRun: async () => ({ release: async () => {} }),
}));
vi.mock('./friendRuntimes.js', () => ({ FRIEND_RUNTIMES: { assistenz: { rhythm: 'occasion' } } }));
vi.mock('./friendMail.js', () => ({ mailFriendMessage: vi.fn() }));
vi.mock('../notifications/NotificationService.js', () => ({ createNotification: vi.fn() }));

const { appendMessage } = await import('./proactiveRun.js');

const append = (privateContent: boolean) =>
  appendMessage({
    thread: { threadId: 't1', slugSuffix: 's', threadTitle: 'Groala' },
    userId: 'u1',
    friendId: 'assistenz',
    day: '2027-01-07',
    outcome: {
      outcome: 'posted',
      reason: '1 Termin',
      content: 'Heute steht ein Termin an.',
      refs: [],
      seen: [],
      expectedLast: 'm2',
      traits: {},
      ...(privateContent && { privateContent }),
      notice: { type: 'daily_briefing', title: 't', body: 'b', push: false, mail: null },
    },
  });
const indexOf = (part: string) => statements.findIndex((sql) => sql.includes(part));

beforeEach(() => {
  statements.length = 0;
});

describe('appendMessage', () => {
  it('marks the chat private before the message is saved', async () => {
    await append(true);
    expect(indexOf('holds_private_content = TRUE')).toBeGreaterThan(-1);
    expect(indexOf('holds_private_content = TRUE')).toBeLessThan(
      indexOf('INSERT INTO chat_messages')
    );
  });

  it('leaves the chat as it is otherwise', async () => {
    await append(false);
    expect(indexOf('INSERT INTO chat_messages')).toBeGreaterThan(-1);
    expect(indexOf('holds_private_content')).toBe(-1);
  });
});
