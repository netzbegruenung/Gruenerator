/**
 * „Temporärer Chat" (`chat_threads.is_temporary`): a thread that is not
 * listed, runs without memory, never enters search or recall, and is
 * hard-deleted 24 h after its last message (`temporaryThreadSweeper.ts`).
 *
 * Its own module so tests that replace `threadPersistenceService` wholesale
 * still see the constant.
 */
import { TEMPORARY_CHAT_TITLE } from '@gruenerator/contracts';

/** Fixed title of a temporary thread — the same string the clients show. */
export const TEMPORARY_THREAD_TITLE = TEMPORARY_CHAT_TITLE;
