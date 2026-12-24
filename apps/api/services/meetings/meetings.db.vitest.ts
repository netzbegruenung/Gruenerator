/**
 * Who sees which meeting, against a real Postgres: the access rules live in SQL.
 * Runs only with `MIGRATIONS_TEST_DATABASE_URL` (CI job „Tests"), in a database of its own.
 */
import { randomUUID } from 'node:crypto';

import { type CreateMeetingBody, type MeetingAnalysis } from '@gruenerator/contracts';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { runMigrations } from '../../database/services/PostgresService/migrations.js';
import { type TranscriptionResult } from '../voice/transcriptionRouterService.js';

import { type MeetingWorkerDeps } from './meetingWorker.js';

const url = process.env.MIGRATIONS_TEST_DATABASE_URL;
let pool: pg.Pool;
const query = async <T>(text: string, params?: unknown[]): Promise<T[]> =>
  (await pool.query(text, params)).rows as T[];

vi.mock('../../database/services/PostgresService.js', async (original) => ({
  ...(await original<object>()),
  getPostgresInstance: () => ({
    query,
    transaction: async <T>(run: (tx: pg.PoolClient) => Promise<T>) => {
      const tx = await pool.connect();
      try {
        await tx.query('BEGIN');
        const result = await run(tx);
        await tx.query('COMMIT');
        return result;
      } catch (error) {
        await tx.query('ROLLBACK');
        throw error;
      } finally {
        tx.release();
      }
    },
  }),
}));
const cleanupUploadFiles = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../subtitler/tusService.js', () => ({ cleanupUploadFiles }));

const { meetingRole } = await import('./meetingAccess.js');
const {
  createMeeting,
  getMeeting,
  getMeetingForWork,
  listMeetings,
  purgeMeeting,
  renameMeeting,
  retryAnalysis,
  trashMeeting,
} = await import('./meetingRepository.js');
const { addShare, listShares, removeShare } = await import('./meetingShares.js');
const { listWritableBoards } = await import('./meetingBoards.js');
const { loadChat, loadRecentTurns, saveTurn } = await import('./meetingChat.js');
const { defaultDeps, drainMeetings } = await import('./meetingWorker.js');

const [OWNER, FRIEND, STRANGER] = [randomUUID(), randomUUID(), randomUUID()];
const [PROJECT, SYSTEM] = [randomUUID(), randomUUID()];

const body = (over: Partial<CreateMeetingBody> = {}): CreateMeetingBody => ({
  recordingId: randomUUID(),
  uploadId: 'upload-1',
  source: 'browser',
  startedAt: '2026-12-24T14:30:00.000Z',
  durationSeconds: 60,
  notes: 'Jonas wirkte genervt',
  consent: true,
  ...over,
});

const analysis: MeetingAnalysis = {
  summary: 'Der Radweg kommt zu 100% im Frühjahr.',
  topics: ['Radweg'],
  decisions: [{ text: 'Der Antrag geht in den Ausschuss.' }],
  tasks: [{ text: 'Unfallzahlen anfragen', person: 'Tarik' }],
};
const transcript = [
  { start: 0, end: 4, speaker: 'Mira', text: 'Guten Tag (alle zusammen).' },
  { start: 4, end: 9, speaker: 'Tarik', text: 'Ich frage die Unfallzahlen an.' },
  { start: 9, end: 12, speaker: 'Mira', text: 'Danke.' },
];

async function readyMeeting(over: Partial<CreateMeetingBody> = {}): Promise<string> {
  const { id } = await createMeeting(OWNER, body(over));
  await query(
    `UPDATE meetings SET status = 'ready', title = 'Fraktion Mitte', upload_id = NULL,
            transcript = $2, transcript_text = $3, analysis = $4 WHERE id = $1`,
    [
      id,
      JSON.stringify(transcript),
      transcript.map((s) => `${s.speaker}: ${s.text}`).join('\n\n'),
      JSON.stringify(analysis),
    ]
  );
  return id;
}

const join = (group: string, user: string, active = true) =>
  query(
    `INSERT INTO group_memberships (group_id, user_id, role, is_active) VALUES ($1, $2, 'member', $3)`,
    [group, user, active]
  );

