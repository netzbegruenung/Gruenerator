import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { db, isInstanceAdmin } = vi.hoisted(() => ({
  db: { query: vi.fn(), transaction: vi.fn() },
  isInstanceAdmin: vi.fn(),
}));

vi.mock('../../database/services/PostgresService.js', () => ({ getPostgresInstance: () => db }));
vi.mock('../../utils/adminAuthz.js', () => ({ isInstanceAdmin }));

import { FRIEND_ACCESS } from './friendAccess.js';
import { ensureFriendThread, resolveFriendTurn } from './friendThread.js';

const user = { id: 'u1', email: 'a@b.de' };
const shippedAccess = FRIEND_ACCESS.assistenz;

/** Die Zeilen, die `db.query` je nach Abfrage liefert. */
function answer(rows: { threadFriend?: string; briefing?: boolean }): void {
  db.query.mockImplementation(async (sql: string) => {
    if (sql.includes('SELECT friend_id FROM chat_threads')) {
      return rows.threadFriend ? [{ friend_id: rows.threadFriend }] : [{ friend_id: null }];
    }
    if (sql.includes('FROM profiles')) {
      return [{ proactive_briefing_enabled: rows.briefing ?? false }];
    }
    return [];
  });
}

/** Legt den Chat an und gibt den Text der Begrüßung zurück. */
async function greeting(): Promise<string> {
  let content = '';
  db.transaction.mockImplementation(async (run: (client: object) => Promise<unknown>) =>
    run({
      query: async (sql: string, params: unknown[]) => {
        if (sql.includes('INSERT INTO chat_messages')) content = params[1] as string;
        return { rows: [{ id: 't1', slug_suffix: 'abc123', title: 'Groala' }] };
      },
    })
  );
  await ensureFriendThread(user.id, 'assistenz');
  return content;
}

beforeEach(() => {
  db.query.mockReset();
  db.transaction.mockReset();
  isInstanceAdmin.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  FRIEND_ACCESS.assistenz = shippedAccess;
});

describe('Groalas Begrüßung', () => {
  it('bietet das Tagesbriefing in der Begrüßung nur an, wenn es aus ist', async () => {
    answer({ briefing: false });
    const off = await greeting();
    expect(off).toContain('Ich bin Groala');
    expect(off).toContain('Tagesbriefing');
    expect(off).toContain('„Schalte das Tagesbriefing ein“');
    expect(off).toContain('Einstellungen unter „Friends“');
    answer({ briefing: true });
    const on = await greeting();
    expect(on).toContain('Ich bin Groala');
    expect(on).not.toContain('Tagesbriefing');
  });
});

describe('resolveFriendTurn', () => {
  const resolve = (threadId: string | null, requestedAgentId: string | null) =>
    resolveFriendTurn({ threadId, requestedAgentId, user });

  it('läuft im Friend-Chat als sein Friend, egal was der Client schickt', async () => {
    answer({ threadFriend: 'assistenz' });
    expect(await resolve('t1', 'gruenerator-antrag')).toMatchObject({
      friend: { id: 'assistenz' },
      agentId: 'gruenerator-friend-assistenz',
    });
  });

  it('gibt ohne Zugang weder Friend noch Friend-Agent', async () => {
    FRIEND_ACCESS.assistenz = 'admins';
    isInstanceAdmin.mockResolvedValue(false);
    const universal = { friend: null, agentId: 'gruenerator-universal' };
    answer({ threadFriend: 'assistenz' });
    expect(await resolve('t1', 'gruenerator-friend-assistenz')).toEqual(universal);
    answer({});
    expect(await resolve(null, 'gruenerator-friend-assistenz')).toEqual(universal);
  });

  it('gibt außerhalb des Friend-Chats keinen Friend-Agent, auch mit Zugang', async () => {
    answer({});
    expect(await resolve('t2', 'gruenerator-friend-social')).toEqual({
      friend: null,
      agentId: 'gruenerator-universal',
    });
  });

  it('lässt andere Agents und den fehlenden Agent, wie sie sind', async () => {
    answer({});
    expect(await resolve('t2', 'gruenerator-antrag')).toEqual({
      friend: null,
      agentId: 'gruenerator-antrag',
    });
    expect(await resolve(null, null)).toEqual({ friend: null, agentId: null });
  });

  it('gibt keinen Friend-Agent, wenn der Thread nicht lesbar ist', async () => {
    db.query.mockRejectedValue(new Error('down'));
    expect(await resolve('t1', 'gruenerator-friend-social')).toEqual({
      friend: null,
      agentId: 'gruenerator-universal',
    });
  });
});