describe.skipIf(!url)('meetings', () => {
  const dbName = `meetings_${randomUUID().replace(/-/g, '')}`;
  const admin = new pg.Pool({ connectionString: url });

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${dbName}`);
    const target = new URL(url!);
    target.pathname = `/${dbName}`;
    pool = new pg.Pool({ connectionString: target.toString() });
    expect(await runMigrations(pool)).toBe(true);
    for (const id of [OWNER, FRIEND, STRANGER]) {
      await query(`INSERT INTO profiles (id, display_name, email) VALUES ($1, $2, $3)`, [
        id,
        id === FRIEND ? 'Freda' : 'Person',
        `${id}@example.org`,
      ]);
    }
    for (const [id, system] of [
      [PROJECT, false],
      [SYSTEM, true],
    ] as const) {
      await query(
        `INSERT INTO groups (id, name, created_by, is_system, join_token) VALUES ($1, $2, $3, $4, $5)`,
        [id, system ? 'Alle' : 'Fraktion', OWNER, system, id]
      );
      await join(id, OWNER);
      if (system) await join(id, STRANGER);
    }
    await join(PROJECT, FRIEND);
  }, 120_000);

  afterAll(async () => {
    await pool?.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  beforeEach(async () => {
    cleanupUploadFiles.mockClear();
    await query('DELETE FROM meetings WHERE user_id = $1', [OWNER]);
    await query('UPDATE group_memberships SET is_active = TRUE WHERE group_id = $1', [PROJECT]);
    await query('UPDATE groups SET deleted_at = NULL WHERE id = $1', [PROJECT]);
  });

  describe('access', () => {
    it('is the owner’s alone until it is shared', async () => {
      const id = await readyMeeting();
      expect(await meetingRole(id, OWNER)).toBe('owner');
      expect(await meetingRole(id, FRIEND)).toBeNull();
      expect(await getMeeting(id, FRIEND)).toBeNull();
      expect(await listMeetings(FRIEND, null)).toEqual([]);
    });

    it('opens for a person it is shared with, and closes again', async () => {
      const id = await readyMeeting();
      expect(await addShare(id, 'person', FRIEND, OWNER)).toBe(true);
      expect(await meetingRole(id, FRIEND)).toBe('reader');
      expect((await listMeetings(FRIEND, null)).map((m) => m.id)).toEqual([id]);
      expect(await removeShare(id, 'person', FRIEND, OWNER)).toBe(true);
      expect(await meetingRole(id, FRIEND)).toBeNull();
    });

    it('follows the membership of a project', async () => {
      const id = await readyMeeting();
      await addShare(id, 'project', PROJECT, OWNER);
      expect(await meetingRole(id, FRIEND)).toBe('reader');
      expect(await meetingRole(id, STRANGER)).toBeNull();

      await query('UPDATE group_memberships SET is_active = FALSE WHERE user_id = $1', [FRIEND]);
      expect(await meetingRole(id, FRIEND)).toBeNull();
    });

    it('is closed for members once the project is deleted', async () => {
      const id = await readyMeeting();
      await addShare(id, 'project', PROJECT, OWNER);
      await query('UPDATE groups SET deleted_at = now() WHERE id = $1', [PROJECT]);
      expect(await meetingRole(id, FRIEND)).toBeNull();
      expect(await listMeetings(FRIEND, null)).toEqual([]);
    });

    it('does not open for everyone through the system project', async () => {
      const id = await readyMeeting();
      await query('INSERT INTO meeting_shares (meeting_id, group_id) VALUES ($1, $2)', [
        id,
        SYSTEM,
      ]);
      expect(await meetingRole(id, STRANGER)).toBeNull();
    });

    it('never tells readers about notes or the recording', async () => {
      const id = await readyMeeting();
      await addShare(id, 'person', FRIEND, OWNER);
      const seen = await getMeeting(id, FRIEND);
      expect(seen).toMatchObject({ isOwner: false, recordingId: null });
      expect(JSON.stringify([seen, await listMeetings(FRIEND, null)])).not.toContain('genervt');
    });

    it('gives readers no way to change it', async () => {
      const id = await readyMeeting();
      await addShare(id, 'person', FRIEND, OWNER);
      expect(await renameMeeting(id, FRIEND, 'Meins')).toBe(false);
      expect(await trashMeeting(id, FRIEND)).toBe(false);
      expect(await addShare(id, 'person', STRANGER, FRIEND)).toBe(false);
      expect(await listShares(id, FRIEND)).toBeNull();
      expect(await removeShare(id, 'person', FRIEND, FRIEND)).toBe(false);
      await query(`UPDATE meetings SET status = 'failed', error_step = 'analysis' WHERE id = $1`, [
        id,
      ]);
      expect(await retryAnalysis(id, FRIEND)).toBe(false);
      expect(await retryAnalysis(id, OWNER)).toBe(true);
    });
  });

  describe('sharing', () => {
    it('offers own projects and the people in them, not the system project', async () => {
      const id = await readyMeeting();
      const shares = await listShares(id, OWNER);
      expect(shares?.candidates.projects).toEqual([{ groupId: PROJECT, name: 'Fraktion' }]);
      expect(shares?.candidates.people).toEqual([{ userId: FRIEND, displayName: 'Freda' }]);
    });

    it('refuses anyone it would not offer', async () => {
      const id = await readyMeeting();
      expect(await addShare(id, 'person', STRANGER, OWNER)).toBe(false);
      expect(await addShare(id, 'project', SYSTEM, OWNER)).toBe(false);
    });

    it('lists whom it is shared with and does not offer them again', async () => {
      const id = await readyMeeting();
      await addShare(id, 'person', FRIEND, OWNER);
      expect(await addShare(id, 'person', FRIEND, OWNER)).toBe(true);
      const shares = await listShares(id, OWNER);
      expect(shares?.people).toEqual([{ userId: FRIEND, displayName: 'Freda' }]);
      expect(shares?.candidates.people).toEqual([]);
    });
  });

  describe('Papierkorb', () => {
    it('hides a trashed meeting from everyone and brings it back with its shares', async () => {
      const id = await readyMeeting();
      await addShare(id, 'person', FRIEND, OWNER);
      expect(await trashMeeting(id, OWNER)).toBe(true);
      expect(await meetingRole(id, OWNER)).toBeNull();
      expect(await meetingRole(id, FRIEND)).toBeNull();
      expect(await getMeeting(id, OWNER)).toBeNull();
      expect(await listMeetings(OWNER, null)).toEqual([]);
      await query('UPDATE meetings SET deleted_at = NULL WHERE id = $1', [id]);
      expect(await meetingRole(id, FRIEND)).toBe('reader');
    });

    it('deletes audio that was still waiting', async () => {
      const { id } = await createMeeting(OWNER, body());
      await trashMeeting(id, OWNER);
      expect(cleanupUploadFiles).toHaveBeenCalledWith('upload-1', expect.any(String));
    });

    it('takes shares, exports and every chat with it for good', async () => {
      const id = await readyMeeting();
      await addShare(id, 'person', FRIEND, OWNER);
      await query(
        `INSERT INTO meeting_exports (id, meeting_id, user_id, board_id, board_title)
         VALUES ($1, $2, $3, $1, 'Board')`,
        [randomUUID(), id, OWNER]
      );
      for (const user of [OWNER, FRIEND]) {
        await query(
          `INSERT INTO meeting_chat_messages (meeting_id, user_id, role, content) VALUES ($1, $2, 'user', 'x')`,
          [id, user]
        );
      }
      expect(await purgeMeeting(id, null)).toBe(false);
      await trashMeeting(id, OWNER);
      expect(await purgeMeeting(id, null)).toBe(true);
      for (const table of ['meeting_shares', 'meeting_exports', 'meeting_chat_messages']) {
        expect(await query(`SELECT 1 FROM ${table} WHERE meeting_id = $1`, [id])).toEqual([]);
      }
    });
  });

  describe('creating', () => {
    it('starts with the date as title, in German time', async () => {
      const { id } = await createMeeting(OWNER, body());
      const [item] = await listMeetings(OWNER, null);
      expect(item).toMatchObject({
        id,
        title: 'Meeting vom 24. Dezember 2026, 15:30',
        status: 'transcribing',
        preview: null,
      });
      expect(await getMeeting(id, OWNER)).toBe('not_ready');
      expect(await getMeetingForWork(id, OWNER)).toBeNull();
    });

    it('makes one meeting of a recording sent twice and drops the second upload', async () => {
      const first = await createMeeting(OWNER, body({ recordingId: 'r' }));
      const again = await createMeeting(OWNER, body({ recordingId: 'r', uploadId: 'upload-2' }));
      expect(again).toEqual(first);
      expect(await listMeetings(OWNER, null)).toHaveLength(1);
      expect(cleanupUploadFiles).toHaveBeenCalledWith('upload-2', expect.any(String));
    });

    it('keeps the audio when the very same request is repeated', async () => {
      const same = body({ recordingId: 'r' });
      await createMeeting(OWNER, same);
      await createMeeting(OWNER, same);
      expect(cleanupUploadFiles).not.toHaveBeenCalled();
    });

    it('starts a failed transcription again with the new upload', async () => {
      const { id } = await createMeeting(OWNER, body({ recordingId: 'r' }));
      await query(
        `UPDATE meetings SET status = 'failed', error_step = 'transcription', error = 'x',
                attempts = 3, upload_id = NULL WHERE id = $1`,
        [id]
      );
      // A file picked by hand may be longer than the recording it replaces.
      await createMeeting(
        OWNER,
        body({
          recordingId: 'r',
          uploadId: 'upload-2',
          source: 'upload',
          durationSeconds: null,
        })
      );
      const [row] = await query<object>('SELECT * FROM meetings WHERE id = $1', [id]);
      expect(row).toMatchObject({
        status: 'transcribing',
        upload_id: 'upload-2',
        attempts: 0,
        source: 'upload',
        duration_seconds: null,
        error: null,
        error_step: null,
      });
      expect(cleanupUploadFiles).not.toHaveBeenCalled();
    });
  });

  describe('reading', () => {
    it('answers by slug suffix with participants in order of speaking', async () => {
      const id = await readyMeeting();
      const [{ slugSuffix }] = await listMeetings(OWNER, null);
      expect(await getMeeting(slugSuffix, OWNER)).toMatchObject({
        id,
        title: 'Fraktion Mitte',
        participants: ['Mira', 'Tarik'],
        transcript,
        analysis,
        lastExport: null,
        isOwner: true,
      });
    });

    it('puts the newest recording first', async () => {
      const older = await readyMeeting({ startedAt: '2026-12-01T10:00:00.000Z' });
      const newer = await readyMeeting({ startedAt: '2026-12-02T10:00:00.000Z' });
      expect((await listMeetings(OWNER, null)).map((m) => m.id)).toEqual([newer, older]);
    });

    it.each(['mitte', 'TARIK', 'frühjahr', 'unfallzahlen an', '100%', '(alle'])(
      'finds „%s“ in title, speakers, summary or transcript',
      async (term) => {
        await readyMeeting();
        expect(await listMeetings(OWNER, term)).toHaveLength(1);
      }
    );

    it.each(['1%0', 'M_ra', '\\'])('takes „%s“ literally', async (term) => {
      await readyMeeting();
      expect(await listMeetings(OWNER, term)).toEqual([]);
    });
  });

  describe('boards', () => {
    const board = async (title: string, over: { owner?: string; content?: string } = {}) => {
      const [row] = await query<{ id: string }>(
        `INSERT INTO collaborative_documents (title, created_by, document_subtype, content, permissions)
         VALUES ($1, $2, 'boards', $3, '{}') RETURNING id`,
        [title, over.owner ?? OWNER, over.content ?? null]
      );
      return row?.id ?? '';
    };
    const shareBoard = (id: string, write: boolean) =>
      query(
        `INSERT INTO group_content_shares (group_id, content_type, content_id, shared_by_user_id, permissions)
         VALUES ($1, 'collaborative_documents', $2, $3, $4)`,
        [PROJECT, id, OWNER, JSON.stringify({ read: true, write })]
      );
    beforeEach(async () => {
      await query('DELETE FROM group_content_shares WHERE group_id = $1', [PROJECT]);
      await query('DELETE FROM collaborative_documents WHERE created_by = $1', [OWNER]);
    });

    it('offers exactly the boards somebody may write to', async () => {
      await board('Eigenes');
      await board('Whiteboard', { content: '{"board_type": "whiteboard"}' });
      await board('Archiv', { content: '{"is_archived": true}' });
      const trashed = await board('Weg');
      await query(
        `UPDATE collaborative_documents SET is_deleted = TRUE, deleted_at = now() WHERE id = $1`,
        [trashed]
      );
      const shared = await board('Projekt');
      await shareBoard(shared, true);
      await shareBoard(await board('Nur lesen'), false);
      const editor = await board('Als Editor');
      const reader = await board('Als Leser');
      for (const [id, level] of [
        [editor, 'editor'],
        [reader, 'viewer'],
      ]) {
        await query('UPDATE collaborative_documents SET permissions = $2 WHERE id = $1', [
          id,
          JSON.stringify({ [FRIEND]: { level } }),
        ]);
      }
      const titles = async (user: string) =>
        (await listWritableBoards(user)).map((b) => b.title).sort();
      expect(await titles(FRIEND)).toEqual(['Als Editor', 'Projekt']);
      expect(await titles(OWNER)).toEqual([
        'Als Editor',
        'Als Leser',
        'Eigenes',
        'Nur lesen',
        'Projekt',
      ]);
      expect(await titles(STRANGER)).toEqual([]);
    });

    it('names the last export only to people who can open that board', async () => {
      const id = await readyMeeting();
      await addShare(id, 'person', FRIEND, OWNER);
      const boardId = await board('Aufgaben');
      await query(
        `INSERT INTO meeting_exports (id, meeting_id, user_id, board_id, board_title) VALUES ($1, $2, $3, $4, 'Alt')`,
        [randomUUID(), id, OWNER, boardId]
      );
      expect(await getMeeting(id, OWNER)).toMatchObject({
        lastExport: { boardId, boardTitle: 'Aufgaben' },
      });
      expect(await getMeeting(id, FRIEND)).toMatchObject({ lastExport: null });
    });
  });

  describe('chat history', () => {
    it('belongs to one person and one meeting and never becomes a chat', async () => {
      const id = await readyMeeting();
      const other = await readyMeeting();
      await addShare(id, 'person', FRIEND, OWNER);
      await saveTurn(id, OWNER, 'Von mir', 'A1');
      await saveTurn(id, FRIEND, 'Von Freda', 'A2');
      await saveTurn(id, OWNER, 'Noch mal', 'A3');
      const texts = async (meeting: string, user: string) =>
        (await loadChat(meeting, user)).map((m) => m.content);
      expect(await texts(id, OWNER)).toEqual(['Von mir', 'A1', 'Noch mal', 'A3']);
      expect(await texts(id, FRIEND)).toEqual(['Von Freda', 'A2']);
      expect(await texts(other, OWNER)).toEqual([]);
      expect(await query('SELECT 1 FROM chat_threads WHERE user_id = $1', [OWNER])).toEqual([]);
    });

    it('feeds the model the last twelve messages, oldest first', async () => {
      const id = await readyMeeting();
      for (let i = 1; i <= 8; i++) await saveTurn(id, OWNER, `F${i}`, `A${i}`);
      const turns = await loadRecentTurns(id, OWNER);
      expect(turns).toHaveLength(12);
      expect([turns[0]?.content, turns.at(-1)?.content]).toEqual(['F3', 'A8']);
    });
  });

  describe('worker', () => {
    const heard = {
      text: 'x',
      segments: [{ start: 0, end: 90.4, text: 'Guten Tag', speakerId: '0' }],
    } as unknown as TranscriptionResult;
    const deps = (over: Partial<MeetingWorkerDeps> = {}): MeetingWorkerDeps => ({
      ...defaultDeps(),
      transcribe: async () => heard,
      nameSpeakers: async () => ({}),
      analyse: async () => ({ title: 'Radweg', ...analysis }),
      deleteAudio: vi.fn(async () => {}),
      ...over,
    });
    const rowOf = async (id: string) =>
      (await query<Record<string, unknown>>('SELECT * FROM meetings WHERE id = $1', [id]))[0];

    it('takes a recording from upload to ready', async () => {
      const { id } = await createMeeting(OWNER, body({ source: 'upload', durationSeconds: null }));
      const d = deps();
      expect(await drainMeetings(d)).toBe(true);
      expect(await rowOf(id)).toMatchObject({
        status: 'ready',
        title: 'Radweg',
        duration_seconds: 90,
        upload_id: null,
        claim_at: null,
      });
      expect(d.deleteAudio).toHaveBeenCalledWith('upload-1');
      expect(await drainMeetings(d)).toBe(false);
    });

    it('keeps a title somebody chose', async () => {
      const { id } = await createMeeting(OWNER, body());
      await renameMeeting(id, OWNER, 'Mein Titel');
      await drainMeetings(deps());
      expect(await rowOf(id)).toMatchObject({ status: 'ready', title: 'Mein Titel' });
    });

    it('never gives one meeting to two workers', async () => {
      await createMeeting(OWNER, body());
      const transcribe = vi.fn(async () => heard);
      const worked = await Promise.all([1, 2, 3].map(() => drainMeetings(deps({ transcribe }))));
      expect(worked.filter(Boolean)).toHaveLength(1);
      expect(transcribe).toHaveBeenCalledTimes(1);
    });

    it('keeps the transcript through failed analyses, then fails and can be retried', async () => {
      const { id } = await createMeeting(OWNER, body());
      const transcribe = vi.fn(async () => heard);
      const analyse = vi.fn(async () => {
        throw new Error('down');
      });
      const broken = deps({ transcribe, analyse });
      while (await drainMeetings(broken)) {
        // Past the pause between two tries.
        await query(
          `UPDATE meetings SET claim_at = claim_at - interval '6 minutes' WHERE id = $1`,
          [id]
        );
      }
      expect(transcribe).toHaveBeenCalledTimes(1);
      expect(analyse).toHaveBeenCalledTimes(3);
      expect(await rowOf(id)).toMatchObject({ status: 'failed', error_step: 'analysis' });

      expect(await retryAnalysis(id, OWNER)).toBe(true);
      await drainMeetings(deps({ transcribe }));
      expect(await rowOf(id)).toMatchObject({ status: 'ready', error: null, error_step: null });
      expect(transcribe).toHaveBeenCalledTimes(1);
    });

    it('writes nothing into a meeting deleted meanwhile', async () => {
      const { id } = await createMeeting(OWNER, body());
      const analyse = vi.fn();
      await drainMeetings(
        deps({
          analyse,
          transcribe: async () => {
            await trashMeeting(id, OWNER);
            return heard;
          },
        })
      );
      expect(await rowOf(id)).toMatchObject({ transcript: null });
      expect(analyse).not.toHaveBeenCalled();
    });

    it('waits longer after every failed try, a provider may be down for minutes', async () => {
      const { id } = await createMeeting(OWNER, body());
      const d = deps({ transcribe: vi.fn().mockRejectedValue(new Error('provider down')) });
      const pass = (time: string) =>
        query(`UPDATE meetings SET claim_at = claim_at - $2::interval WHERE id = $1`, [id, time]);
      for (const [early, rest] of [
        ['50 seconds', '15 seconds'],
        ['4 minutes', '65 seconds'],
      ] as const) {
        expect(await drainMeetings(d)).toBe(true);
        await pass(early);
        expect(await drainMeetings(d)).toBe(false);
        await pass(rest);
      }
      await drainMeetings(d);
      expect(d.transcribe).toHaveBeenCalledTimes(3);
      expect(await rowOf(id)).toMatchObject({ status: 'failed' });
    });

    it('takes over a stale claim and gives up on one without tries left', async () => {
      const { id } = await createMeeting(OWNER, body());
      const claim = (age: string, attempts: number) =>
        query(`UPDATE meetings SET claim_at = now() - $2::interval, attempts = $3 WHERE id = $1`, [
          id,
          age,
          attempts,
        ]);
      const d = deps();
      await claim('5 minutes', 3);
      expect(await drainMeetings(d)).toBe(false);
      expect(await rowOf(id)).toMatchObject({ status: 'transcribing' });
      await claim('11 minutes', 3);
      await drainMeetings(d);
      expect(await rowOf(id)).toMatchObject({ status: 'failed', error_step: 'transcription' });
      expect(d.deleteAudio).toHaveBeenCalledWith('upload-1');
      await query(
        `UPDATE meetings SET status = 'transcribing', upload_id = 'upload-1' WHERE id = $1`,
        [id]
      );
      await claim('11 minutes', 1);
      await drainMeetings(d);
      expect(await rowOf(id)).toMatchObject({ status: 'ready' });
    });
  });
});
